-- Home property isolation, Stage 1 (additive). REVIEW FILE: NOT APPLIED, NOT REGISTERED.
-- Apply only after approval, byte-for-byte, as the next numbered migration.
--
-- What it does
--   * adds a nullable property_key to the two append-only history tables;
--   * adds three property-keyed stores (versions, plans, plan state);
--   * adds new property-scoped RPCs beside the existing ones.
-- What it does not do
--   * no existing row is updated, deleted, copied or assigned (no backfill);
--   * no existing function, trigger, policy, grant or constraint is changed,
--     so every current caller keeps working exactly as before;
--   * nothing here calls a provider or queues enrichment.
-- Safe to run twice: every statement is IF NOT EXISTS / OR REPLACE / guarded.
-- Rollback limits: see docs/home-property-scoping-design.md.

-- 1. Canonical property key: the same normalization as propertyKey() in
--    src/lib/homeowner-facts.ts and save_homeowner_financial_fact (0067).
CREATE OR REPLACE FUNCTION public.home_property_key(_address text, _city text, _state text, _zip text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = public, pg_temp AS $$
  SELECT btrim(regexp_replace(regexp_replace(lower(concat_ws(', ',
    nullif(_address,''), nullif(_city,''), nullif(_state,''), nullif(_zip,''))), '[.,#]', ' ', 'g'), '\s+', ' ', 'g'))
$$;
REVOKE ALL ON FUNCTION public.home_property_key(text, text, text, text) FROM PUBLIC, anon, authenticated;

-- The homeowner's current property key, read under a share lock on their profile
-- row so an address change cannot interleave with a save. NULL = no usable home.
CREATE OR REPLACE FUNCTION public.home_locked_property_key(_homeowner uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE home public.profiles%ROWTYPE; v_key text;
BEGIN
  SELECT * INTO home FROM public.profiles WHERE id = _homeowner FOR SHARE;
  IF NOT FOUND OR nullif(btrim(home.address), '') IS NULL THEN RETURN NULL; END IF;
  v_key := public.home_property_key(home.address, home.city, home.state, home.zip);
  IF length(v_key) NOT BETWEEN 3 AND 300 THEN RETURN NULL; END IF;
  RETURN v_key;
END $$;
REVOKE ALL ON FUNCTION public.home_locked_property_key(uuid) FROM PUBLIC, anon, authenticated;

-- 2. History tables: nullable key. Existing rows stay NULL (= unassigned).
ALTER TABLE public.home_component_service_log ADD COLUMN IF NOT EXISTS property_key text;
ALTER TABLE public.home_system_changes ADD COLUMN IF NOT EXISTS property_key text;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'home_component_service_log_property_key_len'
                   AND conrelid = 'public.home_component_service_log'::regclass) THEN
    ALTER TABLE public.home_component_service_log ADD CONSTRAINT home_component_service_log_property_key_len
      CHECK (property_key IS NULL OR length(property_key) BETWEEN 3 AND 300);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'home_system_changes_property_key_len'
                   AND conrelid = 'public.home_system_changes'::regclass) THEN
    ALTER TABLE public.home_system_changes ADD CONSTRAINT home_system_changes_property_key_len
      CHECK (property_key IS NULL OR length(property_key) BETWEEN 3 AND 300);
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS home_component_service_log_property
  ON public.home_component_service_log (user_id, property_key, component_key, created_at DESC);
CREATE INDEX IF NOT EXISTS home_system_changes_property
  ON public.home_system_changes (homeowner_user_id, property_key, created_at DESC);

-- 3. Property-keyed stores. The account-level tables (home_system_versions,
--    home_plans, home_plan_state) keep their rows and constraints untouched.
CREATE TABLE IF NOT EXISTS public.home_system_property_versions (
  homeowner_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  property_key text NOT NULL CHECK (length(property_key) BETWEEN 3 AND 300),
  component_key text NOT NULL,
  version integer NOT NULL DEFAULT 0 CHECK (version >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (homeowner_user_id, property_key, component_key)
);
CREATE TABLE IF NOT EXISTS public.home_property_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  property_key text NOT NULL CHECK (length(property_key) BETWEEN 3 AND 300),
  source_hash text NOT NULL,
  plan jsonb NOT NULL,
  ai_why jsonb,
  generated_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, property_key)
);
CREATE TABLE IF NOT EXISTS public.home_property_plan_state (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  property_key text NOT NULL CHECK (length(property_key) BETWEEN 3 AND 300),
  item_key text NOT NULL,
  state text NOT NULL CHECK (state IN ('done','dismissed')),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, property_key, item_key)
);
-- Owners read their own rows; every write goes through the functions below.
REVOKE ALL ON public.home_system_property_versions, public.home_property_plans, public.home_property_plan_state
  FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.home_system_property_versions, public.home_property_plans, public.home_property_plan_state
  TO authenticated;
