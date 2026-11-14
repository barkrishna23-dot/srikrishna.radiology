-- ============================================================================
-- SRIKRISHNA BAR - Supabase Database Schema & Security Setup (Idempotent)
-- Project ID: cjdlqdppopknnrhfvvtc
-- Safe to run on both fresh databases and existing installations!
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Appointments Table (Stores all Appointment Booking Form submissions)
CREATE TABLE IF NOT EXISTS public.appointments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_name text NOT NULL,
  phone text NOT NULL,
  email text,
  service_type text NOT NULL,
  preferred_date text,
  preferred_time text,
  notes text,
  status text NOT NULL DEFAULT 'pending',
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Add booking_ref column if upgrading from an earlier schema
ALTER TABLE public.appointments ADD COLUMN IF NOT EXISTS booking_ref text;

ALTER TABLE public.appointments ENABLE ROW LEVEL SECURITY;

-- Allow any visitor/patient to submit an appointment booking
DROP POLICY IF EXISTS "Allow public insert appointments" ON public.appointments;
CREATE POLICY "Allow public insert appointments"
  ON public.appointments
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (true);

-- 2. Single Admin Account Table (Strictly 1 Admin row allowed: id = 1)
CREATE TABLE IF NOT EXISTS public.admin_account (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  name text NOT NULL,
  phone text NOT NULL,
  email text NOT NULL,
  user_id text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Add portrait_url and visibility columns if upgrading from an earlier schema
ALTER TABLE public.admin_account ADD COLUMN IF NOT EXISTS portrait_url text;
ALTER TABLE public.admin_account ADD COLUMN IF NOT EXISTS show_creative boolean NOT NULL DEFAULT false;
ALTER TABLE public.admin_account ADD COLUMN IF NOT EXISTS show_portfolio boolean NOT NULL DEFAULT false;

ALTER TABLE public.admin_account ENABLE ROW LEVEL SECURITY;
-- No direct public SELECT/INSERT/UPDATE/DELETE policies on admin_account
-- All access goes through secure SECURITY DEFINER RPC functions below.

-- 3. Admin Sessions Table (Multi-device Chrome login sessions)
CREATE TABLE IF NOT EXISTS public.admin_sessions (
  token text PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '7 days')
);

ALTER TABLE public.admin_sessions ENABLE ROW LEVEL SECURITY;

-- 4. RPC: Check if the single admin account has been registered yet
CREATE OR REPLACE FUNCTION public.get_admin_status()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
BEGIN
  RETURN jsonb_build_object(
    'exists', EXISTS(SELECT 1 FROM public.admin_account WHERE id = 1)
  );
END;
$$;

-- 5. RPC: Public Owner Info (Safe read-only public profile & cloud portrait)
CREATE OR REPLACE FUNCTION public.get_public_owner_info()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_admin public.admin_account%ROWTYPE;
BEGIN
  SELECT * INTO v_admin FROM public.admin_account WHERE id = 1;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('found', false);
  END IF;

  RETURN jsonb_build_object(
    'found', true,
    'name', v_admin.name,
    'phone', v_admin.phone,
    'email', v_admin.email,
    'portrait_url', v_admin.portrait_url,
    'show_creative', COALESCE(v_admin.show_creative, false),
    'show_portfolio', COALESCE(v_admin.show_portfolio, false)
  );
END;
$$;

