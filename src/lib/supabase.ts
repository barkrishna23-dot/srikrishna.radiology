import { createClient } from '@supabase/supabase-js';
import {
  AdminProfile,
  AppointmentRecord,
  AppointmentStatus,
  AppointmentStatusResult,
  PublicOwnerInfo,
} from '../types';
import { clampText } from './security';

export const SUPABASE_PROJECT_ID = 'cjdlqdppopknnrhfvvtc';
export const SUPABASE_URL =
  import.meta.env.VITE_SUPABASE_URL || `https://${SUPABASE_PROJECT_ID}.supabase.co`;
export const SUPABASE_PUBLISHABLE_KEY =
  import.meta.env.VITE_SUPABASE_ANON_KEY ||
  'sb_publishable_34x6UeDHKTqG0Zbawfooaw_rxiFRWkI';

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);

export const ADMIN_SESSION_STORAGE_KEY = 'sk_admin_session_token';

export interface NewAppointmentPayload {
  patient_name: string;
  phone: string;
  email?: string;
  service_type: string;
  preferred_date?: string;
  preferred_time?: string;
  notes?: string;
}

export function generateBookingRef(): string {
  const num = Math.floor(100000 + Math.random() * 900000);
  return `SK-${num}`;
}

export const isMissingSchemaError = (error: { code?: string; message?: string } | null) => {
  if (!error) return false;
  const code = error.code || '';
  const msg = (error.message || '').toLowerCase();
  return (
    code === 'PGRST205' ||
    code === 'PGRST202' ||
    code === 'PGRST204' ||
    code === '42P01' ||
    code === '42883' ||
    code === '42703' ||
    msg.includes('could not find the table') ||
    msg.includes('could not find the function') ||
    msg.includes('could not find the') ||
    msg.includes('does not exist')
  );
};

export const isNetworkError = (error: { message?: string } | string | null | undefined) => {
  const msg = (typeof error === 'string' ? error : error?.message || '').toLowerCase();
  return (
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('load failed') ||
    msg.includes('fetch failed') ||
    msg.includes('network request failed') ||
    msg.includes('err_name_not_resolved') ||
    msg.includes('econnrefused') ||
    msg.includes('enotfound')
  );
};

export async function submitAppointment(payload: NewAppointmentPayload) {
  const bookingRef = generateBookingRef();
  const baseRow = {
    patient_name: clampText(payload.patient_name, 120),
    phone: clampText(payload.phone, 40),
    email: payload.email ? clampText(payload.email, 160) || null : null,
    service_type: clampText(payload.service_type, 120),
    preferred_date: payload.preferred_date ? clampText(payload.preferred_date, 40) || null : null,
    preferred_time: payload.preferred_time ? clampText(payload.preferred_time, 60) || null : null,
    notes: clampText(
      payload.notes?.trim()
        ? `[Ref: ${bookingRef}]\n${payload.notes.trim()}`
        : `[Ref: ${bookingRef}]`,
      2000
    ),
    status: 'pending',
  };

  try {
    // Try inserting with booking_ref column first
    const { error } = await supabase
      .from('appointments')
      .insert([{ ...baseRow, booking_ref: bookingRef }]);

    if (error) {
      // Graceful fallback if user hasn't run the booking_ref column upgrade SQL yet
      const msg = (error.message || '').toLowerCase();
      if (error.code === 'PGRST204' || error.code === '42703' || msg.includes('booking_ref')) {
        const retry = await supabase.from('appointments').insert([baseRow]);
        if (!retry.error) {
          return { success: true, needsSchema: false, networkError: false, bookingRef };
        }
        return {
          success: false,
          needsSchema: isMissingSchemaError(retry.error),
          networkError: isNetworkError(retry.error),
          error: retry.error.message,
        };
      }

      return {
        success: false,
        needsSchema: isMissingSchemaError(error),
        networkError: isNetworkError(error),
        error: error.message,
      };
    }

    return { success: true, needsSchema: false, networkError: false, bookingRef };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to fetch';
    return { success: false, needsSchema: false, networkError: true, error: msg };
  }
}

export async function getPublicOwnerInfo(): Promise<
  (PublicOwnerInfo & { hasVisibilityFields?: boolean }) | null
> {
  try {
    const { data, error } = await supabase.rpc('get_public_owner_info');
    if (error || !data) return null;
    const res = data as {
      found?: boolean;
      name?: string;
      phone?: string;
      email?: string;
      portrait_url?: string | null;
      show_creative?: boolean;
      show_portfolio?: boolean;
    };
    if (!res.found || !res.name) return null;
    const hasVisibilityFields =
      typeof res.show_creative === 'boolean' && typeof res.show_portfolio === 'boolean';
    return {
      name: res.name,
      phone: res.phone || '',
      email: res.email || '',
      portrait_url: res.portrait_url || null,
      show_creative: hasVisibilityFields ? Boolean(res.show_creative) : false,
      show_portfolio: hasVisibilityFields ? Boolean(res.show_portfolio) : false,
      hasVisibilityFields,
    };
  } catch {
    return null;
  }
}