GRANT ALL ON public.home_system_property_versions, public.home_property_plans, public.home_property_plan_state
  TO service_role;
ALTER TABLE public.home_system_property_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.home_property_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.home_property_plan_state ENABLE ROW LEVEL SECURITY;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'home_system_property_versions'
                   AND policyname = 'Owners read property system versions') THEN
    CREATE POLICY "Owners read property system versions" ON public.home_system_property_versions
      FOR SELECT TO authenticated USING (homeowner_user_id = (SELECT auth.uid()));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'home_property_plans'
                   AND policyname = 'Owners read property plans') THEN
    CREATE POLICY "Owners read property plans" ON public.home_property_plans
      FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'home_property_plan_state'
                   AND policyname = 'Owners read property plan state') THEN
    CREATE POLICY "Owners read property plan state" ON public.home_property_plan_state
      FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
  END IF;
END $$;

-- 4. Save a system entry for one property. Same permission and action rules as
--    save_home_system; adds the expected-property check and a per-property counter.
CREATE OR REPLACE FUNCTION public.save_home_system_for_property(
  p_homeowner uuid, p_property_key text, p_component_key text, p_org_id uuid, p_expected_version integer,
  p_action text, p_installed_year integer, p_serviced_on date, p_brand text, p_model text,
  p_warranty_years integer, p_provider text, p_notes text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_role text;
  v_key text;
  v_current integer;
  v_old jsonb;
  v_new jsonb;
  v_kind text;
  v_log uuid;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'unauthorized'); END IF;
  IF p_homeowner IS NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'forbidden'); END IF;
  IF p_org_id IS NULL THEN
    IF v_uid <> p_homeowner THEN RETURN jsonb_build_object('ok', false, 'error', 'forbidden'); END IF;
    v_role := 'homeowner';
  ELSE
    IF NOT public.agent_home_system_allowed(v_uid, p_org_id, p_homeowner) THEN
      RETURN jsonb_build_object('ok', false, 'error', 'forbidden');
    END IF;
    v_role := 'agent';
  END IF;
  -- 'confirmed' is the homeowner's information confirmation, never completed maintenance.
  IF p_action IS NULL OR p_action NOT IN ('replaced','serviced','confirmed')
     OR (p_action = 'confirmed' AND v_role <> 'homeowner')
     OR p_component_key IS NULL OR length(p_component_key) NOT BETWEEN 1 AND 140 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid');
  END IF;

  v_key := public.home_locked_property_key(p_homeowner);
  IF v_key IS NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'no_home'); END IF;
  IF p_property_key IS DISTINCT FROM v_key THEN
    RETURN jsonb_build_object('ok', false, 'error', 'stale_property');
  END IF;

  INSERT INTO home_system_property_versions (homeowner_user_id, property_key, component_key, version)
    VALUES (p_homeowner, v_key, p_component_key, 0) ON CONFLICT DO NOTHING;
  SELECT version INTO v_current FROM home_system_property_versions
    WHERE homeowner_user_id = p_homeowner AND property_key = v_key AND component_key = p_component_key FOR UPDATE;

  IF p_expected_version IS DISTINCT FROM v_current AND p_component_key NOT LIKE 'seasonal:%' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'conflict', 'version', v_current);
  END IF;

  SELECT to_jsonb(l) - 'user_id' - 'updated_at' - 'property_key' INTO v_old FROM home_component_service_log l
    WHERE l.user_id = p_homeowner AND l.property_key = v_key AND l.component_key = p_component_key
    ORDER BY l.created_at DESC LIMIT 1;
  v_kind := CASE WHEN v_old IS NULL THEN 'added' ELSE 'updated' END;

  INSERT INTO home_component_service_log (user_id, property_key, component_key, action, installed_year, serviced_on,
    brand, model, warranty_years, provider, notes, entered_by_user_id, entered_by_role, entered_by_org_id,
    entry_kind, version)
  VALUES (p_homeowner, v_key, p_component_key, p_action, p_installed_year, p_serviced_on, p_brand, p_model,
    p_warranty_years, p_provider, p_notes, v_uid, v_role, p_org_id, v_kind, v_current + 1)
  RETURNING id INTO v_log;

  SELECT to_jsonb(l) - 'user_id' - 'updated_at' - 'property_key' INTO v_new
    FROM home_component_service_log l WHERE l.id = v_log;

  UPDATE home_system_property_versions SET version = v_current + 1, updated_at = now()
    WHERE homeowner_user_id = p_homeowner AND property_key = v_key AND component_key = p_component_key;

  INSERT INTO home_system_changes (homeowner_user_id, property_key, component_key, version, actor_user_id, actor_role,
    org_id, change_kind, old_value, new_value, log_id)
  VALUES (p_homeowner, v_key, p_component_key, v_current + 1, v_uid, v_role, p_org_id, v_kind, v_old, v_new, v_log);

  RETURN jsonb_build_object('ok', true, 'version', v_current + 1, 'kind', v_kind);
