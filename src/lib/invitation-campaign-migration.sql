-- Invitation campaigns (Phase 1): purchasing firm, campaign instance, household
-- reservations and source relationships. Service-role only; no authenticated
-- access. Nothing here inserts into client books, so no enrichment is queued
-- and no professional allowance is consumed.

CREATE TABLE public.invitation_firms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.invitation_campaigns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id uuid NOT NULL REFERENCES public.invitation_firms(id),
  name text NOT NULL,
  household_capacity integer NOT NULL CHECK (household_capacity >= 0),
  state text NOT NULL DEFAULT 'draft' CHECK (state IN ('draft','approved','paused')),
  sender_name text,
  reply_to_email text,
  language text NOT NULL DEFAULT 'recipient' CHECK (language IN ('en','es','recipient')),
  copy_version text,
  approved_at timestamptz,
  approved_by uuid,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX invitation_campaigns_firm_idx ON public.invitation_campaigns(firm_id);

CREATE TABLE public.invitation_households (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL REFERENCES public.invitation_campaigns(id) ON DELETE CASCADE,
  address_key text NOT NULL,
  email_key text NOT NULL,
  claimed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (campaign_id, address_key, email_key)
);
CREATE INDEX invitation_households_email_idx ON public.invitation_households(campaign_id, email_key);

CREATE TABLE public.invitation_recipients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL REFERENCES public.invitation_campaigns(id) ON DELETE CASCADE,
  household_id uuid REFERENCES public.invitation_households(id) ON DELETE SET NULL,
  matched_household_id uuid REFERENCES public.invitation_households(id) ON DELETE SET NULL,
  source_type text NOT NULL CHECK (source_type IN ('firm','agent')),
  source_org_id uuid,
  source_client_id uuid,
  import_key text NOT NULL,
  recipient_name text,
  email text,
  address_line1 text,
  city text,
  state text,
  zip text,
  language text NOT NULL DEFAULT 'en' CHECK (language IN ('en','es')),
  address_key text,
  email_key text,
  status text NOT NULL CHECK (status IN ('eligible','linked','duplicate','review','suppressed','invalid','waiting_capacity')),
  reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((source_type = 'agent') = (source_org_id IS NOT NULL))
);
CREATE UNIQUE INDEX invitation_recipients_import_key
  ON public.invitation_recipients (campaign_id, source_type, COALESCE(source_org_id, '00000000-0000-0000-0000-000000000000'::uuid), import_key);
CREATE INDEX invitation_recipients_household_idx ON public.invitation_recipients(household_id);
CREATE INDEX invitation_recipients_matched_idx ON public.invitation_recipients(matched_household_id);
CREATE INDEX invitation_recipients_client_idx ON public.invitation_recipients(source_client_id);

