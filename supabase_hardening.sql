-- Run this in Supabase SQL Editor AFTER deploying the updated frontend (which routes all reads/writes through the pg-api Edge Function).
-- Do NOT run before the updated frontend is live on Vercel, or the old client-side anon queries will be blocked.

-- 1. Enable RLS on all business tables in public schema
ALTER TABLE public.rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.complaints ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.analytics_events ENABLE ROW LEVEL SECURITY;

-- 2. Drop overly permissive anon / authenticated policies
DROP POLICY IF EXISTS "tenants_self_insert" ON public.tenants;
DROP POLICY IF EXISTS "tenants_self_select" ON public.tenants;
DROP POLICY IF EXISTS "tenants_owner_update" ON public.tenants;
DROP POLICY IF EXISTS "tenants_workos_insert" ON public.tenants;
DROP POLICY IF EXISTS "tenants_workos_select" ON public.tenants;
DROP POLICY IF EXISTS "tenants_workos_update" ON public.tenants;
DROP POLICY IF EXISTS "Allow auth user to update own tenant record" ON public.tenants;

DROP POLICY IF EXISTS "Allow authenticated users to create invitations" ON public.invitations;
DROP POLICY IF EXISTS "Allow authenticated users to delete invitations" ON public.invitations;
DROP POLICY IF EXISTS "Allow authenticated users to read invitations" ON public.invitations;
DROP POLICY IF EXISTS "Allow authenticated users to update invitations" ON public.invitations;
DROP POLICY IF EXISTS "Allow public read by token" ON public.invitations;
DROP POLICY IF EXISTS "invitations_owner_all" ON public.invitations;

DROP POLICY IF EXISTS "settings_all_read" ON public.settings;
DROP POLICY IF EXISTS "settings_owner_all" ON public.settings;
DROP POLICY IF EXISTS "settings_owner_modify" ON public.settings;

-- 3. Restrict direct PostgREST access: all authenticated app data flows through pg-api (service_role).
-- analytics_events retains insert-only access for anonymous telemetry.
REVOKE ALL ON public.rooms FROM anon, authenticated;
REVOKE ALL ON public.tenants FROM anon, authenticated;
REVOKE ALL ON public.payments FROM anon, authenticated;
REVOKE ALL ON public.complaints FROM anon, authenticated;
REVOKE ALL ON public.expenses FROM anon, authenticated;
REVOKE ALL ON public.settings FROM anon, authenticated;
REVOKE ALL ON public.invitations FROM anon, authenticated;
REVOKE ALL ON public.invitation_status FROM anon, authenticated;
