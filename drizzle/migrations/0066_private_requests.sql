-- Review migration. Apply through Lovable's migration workflow.
-- Remove the previous workspace-wide activity and selling-timeline reader.
REVOKE EXECUTE ON FUNCTION public.portfolio_engagement(uuid) FROM PUBLIC, anon, authenticated;

-- A request is separate from gift activation, contact permissions and financial data.
CREATE TABLE public.homeowner_topic_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  homeowner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  recipient_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  org_id uuid NOT NULL REFERENCES public.lender_orgs(id) ON DELETE CASCADE,
  source_kind text NOT NULL CHECK (source_kind IN ('gift','client')),
  source_id uuid NOT NULL,
  topic text NOT NULL CHECK (topic IN ('selling','buying','value','refinance','equity','contractor')),
  disclosure_version text NOT NULL DEFAULT 'topic-v1',
  created_at timestamptz NOT NULL DEFAULT now(),
  withdrawn_at timestamptz,
  CHECK (homeowner_id <> recipient_id)
);
ALTER TABLE public.homeowner_topic_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.homeowner_topic_requests FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.homeowner_topic_requests TO service_role;
CREATE UNIQUE INDEX one_open_topic_per_relationship ON public.homeowner_topic_requests
  (homeowner_id, recipient_id, org_id, source_kind, source_id, topic) WHERE withdrawn_at IS NULL;
CREATE INDEX topic_request_inbox ON public.homeowner_topic_requests
  (recipient_id, org_id, created_at DESC) WHERE withdrawn_at IS NULL;

-- A claimed gift identifies only its sender. An imported contact must already be
-- linked by the homeowner. Recheck assignment and membership on every read.
CREATE VIEW public.homeowner_request_routes WITH (security_invoker = true) AS
WITH routes AS (
  SELECT 'gift'::text AS source_kind, g.id AS source_id, g.claimed_by AS homeowner_id,
         g.created_by AS recipient_id, g.org_id, g.recipient_name AS contact_name
  FROM public.homeowner_gift_invites g
  JOIN public.lender_portfolios p ON p.id=g.portfolio_id AND p.lender_org_id=g.org_id
    AND p.assigned_user_id=g.created_by
  WHERE g.claimed_by IS NOT NULL AND g.claimed_at IS NOT NULL AND g.revoked_at IS NULL
  UNION ALL
  SELECT 'client', c.id, c.homeowner_id, p.assigned_user_id, p.lender_org_id, c.client_name
  FROM public.lender_portfolio_clients c
  JOIN public.lender_portfolios p ON p.id=c.portfolio_id
  WHERE c.homeowner_id IS NOT NULL AND c.archived_at IS NULL AND EXISTS (
    SELECT 1 FROM public.homeowner_claim_invites i WHERE i.client_id=c.id AND i.org_id=p.lender_org_id
      AND i.claimed_by=c.homeowner_id AND i.created_by=p.assigned_user_id
      AND i.connection_outcome='accepted' AND i.revoked_at IS NULL
    UNION ALL
    SELECT 1 FROM public.invitation_claim_invites i WHERE i.client_id=c.id AND i.org_id=p.lender_org_id
      AND i.claimed_by=c.homeowner_id AND i.created_by=p.assigned_user_id
      AND i.connection_outcome='accepted' AND i.revoked_at IS NULL
  )
)
SELECT r.*, o.org_type, o.name AS company, prof.full_name AS professional
FROM routes r
JOIN public.lender_orgs o ON o.id=r.org_id AND o.active IS TRUE AND o.org_type IN ('agent','lender')
JOIN public.lender_members m ON m.user_id=r.recipient_id AND m.lender_org_id=r.org_id
JOIN public.profiles prof ON prof.id=r.recipient_id
WHERE r.recipient_id<>r.homeowner_id AND NULLIF(trim(prof.full_name),'') IS NOT NULL;
REVOKE ALL ON public.homeowner_request_routes FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.homeowner_request_routes TO service_role;
