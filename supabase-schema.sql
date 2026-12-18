-- ============================================================================
-- SRIKRISHNA BAR - Hardened Supabase Database Schema & Security Setup
-- Project ID: cjdlqdppopknnrhfvvtc
-- Safe & idempotent: can be run on fresh or existing databases!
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

ALTER TABLE public.appointments ADD COLUMN IF NOT EXISTS booking_ref text;
ALTER TABLE public.appointments ENABLE ROW LEVEL SECURITY;

-- Strict public INSERT policy: enforce status='pending' & bounded lengths
DROP POLICY IF EXISTS "Allow public insert appointments" ON public.appointments;
CREATE POLICY "Allow public insert appointments"
  ON public.appointments
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    status = 'pending'
    AND length(trim(patient_name)) BETWEEN 1 AND 120
    AND length(trim(phone)) BETWEEN 7 AND 40
    AND (email IS NULL OR length(email) <= 160)
    AND length(trim(service_type)) BETWEEN 1 AND 120
    AND (preferred_date IS NULL OR length(preferred_date) <= 40)
    AND (preferred_time IS NULL OR length(preferred_time) <= 60)
    AND (notes IS NULL OR length(notes) <= 2000)
    AND (booking_ref IS NULL OR length(booking_ref) <= 24)
  );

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

ALTER TABLE public.admin_account ADD COLUMN IF NOT EXISTS portrait_url text;
ALTER TABLE public.admin_account ADD COLUMN IF NOT EXISTS show_creative boolean NOT NULL DEFAULT false;
ALTER TABLE public.admin_account ADD COLUMN IF NOT EXISTS show_portfolio boolean NOT NULL DEFAULT false;
ALTER TABLE public.admin_account ENABLE ROW LEVEL SECURITY;

-- 3. Admin Sessions Table (Stores SHA-256 hashed tokens, 24-hour expiry)
CREATE TABLE IF NOT EXISTS public.admin_sessions (
  token text PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '24 hours')
);
ALTER TABLE public.admin_sessions ENABLE ROW LEVEL SECURITY;

