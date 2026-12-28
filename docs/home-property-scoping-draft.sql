-- APPROVAL DRAFT ONLY. Unregistered; do not apply as a complete cutover.
-- Preparatory additions only. No writes to historical homeowner rows.
ALTER TABLE public.home_component_service_log ADD COLUMN property_key text;
ALTER TABLE public.home_system_versions ADD COLUMN property_key text;
ALTER TABLE public.home_system_changes ADD COLUMN property_key text;
ALTER TABLE public.home_plans ADD COLUMN property_key text;
ALTER TABLE public.home_plan_state ADD COLUMN property_key text;

CREATE INDEX home_service_property_history ON public.home_component_service_log(user_id, property_key, created_at DESC);
CREATE INDEX home_changes_property_history ON public.home_system_changes(homeowner_user_id, property_key, created_at DESC);
CREATE INDEX home_versions_property ON public.home_system_versions(homeowner_user_id, property_key, component_key);
CREATE INDEX home_plans_property ON public.home_plans(user_id, property_key);
CREATE INDEX home_plan_state_property ON public.home_plan_state(user_id, property_key, item_key);

-- Parallel stores avoid breaking old one-plan/one-counter unique constraints.
CREATE TABLE public.home_system_property_versions (
  homeowner_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  property_key text NOT NULL CHECK (length(property_key) BETWEEN 3 AND 300),
  component_key text NOT NULL,
  version integer NOT NULL DEFAULT 0 CHECK (version >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (homeowner_user_id, property_key, component_key)
);
CREATE TABLE public.home_property_plans (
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
CREATE TABLE public.home_property_plan_state (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  property_key text NOT NULL CHECK (length(property_key) BETWEEN 3 AND 300),
  item_key text NOT NULL,
  state text NOT NULL CHECK (state IN ('done','dismissed')),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, property_key, item_key)
);
ALTER TABLE public.home_system_property_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.home_property_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.home_property_plan_state ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.home_system_property_versions, public.home_property_plans, public.home_property_plan_state FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.home_system_property_versions, public.home_property_plans, public.home_property_plan_state TO authenticated;
GRANT ALL ON public.home_system_property_versions, public.home_property_plans, public.home_property_plan_state TO service_role;
CREATE POLICY "Owners read property system versions" ON public.home_system_property_versions FOR SELECT TO authenticated USING (homeowner_user_id = (SELECT auth.uid()));
CREATE POLICY "Owners read property plans" ON public.home_property_plans FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY "Owners read property plan state" ON public.home_property_plan_state FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));

-- No backfill: current profile address alone is not historical proof.
-- Existing grants/policies/functions are untouched.
-- Future versioned RPCs and coordinated reader/writer cutover must be reviewed
-- and included in a later complete migration before any new caller is deployed.
