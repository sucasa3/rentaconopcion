CREATE TABLE public.homeowner_gift_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  portfolio_id uuid NOT NULL REFERENCES public.lender_portfolios(id) ON DELETE CASCADE,
  org_id uuid NOT NULL,
  created_by uuid NOT NULL,
  recipient_name text NOT NULL,
  email text,
  phone text,
  nonce text NOT NULL,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  claimed_at timestamptz,
  claimed_by uuid,
  connection_outcome text CHECK (connection_outcome IN ('accepted','declined','conflict')),
  client_id uuid REFERENCES public.lender_portfolio_clients(id) ON DELETE SET NULL,
  CONSTRAINT homeowner_gift_invites_contact CHECK (email IS NOT NULL OR phone IS NOT NULL)
);
CREATE INDEX homeowner_gift_invites_creator_idx ON public.homeowner_gift_invites(created_by, created_at DESC);
CREATE INDEX homeowner_gift_invites_portfolio_idx ON public.homeowner_gift_invites(portfolio_id);
CREATE INDEX homeowner_gift_invites_claimed_by_idx ON public.homeowner_gift_invites(claimed_by);
CREATE INDEX homeowner_gift_invites_client_idx ON public.homeowner_gift_invites(client_id);
GRANT ALL ON public.homeowner_gift_invites TO service_role;
ALTER TABLE public.homeowner_gift_invites ENABLE ROW LEVEL SECURITY;