END $$;
REVOKE ALL ON FUNCTION public.save_home_system_for_property(uuid, text, text, uuid, integer, text, integer, date, text, text, integer, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_home_system_for_property(uuid, text, text, uuid, integer, text, integer, date, text, text, integer, text, text) TO authenticated;

-- 5. Versioned delete, homeowner only, only for an entry already assigned to the
--    homeowner's current property. Unassigned (NULL) entries are never touched here.
CREATE OR REPLACE FUNCTION public.delete_home_system_entry_for_property(
  p_log_id uuid, p_property_key text, p_expected_version integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_uid uuid := auth.uid(); v_row home_component_service_log; v_key text; v_current integer;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'forbidden'); END IF;
  v_key := public.home_locked_property_key(v_uid);
  IF v_key IS NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'no_home'); END IF;
  IF p_property_key IS DISTINCT FROM v_key THEN
    RETURN jsonb_build_object('ok', false, 'error', 'stale_property');
  END IF;
  SELECT * INTO v_row FROM home_component_service_log WHERE id = p_log_id;
  IF v_row.id IS NULL OR v_row.user_id <> v_uid THEN
    RETURN jsonb_build_object('ok', false, 'error', 'forbidden');
  END IF;
  IF v_row.property_key IS DISTINCT FROM v_key THEN
    RETURN jsonb_build_object('ok', false, 'error', 'wrong_property');
  END IF;
  INSERT INTO home_system_property_versions (homeowner_user_id, property_key, component_key, version)
    VALUES (v_uid, v_key, v_row.component_key, 0) ON CONFLICT DO NOTHING;
  SELECT version INTO v_current FROM home_system_property_versions
    WHERE homeowner_user_id = v_uid AND property_key = v_key AND component_key = v_row.component_key FOR UPDATE;
  IF p_expected_version IS DISTINCT FROM v_current THEN
    RETURN jsonb_build_object('ok', false, 'error', 'conflict', 'version', v_current);
  END IF;
  DELETE FROM home_component_service_log WHERE id = p_log_id AND user_id = v_uid AND property_key = v_key;
  UPDATE home_system_property_versions SET version = v_current + 1, updated_at = now()
    WHERE homeowner_user_id = v_uid AND property_key = v_key AND component_key = v_row.component_key;
  INSERT INTO home_system_changes (homeowner_user_id, property_key, component_key, version, actor_user_id, actor_role,
    change_kind, old_value, log_id)
  VALUES (v_uid, v_key, v_row.component_key, v_current + 1, v_uid, 'homeowner', 'removed',
    to_jsonb(v_row) - 'user_id' - 'updated_at' - 'property_key', p_log_id);
  RETURN jsonb_build_object('ok', true, 'version', v_current + 1);
