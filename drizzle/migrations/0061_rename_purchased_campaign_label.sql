-- Same body as migration 0059; only the campaign name label changes (no longer seasonal).
CREATE OR REPLACE FUNCTION public.finalize_invitation_package_order(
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