-- Delivery ledger. Nothing writes here in Phase 1; the guards exist so a later
-- sender cannot exceed one invitation and one reminder per household.
CREATE TABLE public.invitation_sends (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL REFERENCES public.invitation_campaigns(id) ON DELETE CASCADE,
  household_id uuid NOT NULL REFERENCES public.invitation_households(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('invitation','reminder')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','failed')),
  provider_accepted_at timestamptz,
  error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((status = 'accepted') = (provider_accepted_at IS NOT NULL))
);
CREATE UNIQUE INDEX invitation_sends_one_per_kind
  ON public.invitation_sends (household_id, kind) WHERE status IN ('pending','accepted');
CREATE INDEX invitation_sends_campaign_idx ON public.invitation_sends(campaign_id);

GRANT ALL ON public.invitation_firms, public.invitation_campaigns, public.invitation_households,
  public.invitation_recipients, public.invitation_sends TO service_role;
ALTER TABLE public.invitation_firms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invitation_campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invitation_households ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invitation_recipients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invitation_sends ENABLE ROW LEVEL SECURITY;

-- Approved sending details: any change returns the campaign to draft.
CREATE FUNCTION public.tg_invitation_campaign_approval() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.updated_at := now();
  IF (NEW.sender_name, NEW.reply_to_email, NEW.language, NEW.copy_version)
     IS DISTINCT FROM (OLD.sender_name, OLD.reply_to_email, OLD.language, OLD.copy_version) THEN
    NEW.state := 'draft'; NEW.approved_at := NULL; NEW.approved_by := NULL;
    RETURN NEW;
  END IF;
  IF NEW.state = 'approved' AND OLD.state = 'draft' THEN
    IF NEW.sender_name IS NULL OR NEW.reply_to_email IS NULL OR NEW.copy_version IS NULL OR NEW.approved_by IS NULL THEN
      RAISE EXCEPTION 'Sender, reply address, copy version and approver are required before approval';
    END IF;
    NEW.approved_at := now();
  ELSIF NEW.state = 'approved' AND OLD.approved_at IS NULL THEN
    RAISE EXCEPTION 'This campaign has not been approved';
  ELSIF NEW.state = 'draft' THEN
    NEW.approved_at := NULL; NEW.approved_by := NULL;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER invitation_campaign_approval BEFORE UPDATE ON public.invitation_campaigns
FOR EACH ROW EXECUTE FUNCTION public.tg_invitation_campaign_approval();

CREATE FUNCTION public.tg_invitation_campaign_insert() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.state := 'draft'; NEW.approved_at := NULL; NEW.approved_by := NULL;
  RETURN NEW;
END $$;
CREATE TRIGGER invitation_campaign_insert BEFORE INSERT ON public.invitation_campaigns
FOR EACH ROW EXECUTE FUNCTION public.tg_invitation_campaign_insert();

-- One invitation, then at most one reminder five days after the provider
-- accepted the invitation; never after a claim or outside an approved campaign.
CREATE FUNCTION public.tg_guard_invitation_send() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE v_state text; v_claimed timestamptz; v_campaign uuid;
BEGIN
  SELECT h.claimed_at, h.campaign_id, c.state INTO v_claimed, v_campaign, v_state
    FROM public.invitation_households h JOIN public.invitation_campaigns c ON c.id = h.campaign_id
   WHERE h.id = NEW.household_id;
  IF v_campaign IS DISTINCT FROM NEW.campaign_id THEN RAISE EXCEPTION 'Household is not part of this campaign'; END IF;
  IF v_state <> 'approved' THEN RAISE EXCEPTION 'Campaign is not approved'; END IF;
  IF v_claimed IS NOT NULL THEN RAISE EXCEPTION 'Household already claimed'; END IF;
  IF NEW.kind = 'reminder' AND NOT EXISTS (
       SELECT 1 FROM public.invitation_sends s
        WHERE s.household_id = NEW.household_id AND s.kind = 'invitation' AND s.status = 'accepted'
          AND s.provider_accepted_at <= now() - interval '5 days') THEN
    RAISE EXCEPTION 'Reminder requires an invitation accepted at least five days earlier';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER guard_invitation_send BEFORE INSERT ON public.invitation_sends
FOR EACH ROW EXECUTE FUNCTION public.tg_guard_invitation_send();

-- Campaign claim links: same persisted lifecycle as homeowner_claim_invites
-- (nonce, expiry, revocation, intended email, claim, home confirmation,
-- activation) for a campaign household. client_id is set only when the
-- household came from an agent's existing client; firm-direct links have none.
-- The existing homeowner_claim_invites table is left unchanged.
CREATE TABLE public.invitation_claim_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL REFERENCES public.invitation_campaigns(id) ON DELETE CASCADE,
  household_id uuid NOT NULL REFERENCES public.invitation_households(id) ON DELETE CASCADE,
  client_id uuid,
  org_id uuid NOT NULL,
  created_by uuid NOT NULL,
  email text NOT NULL,
  nonce text NOT NULL,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  claimed_at timestamptz,
  claimed_by uuid,
  home_confirmed_at timestamptz,
  home_corrected boolean NOT NULL DEFAULT false,
  corrected_address text,
  connection_outcome text CHECK (connection_outcome IN ('accepted','declined','conflict')),
  activated_at timestamptz
);
CREATE INDEX invitation_claim_invites_household_idx ON public.invitation_claim_invites(household_id, created_at DESC);
CREATE INDEX invitation_claim_invites_campaign_idx ON public.invitation_claim_invites(campaign_id);
CREATE INDEX invitation_claim_invites_claimed_by_idx ON public.invitation_claim_invites(claimed_by);
GRANT ALL ON public.invitation_claim_invites TO service_role;
ALTER TABLE public.invitation_claim_invites ENABLE ROW LEVEL SECURITY;

