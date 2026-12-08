-- Christmas package foundation (add-only). Packages are defined once, here.
-- Intake reservations (household_capacity = agreed intake/invitation limit) stay
-- separate from the completed-activation allowance, which is enforced when the
-- homeowner's activation actually completes. Service-role only, like 0056/0057.

CREATE TABLE public.invitation_packages (
  key text PRIMARY KEY,
  name text NOT NULL,
  price_cents integer NOT NULL CHECK (price_cents >= 0),
  activation_allowance integer NOT NULL CHECK (activation_allowance > 0),
  waves smallint NOT NULL CHECK (waves >= 1),
  term_months smallint NOT NULL DEFAULT 12 CHECK (term_months > 0),
  lender_staff_users smallint NOT NULL DEFAULT 2 CHECK (lender_staff_users >= 1),
  lender_review_records integer NOT NULL DEFAULT 0 CHECK (lender_review_records >= 0),
  sort_order smallint NOT NULL DEFAULT 0
);
GRANT ALL ON public.invitation_packages TO service_role;
ALTER TABLE public.invitation_packages ENABLE ROW LEVEL SECURITY;
INSERT INTO public.invitation_packages (key, name, price_cents, activation_allowance, waves, term_months, lender_staff_users, lender_review_records, sort_order) VALUES
  ('starter', 'Starter', 59700, 500, 1, 12, 2, 0, 1),
  ('client_gift', 'Client Gift', 99700, 1000, 1, 12, 2, 100, 2),
  ('plus', 'Plus', 199700, 2500, 2, 12, 2, 100, 3);

-- Office type and authorized office association. NULL office type = legacy
-- record waiting for Admin review; nothing is guessed.
ALTER TABLE public.invitation_firms
  ADD COLUMN office_type text CHECK (office_type IN ('lender','title','attorney')),
  ADD COLUMN lender_org_id uuid REFERENCES public.lender_orgs(id),
  ADD CONSTRAINT invitation_firms_lender_link CHECK (lender_org_id IS NULL OR office_type = 'lender');
CREATE UNIQUE INDEX invitation_firms_lender_org_key ON public.invitation_firms(lender_org_id) WHERE lender_org_id IS NOT NULL;