END $$;
REVOKE ALL ON FUNCTION public.delete_home_system_entry_for_property(uuid, text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_home_system_entry_for_property(uuid, text, integer) TO authenticated;

-- 6. Agent read for the homeowner's current property only. Same access checks as
--    get_home_systems_for_agent; unassigned and other-property entries are left out.
CREATE OR REPLACE FUNCTION public.get_home_systems_for_agent_property(p_org_id uuid, p_client_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_uid uuid := auth.uid(); v_home uuid; v_key text;
BEGIN
  IF v_uid IS NULL OR NOT EXISTS (SELECT 1 FROM lender_members m WHERE m.user_id = v_uid AND m.lender_org_id = p_org_id) THEN
    RETURN jsonb_build_object('allowed', false, 'reason', 'not_member');
  END IF;
  SELECT c.homeowner_id INTO v_home FROM lender_portfolio_clients c JOIN lender_portfolios p ON p.id = c.portfolio_id
    WHERE c.id = p_client_id AND p.lender_org_id = p_org_id AND c.archived_at IS NULL;
  IF v_home IS NULL THEN RETURN jsonb_build_object('allowed', false, 'reason', 'no_account'); END IF;
  IF NOT public.agent_home_system_allowed(v_uid, p_org_id, v_home) THEN
    RETURN jsonb_build_object('allowed', false, 'reason', 'no_permission');
  END IF;
  SELECT public.home_property_key(pr.address, pr.city, pr.state, pr.zip) INTO v_key
    FROM profiles pr WHERE pr.id = v_home AND nullif(btrim(pr.address), '') IS NOT NULL;
  IF v_key IS NOT NULL AND length(v_key) NOT BETWEEN 3 AND 300 THEN v_key := NULL; END IF;
  RETURN jsonb_build_object(
    'allowed', true,
    'homeowner', v_home,
    'property_key', v_key,
    'entries', COALESCE((SELECT jsonb_agg(to_jsonb(l) - 'user_id' - 'property_key' ORDER BY l.created_at DESC)
                FROM home_component_service_log l
                WHERE l.user_id = v_home AND l.property_key = v_key AND l.component_key NOT LIKE 'seasonal:%'), '[]'::jsonb),
    'versions', COALESCE((SELECT jsonb_object_agg(v.component_key, v.version)
                FROM home_system_property_versions v
                WHERE v.homeowner_user_id = v_home AND v.property_key = v_key), '{}'::jsonb),
    'history', COALESCE((SELECT jsonb_agg(jsonb_build_object('component_key', h.component_key, 'version', h.version,
                  'actor_role', h.actor_role, 'change_kind', h.change_kind, 'old_value', h.old_value,
                  'new_value', h.new_value, 'created_at', h.created_at, 'by_this_workspace', h.org_id = p_org_id)
                  ORDER BY h.created_at DESC)
                FROM (SELECT * FROM home_system_changes
                      WHERE homeowner_user_id = v_home AND property_key = v_key AND component_key NOT LIKE 'seasonal:%'
                      ORDER BY created_at DESC LIMIT 50) h), '[]'::jsonb));
END $$;
REVOKE ALL ON FUNCTION public.get_home_systems_for_agent_property(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_home_systems_for_agent_property(uuid, uuid) TO authenticated;

-- 7. Plan for one property (homeowner only). One plan per owner and property.
CREATE OR REPLACE FUNCTION public.save_home_property_plan(
  p_property_key text, p_source_hash text, p_plan jsonb, p_ai_why jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_uid uuid := auth.uid(); v_key text;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'unauthorized'); END IF;
  IF p_source_hash IS NULL OR length(p_source_hash) NOT BETWEEN 1 AND 40
     OR p_plan IS NULL OR jsonb_typeof(p_plan) <> 'object' OR pg_column_size(p_plan) > 262144
     OR (p_ai_why IS NOT NULL AND (jsonb_typeof(p_ai_why) NOT IN ('object','null') OR pg_column_size(p_ai_why) > 65536)) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid');
  END IF;
  v_key := public.home_locked_property_key(v_uid);
  IF v_key IS NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'no_home'); END IF;
  IF p_property_key IS DISTINCT FROM v_key THEN
    RETURN jsonb_build_object('ok', false, 'error', 'stale_property');
  END IF;
  INSERT INTO home_property_plans (user_id, property_key, source_hash, plan, ai_why, generated_at, updated_at)
    VALUES (v_uid, v_key, p_source_hash, p_plan, p_ai_why, clock_timestamp(), clock_timestamp())
  ON CONFLICT (user_id, property_key) DO UPDATE
    SET source_hash = excluded.source_hash, plan = excluded.plan, ai_why = excluded.ai_why,
        generated_at = excluded.generated_at, updated_at = excluded.updated_at;
  RETURN jsonb_build_object('ok', true);
END $$;
REVOKE ALL ON FUNCTION public.save_home_property_plan(text, text, jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_home_property_plan(text, text, jsonb, jsonb) TO authenticated;

-- 8. Done / dismissed state of one plan item for one property; NULL restores it.
CREATE OR REPLACE FUNCTION public.set_home_property_plan_state(
  p_property_key text, p_item_key text, p_state text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_uid uuid := auth.uid(); v_key text;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'unauthorized'); END IF;
  IF p_item_key IS NULL OR length(p_item_key) NOT BETWEEN 1 AND 140
     OR (p_state IS NOT NULL AND p_state NOT IN ('done','dismissed')) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid');
  END IF;
  v_key := public.home_locked_property_key(v_uid);
  IF v_key IS NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'no_home'); END IF;
  IF p_property_key IS DISTINCT FROM v_key THEN
    RETURN jsonb_build_object('ok', false, 'error', 'stale_property');
  END IF;
  IF p_state IS NULL THEN
    DELETE FROM home_property_plan_state WHERE user_id = v_uid AND property_key = v_key AND item_key = p_item_key;
  ELSE
    INSERT INTO home_property_plan_state (user_id, property_key, item_key, state, updated_at)
      VALUES (v_uid, v_key, p_item_key, p_state, clock_timestamp())
    ON CONFLICT (user_id, property_key, item_key) DO UPDATE
      SET state = excluded.state, updated_at = excluded.updated_at;
  END IF;
  RETURN jsonb_build_object('ok', true);
END $$;
REVOKE ALL ON FUNCTION public.set_home_property_plan_state(text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_home_property_plan_state(text, text, text) TO authenticated;
