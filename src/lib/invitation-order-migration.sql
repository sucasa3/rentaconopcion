-- Christmas package purchases (add-only). A purchase is recorded when checkout
-- starts and granted only by finalize_invitation_package_order, which the
-- verified payment webhook calls. Service-role only, like 0056-0058.
-- New purchases: the 12-month term starts on the payment date (term_starts_on);
-- launch_date stays the separate invitation scheduling field. Campaigns without
-- term_starts_on keep the earlier launch-date rule until Admin decides.

ALTER TABLE public.invitation_packages
  ADD COLUMN stripe_price_id text,
  ADD COLUMN stripe_test_price_id text;

ALTER TABLE public.invitation_campaigns ADD COLUMN term_starts_on date;
COMMENT ON COLUMN public.invitation_campaigns.term_starts_on IS
  'Payment date (Eastern) of the purchase that created this campaign. When set, the package term runs from here; launch_date is scheduling only.';

CREATE TABLE public.invitation_package_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  package_key text NOT NULL REFERENCES public.invitation_packages(key),
  office_type text NOT NULL CHECK (office_type IN ('lender','title','attorney')),
  buyer_name text NOT NULL,
  buyer_email text NOT NULL,
  office_name text NOT NULL,
  language text NOT NULL DEFAULT 'en' CHECK (language IN ('en','es')),
  livemode boolean NOT NULL,
  price_cents integer NOT NULL CHECK (price_cents >= 0),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','paid','failed','expired')),
  stripe_session_id text UNIQUE,
  stripe_payment_intent_id text,
  amount_paid_cents integer,
  currency text,
  paid_at timestamptz,
  term_starts_on date,
  term_ends_on date,
  firm_id uuid REFERENCES public.invitation_firms(id),
  campaign_id uuid REFERENCES public.invitation_campaigns(id) ON DELETE SET NULL,
  onboarding_email_status text NOT NULL DEFAULT 'pending'
    CHECK (onboarding_email_status IN ('pending','sending','sent','failed','suppressed')),
  onboarding_email_attempted_at timestamptz,
  onboarding_email_sent_at timestamptz,
  onboarding_email_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((status = 'paid') = (paid_at IS NOT NULL))
);
CREATE INDEX invitation_package_orders_firm_idx ON public.invitation_package_orders(firm_id);
CREATE INDEX invitation_package_orders_campaign_idx ON public.invitation_package_orders(campaign_id);
CREATE INDEX invitation_package_orders_status_idx ON public.invitation_package_orders(status, created_at DESC);
GRANT ALL ON public.invitation_package_orders TO service_role;
ALTER TABLE public.invitation_package_orders ENABLE ROW LEVEL SECURITY;

-- Same rule as before, except the term runs from the purchase date when the
-- campaign has one. Campaigns without it keep the launch-date term.
CREATE OR REPLACE FUNCTION public.tg_invitation_campaign_package() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE p public.invitation_packages%ROWTYPE; v_type text; v_review integer; v_from date;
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
  v_from := COALESCE(NEW.term_starts_on, NEW.launch_date);
  NEW.expires_on := CASE WHEN v_from IS NULL THEN NULL
                         ELSE (v_from + make_interval(months => p.term_months))::date END;
  v_review := CASE WHEN v_type = 'lender' THEN p.lender_review_records ELSE 0 END;
  IF NEW.review_records_used > v_review AND (TG_OP = 'INSERT' OR NEW.review_records_used > OLD.review_records_used) THEN
    RAISE EXCEPTION 'This campaign has no borrower-review entitlement left';
  END IF;
  NEW.review_records_allowed := GREATEST(v_review, NEW.review_records_used);
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.tg_invitation_campaign_package() FROM PUBLIC, anon, authenticated;

-- Grants a paid purchase exactly once: the order row lock makes webhook
-- retries and concurrent deliveries return the same office and campaign.
CREATE FUNCTION public.finalize_invitation_package_order(
  _session_id text, _payment_intent text, _amount_cents integer, _currency text, _paid_at timestamptz)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE o public.invitation_package_orders%ROWTYPE; p public.invitation_packages%ROWTYPE;
        v_start date; v_end date; v_firm uuid; v_campaign uuid;
BEGIN
  SELECT * INTO o FROM public.invitation_package_orders WHERE stripe_session_id = _session_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Purchase not found'; END IF;
  IF o.status = 'paid' THEN RETURN o.id; END IF;
  SELECT * INTO p FROM public.invitation_packages WHERE key = o.package_key;
  v_start := (COALESCE(_paid_at, now()) AT TIME ZONE 'America/New_York')::date;
  INSERT INTO public.invitation_firms (name, office_type) VALUES (o.office_name, o.office_type) RETURNING id INTO v_firm;
  -- The intake limit starts at the package size; listing homeowners never uses the activation allowance.
  INSERT INTO public.invitation_campaigns (firm_id, name, household_capacity, package_key, term_starts_on)
  VALUES (v_firm, CASE WHEN o.livemode THEN '' ELSE '[TEST] ' END || 'Homeowner planning — ' || o.office_name,
          p.activation_allowance, o.package_key, v_start)
  RETURNING id, expires_on INTO v_campaign, v_end;
  UPDATE public.invitation_package_orders
     SET status = 'paid', paid_at = COALESCE(_paid_at, now()), stripe_payment_intent_id = _payment_intent,
         amount_paid_cents = COALESCE(_amount_cents, o.price_cents), currency = COALESCE(_currency, 'usd'),
         term_starts_on = v_start, term_ends_on = v_end, firm_id = v_firm, campaign_id = v_campaign, updated_at = now()
   WHERE id = o.id;
  RETURN o.id;
END $$;
REVOKE EXECUTE ON FUNCTION public.finalize_invitation_package_order(text, text, integer, text, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finalize_invitation_package_order(text, text, integer, text, timestamptz) TO service_role;

-- Admin: attach a paid purchase to an office that already exists. One
-- transaction; only before any homeowner list has been imported.
CREATE FUNCTION public.assign_invitation_package_order_office(_order_id uuid, _firm_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE o public.invitation_package_orders%ROWTYPE;
BEGIN
  SELECT * INTO o FROM public.invitation_package_orders WHERE id = _order_id FOR UPDATE;
  IF NOT FOUND OR o.status <> 'paid' OR o.campaign_id IS NULL THEN RAISE EXCEPTION 'Paid purchase not found'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.invitation_firms WHERE id = _firm_id AND office_type IS NOT NULL) THEN
    RAISE EXCEPTION 'Set the office type on that office first';
  END IF;
  IF EXISTS (SELECT 1 FROM public.invitation_recipients WHERE campaign_id = o.campaign_id) THEN
    RAISE EXCEPTION 'This purchase already has a homeowner list';
  END IF;
  UPDATE public.invitation_campaigns SET firm_id = _firm_id WHERE id = o.campaign_id;
  UPDATE public.invitation_package_orders SET firm_id = _firm_id, updated_at = now() WHERE id = _order_id;
END $$;
REVOKE EXECUTE ON FUNCTION public.assign_invitation_package_order_office(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.assign_invitation_package_order_office(uuid, uuid) TO service_role;
