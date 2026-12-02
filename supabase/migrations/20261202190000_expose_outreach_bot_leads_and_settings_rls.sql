-- ============================================================================
-- Migration: Expose Outreach Bot leads views/RPC to public schema & secure outreach_settings RLS
-- Purpose:
--   1. Expose jobbot.outreach_leads_list, jobbot.outreach_leads,
--      jobbot.outreach_lead_events, and jobbot.outreach_runs via security_invoker
--      public views so PostgREST (exposed to public) can query them under owner RLS.
--   2. Expose public.outreach_lead_transition wrapper delegating to
--      jobbot.outreach_lead_transition with owner-only authorization.
--   3. Enable RLS with owner-only policies on jobbot.outreach_settings,
--      make public.jf_outreach_settings security_invoker = true, and revoke anon access.
-- ============================================================================

-- 1. Public security_invoker views for Outreach Bot lead tables
CREATE OR REPLACE VIEW public.jf_outreach_bot_leads_list
WITH (security_invoker = true) AS
SELECT * FROM jobbot.outreach_leads_list;

CREATE OR REPLACE VIEW public.jf_outreach_bot_leads
WITH (security_invoker = true) AS
SELECT * FROM jobbot.outreach_leads;

CREATE OR REPLACE VIEW public.jf_outreach_lead_events
WITH (security_invoker = true) AS
SELECT * FROM jobbot.outreach_lead_events;

CREATE OR REPLACE VIEW public.jf_outreach_runs
WITH (security_invoker = true) AS
SELECT * FROM jobbot.outreach_runs;

REVOKE ALL ON public.jf_outreach_bot_leads_list, public.jf_outreach_bot_leads, public.jf_outreach_lead_events, public.jf_outreach_runs FROM PUBLIC, anon;
GRANT SELECT ON public.jf_outreach_bot_leads_list TO authenticated, service_role;
GRANT SELECT, UPDATE ON public.jf_outreach_bot_leads TO authenticated, service_role;
GRANT SELECT, INSERT ON public.jf_outreach_lead_events TO authenticated, service_role;
GRANT SELECT ON public.jf_outreach_runs TO authenticated, service_role;

-- 2. Public wrapper for jobbot.outreach_lead_transition
CREATE OR REPLACE FUNCTION public.outreach_lead_transition(
  p_lead_id uuid,
  p_to_state text,
  p_event_type text DEFAULT 'state_change'::text,
  p_note text DEFAULT NULL::text,
  p_payload jsonb DEFAULT '{}'::jsonb,
  p_actor text DEFAULT 'bot'::text,
  p_run_id uuid DEFAULT NULL::uuid
)
RETURNS jobbot.outreach_leads
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = jobbot, public
AS $$
DECLARE
  v_uid uuid;
BEGIN
  v_uid := (SELECT auth.uid());
  IF v_uid IS NOT NULL THEN
    IF v_uid IS DISTINCT FROM 'f2729195-5445-4272-ab85-cac5b03b0967'::uuid
       OR (auth.jwt() ->> 'client_id') IS NOT NULL THEN
      RAISE EXCEPTION 'Unauthorized';
    END IF;
  ELSIF session_user NOT IN ('postgres', 'service_role', 'supabase_admin') THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  RETURN jobbot.outreach_lead_transition(
    p_lead_id,
    p_to_state,
    p_event_type,
    p_note,
    p_payload,
    p_actor,
    p_run_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.outreach_lead_transition(uuid, text, text, text, jsonb, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.outreach_lead_transition(uuid, text, text, text, jsonb, text, uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION jobbot.outreach_lead_transition(uuid, text, text, text, jsonb, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION jobbot.outreach_lead_transition(uuid, text, text, text, jsonb, text, uuid) TO authenticated, service_role;

-- 3. Secure jobbot.outreach_settings with RLS + owner-only policies (no values changed)
ALTER TABLE jobbot.outreach_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "owner_read" ON jobbot.outreach_settings;
CREATE POLICY "owner_read" ON jobbot.outreach_settings
FOR SELECT TO authenticated
USING (
  owner_id = (SELECT auth.uid())
  AND (SELECT auth.uid()) = 'f2729195-5445-4272-ab85-cac5b03b0967'::uuid
  AND (auth.jwt() ->> 'client_id') IS NULL
);

DROP POLICY IF EXISTS "owner_insert" ON jobbot.outreach_settings;
CREATE POLICY "owner_insert" ON jobbot.outreach_settings
FOR INSERT TO authenticated
WITH CHECK (
  owner_id = (SELECT auth.uid())
  AND (SELECT auth.uid()) = 'f2729195-5445-4272-ab85-cac5b03b0967'::uuid
  AND (auth.jwt() ->> 'client_id') IS NULL
);

DROP POLICY IF EXISTS "owner_update" ON jobbot.outreach_settings;
CREATE POLICY "owner_update" ON jobbot.outreach_settings
FOR UPDATE TO authenticated
USING (
  owner_id = (SELECT auth.uid())
  AND (SELECT auth.uid()) = 'f2729195-5445-4272-ab85-cac5b03b0967'::uuid
  AND (auth.jwt() ->> 'client_id') IS NULL
)
WITH CHECK (
  owner_id = (SELECT auth.uid())
  AND (SELECT auth.uid()) = 'f2729195-5445-4272-ab85-cac5b03b0967'::uuid
  AND (auth.jwt() ->> 'client_id') IS NULL
);

REVOKE ALL ON jobbot.outreach_settings FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE ON jobbot.outreach_settings TO authenticated, service_role;

-- Refresh public.jf_outreach_settings as security_invoker = true and revoke anon privileges
CREATE OR REPLACE VIEW public.jf_outreach_settings
WITH (security_invoker = true) AS
SELECT
  owner_id,
  outreach_mode,
  updated_at,
  auto_connection_requests,
  auto_accept_connections,
  base_resume_path
FROM jobbot.outreach_settings;

REVOKE ALL ON public.jf_outreach_settings FROM PUBLIC, anon;
GRANT SELECT ON public.jf_outreach_settings TO authenticated, service_role;

-- Ensure settings RPCs cannot be executed by anon
REVOKE ALL ON FUNCTION public.set_outreach_mode(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_outreach_mode(text) TO authenticated, service_role;
REVOKE ALL ON FUNCTION jobbot.set_outreach_mode(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION jobbot.set_outreach_mode(text) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.jf_set_auto_connection_requests(boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.jf_set_auto_connection_requests(boolean) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.jf_set_auto_accept_connections(boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.jf_set_auto_accept_connections(boolean) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.jf_outreach_settings() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.jf_outreach_settings() TO authenticated, service_role;
