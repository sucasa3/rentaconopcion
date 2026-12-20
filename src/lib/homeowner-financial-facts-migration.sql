-- Applied Dec 20, 2026 as drizzle/migrations/0062_homeowner_financial_facts.sql (owner approved).
-- Reference copy only: change the table with a new migration, never by editing this file.
-- One private row per homeowner, property and field. Additive: creates one new
-- empty table and changes no existing table, row, policy or function.
--
-- * Scoped to the signed-in homeowner AND the property (property_key), so a
--   homeowner with several homes keeps separate figures.
-- * A row exists only for a field the homeowner answered: 0 is a real zero and
--   "no row" is unknown. Removing an answer deletes its row.
-- * source and confirmed_at are kept per field. Provider records are untouched.
-- * No policy grants lenders, agents or any other account access.

CREATE TABLE public.homeowner_financial_facts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  property_key text NOT NULL CHECK (length(property_key) BETWEEN 3 AND 300),
  field text NOT NULL CHECK (field IN (
    'home_value', 'paid_off', 'property_debt', 'mortgage_rate', 'monthly_payment',
    'payment_includes_escrow', 'annual_taxes', 'annual_insurance', 'monthly_hoa'
  )),
  value_numeric numeric,
  value_bool boolean,
  source text NOT NULL DEFAULT 'homeowner' CHECK (source = 'homeowner'),
  confirmed_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT homeowner_financial_facts_one_value CHECK ((value_numeric IS NULL) <> (value_bool IS NULL)),
  CONSTRAINT homeowner_financial_facts_unique UNIQUE (user_id, property_key, field)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.homeowner_financial_facts TO authenticated;
GRANT ALL ON public.homeowner_financial_facts TO service_role;

ALTER TABLE public.homeowner_financial_facts ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Homeowners manage their own financial facts"
  ON public.homeowner_financial_facts
  FOR ALL TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);
