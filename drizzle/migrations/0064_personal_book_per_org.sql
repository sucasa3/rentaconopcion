CREATE UNIQUE INDEX IF NOT EXISTS uniq_lender_portfolio_per_officer_org
  ON public.lender_portfolios (lender_org_id, assigned_user_id)
  WHERE assigned_user_id IS NOT NULL;

DROP INDEX IF EXISTS public.uniq_lender_portfolio_per_officer;

CREATE OR REPLACE FUNCTION public.tg_provision_member_book()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _name text;
BEGIN
  -- One personal book per member per workspace: a book in another workspace does not count.
  IF EXISTS (SELECT 1 FROM lender_portfolios WHERE lender_org_id = NEW.lender_org_id AND assigned_user_id = NEW.user_id) THEN RETURN NEW; END IF;
  -- Owners of a workspace that already has a shared (unassigned) book keep using it.
  IF NEW.role = 'owner' AND EXISTS (SELECT 1 FROM lender_portfolios WHERE lender_org_id = NEW.lender_org_id AND assigned_user_id IS NULL) THEN RETURN NEW; END IF;
  SELECT COALESCE(NULLIF(full_name,''), NULLIF(email,''), 'My') INTO _name FROM profiles WHERE id = NEW.user_id;
  INSERT INTO lender_portfolios (lender_org_id, name, assigned_user_id)
  VALUES (NEW.lender_org_id, COALESCE(_name,'My') || ' — clients', NEW.user_id)
  ON CONFLICT DO NOTHING;
  RETURN NEW;
END $function$;