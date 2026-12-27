-- Additive RPC: requires existing 0062 table. No existing homeowner rows changed.
-- New callers replace conflicting answers in one transaction, under the owner's
-- profile row lock (also serializes concurrent address changes).
CREATE OR REPLACE FUNCTION public.save_homeowner_financial_fact(
  _field text, _numeric numeric DEFAULT NULL, _boolean boolean DEFAULT NULL, _remove boolean DEFAULT false
) RETURNS void
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public, pg_temp AS $$
DECLARE
  owner_id uuid := auth.uid();
  home public.profiles%ROWTYPE;
  home_key text;
  ceiling numeric;
  floor_value numeric := 0;
BEGIN
  IF owner_id IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
  IF _field IS NULL OR _field NOT IN ('home_value','paid_off','property_debt','mortgage_rate','monthly_payment','payment_includes_escrow','annual_taxes','annual_insurance','monthly_hoa') THEN
    RAISE EXCEPTION 'Invalid financial field' USING ERRCODE='22023';
  END IF;
  SELECT * INTO home FROM public.profiles WHERE id=owner_id FOR UPDATE;
  IF NOT FOUND OR nullif(btrim(home.address),'') IS NULL THEN RAISE EXCEPTION 'Home address required' USING ERRCODE='22023'; END IF;
  home_key := btrim(regexp_replace(regexp_replace(lower(concat_ws(', ',nullif(home.address,''),nullif(home.city,''),nullif(home.state,''),nullif(home.zip,''))), '[.,#]', ' ', 'g'), '\s+', ' ', 'g'));
  IF length(home_key) NOT BETWEEN 3 AND 300 THEN RAISE EXCEPTION 'Invalid property key' USING ERRCODE='22023'; END IF;
  IF _remove IS TRUE THEN
    DELETE FROM public.homeowner_financial_facts WHERE user_id=owner_id AND property_key=home_key AND field=_field;
    RETURN;
  END IF;
  IF _field IN ('paid_off','payment_includes_escrow') THEN
    IF _boolean IS NULL OR _numeric IS NOT NULL THEN RAISE EXCEPTION 'Boolean answer required' USING ERRCODE='22023'; END IF;
  ELSE
    ceiling := CASE _field WHEN 'home_value' THEN 50000000 WHEN 'property_debt' THEN 50000000 WHEN 'mortgage_rate' THEN 25 WHEN 'monthly_payment' THEN 100000 WHEN 'annual_taxes' THEN 1000000 WHEN 'annual_insurance' THEN 1000000 WHEN 'monthly_hoa' THEN 50000 END;
    IF _field='home_value' THEN floor_value:=10000; END IF;
    IF _numeric IS NULL OR _boolean IS NOT NULL OR _numeric < floor_value OR _numeric > ceiling THEN RAISE EXCEPTION 'Invalid financial amount' USING ERRCODE='22023'; END IF;
  END IF;
  INSERT INTO public.homeowner_financial_facts(user_id,property_key,field,value_numeric,value_bool,source,confirmed_at,updated_at)
    VALUES(owner_id,home_key,_field,_numeric,_boolean,'homeowner',clock_timestamp(),clock_timestamp())
    ON CONFLICT(user_id,property_key,field) DO UPDATE SET value_numeric=excluded.value_numeric,value_bool=excluded.value_bool,confirmed_at=excluded.confirmed_at,updated_at=excluded.updated_at;
  IF _field='paid_off' AND _boolean IS TRUE THEN
    DELETE FROM public.homeowner_financial_facts WHERE user_id=owner_id AND property_key=home_key AND field IN ('property_debt','mortgage_rate','monthly_payment','payment_includes_escrow');
  ELSIF _field='property_debt' THEN
    DELETE FROM public.homeowner_financial_facts WHERE user_id=owner_id AND property_key=home_key AND field='paid_off';
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.save_homeowner_financial_fact(text,numeric,boolean,boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_homeowner_financial_fact(text,numeric,boolean,boolean) TO authenticated;