export async function checkAppointmentStatus(
  phone: string,
  bookingRef?: string
): Promise<{
  success: boolean;
  needsUpgrade?: boolean;
  networkError?: boolean;
  results: AppointmentStatusResult[];
  error?: string;
}> {
  try {
    const { data, error } = await supabase.rpc('check_appointment_status', {
      p_phone: clampText(phone, 40),
      p_booking_ref: bookingRef ? clampText(bookingRef, 24) || null : null,
    });

    if (error) {
      return {
        success: false,
        needsUpgrade: isMissingSchemaError(error),
        networkError: isNetworkError(error),
        results: [],
        error: error.message,
      };
    }

    const res = data as {
      success?: boolean;
      results?: AppointmentStatusResult[];
      error?: string;
    };
    return {
      success: Boolean(res?.success),
      results: res?.results || [],
      error: res?.error,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to fetch';
    return {
      success: false,
      needsUpgrade: false,
      networkError: true,
      results: [],
      error: msg,
    };
  }
}

export async function getAdminStatus(): Promise<{
  exists: boolean;
  needsSchema: boolean;
  networkError?: boolean;
  error?: string;
}> {
  try {
    const { data, error } = await supabase.rpc('get_admin_status');
    if (error) {
      return {
        exists: false,
        needsSchema: isMissingSchemaError(error),
        networkError: isNetworkError(error),
        error: error.message,
      };
    }
    return {
      exists: Boolean((data as { exists?: boolean } | null)?.exists),
      needsSchema: false,
      networkError: false,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to fetch';
    return {
      exists: false,
      needsSchema: false,
      networkError: true,
      error: msg,
    };
  }
}

export async function registerFirstAdmin(params: {
  name: string;
  phone: string;
  email: string;
  user_id: string;
  password: string;
}): Promise<{
  success: boolean;
  token?: string;
  profile?: AdminProfile;
  networkError?: boolean;
  error?: string;
}> {
  try {
    const { data, error } = await supabase.rpc('register_first_admin', {
      p_name: params.name,
      p_phone: params.phone,
      p_email: params.email,
      p_user_id: params.user_id,
      p_password: params.password,
    });

    if (error) {
      return {
        success: false,
        networkError: isNetworkError(error),
        error: error.message,
      };
    }

    const res = data as {
      success?: boolean;
      token?: string;
      profile?: AdminProfile;
      error?: string;
    };
    return {
      success: Boolean(res?.success),
      token: res?.token,
      profile: res?.profile,
      error: res?.error,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to fetch';
    return {
      success: false,
      networkError: true,
      error: msg,
    };
  }
}

export async function loginAdmin(
  user_id: string,
  password: string
): Promise<{
  success: boolean;
  token?: string;
  profile?: AdminProfile;
  networkError?: boolean;
  error?: string;
}> {
  try {
    const { data, error } = await supabase.rpc('verify_admin_login', {
      p_user_id: user_id,
      p_password: password,
    });

    if (error) {
      return {
        success: false,
        networkError: isNetworkError(error),
        error: error.message,
      };
    }

    const res = data as {
      success?: boolean;
      token?: string;
      profile?: AdminProfile;
      error?: string;
    };
    return {
      success: Boolean(res?.success),
      token: res?.token,
      profile: res?.profile,
      error: res?.error,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to fetch';
    return {
      success: false,
      networkError: true,
      error: msg,
    };
  }
}

export async function checkOwnerInfoSchemaReady(): Promise<{
  ready: boolean;
  needsUpgrade: boolean;
}> {
  try {
    const { data, error } = await supabase.rpc('get_public_owner_info');
    if (error) {
      return {
        ready: false,
        needsUpgrade: isMissingSchemaError(error),
      };
    }
    const res = data as { show_creative?: unknown; show_portfolio?: unknown } | null;
    if (res && typeof res.show_creative !== 'boolean' && (res as { found?: boolean }).found) {
      return { ready: false, needsUpgrade: true };
    }
    return { ready: true, needsUpgrade: false };
  } catch {
    return { ready: false, needsUpgrade: false };
  }
}

export async function verifyAdminSession(token: string): Promise<{
  valid: boolean;
  networkError?: boolean;
  profile?: AdminProfile;
}> {
  if (!token) return { valid: false };
  try {
    const { data, error } = await supabase.rpc('verify_admin_session', {
      p_token: token,
    });
    if (error) {
      return { valid: false, networkError: isNetworkError(error) };
    }
    if (!data) return { valid: false };
    const res = data as { valid?: boolean; profile?: AdminProfile };
    return {
      valid: Boolean(res.valid),
      profile: res.profile,
    };
  } catch {
    return { valid: false, networkError: true };
  }
}

export async function logoutAdmin(token: string) {
  if (!token) return;
  try {
    await supabase.rpc('admin_logout', { p_token: token });
  } catch {
    // ignore network errors during logout
  }
}

export async function updateAdminProfile(
  token: string,
  params: {
    name: string;
    phone: string;
    email: string;
    new_user_id: string;
    new_password?: string;
  }
): Promise<{
  success: boolean;
  profile?: AdminProfile;
  networkError?: boolean;
  error?: string;
}> {
  try {
    const { data, error } = await supabase.rpc('admin_update_profile', {
      p_token: token,
      p_name: params.name,
      p_phone: params.phone,
      p_email: params.email,
      p_new_user_id: params.new_user_id,
      p_new_password: params.new_password || null,
    });

    if (error) {
      return {
        success: false,
        networkError: isNetworkError(error),
        error: error.message,
      };
    }

    const res = data as {
      success?: boolean;
      profile?: AdminProfile;
      error?: string;
    };
    return {
      success: Boolean(res?.success),
      profile: res?.profile,
      error: res?.error,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to fetch';
    return { success: false, networkError: true, error: msg };
  }
}

export async function updateAdminPortrait(
  token: string,
  portraitUrl: string
): Promise<{
  success: boolean;
  needsUpgrade?: boolean;
  networkError?: boolean;
  error?: string;
}> {
  try {
    const { data, error } = await supabase.rpc('admin_update_portrait', {
      p_token: token,
      p_portrait_url: portraitUrl,
    });

    if (error) {
      return {
        success: false,
        needsUpgrade: isMissingSchemaError(error),
        networkError: isNetworkError(error),
        error: error.message,
      };
    }

    const res = data as { success?: boolean; error?: string };
    return {
      success: Boolean(res?.success),
      error: res?.error,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to fetch';
    return { success: false, networkError: true, error: msg };
  }
}

export async function updateAdminVisibility(
  token: string,
  showCreative: boolean,
  showPortfolio: boolean
): Promise<{
  success: boolean;
  needsUpgrade?: boolean;
  networkError?: boolean;
  error?: string;
}> {
  try {
    const { data, error } = await supabase.rpc('admin_update_visibility', {
      p_token: token,
      p_show_creative: showCreative,
      p_show_portfolio: showPortfolio,
    });

    if (error) {
      return {
        success: false,
        needsUpgrade: isMissingSchemaError(error),
        networkError: isNetworkError(error),
        error: error.message,
      };
    }

    const res = data as { success?: boolean; error?: string };
    return {
      success: Boolean(res?.success),
      error: res?.error,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to fetch';
    return { success: false, networkError: true, error: msg };
  }
}

export async function fetchAdminAppointments(token: string): Promise<{
  success: boolean;
  appointments: AppointmentRecord[];
  networkError?: boolean;
  error?: string;
}> {
  try {
    const { data, error } = await supabase.rpc('admin_get_appointments', {
      p_token: token,
    });

    if (error) {
      return {
        success: false,
        appointments: [],
        networkError: isNetworkError(error),
        error: error.message,
      };
    }

    const res = data as {
      success?: boolean;
      appointments?: AppointmentRecord[];
      error?: string;
    };

    return {
      success: Boolean(res?.success),
      appointments: res?.appointments || [],
      error: res?.error,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to fetch';
    return { success: false, appointments: [], networkError: true, error: msg };
  }
}

export async function updateAppointmentStatus(
  token: string,
  id: string,
  status: AppointmentStatus
): Promise<{ success: boolean; networkError?: boolean; error?: string }> {
  try {
    const { data, error } = await supabase.rpc('admin_update_appointment_status', {
      p_token: token,
      p_id: id,
      p_status: status,
    });

    if (error) {
      return {
        success: false,
        networkError: isNetworkError(error),
        error: error.message,
      };
    }
    const res = data as { success?: boolean; error?: string };
    return { success: Boolean(res?.success), error: res?.error };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to fetch';
    return { success: false, networkError: true, error: msg };
  }
}

export async function deleteAppointment(
  token: string,
  id: string
): Promise<{ success: boolean; networkError?: boolean; error?: string }> {
  try {
    const { data, error } = await supabase.rpc('admin_delete_appointment', {
      p_token: token,
      p_id: id,
    });

    if (error) {
      return {
        success: false,
        networkError: isNetworkError(error),
        error: error.message,
      };
    }
    const res = data as { success?: boolean; error?: string };
    return { success: Boolean(res?.success), error: res?.error };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to fetch';
    return { success: false, networkError: true, error: msg };
  }
}

export const SUPABASE_SETUP_SQL = `CREATE EXTENSION IF NOT EXISTS pgcrypto;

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

CREATE TABLE IF NOT EXISTS public.admin_sessions (
  token text PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '24 hours')
);
ALTER TABLE public.admin_sessions ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.admin_login_attempts (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  failed_count integer NOT NULL DEFAULT 0,
  locked_until timestamptz,
  last_attempt_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.admin_login_attempts ENABLE ROW LEVEL SECURITY;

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

NOTIFY pgrst, 'reload schema';`;