-- A claim through either route stops this campaign's reminders for the household:
-- the campaign link itself, or the professional's own link for the same client.
CREATE FUNCTION public.tg_invitation_household_claimed() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_TABLE_NAME = 'invitation_claim_invites' THEN
    UPDATE public.invitation_households h SET claimed_at = NEW.claimed_at
     WHERE h.id = NEW.household_id AND h.claimed_at IS NULL;
  ELSE
    UPDATE public.invitation_households h SET claimed_at = NEW.claimed_at
     WHERE h.claimed_at IS NULL AND EXISTS (
       SELECT 1 FROM public.invitation_recipients r
        WHERE r.household_id = h.id AND r.source_client_id = NEW.client_id);
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.tg_invitation_household_claimed() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER invitation_household_claimed AFTER UPDATE OF claimed_at ON public.invitation_claim_invites
FOR EACH ROW WHEN (NEW.claimed_at IS NOT NULL AND OLD.claimed_at IS NULL)
EXECUTE FUNCTION public.tg_invitation_household_claimed();
CREATE TRIGGER invitation_household_claimed AFTER UPDATE OF claimed_at ON public.homeowner_claim_invites
FOR EACH ROW WHEN (NEW.claimed_at IS NOT NULL AND OLD.claimed_at IS NULL)
EXECUTE FUNCTION public.tg_invitation_household_claimed();

-- Activation, same rule as existing claims: the homeowner's own completed
-- maintenance entry after a verified claim with a confirmed, uncorrected home.
CREATE FUNCTION public.tg_invitation_claim_activation() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF COALESCE(NEW.entered_by_role, 'homeowner') <> 'homeowner'
     OR (NEW.entered_by_user_id IS NOT NULL AND NEW.entered_by_user_id <> NEW.user_id)
     OR NEW.action NOT IN ('serviced','replaced')
     OR (NEW.serviced_on IS NOT NULL AND NEW.serviced_on > current_date) THEN
    RETURN NEW;
  END IF;
  UPDATE public.invitation_claim_invites
     SET activated_at = now()
   WHERE claimed_by = NEW.user_id AND claimed_at IS NOT NULL
     AND home_confirmed_at IS NOT NULL AND home_corrected = false AND activated_at IS NULL;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.tg_invitation_claim_activation() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER invitation_claim_activation AFTER INSERT ON public.home_component_service_log
FOR EACH ROW EXECUTE FUNCTION public.tg_invitation_claim_activation();

