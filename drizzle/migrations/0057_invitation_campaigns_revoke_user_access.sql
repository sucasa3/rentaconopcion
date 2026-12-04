-- Hosted default privileges granted these to anon/authenticated; RLS (no policies) already
-- blocked every row. Remove the table privileges too: internal server code only.
REVOKE ALL ON public.invitation_firms, public.invitation_campaigns, public.invitation_households,
  public.invitation_recipients, public.invitation_sends, public.invitation_claim_invites FROM anon, authenticated;