-- People authorized to see an office's campaign totals (title / closing-attorney offices).
CREATE TABLE public.invitation_firm_members (
  firm_id uuid NOT NULL REFERENCES public.invitation_firms(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  added_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (firm_id, user_id)
);
CREATE INDEX invitation_firm_members_user_idx ON public.invitation_firm_members(user_id);
GRANT ALL ON public.invitation_firm_members TO service_role;
ALTER TABLE public.invitation_firm_members ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.invitation_campaigns
  ADD COLUMN package_key text REFERENCES public.invitation_packages(key),
  ADD COLUMN launch_date date,
  ADD COLUMN expires_on date,
  ADD COLUMN current_wave smallint NOT NULL DEFAULT 1 CHECK (current_wave >= 1),
  ADD COLUMN review_records_allowed integer NOT NULL DEFAULT 0 CHECK (review_records_allowed >= 0),
  ADD COLUMN review_records_used integer NOT NULL DEFAULT 0 CHECK (review_records_used >= 0),
  ADD CONSTRAINT invitation_campaigns_review_within CHECK (review_records_used <= review_records_allowed);

ALTER TABLE public.invitation_households
  ADD COLUMN wave smallint NOT NULL DEFAULT 1 CHECK (wave >= 1),
  ADD COLUMN activated_at timestamptz,
  ADD COLUMN activation_blocked text CHECK (activation_blocked IN ('allowance_reached','term_ended')),
  ADD COLUMN activation_blocked_at timestamptz;
CREATE INDEX invitation_households_activated_idx ON public.invitation_households(campaign_id) WHERE activated_at IS NOT NULL;

-- Activations recorded before this change keep their history.
UPDATE public.invitation_households h SET activated_at = a.first_at
  FROM (SELECT household_id, min(activated_at) AS first_at FROM public.invitation_claim_invites
         WHERE activated_at IS NOT NULL GROUP BY household_id) a
 WHERE a.household_id = h.id AND h.activated_at IS NULL;

CREATE FUNCTION public.tg_invitation_firm_office() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.lender_org_id IS NOT NULL AND NOT EXISTS (
       SELECT 1 FROM public.lender_orgs o WHERE o.id = NEW.lender_org_id AND o.org_type = 'lender') THEN
    RAISE EXCEPTION 'Lender organization not found';
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.tg_invitation_firm_office() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER invitation_firm_office BEFORE INSERT OR UPDATE OF office_type, lender_org_id ON public.invitation_firms
FOR EACH ROW EXECUTE FUNCTION public.tg_invitation_firm_office();

-- Package terms follow the package definition: 12-month term from the agreed
-- launch date, waves within the package, lender review entitlement kept apart
-- from homeowner capacity.
CREATE FUNCTION public.tg_invitation_campaign_package() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE p public.invitation_packages%ROWTYPE; v_type text; v_review integer;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.current_wave < OLD.current_wave THEN
    RAISE EXCEPTION 'A campaign cannot return to an earlier wave';
  END IF;
  IF NEW.package_key IS NULL THEN
    IF NEW.current_wave > 1 THEN RAISE EXCEPTION 'Choose a package before starting another wave'; END IF;
    IF TG_OP = 'UPDATE' AND NEW.review_records_used > OLD.review_records_used THEN
      RAISE EXCEPTION 'This campaign has no borrower-review entitlement left';
    END IF;
    NEW.expires_on := NULL;
    NEW.review_records_allowed := NEW.review_records_used;
    RETURN NEW;
  END IF;
  SELECT office_type INTO v_type FROM public.invitation_firms WHERE id = NEW.firm_id;
  IF v_type IS NULL THEN RAISE EXCEPTION 'Set the office type before choosing a package'; END IF;
  SELECT * INTO p FROM public.invitation_packages WHERE key = NEW.package_key;
  IF NEW.current_wave > p.waves THEN
    RAISE EXCEPTION 'This package includes % invitation wave(s)', p.waves;
  END IF;
  NEW.expires_on := CASE WHEN NEW.launch_date IS NULL THEN NULL
                         ELSE (NEW.launch_date + make_interval(months => p.term_months))::date END;
  v_review := CASE WHEN v_type = 'lender' THEN p.lender_review_records ELSE 0 END;
  IF NEW.review_records_used > v_review AND (TG_OP = 'INSERT' OR NEW.review_records_used > OLD.review_records_used) THEN
    RAISE EXCEPTION 'This campaign has no borrower-review entitlement left';
  END IF;
  -- Records already reviewed stay on record if the package later changes.
  NEW.review_records_allowed := GREATEST(v_review, NEW.review_records_used);
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.tg_invitation_campaign_package() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER invitation_campaign_package BEFORE INSERT OR UPDATE ON public.invitation_campaigns
FOR EACH ROW EXECUTE FUNCTION public.tg_invitation_campaign_package();

-- A changed office type re-derives its campaigns' entitlements.
CREATE FUNCTION public.tg_invitation_firm_retype() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.office_type IS NULL AND EXISTS (
       SELECT 1 FROM public.invitation_campaigns WHERE firm_id = NEW.id AND package_key IS NOT NULL) THEN
    RAISE EXCEPTION 'This office has a package: its office type cannot be cleared';
  END IF;
  UPDATE public.invitation_campaigns SET package_key = package_key WHERE firm_id = NEW.id AND package_key IS NOT NULL;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.tg_invitation_firm_retype() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER invitation_firm_retype AFTER UPDATE OF office_type ON public.invitation_firms
FOR EACH ROW WHEN (NEW.office_type IS DISTINCT FROM OLD.office_type)
EXECUTE FUNCTION public.tg_invitation_firm_retype();

-- A household belongs to the wave that was open when it was reserved; its
-- invitation, retries and reminder stay with it.
CREATE FUNCTION public.tg_invitation_household_wave() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  SELECT current_wave INTO NEW.wave FROM public.invitation_campaigns WHERE id = NEW.campaign_id;
  NEW.wave := COALESCE(NEW.wave, 1);
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.tg_invitation_household_wave() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER invitation_household_wave BEFORE INSERT ON public.invitation_households
FOR EACH ROW EXECUTE FUNCTION public.tg_invitation_household_wave();

-- Activation: same definition as before (the homeowner's own completed
-- maintenance entry after a verified claim with a confirmed, uncorrected home).
-- New: the campaign row lock makes the allowance atomic, a household counts
-- once per campaign whatever the number of links or waves, and a full or ended
-- package records a status instead of an activation. This trigger never raises,
-- so the homeowner's maintenance entry is always kept.
CREATE OR REPLACE FUNCTION public.tg_invitation_claim_activation() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE i record; v_pkg text; v_exp date; v_allow integer; v_done timestamptz; v_used integer; v_block text;
BEGIN
  IF COALESCE(NEW.entered_by_role, 'homeowner') <> 'homeowner'
     OR (NEW.entered_by_user_id IS NOT NULL AND NEW.entered_by_user_id <> NEW.user_id)
     OR NEW.action NOT IN ('serviced','replaced')
     OR (NEW.serviced_on IS NOT NULL AND NEW.serviced_on > current_date) THEN
    RETURN NEW;
  END IF;
  FOR i IN
    SELECT ci.id, ci.campaign_id, ci.household_id FROM public.invitation_claim_invites ci
     WHERE ci.claimed_by = NEW.user_id AND ci.claimed_at IS NOT NULL
       AND ci.home_confirmed_at IS NOT NULL AND ci.home_corrected = false AND ci.activated_at IS NULL
     ORDER BY ci.campaign_id, ci.id
  LOOP
    SELECT c.package_key, c.expires_on, p.activation_allowance INTO v_pkg, v_exp, v_allow
      FROM public.invitation_campaigns c LEFT JOIN public.invitation_packages p ON p.key = c.package_key
     WHERE c.id = i.campaign_id FOR UPDATE OF c;
    SELECT activated_at INTO v_done FROM public.invitation_households WHERE id = i.household_id;
    v_block := NULL;
    IF v_done IS NULL AND v_pkg IS NOT NULL THEN
      IF v_exp IS NOT NULL AND current_date >= v_exp THEN
        v_block := 'term_ended';
      ELSE
        SELECT count(*) INTO v_used FROM public.invitation_households
         WHERE campaign_id = i.campaign_id AND activated_at IS NOT NULL;
        IF v_used >= v_allow THEN v_block := 'allowance_reached'; END IF;
      END IF;
    END IF;
    IF v_block IS NOT NULL THEN
      UPDATE public.invitation_households
         SET activation_blocked = v_block, activation_blocked_at = COALESCE(activation_blocked_at, now())
       WHERE id = i.household_id;
    ELSE
      v_done := COALESCE(v_done, now());
      UPDATE public.invitation_households
         SET activated_at = v_done, activation_blocked = NULL, activation_blocked_at = NULL
       WHERE id = i.household_id;
      UPDATE public.invitation_claim_invites SET activated_at = v_done WHERE id = i.id;
    END IF;
  END LOOP;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.tg_invitation_claim_activation() FROM PUBLIC, anon, authenticated;

-- Lender packages include two staff users through the existing seat rule; a
-- larger purchased entitlement always wins and nothing is ever reduced.
CREATE OR REPLACE FUNCTION public.lender_seat_limit(_org_id uuid)
RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT GREATEST(
    COALESCE(o.seat_limit, pt.seat_limit, 1),
    COALESCE((SELECT max(p.lender_staff_users)::int
                FROM public.invitation_firms f
                JOIN public.invitation_campaigns c ON c.firm_id = f.id
                JOIN public.invitation_packages p ON p.key = c.package_key
               WHERE f.lender_org_id = o.id AND f.office_type = 'lender'
                 AND c.expires_on IS NOT NULL AND current_date < c.expires_on), 0))
    FROM public.lender_orgs o LEFT JOIN public.plan_tiers pt ON pt.key = o.plan_key
   WHERE o.id = _org_id
$$;

-- Admin summary: same keys as before plus package, allowance, waves and term.
CREATE OR REPLACE FUNCTION public.invitation_campaign_summary(_campaign_id uuid, _firm_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE c public.invitation_campaigns%ROWTYPE; p public.invitation_packages%ROWTYPE; v_reserved integer; v_active integer;
BEGIN
  SELECT * INTO c FROM public.invitation_campaigns WHERE id = _campaign_id;
  IF NOT FOUND OR (_firm_id IS NOT NULL AND c.firm_id <> _firm_id) THEN RAISE EXCEPTION 'Campaign not found'; END IF;
  SELECT * INTO p FROM public.invitation_packages WHERE key = c.package_key;
  SELECT count(*), count(activated_at) INTO v_reserved, v_active FROM public.invitation_households WHERE campaign_id = _campaign_id;
  RETURN jsonb_build_object(
    'imported_rows', (SELECT count(*) FROM public.invitation_recipients WHERE campaign_id = _campaign_id),
    'by_status', COALESCE((SELECT jsonb_object_agg(status, n) FROM (SELECT status, count(*) n FROM public.invitation_recipients WHERE campaign_id = _campaign_id GROUP BY status) s), '{}'::jsonb),
    'by_source', COALESCE((SELECT jsonb_object_agg(source_type, n) FROM (SELECT source_type, count(*) n FROM public.invitation_recipients WHERE campaign_id = _campaign_id GROUP BY source_type) s), '{}'::jsonb),
    'reasons', COALESCE((SELECT jsonb_object_agg(reason, n) FROM (SELECT reason, count(*) n FROM public.invitation_recipients WHERE campaign_id = _campaign_id AND reason IS NOT NULL AND status NOT IN ('linked','duplicate') GROUP BY reason) s), '{}'::jsonb),
    'unique_households', v_reserved,
    'capacity', c.household_capacity,
    'remaining', GREATEST(c.household_capacity - v_reserved, 0),
    'invitations_accepted', (SELECT count(*) FROM public.invitation_sends WHERE campaign_id = _campaign_id AND kind = 'invitation' AND status = 'accepted'),
    'reminders_accepted', (SELECT count(*) FROM public.invitation_sends WHERE campaign_id = _campaign_id AND kind = 'reminder' AND status = 'accepted'),
    'claims', (SELECT count(*) FROM public.invitation_households WHERE campaign_id = _campaign_id AND claimed_at IS NOT NULL),
    'activations', v_active,
    'activation_allowance', p.activation_allowance,
    'activations_remaining', CASE WHEN p.key IS NULL THEN NULL ELSE GREATEST(p.activation_allowance - v_active, 0) END,
    'not_counted', COALESCE((SELECT jsonb_object_agg(activation_blocked, n) FROM (SELECT activation_blocked, count(*) n FROM public.invitation_households WHERE campaign_id = _campaign_id AND activated_at IS NULL AND activation_blocked IS NOT NULL GROUP BY 1) s), '{}'::jsonb),
    'waves', COALESCE(p.waves, 1),
    'current_wave', c.current_wave,
    'by_wave', COALESCE((SELECT jsonb_object_agg(wave::text, n) FROM (SELECT wave, count(*) n FROM public.invitation_households WHERE campaign_id = _campaign_id GROUP BY wave) s), '{}'::jsonb),
    'term_ended', (c.expires_on IS NOT NULL AND current_date >= c.expires_on)
  );
END $$;
REVOKE EXECUTE ON FUNCTION public.invitation_campaign_summary(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.invitation_campaign_summary(uuid, uuid) TO service_role;

-- What an office may see: its own campaigns' totals and nothing else. No
-- names, addresses, emails, lists or per-homeowner activity leave this
-- function. Title and closing-attorney offices are matched by their authorized
-- people; a lender office by membership of its linked lender organization.
CREATE FUNCTION public.invitation_office_totals(_user_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'campaign_id', c.id, 'campaign', c.name, 'office', f.name, 'office_type', f.office_type,
      'households_invited', (SELECT count(DISTINCT s.household_id) FROM public.invitation_sends s
                              WHERE s.campaign_id = c.id AND s.kind = 'invitation' AND s.status = 'accepted'),
      'households_activated', (SELECT count(*) FROM public.invitation_households h
                                WHERE h.campaign_id = c.id AND h.activated_at IS NOT NULL),
      'activation_allowance', p.activation_allowance,
      'term_ends', c.expires_on) ORDER BY c.created_at), '[]'::jsonb)
    FROM public.invitation_firms f
    JOIN public.invitation_campaigns c ON c.firm_id = f.id
    LEFT JOIN public.invitation_packages p ON p.key = c.package_key
   WHERE _user_id IS NOT NULL AND f.office_type IS NOT NULL AND (
     EXISTS (SELECT 1 FROM public.invitation_firm_members m WHERE m.firm_id = f.id AND m.user_id = _user_id)
     OR (f.office_type = 'lender' AND f.lender_org_id IS NOT NULL AND EXISTS (
           SELECT 1 FROM public.lender_members lm WHERE lm.lender_org_id = f.lender_org_id AND lm.user_id = _user_id)))
$$;
REVOKE EXECUTE ON FUNCTION public.invitation_office_totals(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.invitation_office_totals(uuid) TO service_role;