-- Atomic, idempotent intake. One campaign-row lock serializes every import, so
-- repeats and concurrent calls cannot duplicate a household or pass capacity.
-- A household is the same only when BOTH the property key and the email match;
-- one without the other is held for review and reserves nothing.
CREATE FUNCTION public.reserve_invitation_households(_campaign_id uuid, _source_type text, _source_org_id uuid, _rows jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_cap integer; v_used integer; r jsonb; v_key text; v_addr text; v_email text;
  v_h uuid; v_match uuid; v_client uuid; v_status text; v_reason text;
  v_none constant uuid := '00000000-0000-0000-0000-000000000000';
  v_counts jsonb := '{}'::jsonb;
BEGIN
  IF _source_type NOT IN ('firm','agent') OR (_source_type = 'agent') <> (_source_org_id IS NOT NULL) THEN
    RAISE EXCEPTION 'Invalid source';
  END IF;
  SELECT household_capacity INTO v_cap FROM public.invitation_campaigns WHERE id = _campaign_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Campaign not found'; END IF;
  IF _source_type = 'agent' AND NOT EXISTS (SELECT 1 FROM public.lender_orgs WHERE id = _source_org_id AND org_type = 'agent') THEN
    RAISE EXCEPTION 'Agent workspace not found';
  END IF;

  FOR r IN SELECT value FROM jsonb_array_elements(COALESCE(_rows, '[]'::jsonb)) LOOP
    v_key := NULLIF(btrim(r->>'import_key'), '');
    IF v_key IS NULL THEN RAISE EXCEPTION 'Every row needs an import key'; END IF;
    IF EXISTS (SELECT 1 FROM public.invitation_recipients x
                WHERE x.campaign_id = _campaign_id AND x.source_type = _source_type
                  AND COALESCE(x.source_org_id, v_none) = COALESCE(_source_org_id, v_none) AND x.import_key = v_key) THEN
      v_counts := jsonb_set(v_counts, '{repeat}', to_jsonb(COALESCE((v_counts->>'repeat')::int, 0) + 1));
      CONTINUE;
    END IF;

    v_status := NULL; v_reason := NULL; v_h := NULL; v_match := NULL; v_client := NULL;
    v_addr := NULLIF(btrim(r->>'address_key'), '');
    v_email := NULLIF(lower(btrim(r->>'email')), '');

    IF _source_type = 'agent' THEN
      v_client := NULLIF(r->>'client_id', '')::uuid;
      IF v_client IS NULL OR NOT EXISTS (
           SELECT 1 FROM public.lender_portfolio_clients c JOIN public.lender_portfolios p ON p.id = c.portfolio_id
            WHERE c.id = v_client AND p.lender_org_id = _source_org_id AND c.archived_at IS NULL) THEN
        v_status := 'invalid'; v_reason := 'not_in_agent_book'; v_client := NULL;
      END IF;
    END IF;

    IF v_status IS NULL THEN
      IF v_email IS NULL OR v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' THEN
        v_status := 'invalid'; v_reason := 'missing_email';
      ELSIF v_addr IS NULL THEN
        v_status := 'invalid'; v_reason := 'missing_address';
      ELSIF COALESCE((r->>'suppressed')::boolean, false) THEN
        v_status := 'suppressed'; v_reason := 'opted_out';
      ELSE
        SELECT id INTO v_h FROM public.invitation_households
         WHERE campaign_id = _campaign_id AND address_key = v_addr AND email_key = v_email;
        IF FOUND THEN
          v_status := CASE WHEN EXISTS (
              SELECT 1 FROM public.invitation_recipients x
               WHERE x.household_id = v_h AND x.source_type = _source_type
                 AND COALESCE(x.source_org_id, v_none) = COALESCE(_source_org_id, v_none))
            THEN 'duplicate' ELSE 'linked' END;
          v_reason := CASE v_status WHEN 'duplicate' THEN 'same_household_same_source' ELSE 'same_household_other_source' END;
        ELSE
          SELECT id, CASE WHEN address_key = v_addr THEN 'same_address_different_email' ELSE 'same_email_different_address' END
            INTO v_match, v_reason
            FROM public.invitation_households
           WHERE campaign_id = _campaign_id AND (address_key = v_addr OR email_key = v_email)
           ORDER BY created_at LIMIT 1;
          IF FOUND THEN
            v_status := 'review';
          ELSE
            SELECT count(*) INTO v_used FROM public.invitation_households WHERE campaign_id = _campaign_id;
            IF v_used < v_cap THEN
              INSERT INTO public.invitation_households (campaign_id, address_key, email_key)
              VALUES (_campaign_id, v_addr, v_email) RETURNING id INTO v_h;
              v_status := 'eligible'; v_reason := NULL;
            ELSE
              v_status := 'waiting_capacity'; v_reason := 'campaign_full';
            END IF;
          END IF;
        END IF;
      END IF;
    END IF;

    INSERT INTO public.invitation_recipients
      (campaign_id, household_id, matched_household_id, source_type, source_org_id, source_client_id, import_key,
       recipient_name, email, address_line1, city, state, zip, language, address_key, email_key, status, reason)
    VALUES
      (_campaign_id, v_h, v_match, _source_type, _source_org_id, v_client, v_key,
       NULLIF(btrim(r->>'name'), ''), v_email, NULLIF(btrim(r->>'address_line1'), ''), NULLIF(btrim(r->>'city'), ''),
       NULLIF(btrim(r->>'state'), ''), NULLIF(btrim(r->>'zip'), ''),
       CASE WHEN r->>'language' = 'es' THEN 'es' ELSE 'en' END, v_addr, v_email, v_status, v_reason);
    v_counts := jsonb_set(v_counts, ARRAY[v_status], to_jsonb(COALESCE((v_counts->>v_status)::int, 0) + 1));
  END LOOP;

  SELECT count(*) INTO v_used FROM public.invitation_households WHERE campaign_id = _campaign_id;
  RETURN jsonb_build_object('outcomes', v_counts, 'reserved', v_used, 'capacity', v_cap, 'remaining', GREATEST(v_cap - v_used, 0));
END $$;
REVOKE EXECUTE ON FUNCTION public.reserve_invitation_households(uuid, text, uuid, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_invitation_households(uuid, text, uuid, jsonb) TO service_role;

-- Aggregate participation only: no names, addresses, books or per-homeowner activity.
-- When _firm_id is given, the campaign must belong to that firm.
CREATE FUNCTION public.invitation_campaign_summary(_campaign_id uuid, _firm_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_cap integer; v_firm uuid; v_reserved integer;
BEGIN
  SELECT household_capacity, firm_id INTO v_cap, v_firm FROM public.invitation_campaigns WHERE id = _campaign_id;
  IF NOT FOUND OR (_firm_id IS NOT NULL AND v_firm <> _firm_id) THEN RAISE EXCEPTION 'Campaign not found'; END IF;
  SELECT count(*) INTO v_reserved FROM public.invitation_households WHERE campaign_id = _campaign_id;
  RETURN jsonb_build_object(
    'imported_rows', (SELECT count(*) FROM public.invitation_recipients WHERE campaign_id = _campaign_id),
    'by_status', COALESCE((SELECT jsonb_object_agg(status, n) FROM (SELECT status, count(*) n FROM public.invitation_recipients WHERE campaign_id = _campaign_id GROUP BY status) s), '{}'::jsonb),
    'by_source', COALESCE((SELECT jsonb_object_agg(source_type, n) FROM (SELECT source_type, count(*) n FROM public.invitation_recipients WHERE campaign_id = _campaign_id GROUP BY source_type) s), '{}'::jsonb),
    'reasons', COALESCE((SELECT jsonb_object_agg(reason, n) FROM (SELECT reason, count(*) n FROM public.invitation_recipients WHERE campaign_id = _campaign_id AND reason IS NOT NULL AND status NOT IN ('linked','duplicate') GROUP BY reason) s), '{}'::jsonb),
    'unique_households', v_reserved,
    'capacity', v_cap,
    'remaining', GREATEST(v_cap - v_reserved, 0),
    'invitations_accepted', (SELECT count(*) FROM public.invitation_sends WHERE campaign_id = _campaign_id AND kind = 'invitation' AND status = 'accepted'),
    'reminders_accepted', (SELECT count(*) FROM public.invitation_sends WHERE campaign_id = _campaign_id AND kind = 'reminder' AND status = 'accepted'),
    'claims', (SELECT count(*) FROM public.invitation_households WHERE campaign_id = _campaign_id AND claimed_at IS NOT NULL),
    'activations', (SELECT count(DISTINCT household_id) FROM public.invitation_claim_invites WHERE campaign_id = _campaign_id AND activated_at IS NOT NULL)
  );
END $$;
REVOKE EXECUTE ON FUNCTION public.invitation_campaign_summary(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.invitation_campaign_summary(uuid, uuid) TO service_role;

-- Applied as 0057: hosted default privileges granted these to anon/authenticated; RLS (no
-- policies) already blocked every row. Remove the table privileges too: internal server code only.
REVOKE ALL ON public.invitation_firms, public.invitation_campaigns, public.invitation_households,
  public.invitation_recipients, public.invitation_sends, public.invitation_claim_invites FROM anon, authenticated;