-- 4. Admin Brute-Force Protection Table
CREATE TABLE IF NOT EXISTS public.admin_login_attempts (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  failed_count integer NOT NULL DEFAULT 0,
  locked_until timestamptz,
  last_attempt_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.admin_login_attempts ENABLE ROW LEVEL SECURITY;

-- Internal helpers (not exposed to anon/authenticated)
CREATE OR REPLACE FUNCTION public.hash_session_token(p_token text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public, extensions
AS $$
  SELECT encode(digest(coalesce(p_token, ''), 'sha256'), 'hex');
$$;

CREATE OR REPLACE FUNCTION public.is_valid_admin_session(p_token text)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
  SELECT EXISTS(
    SELECT 1 FROM public.admin_sessions
    WHERE token = public.hash_session_token(p_token)
      AND expires_at > now()
  );
$$;

-- 5. RPC: Check if the single admin account has been registered yet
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

-- 6. RPC: Public Owner Info (Safe read-only public profile & cloud portrait)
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

-- 7. RPC: Register the first & ONLY admin account (locked permanently once created)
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
     OR length(trim(coalesce(p_user_id, ''))) < 3
     OR length(coalesce(p_password, '')) < 8 THEN
    RETURN jsonb_build_object('success', false, 'error', 'All fields are required (User ID min 3 chars, Password min 8 chars).');
  END IF;

  INSERT INTO public.admin_account (id, name, phone, email, user_id, password_hash)
  VALUES (
    1,
    left(trim(p_name), 120),
    left(trim(p_phone), 40),
    left(trim(p_email), 160),
    left(trim(p_user_id), 64),
    crypt(p_password, gen_salt('bf'))
  )
  RETURNING * INTO v_admin;

  v_token := encode(gen_random_bytes(32), 'hex');
  INSERT INTO public.admin_sessions (token, expires_at)
  VALUES (public.hash_session_token(v_token), now() + interval '24 hours');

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

-- 8. RPC: Verify Admin Login with brute-force lockout (5 fails -> 15 min lock)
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
  v_attempt public.admin_login_attempts%ROWTYPE;
  v_token text;
  v_mins integer;
BEGIN
  SELECT * INTO v_admin FROM public.admin_account WHERE id = 1;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Admin account not registered yet.');
  END IF;

  INSERT INTO public.admin_login_attempts (id, failed_count)
  VALUES (1, 0)
  ON CONFLICT (id) DO NOTHING;

  SELECT * INTO v_attempt FROM public.admin_login_attempts WHERE id = 1 FOR UPDATE;

  IF v_attempt.locked_until IS NOT NULL AND v_attempt.locked_until > now() THEN
    v_mins := GREATEST(1, ceil(extract(epoch FROM (v_attempt.locked_until - now())) / 60)::integer);
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Too many failed login attempts. Try again in ' || v_mins || ' minute(s).'
    );
  END IF;

  IF trim(v_admin.user_id) <> trim(coalesce(p_user_id, ''))
     OR v_admin.password_hash <> crypt(coalesce(p_password, ''), v_admin.password_hash) THEN
    IF v_attempt.last_attempt_at < now() - interval '15 minutes' THEN
      UPDATE public.admin_login_attempts
      SET failed_count = 1, locked_until = NULL, last_attempt_at = now()
      WHERE id = 1;
    ELSE
      UPDATE public.admin_login_attempts
      SET
        failed_count = v_attempt.failed_count + 1,
        locked_until = CASE
          WHEN v_attempt.failed_count + 1 >= 5 THEN now() + interval '15 minutes'
          ELSE NULL
        END,
        last_attempt_at = now()
      WHERE id = 1;
    END IF;
    RETURN jsonb_build_object('success', false, 'error', 'Invalid User ID or Password.');
  END IF;

  -- Successful login: clear lockout counter and expired sessions
  UPDATE public.admin_login_attempts
  SET failed_count = 0, locked_until = NULL, last_attempt_at = now()
  WHERE id = 1;

  DELETE FROM public.admin_sessions WHERE expires_at < now();
  v_token := encode(gen_random_bytes(32), 'hex');
  INSERT INTO public.admin_sessions (token, expires_at)
  VALUES (public.hash_session_token(v_token), now() + interval '24 hours');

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

-- 9. RPC: Verify active session token live against hashed DB record
CREATE OR REPLACE FUNCTION public.verify_admin_session(p_token text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_admin public.admin_account%ROWTYPE;
BEGIN
  IF NOT public.is_valid_admin_session(p_token) THEN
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

-- 10. RPC: Logout (revoke hashed session token)
CREATE OR REPLACE FUNCTION public.admin_logout(p_token text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
BEGIN
  DELETE FROM public.admin_sessions
  WHERE token = public.hash_session_token(p_token);
  RETURN jsonb_build_object('success', true);
END;
$$;

-- 11. RPC: Update Owner Profile & Login Credentials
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
  IF NOT public.is_valid_admin_session(p_token) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Unauthorized session. Please login again.');
  END IF;

  IF length(trim(coalesce(p_name, ''))) = 0
     OR length(trim(coalesce(p_phone, ''))) = 0
     OR length(trim(coalesce(p_email, ''))) = 0
     OR length(trim(coalesce(p_new_user_id, ''))) < 3 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Name, Ph Number, Email ID, and User ID (min 3 chars) are required.');
  END IF;

  IF p_new_password IS NOT NULL AND length(p_new_password) > 0 AND length(p_new_password) < 8 THEN
    RETURN jsonb_build_object('success', false, 'error', 'New Password must be at least 8 characters.');
  END IF;

  UPDATE public.admin_account
  SET
    name = left(trim(p_name), 120),
    phone = left(trim(p_phone), 40),
    email = left(trim(p_email), 160),
    user_id = left(trim(p_new_user_id), 64),
    password_hash = CASE
      WHEN p_new_password IS NOT NULL AND length(p_new_password) > 0
      THEN crypt(p_new_password, gen_salt('bf'))
      ELSE password_hash
    END,
    updated_at = now()
  WHERE id = 1
  RETURNING * INTO v_admin;

  -- If password changed, revoke other active sessions for safety
  IF p_new_password IS NOT NULL AND length(p_new_password) > 0 THEN
    DELETE FROM public.admin_sessions
    WHERE token <> public.hash_session_token(p_token);
  END IF;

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

-- 12. RPC: Save Cloud Portrait Photo (validated safe image URL only)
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
  IF NOT public.is_valid_admin_session(p_token) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Unauthorized session. Please login again.');
  END IF;

  IF p_portrait_url IS NOT NULL AND length(trim(p_portrait_url)) > 0 THEN
    IF length(p_portrait_url) > 450000 THEN
      RETURN jsonb_build_object('success', false, 'error', 'Portrait image is too large.');
    END IF;
    IF NOT (
      p_portrait_url ~* '^https://'
      OR p_portrait_url ~* '^data:image/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$'
    ) THEN
      RETURN jsonb_build_object('success', false, 'error', 'Invalid image URL format.');
    END IF;
  END IF;

  UPDATE public.admin_account
  SET
    portrait_url = NULLIF(trim(p_portrait_url), ''),
    updated_at = now()
  WHERE id = 1;

  RETURN jsonb_build_object('success', true);
END;
$$;

-- 13. RPC: Update public visibility of Creative Works & Portfolio sections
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
  IF NOT public.is_valid_admin_session(p_token) THEN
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

-- 14. RPC: Check appointment status by Phone & optional Booking Ref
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
  v_clean_ref := upper(left(trim(coalesce(p_booking_ref, '')), 24));

  IF length(v_clean_phone) < 7 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Please enter a valid phone number.');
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
  WHERE right(regexp_replace(a.phone, '[^0-9]', '', 'g'), 10) = right(v_clean_phone, 10)
    AND (
      length(v_clean_ref) = 0
      OR upper(coalesce(a.booking_ref, '')) = v_clean_ref
      OR coalesce(a.notes, '') ILIKE ('%' || v_clean_ref || '%')
    );

  RETURN jsonb_build_object('success', true, 'results', v_rows);
END;
$$;

-- 15. RPC: Fetch all appointments (Admin only)
CREATE OR REPLACE FUNCTION public.admin_get_appointments(p_token text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_rows jsonb;
BEGIN
  IF NOT public.is_valid_admin_session(p_token) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Unauthorized');
  END IF;

  SELECT COALESCE(jsonb_agg(row_to_json(a) ORDER BY a.created_at DESC), '[]'::jsonb)
  INTO v_rows
  FROM public.appointments a;

  RETURN jsonb_build_object('success', true, 'appointments', v_rows);
END;
$$;

-- 16. RPC: Update appointment status with strict whitelist (Admin only)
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
  IF NOT public.is_valid_admin_session(p_token) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Unauthorized');
  END IF;

  IF p_status NOT IN ('pending', 'confirmed', 'completed', 'cancelled') THEN
    RETURN jsonb_build_object('success', false, 'error', 'Invalid status value.');
  END IF;

  UPDATE public.appointments
  SET status = p_status
  WHERE id = p_id;

  RETURN jsonb_build_object('success', true);
END;
$$;

-- 17. RPC: Delete appointment (Admin only)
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
  IF NOT public.is_valid_admin_session(p_token) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Unauthorized');
  END IF;

  DELETE FROM public.appointments WHERE id = p_id;
  RETURN jsonb_build_object('success', true);
END;
$$;

-- Lock down internal helper functions and explicitly grant only public RPCs
REVOKE ALL ON FUNCTION public.hash_session_token(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.is_valid_admin_session(text) FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.get_admin_status() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_public_owner_info() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.register_first_admin(text, text, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.verify_admin_login(text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.verify_admin_session(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_logout(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_update_profile(text, text, text, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_update_portrait(text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_update_visibility(text, boolean, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.check_appointment_status(text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_get_appointments(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_update_appointment_status(text, uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_delete_appointment(text, uuid) FROM PUBLIC;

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

-- Immediately refresh PostgREST API schema cache so all changes apply instantly
NOTIFY pgrst, 'reload schema';
