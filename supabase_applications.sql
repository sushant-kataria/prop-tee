-- Run this in the Supabase SQL editor for project wlqvbkkokxwthbvwhkcu.
-- Adds application-review fields on tenants used by tenant signup + admin Applications.

ALTER TABLE public.tenants
  ADD COLUMN IF NOT EXISTS application_status TEXT DEFAULT 'approved',
  ADD COLUMN IF NOT EXISTS photo TEXT,
  ADD COLUMN IF NOT EXISTS id_type_1 TEXT,
  ADD COLUMN IF NOT EXISTS id_file_1 TEXT,
  ADD COLUMN IF NOT EXISTS id_type_2 TEXT,
  ADD COLUMN IF NOT EXISTS id_file_2 TEXT,
  ADD COLUMN IF NOT EXISTS home_address TEXT,
  ADD COLUMN IF NOT EXISTS emergency_name TEXT,
  ADD COLUMN IF NOT EXISTS emergency_phone TEXT,
  ADD COLUMN IF NOT EXISTS office_name TEXT,
  ADD COLUMN IF NOT EXISTS office_address TEXT,
  ADD COLUMN IF NOT EXISTS father_name TEXT,
  ADD COLUMN IF NOT EXISTS workos_user_id TEXT,
  ADD COLUMN IF NOT EXISTS rejected_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ;

UPDATE public.tenants
SET application_status = 'approved'
WHERE application_status IS NULL;

-- Applicants may insert/select their own row after they create an Auth user.
DROP POLICY IF EXISTS "tenants_self_insert" ON public.tenants;
CREATE POLICY "tenants_self_insert" ON public.tenants
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = auth_user_id OR auth_user_id IS NULL);

DROP POLICY IF EXISTS "tenants_self_select" ON public.tenants;
CREATE POLICY "tenants_self_select" ON public.tenants
  FOR SELECT TO authenticated
  USING (auth.uid() = auth_user_id OR email = auth.jwt() ->> 'email' OR owner_id = auth.uid());

DROP POLICY IF EXISTS "tenants_owner_update" ON public.tenants;
CREATE POLICY "tenants_owner_update" ON public.tenants
  FOR UPDATE TO authenticated
  USING (owner_id = auth.uid() OR owner_id IS NULL OR auth.uid() = auth_user_id)
  WITH CHECK (owner_id = auth.uid() OR owner_id IS NULL OR auth.uid() = auth_user_id);

-- WorkOS users are not Supabase-authenticated. Allow the SPA anon key to
-- write application rows after AuthKit login. Tighten this later if needed.
DROP POLICY IF EXISTS "tenants_workos_insert" ON public.tenants;
CREATE POLICY "tenants_workos_insert" ON public.tenants
  FOR INSERT TO anon WITH CHECK (true);

DROP POLICY IF EXISTS "tenants_workos_select" ON public.tenants;
CREATE POLICY "tenants_workos_select" ON public.tenants
  FOR SELECT TO anon USING (true);

DROP POLICY IF EXISTS "tenants_workos_update" ON public.tenants;
CREATE POLICY "tenants_workos_update" ON public.tenants
  FOR UPDATE TO anon USING (true) WITH CHECK (true);