-- 6. RPC: Register the first & ONLY admin account (locked permanently once created)
CREATE OR REPLACE FUNCTION public.register_first_admin(
  p_name text,
  p_phone text,
  p_email text,
  p_user_id text,
  p_password text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_token text;
  v_admin public.admin_account%ROWTYPE;
BEGIN
  IF EXISTS(SELECT 1 FROM public.admin_account) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Admin account already exists. Only 1 admin account is permitted.');
  END IF;

  IF length(trim(coalesce(p_name, ''))) = 0
     OR length(trim(coalesce(p_phone, ''))) = 0
     OR length(trim(coalesce(p_email, ''))) = 0
     OR length(trim(coalesce(p_user_id, ''))) = 0
     OR length(coalesce(p_password, '')) < 6 THEN
    RETURN jsonb_build_object('success', false, 'error', 'All fields are required and password must be at least 6 characters.');
  END IF;

  INSERT INTO public.admin_account (id, name, phone, email, user_id, password_hash)
  VALUES (
    1,
    trim(p_name),
    trim(p_phone),
    trim(p_email),
    trim(p_user_id),
    crypt(p_password, gen_salt('bf'))
  )
  RETURNING * INTO v_admin;

  v_token := encode(gen_random_bytes(32), 'hex');
  INSERT INTO public.admin_sessions (token) VALUES (v_token);

  RETURN jsonb_build_object(
    'success', true,
    'token', v_token,
    'profile', jsonb_build_object(
      'id', v_admin.id,
      'name', v_admin.name,
      'phone', v_admin.phone,
      'email', v_admin.email,
      'user_id', v_admin.user_id,
      'portrait_url', v_admin.portrait_url,
      'updated_at', v_admin.updated_at
    )
  );
END;
$$;

-- 7. RPC: Verify Admin Login live from admin_account (works across any Chrome/device)
CREATE OR REPLACE FUNCTION public.verify_admin_login(
  p_user_id text,
  p_password text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_admin public.admin_account%ROWTYPE;
  v_token text;
BEGIN
  SELECT * INTO v_admin FROM public.admin_account WHERE id = 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Admin account not registered yet.');
  END IF;

  IF trim(v_admin.user_id) <> trim(coalesce(p_user_id, ''))
     OR v_admin.password_hash <> crypt(coalesce(p_password, ''), v_admin.password_hash) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Invalid User ID or Password.');
  END IF;

  DELETE FROM public.admin_sessions WHERE expires_at < now();
  v_token := encode(gen_random_bytes(32), 'hex');
  INSERT INTO public.admin_sessions (token) VALUES (v_token);

  RETURN jsonb_build_object(
    'success', true,
    'token', v_token,
    'profile', jsonb_build_object(
      'id', v_admin.id,
      'name', v_admin.name,
      'phone', v_admin.phone,
      'email', v_admin.email,
      'user_id', v_admin.user_id,
      'portrait_url', v_admin.portrait_url,
      'updated_at', v_admin.updated_at
    )
  );
END;
$$;

-- 8. RPC: Verify active session token live against database
CREATE OR REPLACE FUNCTION public.verify_admin_session(p_token text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_admin public.admin_account%ROWTYPE;
BEGIN
  IF NOT EXISTS(
    SELECT 1 FROM public.admin_sessions
    WHERE token = p_token AND expires_at > now()
  ) THEN
    RETURN jsonb_build_object('valid', false);
  END IF;

  SELECT * INTO v_admin FROM public.admin_account WHERE id = 1;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('valid', false);
  END IF;

  RETURN jsonb_build_object(
    'valid', true,
    'profile', jsonb_build_object(
      'id', v_admin.id,
      'name', v_admin.name,
      'phone', v_admin.phone,
      'email', v_admin.email,
      'user_id', v_admin.user_id,
      'portrait_url', v_admin.portrait_url,
      'updated_at', v_admin.updated_at
    )
  );
END;
$$;

-- 9. RPC: Logout (revoke session token)
CREATE OR REPLACE FUNCTION public.admin_logout(p_token text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
BEGIN
  DELETE FROM public.admin_sessions WHERE token = p_token;
  RETURN jsonb_build_object('success', true);
END;
$$;

-- 10. RPC: Update Owner Profile & Login Credentials directly in admin_account
CREATE OR REPLACE FUNCTION public.admin_update_profile(
  p_token text,
  p_name text,
  p_phone text,
  p_email text,
  p_new_user_id text,
  p_new_password text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_admin public.admin_account%ROWTYPE;
BEGIN
  IF NOT EXISTS(
    SELECT 1 FROM public.admin_sessions
    WHERE token = p_token AND expires_at > now()
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Unauthorized session. Please login again.');
  END IF;

  IF length(trim(coalesce(p_name, ''))) = 0
     OR length(trim(coalesce(p_phone, ''))) = 0
     OR length(trim(coalesce(p_email, ''))) = 0
     OR length(trim(coalesce(p_new_user_id, ''))) = 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Name, Ph Number, Email ID, and User ID are required.');
  END IF;

  IF p_new_password IS NOT NULL AND length(p_new_password) > 0 AND length(p_new_password) < 6 THEN
    RETURN jsonb_build_object('success', false, 'error', 'New Password must be at least 6 characters.');
  END IF;

  UPDATE public.admin_account
  SET
    name = trim(p_name),
    phone = trim(p_phone),
    email = trim(p_email),
    user_id = trim(p_new_user_id),
    password_hash = CASE
      WHEN p_new_password IS NOT NULL AND length(p_new_password) > 0
      THEN crypt(p_new_password, gen_salt('bf'))
      ELSE password_hash
    END,
    updated_at = now()
  WHERE id = 1
  RETURNING * INTO v_admin;

  RETURN jsonb_build_object(
    'success', true,
    'profile', jsonb_build_object(
      'id', v_admin.id,
      'name', v_admin.name,
      'phone', v_admin.phone,
      'email', v_admin.email,
      'user_id', v_admin.user_id,
      'portrait_url', v_admin.portrait_url,
      'updated_at', v_admin.updated_at
    )
  );
END;
$$;

-- 11. RPC: Save Cloud Portrait Photo to admin_account (syncs across all browsers/devices)
CREATE OR REPLACE FUNCTION public.admin_update_portrait(
  p_token text,
  p_portrait_url text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
BEGIN
  IF NOT EXISTS(
    SELECT 1 FROM public.admin_sessions
    WHERE token = p_token AND expires_at > now()
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Unauthorized session. Please login again.');
  END IF;

  UPDATE public.admin_account
  SET
    portrait_url = p_portrait_url,
    updated_at = now()
  WHERE id = 1;

  RETURN jsonb_build_object('success', true);
END;
$$;

-- 11b. RPC: Update public visibility of Creative Works & Portfolio sections
CREATE OR REPLACE FUNCTION public.admin_update_visibility(
  p_token text,
  p_show_creative boolean,
  p_show_portfolio boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
BEGIN
  IF NOT EXISTS(
    SELECT 1 FROM public.admin_sessions
    WHERE token = p_token AND expires_at > now()
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Unauthorized session. Please login again.');
  END IF;

  UPDATE public.admin_account
  SET
    show_creative = COALESCE(p_show_creative, false),
    show_portfolio = COALESCE(p_show_portfolio, false),
    updated_at = now()
  WHERE id = 1;

  RETURN jsonb_build_object('success', true);
END;
$$;

-- 12. RPC: Check appointment status by Phone & optional Booking Ref (safe limited fields)
CREATE OR REPLACE FUNCTION public.check_appointment_status(
  p_phone text,
  p_booking_ref text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_clean_phone text;
  v_clean_ref text;
  v_rows jsonb;
BEGIN
  v_clean_phone := regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g');
  v_clean_ref := upper(trim(coalesce(p_booking_ref, '')));

  IF length(v_clean_phone) < 7 AND length(v_clean_ref) < 4 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Please enter a valid phone number or booking reference.');
  END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'booking_ref', COALESCE(a.booking_ref, substring(a.id::text from 1 for 8)),
        'patient_name', a.patient_name,
        'service_type', a.service_type,
        'preferred_date', a.preferred_date,
        'preferred_time', a.preferred_time,
        'status', a.status,
        'created_at', a.created_at
      )
      ORDER BY a.created_at DESC
    ),
    '[]'::jsonb
  )
  INTO v_rows
  FROM public.appointments a
  WHERE (
    length(v_clean_phone) >= 7
    AND right(regexp_replace(a.phone, '[^0-9]', '', 'g'), 10) = right(v_clean_phone, 10)
  )
  AND (
    length(v_clean_ref) = 0
    OR upper(coalesce(a.booking_ref, '')) = v_clean_ref
    OR coalesce(a.notes, '') ILIKE ('%' || v_clean_ref || '%')
  );

  RETURN jsonb_build_object('success', true, 'results', v_rows);
END;
$$;

-- 13. RPC: Fetch all appointments (Admin only)
CREATE OR REPLACE FUNCTION public.admin_get_appointments(p_token text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_rows jsonb;
BEGIN
  IF NOT EXISTS(
    SELECT 1 FROM public.admin_sessions
    WHERE token = p_token AND expires_at > now()
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Unauthorized');
  END IF;

  SELECT COALESCE(jsonb_agg(row_to_json(a) ORDER BY a.created_at DESC), '[]'::jsonb)
  INTO v_rows
  FROM public.appointments a;

  RETURN jsonb_build_object('success', true, 'appointments', v_rows);
END;
$$;

-- 14. RPC: Update appointment status (Admin only)
CREATE OR REPLACE FUNCTION public.admin_update_appointment_status(
  p_token text,
  p_id uuid,
  p_status text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
BEGIN
  IF NOT EXISTS(
    SELECT 1 FROM public.admin_sessions
    WHERE token = p_token AND expires_at > now()
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Unauthorized');
  END IF;

  UPDATE public.appointments
  SET status = p_status
  WHERE id = p_id;

  RETURN jsonb_build_object('success', true);
END;
$$;

-- 15. RPC: Delete appointment (Admin only)
CREATE OR REPLACE FUNCTION public.admin_delete_appointment(
  p_token text,
  p_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
BEGIN
  IF NOT EXISTS(
    SELECT 1 FROM public.admin_sessions
    WHERE token = p_token AND expires_at > now()
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Unauthorized');
  END IF;

  DELETE FROM public.appointments WHERE id = p_id;
  RETURN jsonb_build_object('success', true);
END;
$$;

-- Grant execute permissions to anon & authenticated roles
GRANT EXECUTE ON FUNCTION public.get_admin_status() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_owner_info() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.register_first_admin(text, text, text, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_admin_login(text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_admin_session(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_logout(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_update_profile(text, text, text, text, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_update_portrait(text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_update_visibility(text, boolean, boolean) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_appointment_status(text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_get_appointments(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_update_appointment_status(text, uuid, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_delete_appointment(text, uuid) TO anon, authenticated;
