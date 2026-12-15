CREATE OR REPLACE FUNCTION public.save_home_system(p_homeowner uuid, p_component_key text, p_org_id uuid, p_expected_version integer, p_action text, p_installed_year integer, p_serviced_on date, p_brand text, p_model text, p_warranty_years integer, p_provider text, p_notes text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_role text;
  v_current integer;
  v_old jsonb;
  v_new jsonb;
  v_kind text;
  v_log uuid;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'unauthorized'); END IF;
  IF p_org_id IS NULL THEN
    IF v_uid <> p_homeowner THEN RETURN jsonb_build_object('ok', false, 'error', 'forbidden'); END IF;
    v_role := 'homeowner';
  ELSE
    IF NOT public.agent_home_system_allowed(v_uid, p_org_id, p_homeowner) THEN
      RETURN jsonb_build_object('ok', false, 'error', 'forbidden');
    END IF;
    v_role := 'agent';
  END IF;
  -- 'confirmed' is an information confirmation by the homeowner, never completed
  -- maintenance: the activation triggers only count 'replaced' and 'serviced'.
  IF p_action NOT IN ('replaced','serviced','confirmed')
     OR (p_action = 'confirmed' AND v_role <> 'homeowner') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid');
  END IF;

  INSERT INTO home_system_versions (homeowner_user_id, component_key, version)
    VALUES (p_homeowner, p_component_key, 0) ON CONFLICT DO NOTHING;
  SELECT version INTO v_current FROM home_system_versions
    WHERE homeowner_user_id = p_homeowner AND component_key = p_component_key FOR UPDATE;

  IF p_expected_version IS DISTINCT FROM v_current AND p_component_key NOT LIKE 'seasonal:%' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'conflict', 'version', v_current);
  END IF;

  SELECT to_jsonb(l) - 'user_id' - 'updated_at' INTO v_old FROM home_component_service_log l
    WHERE l.user_id = p_homeowner AND l.component_key = p_component_key
    ORDER BY l.created_at DESC LIMIT 1;
  v_kind := CASE WHEN v_old IS NULL THEN 'added' ELSE 'updated' END;

  INSERT INTO home_component_service_log (user_id, component_key, action, installed_year, serviced_on,
    brand, model, warranty_years, provider, notes, entered_by_user_id, entered_by_role, entered_by_org_id,
    entry_kind, version)
  VALUES (p_homeowner, p_component_key, p_action, p_installed_year, p_serviced_on, p_brand, p_model,
    p_warranty_years, p_provider, p_notes, v_uid, v_role, p_org_id, v_kind, v_current + 1)
  RETURNING id INTO v_log;

  SELECT to_jsonb(l) - 'user_id' - 'updated_at' INTO v_new FROM home_component_service_log l WHERE l.id = v_log;

  UPDATE home_system_versions SET version = v_current + 1, updated_at = now()
    WHERE homeowner_user_id = p_homeowner AND component_key = p_component_key;

  INSERT INTO home_system_changes (homeowner_user_id, component_key, version, actor_user_id, actor_role,
    org_id, change_kind, old_value, new_value, log_id)
  VALUES (p_homeowner, p_component_key, v_current + 1, v_uid, v_role, p_org_id, v_kind, v_old, v_new, v_log);

  RETURN jsonb_build_object('ok', true, 'version', v_current + 1, 'kind', v_kind);
END $function$;