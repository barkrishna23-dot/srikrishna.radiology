import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Lock,
  User,
  Phone,
  Mail,
  KeyRound,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertCircle,
  Calendar,
  Clock,
  Trash2,
  RefreshCw,
  LogOut,
  ShieldCheck,
  Database,
  Copy,
  Check,
  Search,
  Settings,
  ClipboardList,
  ExternalLink,
  Loader2,
  UserPlus,
  Download,
  MessageCircle,
  ImagePlus,
  Layers,
  Sparkles,
  FolderKanban,
} from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { useOwnerProfile } from '../../context/OwnerProfileContext';
import { siteConfig } from '../../data/content';
import { AdminProfile, AppointmentRecord, AppointmentStatus } from '../../types';
import { CreativeView } from './CreativeView';
import { PortfolioView } from './PortfolioView';
import {
  ADMIN_SESSION_STORAGE_KEY,
  SUPABASE_PROJECT_ID,
  SUPABASE_SETUP_SQL,
  SUPABASE_URL,
  checkOwnerInfoSchemaReady,
  deleteAppointment,
  fetchAdminAppointments,
  getAdminStatus,
  isNetworkError,
  loginAdmin,
  logoutAdmin,
  registerFirstAdmin,
  updateAdminPortrait,
  updateAdminProfile,
  updateAdminVisibility,
  updateAppointmentStatus,
} from '../../lib/supabase';
import {
  safeMailtoHref,
  safeTelHref,
  safeWhatsAppHref,
} from '../../lib/security';

type AdminGateState =
  | 'checking'
  | 'connection_error'
  | 'needs_schema'
  | 'register_first_admin'
  | 'login'
  | 'authenticated';

type AdminTab = 'appointments' | 'sections' | 'settings';

export const AdminView: React.FC = () => {
  const { language } = useLanguage();
  const { ownerInfo, refreshOwnerInfo, setLocalOwnerInfo } = useOwnerProfile();
  const isBn = language === 'bn';

  const [gateState, setGateState] = useState<AdminGateState>('checking');
  const [activeTab, setActiveTab] = useState<AdminTab>('appointments');
  const [sessionToken, setSessionToken] = useState<string>('');
  const [profile, setProfile] = useState<AdminProfile | null>(null);

  // SQL Copy state
  const [copiedSql, setCopiedSql] = useState(false);
  const [schemaErrorDetail, setSchemaErrorDetail] = useState('');
  const [connectionErrorDetail, setConnectionErrorDetail] = useState('');

  // Login form state
  const [loginUserId, setLoginUserId] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState('');

  // First-time single admin registration state
  const [regName, setRegName] = useState(siteConfig.ownerName);
  const [regPhone, setRegPhone] = useState(siteConfig.phoneDisplay);
  const [regEmail, setRegEmail] = useState(siteConfig.email);
  const [regUserId, setRegUserId] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');
  const [showRegPassword, setShowRegPassword] = useState(false);

  // Appointments state
  const [appointments, setAppointments] = useState<AppointmentRecord[]>([]);
  const [appointmentsLoading, setAppointmentsLoading] = useState(false);
  const [appointmentsError, setAppointmentsError] = useState('');
  const [appointmentsSuccess, setAppointmentsSuccess] = useState('');
  const [needsSqlUpgradeBanner, setNeedsSqlUpgradeBanner] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | AppointmentStatus>('all');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  // Profile & Credentials Settings state
  const [settingsName, setSettingsName] = useState('');
  const [settingsPhone, setSettingsPhone] = useState('');
  const [settingsEmail, setSettingsEmail] = useState('');
  const [settingsUserId, setSettingsUserId] = useState('');
  const [settingsNewPassword, setSettingsNewPassword] = useState('');
  const [settingsConfirmPassword, setSettingsConfirmPassword] = useState('');
  const [showSettingsPassword, setShowSettingsPassword] = useState(false);
  const [settingsSaving, setSettingsSaving] = useState(false);
  const [settingsError, setSettingsError] = useState('');
  const [settingsSuccess, setSettingsSuccess] = useState('');

  // Cloud Portrait upload state
  const portraitFileRef = useRef<HTMLInputElement>(null);
  const [portraitPreview, setPortraitPreview] = useState<string | null>(null);
  const [portraitSaving, setPortraitSaving] = useState(false);
  const [portraitMessage, setPortraitMessage] = useState('');
  const [portraitNeedsSqlUpgrade, setPortraitNeedsSqlUpgrade] = useState(false);

  // Creative Works & Portfolio Section Visibility Control
  const [visibilitySaving, setVisibilitySaving] = useState(false);
  const [visibilityMessage, setVisibilityMessage] = useState('');
  const [visibilityNeedsSqlUpgrade, setVisibilityNeedsSqlUpgrade] = useState(false);
  const [adminPreviewSection, setAdminPreviewSection] = useState<'none' | 'creative' | 'portfolio'>('none');

  const syncSettingsFields = (p: AdminProfile) => {
    setSettingsName(p.name || '');
    setSettingsPhone(p.phone || '');
    setSettingsEmail(p.email || '');
    setSettingsUserId(p.user_id || '');
    setSettingsNewPassword('');
    setSettingsConfirmPassword('');
    if (p.portrait_url) {
      setPortraitPreview(p.portrait_url);
    } else {
      try {
        const localPhoto = localStorage.getItem('srikrishna_portrait_photo');
        if (localPhoto) setPortraitPreview(localPhoto);
      } catch {
        // ignore
      }
    }
  };

  const handleSessionExpired = useCallback(() => {
    try {
      localStorage.removeItem(ADMIN_SESSION_STORAGE_KEY);
    } catch {
      // ignore
    }
    setSessionToken('');
    setProfile(null);
    setGateState('login');
  }, []);

  const checkUpgradeBanner = useCallback(async () => {
    const health = await checkOwnerInfoSchemaReady();
    setNeedsSqlUpgradeBanner(health.needsUpgrade);
  }, []);

  const loadAppointments = useCallback(async (token: string) => {
    setAppointmentsLoading(true);
    setAppointmentsError('');
    const res = await fetchAdminAppointments(token);
    setAppointmentsLoading(false);
    if (!res.success) {
      if (res.error?.toLowerCase().includes('unauthorized')) {
        handleSessionExpired();
        return;
      }
      setAppointmentsError(
        res.networkError || isNetworkError(res.error)
          ? isBn
            ? 'সুপাবেস সার্ভারে সংযোগ করা যাচ্ছে না। ইন্টারনেট বা প্রোজেক্ট স্ট্যাটাস চেক করুন।'
            : 'Cannot reach Supabase server. Check your internet or project status.'
          : res.error || 'Failed to load appointments.'
      );
      return;
    }
    setAppointments(res.appointments);
  }, [handleSessionExpired, isBn]);

  const checkAdminState = useCallback(async () => {
    setGateState('checking');
    setAuthError('');
    setSchemaErrorDetail('');
    setConnectionErrorDetail('');

    const status = await getAdminStatus();
    if (status.needsSchema) {
      setSchemaErrorDetail(status.error || '');
      setGateState('needs_schema');
      return;
    }

    if (status.networkError || status.error) {
      setConnectionErrorDetail(status.error || 'TypeError: Failed to fetch');
      setGateState('connection_error');
      return;
    }

    if (!status.exists) {
      setGateState('register_first_admin');
      return;
    }

    // Clear any legacy token stored in localStorage (sessions are now kept in memory only)
    try {
      localStorage.removeItem(ADMIN_SESSION_STORAGE_KEY);
    } catch {
      // ignore
    }

    setGateState('login');
  }, []);

  useEffect(() => {
    checkAdminState();
  }, [checkAdminState]);

  const handleCopySql = async () => {
    try {
      await navigator.clipboard.writeText(SUPABASE_SETUP_SQL);
      setCopiedSql(true);
      setTimeout(() => setCopiedSql(false), 2500);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = SUPABASE_SETUP_SQL;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setCopiedSql(true);
      setTimeout(() => setCopiedSql(false), 2500);
    }
  };

  const handleRegisterFirstAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');

    if (!regName.trim() || !regPhone.trim() || !regEmail.trim() || !regUserId.trim()) {
      setAuthError(
        isBn
          ? 'অনুগ্রহ করে নাম, ফোন নম্বর, ইমেল এবং ইউজার আইডি পূরণ করুন।'
          : 'Please fill in Name, Phone Number, Email ID, and User ID.'
      );
      return;
    }
    if (regPassword.length < 8) {
      setAuthError(
        isBn
          ? 'নিরাপত্তার জন্য পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে।'
          : 'Password must be at least 8 characters for security.'
      );
      return;
    }
    if (regPassword !== regConfirmPassword) {
      setAuthError(
        isBn
          ? 'পাসওয়ার্ড এবং কনফার্ম পাসওয়ার্ড মেলেনি।'
          : 'Password and Confirm Password do not match.'
      );
      return;
    }

    setAuthLoading(true);
    const res = await registerFirstAdmin({
      name: regName,
      phone: regPhone,
      email: regEmail,
      user_id: regUserId,
      password: regPassword,
    });
    setAuthLoading(false);

    if (!res.success || !res.token || !res.profile) {
      if (res.networkError || isNetworkError(res.error)) {
        setAuthError(
          isBn
            ? `সুপাবেস সার্ভারে (${SUPABASE_URL}) সংযোগ করা যাচ্ছে না। প্রোজেক্টটি Paused থাকলে Resume করুন অথবা ইন্টারনেট/VPN/Ad-blocker চেক করে আবার চেষ্টা করুন।`
            : `Cannot connect to Supabase (${SUPABASE_URL}). Resume the project if paused, or check your network/VPN/ad-blocker and try again.`
        );
        return;
      }
      setAuthError(
        res.error ||
          (isBn ? 'অ্যাডমিন অ্যাকাউন্ট তৈরি করা যায়নি।' : 'Failed to create admin account.')
      );
      return;
    }

    setSessionToken(res.token);
    setProfile(res.profile);
    syncSettingsFields(res.profile);
    setGateState('authenticated');
    loadAppointments(res.token);
    refreshOwnerInfo();
    checkUpgradeBanner();
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');

    if (!loginUserId.trim() || !loginPassword) {
      setAuthError(
        isBn
          ? 'অনুগ্রহ করে আপনার ইউজার আইডি ও পাসওয়ার্ড দিন।'
          : 'Please enter your User ID and Password.'
      );
      return;
    }

    setAuthLoading(true);
    const res = await loginAdmin(loginUserId, loginPassword);
    setAuthLoading(false);

    if (!res.success || !res.token || !res.profile) {
      if (res.networkError || isNetworkError(res.error)) {
        setAuthError(
          isBn
            ? `সুপাবেস সার্ভারে (${SUPABASE_URL}) সংযোগ করা যাচ্ছে না। প্রোজেক্টটি Paused থাকলে Resume করুন অথবা ইন্টারনেট/VPN/Ad-blocker চেক করে আবার চেষ্টা করুন।`
            : `Cannot connect to Supabase (${SUPABASE_URL}). Resume the project if paused, or check your network/VPN/ad-blocker and try again.`
        );
        return;
      }
      setAuthError(
        res.error ||
          (isBn
            ? 'ইউজার আইডি অথবা পাসওয়ার্ড ভুল হয়েছে।'
            : 'Invalid User ID or Password.')
      );
      return;
    }

    setSessionToken(res.token);
    setProfile(res.profile);
    syncSettingsFields(res.profile);
    setLoginPassword('');
    setGateState('authenticated');
    loadAppointments(res.token);
    refreshOwnerInfo();
    checkUpgradeBanner();
  };

  const handleLogout = async () => {
    if (sessionToken) {
      await logoutAdmin(sessionToken);
    }
    try {
      localStorage.removeItem(ADMIN_SESSION_STORAGE_KEY);
    } catch {
      // ignore
    }
    setSessionToken('');
    setProfile(null);
    setAppointments([]);
    setGateState('login');
  };

  const handleStatusChange = async (id: string, newStatus: AppointmentStatus) => {
    if (!sessionToken) return;
    setAppointmentsError('');
    setAppointmentsSuccess('');
    setUpdatingId(id);
    const res = await updateAppointmentStatus(sessionToken, id, newStatus);
    setUpdatingId(null);
    if (!res.success) {
      if (res.error?.toLowerCase().includes('unauthorized')) {
        handleSessionExpired();
        return;
      }
      setAppointmentsError(
        res.networkError || isNetworkError(res.error)
          ? isBn
            ? 'স্ট্যাটাস সেভ করা যায়নি — সুপাবেস সার্ভারে সংযোগ হচ্ছে না।'
            : 'Could not save status — unable to reach Supabase.'
          : res.error || (isBn ? 'স্ট্যাটাস আপডেট ব্যর্থ হয়েছে।' : 'Failed to update status.')
      );
      return;
    }
    setAppointments((prev) =>
      prev.map((a) => (a.id === id ? { ...a, status: newStatus } : a))
    );
    setAppointmentsSuccess(
      isBn
        ? `অ্যাপয়েন্টমেন্ট স্ট্যাটাস সফলভাবে "${newStatus}" হিসেবে Supabase-এ সেভ হয়েছে।`
        : `Appointment status saved to Supabase as "${newStatus}".`
    );
    setTimeout(() => setAppointmentsSuccess(''), 3000);
  };

  const handleDeleteAppointment = async (id: string) => {
    if (!sessionToken) return;
    setAppointmentsError('');
    setAppointmentsSuccess('');
    setUpdatingId(id);
    const res = await deleteAppointment(sessionToken, id);
    setUpdatingId(null);
    setConfirmDeleteId(null);
    if (!res.success) {
      if (res.error?.toLowerCase().includes('unauthorized')) {
        handleSessionExpired();
        return;
      }
      setAppointmentsError(
        res.networkError || isNetworkError(res.error)
          ? isBn
            ? 'ডিলিট করা যায়নি — সুপাবেস সার্ভারে সংযোগ হচ্ছে না।'
            : 'Could not delete — unable to reach Supabase.'
          : res.error || (isBn ? 'ডিলিট ব্যর্থ হয়েছে।' : 'Failed to delete appointment.')
      );
      return;
    }
    setAppointments((prev) => prev.filter((a) => a.id !== id));
    setAppointmentsSuccess(
      isBn
        ? 'অ্যাপয়েন্টমেন্ট রেকর্ডটি Supabase থেকে মুছে ফেলা হয়েছে।'
        : 'Appointment deleted from Supabase.'
    );
    setTimeout(() => setAppointmentsSuccess(''), 3000);
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSettingsError('');
    setSettingsSuccess('');

    if (
      !settingsName.trim() ||
      !settingsPhone.trim() ||
      !settingsEmail.trim() ||
      !settingsUserId.trim()
    ) {
      setSettingsError(
        isBn
          ? 'নাম, ফোন নম্বর, ইমেল আইডি এবং নতুন ইউজার আইডি অবশ্যই পূরণ করতে হবে।'
          : 'Name, Ph Number, Email ID, and New User ID are required.'
      );
      return;
    }

    if (settingsNewPassword || settingsConfirmPassword) {
      if (settingsNewPassword.length < 8) {
        setSettingsError(
          isBn
            ? 'নিরাপত্তার জন্য নতুন পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে।'
            : 'New Password must be at least 8 characters for security.'
        );
        return;
      }
      if (settingsNewPassword !== settingsConfirmPassword) {
        setSettingsError(
          isBn
            ? 'নতুন পাসওয়ার্ড ও কনফার্ম পাসওয়ার্ড মেলেনি।'
            : 'New Password and Confirm Password do not match.'
        );
        return;
      }
    }

    setSettingsSaving(true);
    const res = await updateAdminProfile(sessionToken, {
      name: settingsName,
      phone: settingsPhone,
      email: settingsEmail,
      new_user_id: settingsUserId,
      new_password: settingsNewPassword || undefined,
    });
    setSettingsSaving(false);

    if (!res.success || !res.profile) {
      if (res.error?.toLowerCase().includes('unauthorized')) {
        handleSessionExpired();
        return;
      }
      setSettingsError(
        res.networkError || isNetworkError(res.error)
          ? isBn
            ? 'সুপাবেস সার্ভারে সংযোগ হচ্ছে না — প্রোফাইল ও পাসওয়ার্ড সেভ করা যায়নি।'
            : 'Cannot reach Supabase server — profile and password were not saved.'
          : res.error ||
              (isBn
                ? 'সুপাবেস ডাটাবেসে আপডেট করা যায়নি।'
                : 'Failed to update Supabase database.')
      );
      return;
    }

    setProfile(res.profile);
    syncSettingsFields(res.profile);
    setLocalOwnerInfo({
      name: res.profile.name,
      phone: res.profile.phone,
      email: res.profile.email,
    });
    refreshOwnerInfo();
    setSettingsSuccess(
      isBn
        ? 'সফলভাবে সুপাবেস (admin_account) ডাটাবেসে আপডেট হয়েছে! এখন যেকোনো Chrome ব্রাউজার বা ডিভাইস থেকে নতুন ইউজার আইডি ও পাসওয়ার্ড দিয়ে লগইন করতে পারবেন।'
        : 'Successfully updated in Supabase (admin_account) database! You can now log in from any Chrome browser or device using your updated User ID and Password.'
    );
  };

  // Compress & upload portrait photo to Supabase admin_account.portrait_url
  const handleCloudPortraitUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPortraitMessage('');
    setPortraitNeedsSqlUpgrade(false);

    const reader = new FileReader();
    reader.onload = (ev) => {
      const rawDataUrl = ev.target?.result as string;
      if (!rawDataUrl) return;

      const img = new Image();
      img.onload = async () => {
        const maxWidth = 360;
        const maxHeight = 450;
        let width = img.width;
        let height = img.height;

        if (width > maxWidth || height > maxHeight) {
          const ratio = Math.min(maxWidth / width, maxHeight / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, width, height);
        const compressedUrl = canvas.toDataURL('image/jpeg', 0.85);

        setPortraitPreview(compressedUrl);
        try {
          localStorage.setItem('srikrishna_portrait_photo', compressedUrl);
        } catch {
          // ignore
        }
        setLocalOwnerInfo({ portrait_url: compressedUrl });

        setPortraitSaving(true);
        const res = await updateAdminPortrait(sessionToken, compressedUrl);
        setPortraitSaving(false);

        if (!res.success) {
          if (res.error?.toLowerCase().includes('unauthorized')) {
            handleSessionExpired();
            return;
          }
          if (res.needsUpgrade) {
            setPortraitNeedsSqlUpgrade(true);
            setNeedsSqlUpgradeBanner(true);
            setPortraitMessage(
              isBn
                ? 'এই ব্রাউজারে ছবি সেভ হয়েছে, তবে সব ডিভাইসে সিঙ্ক করতে নিচের ১-ক্লিক SQL আপডেটটি Supabase-এ Run করুন।'
                : 'Saved locally. Run the 1-click SQL update below in Supabase to sync this photo across all devices.'
            );
          } else {
            setPortraitMessage(
              res.networkError || isNetworkError(res.error)
                ? isBn
                  ? 'সুপাবেস সার্ভারে সংযোগ হচ্ছে না — ছবিটি ক্লাউডে সেভ হয়নি।'
                  : 'Cannot reach Supabase — photo was not saved to the cloud.'
                : res.error || 'Could not save photo to cloud.'
            );
          }
          return;
        }

        refreshOwnerInfo();
        setPortraitMessage(
          isBn
            ? 'ছবিটি সফলভাবে Supabase ক্লাউডে সেভ হয়েছে — এখন যেকোনো মোবাইল বা Chrome থেকে দেখাবে!'
            : 'Portrait photo saved to Supabase cloud — synced across all browsers and devices!'
        );
      };
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
  };

  const handleToggleSectionVisibility = async (
    target: 'creative' | 'portfolio',
    nextValue: boolean
  ) => {
    const nextCreative = target === 'creative' ? nextValue : ownerInfo.show_creative;
    const nextPortfolio = target === 'portfolio' ? nextValue : ownerInfo.show_portfolio;

    setVisibilityMessage('');
    setVisibilityNeedsSqlUpgrade(false);
    setLocalOwnerInfo({
      show_creative: nextCreative,
      show_portfolio: nextPortfolio,
    });

    if (!sessionToken) return;
    setVisibilitySaving(true);
    const res = await updateAdminVisibility(sessionToken, nextCreative, nextPortfolio);
    setVisibilitySaving(false);

    if (!res.success) {
      if (res.error?.toLowerCase().includes('unauthorized')) {
        handleSessionExpired();
        return;
      }
      if (res.needsUpgrade) {
        setVisibilityNeedsSqlUpgrade(true);
        setNeedsSqlUpgradeBanner(true);
        setVisibilityMessage(
          isBn
            ? 'এই ব্রাউজারে সেটিংস সেভ হয়েছে, তবে সব ভিজিটর ও মোবাইল/Chrome-এ সিঙ্ক করতে নিচের ১-ক্লিক আপগ্রেড SQL-টি Supabase-এ Run করুন।'
            : 'Saved on this browser. Run the 1-click SQL upgrade below in Supabase to sync visibility across all visitors and devices.'
        );
      } else {
        setVisibilityMessage(
          res.networkError || isNetworkError(res.error)
            ? isBn
              ? 'সুপাবেস সার্ভারে সংযোগ হচ্ছে না — এই সেটিংসটি ক্লাউডে সেভ হয়নি।'
              : 'Cannot reach Supabase — visibility setting was not saved to the cloud.'
            : res.error || 'Could not update visibility in Supabase.'
        );
      }
      return;
    }

    refreshOwnerInfo();
    setVisibilityMessage(
      isBn
        ? nextValue
          ? 'সেকশনটি এখন সবার জন্য অন (Show) করা হয়েছে এবং Supabase-এ সেভ হয়েছে।'
          : 'সেকশনটি এখন পাবলিক থেকে হাইড (অফ) করা হয়েছে — শুধুমাত্র অ্যাডমিন প্যানেলের ভিতরেই থাকবে।'
        : nextValue
        ? 'Section is now visible publicly and saved to Supabase.'
        : 'Section is now hidden from public visitors — accessible only inside Admin Panel.'
    );
  };

  const buildWhatsAppLink = (appt: AppointmentRecord) => {
    const statusLabel =
      appt.status === 'confirmed'
        ? 'Confirmed'
        : appt.status === 'completed'
        ? 'Completed'
        : appt.status === 'cancelled'
        ? 'Cancelled'
        : 'Received (Pending)';
    const msg = `নমস্কার ${appt.patient_name},\nআপনার "${appt.service_type}" অ্যাপয়েন্টমেন্টের স্ট্যাটাস: *${statusLabel}*।\n${
      appt.preferred_date ? `তারিখ: ${appt.preferred_date}\n` : ''
    }${appt.preferred_time ? `সময়: ${appt.preferred_time}\n` : ''}ধন্যবাদ — ${
      profile?.name || siteConfig.ownerName
    } (${profile?.phone || siteConfig.phoneDisplay})`;
    return safeWhatsAppHref(appt.phone, msg);
  };

  const handleExportCsv = () => {
    const headers = [
      'Booking Ref',
      'Patient Name',
      'Phone',
      'Email',
      'Service / Scan Type',
      'Preferred Date',
      'Preferred Time',
      'Status',
      'Notes',
      'Submitted At',
    ];
    const escapeCsv = (val: string | null | undefined) => {
      const s = String(val ?? '').replace(/"/g, '""');
      return `"${s}"`;
    };
    const rows = filteredAppointments.map((a) =>
      [
        escapeCsv(a.booking_ref || a.id.slice(0, 8)),
        escapeCsv(a.patient_name),
        escapeCsv(a.phone),
        escapeCsv(a.email),
        escapeCsv(a.service_type),
        escapeCsv(a.preferred_date),
        escapeCsv(a.preferred_time),
        escapeCsv(a.status),
        escapeCsv(a.notes),
        escapeCsv(a.created_at),
      ].join(',')
    );
    const csvContent = '\uFEFF' + [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const dateStr = new Date().toISOString().slice(0, 10);
    link.href = url;
    link.download = `appointments_${dateStr}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const filteredAppointments = appointments.filter((item) => {
    const matchesStatus = statusFilter === 'all' || item.status === statusFilter;
    const q = searchQuery.trim().toLowerCase();
    const matchesQuery =
      !q ||
      item.patient_name.toLowerCase().includes(q) ||
      item.phone.toLowerCase().includes(q) ||
      (item.email || '').toLowerCase().includes(q) ||
      (item.booking_ref || '').toLowerCase().includes(q) ||
      item.service_type.toLowerCase().includes(q) ||
      (item.notes || '').toLowerCase().includes(q);
    return matchesStatus && matchesQuery;
  });

  const stats = {
    total: appointments.length,
    pending: appointments.filter((a) => a.status === 'pending').length,
    confirmed: appointments.filter((a) => a.status === 'confirmed').length,
    completed: appointments.filter((a) => a.status === 'completed').length,
  };

  const formatDate = (iso: string) => {
    try {
      return new Date(iso).toLocaleString(isBn ? 'bn-BD' : 'en-IN', {
        dateStyle: 'medium',
        timeStyle: 'short',
      });
    } catch {
      return iso;
    }
  };

  const getStatusBadgeClass = (status: AppointmentStatus) => {
    switch (status) {
      case 'confirmed':
        return 'bg-[#42D8D5]/15 text-[#42D8D5] border-[#42D8D5]/40';
      case 'completed':
        return 'bg-emerald-500/15 text-emerald-400 border-emerald-500/40';
      case 'cancelled':
        return 'bg-rose-500/15 text-rose-400 border-rose-500/40';
      default:
        return 'bg-[#FF873B]/15 text-[#FF873B] border-[#FF873B]/40';
    }
  };

  return (
    <div className="w-full py-6 md:py-10 max-w-[1150px] mx-auto space-y-8 animate-fade-in">
      {/* Breadcrumb */}
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div className="flex items-center gap-2 text-xs font-mono-tech text-[#42D8D5]">
          <span className="text-[#E2E8F5]/50">HOME</span>
          <span>/</span>
          <span>ADMIN PORTAL</span>
        </div>
        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-mono-tech bg-[#151D38] text-[#42D8D5] border border-[#42D8D5]/30">
          <Database className="w-3 h-3" />
          <span>Supabase: {SUPABASE_PROJECT_ID}</span>
        </div>
      </div>

      {/* Checking State */}
      {gateState === 'checking' && (
        <div className="rounded-2xl bg-[#151D38] border border-[#20284A] p-12 flex flex-col items-center justify-center gap-4 text-center shadow-xl">
          <Loader2 className="w-8 h-8 text-[#42D8D5] animate-spin" />
          <p className="text-sm text-[#E2E8F5]/80 font-bengali">
            {isBn
              ? 'সুপাবেস লাইভ ডাটাবেসের সাথে সংযোগ যাচাই করা হচ্ছে...'
              : 'Verifying live connection with Supabase database...'}
          </p>
        </div>
      )}

      {/* Supabase Unreachable / Connection Error State */}
      {gateState === 'connection_error' && (
        <div className="max-w-xl mx-auto rounded-2xl bg-[#151D38] border border-rose-500/40 p-6 sm:p-8 space-y-5 shadow-2xl">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-xl bg-rose-500/15 border border-rose-500/40 flex items-center justify-center text-rose-300 shrink-0">
              <AlertCircle className="w-5 h-5" />
            </div>
            <div className="space-y-1.5">
              <h1 className="text-xl sm:text-2xl font-bold text-white font-bengali">
                {isBn
                  ? 'সুপাবেস ডাটাবেসের সাথে সংযোগ হচ্ছে না'
                  : 'Cannot Connect to Supabase Database'}
              </h1>
              <p className="text-xs sm:text-sm text-[#E2E8F5]/80 font-bengali leading-relaxed">
                {isBn
                  ? `আপনার ব্রাউজার থেকে সুপাবেস সার্ভারে (${SUPABASE_PROJECT_ID}) পৌঁছানো যাচ্ছে না, তাই এখন অ্যাডমিন রেজিস্ট্রেশন বা লগইন করা যাচ্ছে না।`
                  : `Your browser cannot reach the Supabase server (${SUPABASE_PROJECT_ID}), so admin registration and login cannot complete right now.`}
              </p>
            </div>
          </div>

          <div className="rounded-xl bg-[#0B1026] border border-[#20284A] p-4 space-y-2.5 text-xs sm:text-sm font-bengali text-[#E2E8F5]/85">
            <p className="font-semibold text-[#42D8D5]">
              {isBn ? 'সম্ভাব্য কারণ ও সমাধান:' : 'Likely Causes & Fixes:'}
            </p>
            <ul className="list-disc pl-5 space-y-1.5">
              <li>
                {isBn
                  ? 'Supabase Dashboard-এ গিয়ে প্রোজেক্টটি Paused থাকলে Restore / Resume করুন।'
                  : 'Open your Supabase Dashboard and restore/resume the project if it is paused.'}
              </li>
              <li>
                {isBn
                  ? 'VPN, Ad-blocker বা ফায়ারওয়াল বন্ধ করে অথবা মোবাইল ডেটা/ভিন্ন নেটওয়ার্কে চেষ্টা করুন।'
                  : 'Disable VPN/ad-blocker or try switching to mobile data / another network.'}
              </li>
              <li>
                {isBn
                  ? 'নতুন Supabase প্রোজেক্ট ব্যবহার করতে চাইলে তার নতুন URL ও Publishable Key আপডেট করতে হবে।'
                  : 'If you switched to a new Supabase project, update its URL and Publishable Key.'}
              </li>
            </ul>
            {connectionErrorDetail && (
              <p className="pt-2 border-t border-[#20284A] text-[11px] font-mono-tech text-rose-300 break-all">
                URL: {SUPABASE_URL} | Error: {connectionErrorDetail}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={checkAdminState}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#283E86] hover:bg-[#324db0] text-white border border-[#42D8D5]/40 font-semibold text-xs sm:text-sm transition-all cursor-pointer"
            >
              <RefreshCw className="w-4 h-4 text-[#42D8D5]" />
              <span>{isBn ? 'পুনরায় চেষ্টা করুন' : 'Retry Connection'}</span>
            </button>

            <a
              href={`https://supabase.com/dashboard/project/${SUPABASE_PROJECT_ID}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#0B1026] hover:bg-[#20284A] text-white border border-[#20284A] hover:border-[#42D8D5]/50 font-semibold text-xs sm:text-sm transition-all"
            >
              <ExternalLink className="w-4 h-4 text-[#42D8D5]" />
              <span>
                {isBn ? 'Supabase Dashboard খুলুন' : 'Open Supabase Dashboard'}
              </span>
            </a>
          </div>
        </div>
      )}

      {/* Needs Schema Setup State */}
      {gateState === 'needs_schema' && (
        <div className="rounded-2xl bg-[#151D38] border border-[#FF873B]/40 p-6 sm:p-8 space-y-6 shadow-2xl">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-xl bg-[#FF873B]/15 border border-[#FF873B]/40 flex items-center justify-center text-[#FF873B] shrink-0">
              <Database className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <h1 className="text-xl sm:text-2xl font-bold text-white font-bengali">
                {isBn
                  ? 'প্রথমবার সুপাবেস টেবিল সেটআপ করুন (১-স্টেপ SQL)'
                  : 'One-Time Supabase Database Setup (1-Step SQL)'}
              </h1>
              <p className="text-xs sm:text-sm text-[#E2E8F5]/80 font-bengali leading-relaxed">
                {isBn
                  ? `আপনার Supabase প্রোজেক্টে (${SUPABASE_PROJECT_ID}) এখনো appointments এবং admin_account টেবিল তৈরি করা হয়নি। নিচের SQL কোডটি কপি করে Supabase SQL Editor-এ পেস্ট করে Run করুন, তারপর "পুনরায় যাচাই করুন" বাটনে ক্লিক করুন।`
                  : `The appointments and admin_account tables do not exist yet in your Supabase project (${SUPABASE_PROJECT_ID}). Copy the SQL below, run it once in your Supabase SQL Editor, and click "Verify Connection".`}
              </p>
              {schemaErrorDetail && (
                <p className="text-[11px] font-mono-tech text-[#FF873B]/90 pt-1">
                  Status: {schemaErrorDetail}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleCopySql}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#42D8D5] hover:bg-[#5eead4] text-[#0B1026] font-bold text-xs sm:text-sm transition-all shadow-md cursor-pointer"
            >
              {copiedSql ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              <span>
                {copiedSql
                  ? isBn
                    ? 'SQL কপি হয়েছে!'
                    : 'SQL Copied!'
                  : isBn
                  ? 'সম্পূর্ণ SQL কোড কপি করুন'
                  : 'Copy Complete SQL Script'}
              </span>
            </button>

            <a
              href={`https://supabase.com/dashboard/project/${SUPABASE_PROJECT_ID}/sql/new`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#0B1026] hover:bg-[#20284A] text-white border border-[#20284A] hover:border-[#42D8D5]/50 font-semibold text-xs sm:text-sm transition-all"
            >
              <ExternalLink className="w-4 h-4 text-[#42D8D5]" />
              <span>{isBn ? 'Supabase SQL Editor খুলুন' : 'Open Supabase SQL Editor'}</span>
            </a>

            <button
              type="button"
              onClick={checkAdminState}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#283E86] hover:bg-[#324db0] text-white border border-[#42D8D5]/40 font-semibold text-xs sm:text-sm transition-all cursor-pointer"
            >
              <RefreshCw className="w-4 h-4 text-[#42D8D5]" />
              <span>{isBn ? 'পুনরায় যাচাই করুন' : 'Verify Connection'}</span>
            </button>
          </div>

          <pre className="w-full max-h-72 overflow-auto rounded-xl bg-[#0B1026] border border-[#20284A] p-4 text-[11px] font-mono-tech text-[#E2E8F5]/85 leading-relaxed">
            {SUPABASE_SETUP_SQL}
          </pre>
        </div>
      )}

      {/* One-Time Single Admin Registration (Locked permanently after 1st admin is created) */}
      {gateState === 'register_first_admin' && (
        <div className="max-w-lg mx-auto rounded-2xl bg-[#151D38] border border-[#42D8D5]/40 p-6 sm:p-8 space-y-6 shadow-2xl">
          <div className="space-y-2 text-center">
            <div className="w-12 h-12 rounded-2xl bg-[#42D8D5]/15 border border-[#42D8D5]/40 flex items-center justify-center text-[#42D8D5] mx-auto">
              <UserPlus className="w-6 h-6" />
            </div>
            <h1 className="text-2xl font-bold text-white font-bengali">
              {isBn
                ? 'একমাত্র অ্যাডমিন অ্যাকাউন্ট তৈরি করুন'
                : 'Create Single Admin Account'}
            </h1>
            <p className="text-xs sm:text-sm text-[#E2E8F5]/75 font-bengali leading-relaxed">
              {isBn
                ? 'এটি ওনারের একমাত্র অ্যাডমিন অ্যাকাউন্ট সেটআপ। একবার সেভ হয়ে গেলে আর কেউ নতুন অ্যাকাউন্ট খুলতে পারবে না—শুধুমাত্র এই ইউজার আইডি ও পাসওয়ার্ড দিয়েই লগইন করা যাবে।'
                : 'One-time setup for the single owner admin account. Once created, public registration is permanently locked and only this User ID & Password can log in.'}
            </p>
          </div>

          <form onSubmit={handleRegisterFirstAdmin} className="space-y-4">
            <div>
              <label className="block text-xs font-mono-tech text-[#E2E8F5]/80 mb-1">
                {isBn ? 'নাম (Name) *' : 'Name *'}
              </label>
              <input
                type="text"
                value={regName}
                onChange={(e) => setRegName(e.target.value)}
                className="w-full px-4 py-2.5 rounded-xl bg-[#0B1026] border border-[#20284A] focus:border-[#42D8D5] focus:outline-none text-white text-sm"
                required
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-mono-tech text-[#E2E8F5]/80 mb-1">
                  {isBn ? 'ফোন নম্বর (Ph Number) *' : 'Ph Number *'}
                </label>
                <input
                  type="text"
                  value={regPhone}
                  onChange={(e) => setRegPhone(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl bg-[#0B1026] border border-[#20284A] focus:border-[#42D8D5] focus:outline-none text-white text-sm"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-mono-tech text-[#E2E8F5]/80 mb-1">
                  {isBn ? 'ইমেল আইডি (Email ID) *' : 'Email ID *'}
                </label>
                <input
                  type="email"
                  value={regEmail}
                  onChange={(e) => setRegEmail(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl bg-[#0B1026] border border-[#20284A] focus:border-[#42D8D5] focus:outline-none text-white text-sm"
                  required
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-mono-tech text-[#E2E8F5]/80 mb-1">
                {isBn ? 'ইউজার আইডি (User ID) *' : 'User ID *'}
              </label>
              <input
                type="text"
                value={regUserId}
                onChange={(e) => setRegUserId(e.target.value)}
                placeholder={isBn ? 'যেমন: srikrishna_admin' : 'e.g. srikrishna_admin'}
                className="w-full px-4 py-2.5 rounded-xl bg-[#0B1026] border border-[#20284A] focus:border-[#42D8D5] focus:outline-none text-white text-sm"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-mono-tech text-[#E2E8F5]/80 mb-1">
                {isBn ? 'পাসওয়ার্ড (Password) *' : 'Password *'}
              </label>
              <div className="relative">
                <input
                  type={showRegPassword ? 'text' : 'password'}
                  value={regPassword}
                  onChange={(e) => setRegPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-4 py-2.5 pr-11 rounded-xl bg-[#0B1026] border border-[#20284A] focus:border-[#42D8D5] focus:outline-none text-white text-sm"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowRegPassword((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#E2E8F5]/50 hover:text-[#42D8D5]"
                  aria-label="Toggle password visibility"
                >
                  {showRegPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-mono-tech text-[#E2E8F5]/80 mb-1">
                {isBn ? 'পাসওয়ার্ড নিশ্চিত করুন (Confirm Password) *' : 'Confirm Password *'}
              </label>
              <input
                type={showRegPassword ? 'text' : 'password'}
                value={regConfirmPassword}
                onChange={(e) => setRegConfirmPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full px-4 py-2.5 rounded-xl bg-[#0B1026] border border-[#20284A] focus:border-[#42D8D5] focus:outline-none text-white text-sm"
                required
              />
            </div>

            {authError && (
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/40 text-xs text-rose-300 flex items-center gap-2 font-bengali">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{authError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={authLoading}
              className="w-full py-3 px-6 rounded-xl bg-[#283E86] hover:bg-[#324db0] disabled:opacity-60 text-white font-semibold text-sm transition-all flex items-center justify-center gap-2 border border-[#42D8D5]/40 shadow-lg cursor-pointer"
            >
              {authLoading ? (
                <Loader2 className="w-4 h-4 animate-spin text-[#42D8D5]" />
              ) : (
                <ShieldCheck className="w-4 h-4 text-[#42D8D5]" />
              )}
              <span>
                {isBn
                  ? 'অ্যাডমিন অ্যাকাউন্ট সেভ ও লগইন করুন'
                  : 'Register Single Admin & Login'}
              </span>
            </button>
          </form>
        </div>
      )}

      {/* Admin Login Gate (ONLY Login — no public sign up) */}
      {gateState === 'login' && (
        <div className="max-w-md mx-auto rounded-2xl bg-[#151D38] border border-[#20284A] p-6 sm:p-8 space-y-6 shadow-2xl">
          <div className="space-y-2 text-center">
            <div className="w-12 h-12 rounded-2xl bg-[#42D8D5]/10 border border-[#42D8D5]/30 flex items-center justify-center text-[#42D8D5] mx-auto">
              <Lock className="w-6 h-6" />
            </div>
            <h1 className="text-2xl font-bold text-white font-bengali">
              {isBn ? 'অ্যাডমিন লগইন (শুধুমাত্র ওনার)' : 'Admin Login (Owner Only)'}
            </h1>
            <p className="text-xs sm:text-sm text-[#E2E8F5]/75 font-bengali leading-relaxed">
              {isBn
                ? 'এই প্যানেলটি শুধুমাত্র ১ জন অ্যাডমিনের জন্য সংরক্ষিত। সুপাবেস লাইভ ডাটাবেস থেকে যাচাই করে লগইন করুন।'
                : 'Restricted to the single registered admin account. Verified live against Supabase database.'}
            </p>
          </div>

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label
                htmlFor="admin-login-userid"
                className="block text-xs font-mono-tech text-[#E2E8F5]/80 mb-1.5"
              >
                {isBn ? 'ইউজার আইডি (User ID)' : 'User ID'}
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-[#42D8D5] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="admin-login-userid"
                  type="text"
                  autoComplete="username"
                  value={loginUserId}
                  onChange={(e) => setLoginUserId(e.target.value)}
                  placeholder={isBn ? 'আপনার ইউজার আইডি লিখুন' : 'Enter your User ID'}
                  className="w-full pl-10 pr-4 py-3 rounded-xl bg-[#0B1026] border border-[#20284A] focus:border-[#42D8D5] focus:outline-none focus:ring-1 focus:ring-[#42D8D5] text-white text-sm"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="admin-login-password"
                className="block text-xs font-mono-tech text-[#E2E8F5]/80 mb-1.5"
              >
                {isBn ? 'পাসওয়ার্ড (Password)' : 'Password'}
              </label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-[#FF873B] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="admin-login-password"
                  type={showLoginPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pl-10 pr-11 py-3 rounded-xl bg-[#0B1026] border border-[#20284A] focus:border-[#42D8D5] focus:outline-none focus:ring-1 focus:ring-[#42D8D5] text-white text-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowLoginPassword((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#E2E8F5]/50 hover:text-[#42D8D5]"
                  aria-label="Toggle password visibility"
                >
                  {showLoginPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            {authError && (
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/40 text-xs text-rose-300 flex items-center gap-2 font-bengali">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{authError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={authLoading}
              className="w-full py-3.5 px-6 rounded-xl bg-[#283E86] hover:bg-[#324db0] disabled:opacity-60 text-white font-semibold text-sm transition-all flex items-center justify-center gap-2 border border-[#42D8D5]/40 shadow-lg cursor-pointer"
            >
              {authLoading ? (
                <Loader2 className="w-4 h-4 animate-spin text-[#42D8D5]" />
              ) : (
                <Lock className="w-4 h-4 text-[#42D8D5]" />
              )}
              <span>{isBn ? 'লগইন করুন (Login)' : 'Login to Dashboard'}</span>
            </button>
          </form>

          <div className="pt-3 border-t border-[#20284A] text-center">
            <p className="text-[11px] text-[#E2E8F5]/55 font-bengali">
              {isBn
                ? 'সিঙ্গেল-অ্যাডমিন প্রোটেকশন সক্রিয় — অন্য কেউ অ্যাকাউন্ট তৈরি বা প্রবেশ করতে পারবে না।'
                : 'Single-Admin Protection Active — Only 1 owner account is permitted.'}
            </p>
          </div>
        </div>
      )}

      {/* Authenticated Admin Dashboard */}
      {gateState === 'authenticated' && profile && (
        <div className="space-y-6">
          {/* Top Admin Header Bar */}
          <div className="rounded-2xl bg-[#151D38] border border-[#20284A] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xl">
            <div className="space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-mono-tech bg-[#42D8D5]/15 text-[#42D8D5] border border-[#42D8D5]/30">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>SINGLE ADMIN SESSION</span>
                </span>
                <span className="text-xs font-mono-tech text-[#E2E8F5]/60">
                  @{profile.user_id}
                </span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-bold text-white font-bengali">
                {isBn
                  ? `স্বাগতম, ${profile.name}`
                  : `Welcome, ${profile.name}`}
              </h1>
              <p className="text-xs text-[#E2E8F5]/70 font-mono-tech">
                {profile.phone} • {profile.email}
              </p>
            </div>

            <div className="flex items-center gap-2.5 flex-wrap">
              <button
                type="button"
                onClick={() => loadAppointments(sessionToken)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0B1026] hover:bg-[#20284A] border border-[#20284A] hover:border-[#42D8D5]/40 text-xs font-semibold text-white transition-all cursor-pointer"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 text-[#42D8D5] ${
                    appointmentsLoading ? 'animate-spin' : ''
                  }`}
                />
                <span>{isBn ? 'রিফ্রেশ' : 'Refresh'}</span>
              </button>

              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-xs font-semibold text-rose-300 transition-all cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>{isBn ? 'লগআউট' : 'Logout'}</span>
              </button>
            </div>
          </div>

          {/* 1-Click Schema Upgrade Banner if newer RPCs are missing */}
          {needsSqlUpgradeBanner && (
            <div className="rounded-2xl bg-[#151D38] border border-[#FF873B]/50 p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-lg">
              <div className="flex items-start gap-3">
                <Database className="w-5 h-5 text-[#FF873B] shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="text-sm font-bold text-white font-bengali">
                    {isBn
                      ? 'Supabase ডাটাবেসে নতুন আপডেট বাকি আছে (১-ক্লিক ফিক্স)'
                      : 'Supabase Database Upgrade Needed (1-Click Fix)'}
                  </p>
                  <p className="text-xs text-[#E2E8F5]/80 font-bengali leading-relaxed">
                    {isBn
                      ? 'প্রোফাইল সিঙ্ক, পোর্ট্রেট, ক্রিয়েটিভ/পোর্টফোলিও কন্ট্রোল ও বুকিং স্ট্যাটাস চেক ত্রুটি ছাড়া চালাতে নিচের SQL কোডটি কপি করে Supabase SQL Editor-এ একবার Run করুন।'
                      : 'To prevent errors when syncing profile, portrait, section visibility, and booking status checks, copy and run the SQL script once in Supabase SQL Editor.'}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleCopySql}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#42D8D5] hover:bg-[#5eead4] text-[#0B1026] font-bold text-xs cursor-pointer"
                >
                  {copiedSql ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedSql ? (isBn ? 'কপি হয়েছে!' : 'Copied!') : isBn ? 'SQL কপি' : 'Copy SQL'}</span>
                </button>
                <a
                  href={`https://supabase.com/dashboard/project/${SUPABASE_PROJECT_ID}/sql/new`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0B1026] hover:bg-[#20284A] text-white border border-[#20284A] font-semibold text-xs"
                >
                  <ExternalLink className="w-3.5 h-3.5 text-[#42D8D5]" />
                  <span>{isBn ? 'SQL Editor' : 'SQL Editor'}</span>
                </a>
                <button
                  type="button"
                  onClick={checkUpgradeBanner}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#283E86] hover:bg-[#324db0] text-white border border-[#42D8D5]/40 font-semibold text-xs cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5 text-[#42D8D5]" />
                  <span>{isBn ? 'যাচাই' : 'Verify'}</span>
                </button>
              </div>
            </div>
          )}

          {/* Navigation Tabs */}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('appointments')}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold border transition-all cursor-pointer ${
                activeTab === 'appointments'
                  ? 'bg-[#283E86] text-white border-[#42D8D5]/60 shadow-md'
                  : 'bg-[#151D38] text-[#E2E8F5]/75 border-[#20284A] hover:bg-[#20284A]'
              }`}
            >
              <ClipboardList className="w-4 h-4 text-[#42D8D5]" />
              <span>
                {isBn
                  ? `অ্যাপয়েন্টমেন্ট বুকিং (${appointments.length})`
                  : `Appointment Bookings (${appointments.length})`}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('sections')}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold border transition-all cursor-pointer ${
                activeTab === 'sections'
                  ? 'bg-[#283E86] text-white border-[#42D8D5]/60 shadow-md'
                  : 'bg-[#151D38] text-[#E2E8F5]/75 border-[#20284A] hover:bg-[#20284A]'
              }`}
            >
              <Layers className="w-4 h-4 text-[#42D8D5]" />
              <span className="font-bengali">
                {isBn
                  ? 'ক্রিয়েটিভ কাজ ও পোর্টফোলিও কন্ট্রোল'
                  : 'Creative Works & Portfolio'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab('settings');
                setSettingsSuccess('');
                setSettingsError('');
              }}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold border transition-all cursor-pointer ${
                activeTab === 'settings'
                  ? 'bg-[#283E86] text-white border-[#42D8D5]/60 shadow-md'
                  : 'bg-[#151D38] text-[#E2E8F5]/75 border-[#20284A] hover:bg-[#20284A]'
              }`}
            >
              <Settings className="w-4 h-4 text-[#FF873B]" />
              <span className="font-bengali">
                {isBn
                  ? 'ওনার প্রোফাইল ও লগইন ক্রিডেনশিয়াল সেটিংস'
                  : 'Owner Profile & Login Credential Settings'}
              </span>
            </button>
          </div>

          {/* TAB 1: Appointments List */}
          {activeTab === 'appointments' && (
            <div className="space-y-5">
              {/* Summary Metrics */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="rounded-xl bg-[#151D38] border border-[#20284A] p-4">
                  <span className="text-[11px] font-mono-tech text-[#E2E8F5]/60 block">
                    {isBn ? 'মোট বুকিং' : 'TOTAL BOOKINGS'}
                  </span>
                  <span className="text-2xl font-bold text-white font-mono-tech">
                    {stats.total}
                  </span>
                </div>
                <div className="rounded-xl bg-[#151D38] border border-[#FF873B]/30 p-4">
                  <span className="text-[11px] font-mono-tech text-[#FF873B] block">
                    {isBn ? 'অপেক্ষমাণ (PENDING)' : 'PENDING'}
                  </span>
                  <span className="text-2xl font-bold text-white font-mono-tech">
                    {stats.pending}
                  </span>
                </div>
                <div className="rounded-xl bg-[#151D38] border border-[#42D8D5]/30 p-4">
                  <span className="text-[11px] font-mono-tech text-[#42D8D5] block">
                    {isBn ? 'নিশ্চিত (CONFIRMED)' : 'CONFIRMED'}
                  </span>
                  <span className="text-2xl font-bold text-white font-mono-tech">
                    {stats.confirmed}
                  </span>
                </div>
                <div className="rounded-xl bg-[#151D38] border border-emerald-500/30 p-4">
                  <span className="text-[11px] font-mono-tech text-emerald-400 block">
                    {isBn ? 'সম্পন্ন (COMPLETED)' : 'COMPLETED'}
                  </span>
                  <span className="text-2xl font-bold text-white font-mono-tech">
                    {stats.completed}
                  </span>
                </div>
              </div>

              {/* Search, Status Filter & CSV Export */}
              <div className="rounded-2xl bg-[#151D38] border border-[#20284A] p-4 flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-[#42D8D5] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={
                      isBn
                        ? 'নাম, ফোন, রেফারেন্স আইডি বা স্ক্যান দিয়ে খুঁজুন...'
                        : 'Search by name, phone, booking ref, or scan...'
                    }
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#0B1026] border border-[#20284A] focus:border-[#42D8D5] focus:outline-none text-white text-sm"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {(['all', 'pending', 'confirmed', 'completed', 'cancelled'] as const).map(
                    (st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setStatusFilter(st)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-mono-tech uppercase border transition-all cursor-pointer ${
                          statusFilter === st
                            ? 'bg-[#42D8D5] text-[#0B1026] border-[#42D8D5] font-bold'
                            : 'bg-[#0B1026] text-[#E2E8F5]/75 border-[#20284A] hover:border-[#42D8D5]/40'
                        }`}
                      >
                        {st}
                      </button>
                    )
                  )}

                  <button
                    type="button"
                    onClick={handleExportCsv}
                    disabled={filteredAppointments.length === 0}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-500/15 hover:bg-emerald-500/25 disabled:opacity-40 text-emerald-300 border border-emerald-500/40 transition-all cursor-pointer"
                    title={isBn ? 'Excel / CSV ডাউনলোড করুন' : 'Export to CSV / Excel'}
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{isBn ? 'Excel / CSV' : 'Export CSV'}</span>
                  </button>
                </div>
              </div>

              {appointmentsSuccess && (
                <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/40 text-xs sm:text-sm text-emerald-300 flex items-center gap-2 font-bengali">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{appointmentsSuccess}</span>
                </div>
              )}

              {appointmentsError && (
                <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/40 text-xs sm:text-sm text-rose-300 flex items-center gap-2 font-bengali">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{appointmentsError}</span>
                </div>
              )}

              {/* Appointments List */}
              {appointmentsLoading ? (
                <div className="rounded-2xl bg-[#151D38] border border-[#20284A] p-10 flex items-center justify-center gap-3 text-sm text-[#E2E8F5]/70">
                  <Loader2 className="w-5 h-5 animate-spin text-[#42D8D5]" />
                  <span>{isBn ? 'ডাটা লোড হচ্ছে...' : 'Loading appointments...'}</span>
                </div>
              ) : filteredAppointments.length === 0 ? (
                <div className="rounded-2xl bg-[#151D38] border border-[#20284A] p-10 text-center space-y-2">
                  <ClipboardList className="w-8 h-8 text-[#42D8D5]/50 mx-auto" />
                  <p className="text-sm text-[#E2E8F5]/75 font-bengali">
                    {isBn
                      ? 'এখনো কোনো অ্যাপয়েন্টমেন্ট বুকিং পাওয়া যায়নি।'
                      : 'No appointment bookings found yet.'}
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredAppointments.map((appt) => {
                    const hasPhoneDigits = appt.phone.replace(/[^0-9]/g, '').length >= 7;
                    return (
                      <div
                        key={appt.id}
                        className="rounded-2xl bg-[#151D38] border border-[#20284A] hover:border-[#42D8D5]/40 p-5 transition-all shadow-md space-y-3"
                      >
                        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                          <div className="space-y-1">
                            <div className="flex items-center gap-2.5 flex-wrap">
                              <h3 className="text-base sm:text-lg font-bold text-white">
                                {appt.patient_name}
                              </h3>
                              {appt.booking_ref && (
                                <span className="text-[11px] font-mono-tech px-2 py-0.5 rounded bg-[#0B1026] text-[#E2E8F5]/80 border border-[#20284A]">
                                  {appt.booking_ref}
                                </span>
                              )}
                              <span
                                className={`text-[11px] font-mono-tech uppercase px-2.5 py-0.5 rounded-full border ${getStatusBadgeClass(
                                  appt.status
                                )}`}
                              >
                                {appt.status}
                              </span>
                              <span className="text-xs font-mono-tech px-2.5 py-0.5 rounded-lg bg-[#0B1026] text-[#42D8D5] border border-[#20284A]">
                                {appt.service_type}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-4 text-xs text-[#E2E8F5]/80 font-mono-tech pt-1">
                              <a
                                href={safeTelHref(appt.phone)}
                                className="inline-flex items-center gap-1.5 hover:text-[#42D8D5] transition-colors"
                              >
                                <Phone className="w-3.5 h-3.5 text-[#42D8D5]" />
                                <span>{appt.phone}</span>
                              </a>
                              {appt.email && (
                                <a
                                  href={safeMailtoHref(appt.email)}
                                  className="inline-flex items-center gap-1.5 hover:text-[#FF873B] transition-colors"
                                >
                                  <Mail className="w-3.5 h-3.5 text-[#FF873B]" />
                                  <span>{appt.email}</span>
                                </a>
                              )}
                              {appt.preferred_date && (
                                <span className="inline-flex items-center gap-1.5">
                                  <Calendar className="w-3.5 h-3.5 text-[#42D8D5]" />
                                  <span>{appt.preferred_date}</span>
                                </span>
                              )}
                              {appt.preferred_time && (
                                <span className="inline-flex items-center gap-1.5">
                                  <Clock className="w-3.5 h-3.5 text-[#FF873B]" />
                                  <span>{appt.preferred_time}</span>
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-2 flex-wrap shrink-0">
                            {hasPhoneDigits && (
                              <a
                                href={buildWhatsAppLink(appt)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-300 text-xs font-semibold transition-all"
                                title={
                                  isBn
                                    ? 'WhatsApp-এ কনফার্মেশন পাঠান'
                                    : 'Send WhatsApp Confirmation'
                                }
                              >
                                <MessageCircle className="w-3.5 h-3.5" />
                                <span>WhatsApp</span>
                              </a>
                            )}

                            <select
                              aria-label="Appointment Status"
                              value={appt.status}
                              disabled={updatingId === appt.id}
                              onChange={(e) =>
                                handleStatusChange(
                                  appt.id,
                                  e.target.value as AppointmentStatus
                                )
                              }
                              className="px-3 py-1.5 rounded-lg bg-[#0B1026] border border-[#20284A] focus:border-[#42D8D5] text-xs font-mono-tech text-white focus:outline-none cursor-pointer"
                            >
                              <option value="pending">Pending</option>
                              <option value="confirmed">Confirmed</option>
                              <option value="completed">Completed</option>
                              <option value="cancelled">Cancelled</option>
                            </select>

                            {confirmDeleteId === appt.id ? (
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={updatingId === appt.id}
                                  onClick={() => handleDeleteAppointment(appt.id)}
                                  className="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold cursor-pointer"
                                >
                                  {isBn ? 'নিশ্চিত' : 'Confirm'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="px-2.5 py-1.5 rounded-lg bg-[#0B1026] text-[#E2E8F5]/75 text-xs border border-[#20284A] cursor-pointer"
                                >
                                  {isBn ? 'বাতিল' : 'Cancel'}
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(appt.id)}
                                className="p-2 rounded-lg bg-[#0B1026] hover:bg-rose-500/20 border border-[#20284A] hover:border-rose-500/40 text-[#E2E8F5]/60 hover:text-rose-400 transition-all cursor-pointer"
                                title={isBn ? 'মুছে ফেলুন' : 'Delete'}
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </div>

                        {appt.notes && (
                          <p className="text-xs sm:text-sm text-[#E2E8F5]/85 bg-[#0B1026]/70 border border-[#20284A] rounded-xl p-3 font-bengali whitespace-pre-wrap">
                            {appt.notes}
                          </p>
                        )}

                        <div className="text-[11px] font-mono-tech text-[#E2E8F5]/45">
                          {isBn ? 'জমা দেওয়ার সময়: ' : 'Submitted: '}
                          {formatDate(appt.created_at)}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: Creative Works & Portfolio Visibility Control (Inside Admin Panel) */}
          {activeTab === 'sections' && (
            <div className="space-y-6">
              <div className="rounded-2xl bg-[#151D38] border border-[#20284A] p-6 sm:p-7 space-y-5 shadow-xl">
                <div className="space-y-1.5 border-b border-[#20284A] pb-4">
                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-mono-tech bg-[#0B1026] text-[#42D8D5] border border-[#42D8D5]/30">
                    <Layers className="w-3.5 h-3.5" />
                    <span>SECTION VISIBILITY CONTROL</span>
                  </div>
                  <h2 className="text-xl sm:text-2xl font-bold text-white font-bengali">
                    {isBn
                      ? 'ক্রিয়েটিভ কাজ ও পোর্টফোলিও সেকশন কন্ট্রোল'
                      : 'Creative Works & Portfolio Visibility Control'}
                  </h2>
                  <p className="text-xs sm:text-sm text-[#E2E8F5]/75 font-bengali leading-relaxed">
                    {isBn
                      ? 'এই দুটি সেকশন অ্যাডমিন প্যানেলের ভিতরেই থাকবে। যখন আপনি "দেখান (Show)" অন করবেন, তখনই ওয়েবসাইটের মেনুতে সবাই দেখতে পাবে। বন্ধ রাখলে কোনো ভিজিটর এগুলো দেখতে পাবে না।'
                      : 'Both sections stay inside the Admin Panel. Turn ON "Show" when you want visitors to see them in the site navigation; keep them OFF to hide them from public view.'}
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Card 1: Creative Works */}
                  <div className="rounded-2xl bg-[#0B1026] border border-[#20284A] p-5 flex flex-col justify-between gap-4">
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <div className="w-9 h-9 rounded-xl bg-[#42D8D5]/10 border border-[#42D8D5]/30 flex items-center justify-center text-[#42D8D5]">
                            <Sparkles className="w-4 h-4" />
                          </div>
                          <div>
                            <h3 className="text-base font-bold text-white font-bengali">
                              {isBn ? 'ক্রিয়েটিভ কাজ' : 'Creative Works'}
                            </h3>
                            <span className="text-[11px] font-mono-tech text-[#E2E8F5]/55">
                              #creative
                            </span>
                          </div>
                        </div>
                        <span
                          className={`text-[11px] font-mono-tech px-2.5 py-0.5 rounded-full border ${
                            ownerInfo.show_creative
                              ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                              : 'bg-[#151D38] text-[#E2E8F5]/60 border-[#20284A]'
                          }`}
                        >
                          {ownerInfo.show_creative
                            ? isBn
                              ? 'SHOWING PUBLICLY'
                              : 'VISIBLE'
                            : isBn
                            ? 'HIDDEN'
                            : 'HIDDEN'}
                        </span>
                      </div>
                      <p className="text-xs text-[#E2E8F5]/70 font-bengali">
                        {ownerInfo.show_creative
                          ? isBn
                            ? 'বর্তমানে পাবলিক মেনুতে দেখাচ্ছে।'
                            : 'Currently visible in public navigation.'
                          : isBn
                          ? 'বর্তমানে পাবলিক থেকে বন্ধ আছে (কেবল অ্যাডমিন প্যানেলে দেখবেন)।'
                          : 'Currently hidden from public visitors.'}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#20284A]">
                      <button
                        type="button"
                        disabled={visibilitySaving}
                        onClick={() =>
                          handleToggleSectionVisibility('creative', !ownerInfo.show_creative)
                        }
                        className={`flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                          ownerInfo.show_creative
                            ? 'bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/40'
                            : 'bg-[#42D8D5] hover:bg-[#5eead4] text-[#0B1026] border border-[#42D8D5]'
                        }`}
                      >
                        {ownerInfo.show_creative ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                        <span className="font-bengali">
                          {ownerInfo.show_creative
                            ? isBn
                              ? 'শো বন্ধ করুন (Hide)'
                              : 'Hide Section'
                            : isBn
                            ? 'পাবলিকে দেখান (Show)'
                            : 'Show Section'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setAdminPreviewSection((prev) =>
                            prev === 'creative' ? 'none' : 'creative'
                          )
                        }
                        className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
                          adminPreviewSection === 'creative'
                            ? 'bg-[#283E86] text-white border-[#42D8D5]/60'
                            : 'bg-[#151D38] hover:bg-[#20284A] text-[#E2E8F5] border-[#20284A]'
                        }`}
                      >
                        <Eye className="w-3.5 h-3.5 text-[#42D8D5]" />
                        <span className="font-bengali">
                          {adminPreviewSection === 'creative'
                            ? isBn
                              ? 'প্রিভিউ বন্ধ'
                              : 'Close'
                            : isBn
                            ? 'ভিতরে দেখুন'
                            : 'Open Inside'}
                        </span>
                      </button>
                    </div>
                  </div>

                  {/* Card 2: Portfolio */}
                  <div className="rounded-2xl bg-[#0B1026] border border-[#20284A] p-5 flex flex-col justify-between gap-4">
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <div className="w-9 h-9 rounded-xl bg-[#FF873B]/10 border border-[#FF873B]/30 flex items-center justify-center text-[#FF873B]">
                            <FolderKanban className="w-4 h-4" />
                          </div>
                          <div>
                            <h3 className="text-base font-bold text-white font-bengali">
                              {isBn ? 'পোর্টফোলিও' : 'Portfolio'}
                            </h3>
                            <span className="text-[11px] font-mono-tech text-[#E2E8F5]/55">
                              #portfolio
                            </span>
                          </div>
                        </div>
                        <span
                          className={`text-[11px] font-mono-tech px-2.5 py-0.5 rounded-full border ${
                            ownerInfo.show_portfolio
                              ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                              : 'bg-[#151D38] text-[#E2E8F5]/60 border-[#20284A]'
                          }`}
                        >
                          {ownerInfo.show_portfolio
                            ? isBn
                              ? 'SHOWING PUBLICLY'
                              : 'VISIBLE'
                            : isBn
                            ? 'HIDDEN'
                            : 'HIDDEN'}
                        </span>
                      </div>
                      <p className="text-xs text-[#E2E8F5]/70 font-bengali">
                        {ownerInfo.show_portfolio
                          ? isBn
                            ? 'বর্তমানে পাবলিক মেনুতে দেখাচ্ছে।'
                            : 'Currently visible in public navigation.'
                          : isBn
                          ? 'বর্তমানে পাবলিক থেকে বন্ধ আছে (কেবল অ্যাডমিন প্যানেলে দেখবেন)।'
                          : 'Currently hidden from public visitors.'}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#20284A]">
                      <button
                        type="button"
                        disabled={visibilitySaving}
                        onClick={() =>
                          handleToggleSectionVisibility('portfolio', !ownerInfo.show_portfolio)
                        }
                        className={`flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                          ownerInfo.show_portfolio
                            ? 'bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/40'
                            : 'bg-[#42D8D5] hover:bg-[#5eead4] text-[#0B1026] border border-[#42D8D5]'
                        }`}
                      >
                        {ownerInfo.show_portfolio ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                        <span className="font-bengali">
                          {ownerInfo.show_portfolio
                            ? isBn
                              ? 'শো বন্ধ করুন (Hide)'
                              : 'Hide Section'
                            : isBn
                            ? 'পাবলিকে দেখান (Show)'
                            : 'Show Section'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setAdminPreviewSection((prev) =>
                            prev === 'portfolio' ? 'none' : 'portfolio'
                          )
                        }
                        className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
                          adminPreviewSection === 'portfolio'
                            ? 'bg-[#283E86] text-white border-[#42D8D5]/60'
                            : 'bg-[#151D38] hover:bg-[#20284A] text-[#E2E8F5] border-[#20284A]'
                        }`}
                      >
                        <Eye className="w-3.5 h-3.5 text-[#FF873B]" />
                        <span className="font-bengali">
                          {adminPreviewSection === 'portfolio'
                            ? isBn
                              ? 'প্রিভিউ বন্ধ'
                              : 'Close'
                            : isBn
                            ? 'ভিতরে দেখুন'
                            : 'Open Inside'}
                        </span>
                      </button>
                    </div>
                  </div>
                </div>

                {visibilityMessage && (
                  <div className="p-3.5 rounded-xl bg-[#0B1026] border border-[#42D8D5]/30 flex flex-wrap items-center justify-between gap-3">
                    <p className="text-xs text-[#42D8D5] font-bengali">{visibilityMessage}</p>
                    {visibilityNeedsSqlUpgrade && (
                      <button
                        type="button"
                        onClick={handleCopySql}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#FF873B]/15 hover:bg-[#FF873B]/25 border border-[#FF873B]/40 text-xs font-semibold text-[#FF873B] cursor-pointer"
                      >
                        {copiedSql ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>
                          {copiedSql
                            ? isBn
                              ? 'SQL কপি হয়েছে!'
                              : 'SQL Copied!'
                            : isBn
                            ? 'আপগ্রেড SQL কপি করুন'
                            : 'Copy Upgrade SQL'}
                        </span>
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Internal Admin Preview of Creative Works / Portfolio */}
              {adminPreviewSection !== 'none' && (
                <div className="rounded-2xl bg-[#0B1026]/80 border border-[#42D8D5]/30 p-4 sm:p-6 space-y-4">
                  <div className="flex items-center justify-between border-b border-[#20284A] pb-3">
                    <span className="text-xs font-mono-tech text-[#42D8D5]">
                      ADMIN PANEL INTERNAL VIEW —{' '}
                      {adminPreviewSection === 'creative' ? 'CREATIVE WORKS' : 'PORTFOLIO'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setAdminPreviewSection('none')}
                      className="text-xs font-bengali px-3 py-1 rounded-lg bg-[#151D38] hover:bg-[#20284A] text-[#E2E8F5] border border-[#20284A] cursor-pointer"
                    >
                      {isBn ? 'বন্ধ করুন' : 'Close Preview'}
                    </button>
                  </div>
                  {adminPreviewSection === 'creative' ? (
                    <CreativeView onNavigatePortfolio={() => setAdminPreviewSection('portfolio')} />
                  ) : (
                    <PortfolioView />
                  )}
                </div>
              )}
            </div>
          )}

          {/* TAB 3: Owner Profile, Cloud Photo & Login Credential Settings */}
          {activeTab === 'settings' && (
            <div className="space-y-6">
              {/* Cloud Portrait Sync Card */}
              <div className="rounded-2xl bg-[#151D38] border border-[#20284A] p-6 sm:p-7 space-y-4 shadow-xl">
                <div className="flex flex-col sm:flex-row sm:items-center gap-5">
                  <div className="w-24 h-28 rounded-xl overflow-hidden border-2 border-[#42D8D5]/60 bg-[#0B1026] shrink-0 flex items-center justify-center">
                    {portraitPreview ? (
                      <img
                        src={portraitPreview}
                        alt="Owner Portrait"
                        className="w-full h-full object-cover object-top"
                      />
                    ) : (
                      <User className="w-8 h-8 text-[#42D8D5]/40" />
                    )}
                  </div>

                  <div className="space-y-2 flex-1">
                    <h3 className="text-base sm:text-lg font-bold text-white font-bengali">
                      {isBn
                        ? 'ক্লাউড পোর্ট্রেট ফটো সিঙ্ক (সব Chrome ও মোবাইল ডিভাইসে দেখাবে)'
                        : 'Cloud Portrait Photo Sync (Visible on All Chrome & Mobile Devices)'}
                    </h3>
                    <p className="text-xs text-[#E2E8F5]/75 font-bengali leading-relaxed">
                      {isBn
                        ? 'এখান থেকে আপনার পাসপোর্ট ছবি আপলোড করলে তা সরাসরি Supabase ডাটাবেসে সেভ হবে—ফলে যেকোনো মোবাইল বা কম্পিউটার থেকেই আইডি কার্ড ও সিভি-তে আপনার আসল ছবি দেখা যাবে।'
                        : 'Upload your portrait photo here to store it directly in Supabase so your ID badge and CV show your real photo on every device.'}
                    </p>

                    <input
                      ref={portraitFileRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={handleCloudPortraitUpload}
                    />
                    <div className="flex flex-wrap items-center gap-2.5 pt-1">
                      <button
                        type="button"
                        disabled={portraitSaving}
                        onClick={() => portraitFileRef.current?.click()}
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#0B1026] hover:bg-[#20284A] border border-[#42D8D5]/40 text-xs font-semibold text-white transition-all cursor-pointer"
                      >
                        {portraitSaving ? (
                          <Loader2 className="w-4 h-4 animate-spin text-[#42D8D5]" />
                        ) : (
                          <ImagePlus className="w-4 h-4 text-[#42D8D5]" />
                        )}
                        <span className="font-bengali">
                          {isBn ? 'নতুন ছবি সিলেক্ট ও সেভ করুন' : 'Upload & Sync Photo'}
                        </span>
                      </button>

                      {portraitNeedsSqlUpgrade && (
                        <button
                          type="button"
                          onClick={handleCopySql}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#FF873B]/15 hover:bg-[#FF873B]/25 border border-[#FF873B]/40 text-xs font-semibold text-[#FF873B] cursor-pointer"
                        >
                          {copiedSql ? (
                            <Check className="w-3.5 h-3.5" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {copiedSql
                              ? isBn
                                ? 'SQL কপি হয়েছে!'
                                : 'SQL Copied!'
                              : isBn
                              ? 'আপগ্রেড SQL কপি করুন'
                              : 'Copy Upgrade SQL'}
                          </span>
                        </button>
                      )}
                    </div>

                    {portraitMessage && (
                      <p className="text-xs text-[#42D8D5] font-bengali pt-1">
                        {portraitMessage}
                      </p>
                    )}
                  </div>
                </div>
              </div>

              {/* Owner Profile & Credentials Card */}
              <div className="rounded-2xl bg-[#151D38] border border-[#20284A] p-6 sm:p-8 space-y-6 shadow-xl">
                <div className="space-y-2 border-b border-[#20284A] pb-5">
                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-mono-tech bg-[#0B1026] text-[#42D8D5] border border-[#42D8D5]/30">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>LIVE SUPABASE SYNC (admin_account)</span>
                  </div>
                  <h2 className="text-xl sm:text-2xl font-bold text-white font-bengali">
                    ওনার প্রোফাইল ও লগইন ক্রিডেনশিয়াল সেটিংস (যেকোনো Chrome/ডিভাইস থেকে খোলার সুবিধা)
                  </h2>
                  <p className="text-xs sm:text-sm text-[#E2E8F5]/80 font-bengali leading-relaxed">
                    নাম (Name), ফোন নম্বর (Ph Number), ইমেল আইডি (Email ID), নতুন ইউজার আইডি (New User ID), নতুন পাসওয়ার্ড (New Password) ও পাসওয়ার্ড নিশ্চিত করুন (Confirm Password) — সবগুলো ফিল্ডই এখান থেকে দেখা ও পরিবর্তন করা যাবে। সেভ করার সাথে সাথে সুপাবেস (admin_account) ডাটাবেসে সরাসরি আপডেট হয়ে যাবে এবং লগইন করার সময় সবসময় লাইভ ডাটাবেস থেকে যাচাই হবে—ফলে যেকোনো Chrome ব্রাউজার বা ডিভাইস থেকেই নতুন ইউজার আইডি ও পাসওয়ার্ড দিয়ে লগইন করতে পারবেন।
                  </p>
                </div>

                <form onSubmit={handleSaveSettings} className="space-y-5 max-w-2xl">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {/* Name */}
                    <div>
                      <label
                        htmlFor="settings-name"
                        className="block text-xs font-bengali text-[#E2E8F5]/85 mb-1.5"
                      >
                        নাম (Name) *
                      </label>
                      <input
                        id="settings-name"
                        type="text"
                        value={settingsName}
                        onChange={(e) => setSettingsName(e.target.value)}
                        className="w-full px-4 py-3 rounded-xl bg-[#0B1026] border border-[#20284A] focus:border-[#42D8D5] focus:outline-none focus:ring-1 focus:ring-[#42D8D5] text-white text-sm"
                        required
                      />
                    </div>

                    {/* Ph Number */}
                    <div>
                      <label
                        htmlFor="settings-phone"
                        className="block text-xs font-bengali text-[#E2E8F5]/85 mb-1.5"
                      >
                        ফোন নম্বর (Ph Number) *
                      </label>
                      <input
                        id="settings-phone"
                        type="text"
                        value={settingsPhone}
                        onChange={(e) => setSettingsPhone(e.target.value)}
                        className="w-full px-4 py-3 rounded-xl bg-[#0B1026] border border-[#20284A] focus:border-[#42D8D5] focus:outline-none focus:ring-1 focus:ring-[#42D8D5] text-white text-sm"
                        required
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {/* Email ID */}
                    <div>
                      <label
                        htmlFor="settings-email"
                        className="block text-xs font-bengali text-[#E2E8F5]/85 mb-1.5"
                      >
                        ইমেল আইডি (Email ID) *
                      </label>
                      <input
                        id="settings-email"
                        type="email"
                        value={settingsEmail}
                        onChange={(e) => setSettingsEmail(e.target.value)}
                        className="w-full px-4 py-3 rounded-xl bg-[#0B1026] border border-[#20284A] focus:border-[#42D8D5] focus:outline-none focus:ring-1 focus:ring-[#42D8D5] text-white text-sm"
                        required
                      />
                    </div>

                    {/* New User ID */}
                    <div>
                      <label
                        htmlFor="settings-userid"
                        className="block text-xs font-bengali text-[#E2E8F5]/85 mb-1.5"
                      >
                        নতুন ইউজার আইডি (New User ID) *
                      </label>
                      <input
                        id="settings-userid"
                        type="text"
                        value={settingsUserId}
                        onChange={(e) => setSettingsUserId(e.target.value)}
                        className="w-full px-4 py-3 rounded-xl bg-[#0B1026] border border-[#20284A] focus:border-[#42D8D5] focus:outline-none focus:ring-1 focus:ring-[#42D8D5] text-white text-sm"
                        required
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {/* New Password */}
                    <div>
                      <label
                        htmlFor="settings-new-password"
                        className="block text-xs font-bengali text-[#E2E8F5]/85 mb-1.5"
                      >
                        নতুন পাসওয়ার্ড (New Password)
                      </label>
                      <div className="relative">
                        <input
                          id="settings-new-password"
                          type={showSettingsPassword ? 'text' : 'password'}
                          value={settingsNewPassword}
                          onChange={(e) => setSettingsNewPassword(e.target.value)}
                          placeholder={
                            isBn ? 'পরিবর্তন করতে চাইলে লিখুন' : 'Leave blank to keep current'
                          }
                          className="w-full px-4 py-3 pr-11 rounded-xl bg-[#0B1026] border border-[#20284A] focus:border-[#42D8D5] focus:outline-none focus:ring-1 focus:ring-[#42D8D5] text-white text-sm"
                        />
                        <button
                          type="button"
                          onClick={() => setShowSettingsPassword((v) => !v)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-[#E2E8F5]/50 hover:text-[#42D8D5]"
                          aria-label="Toggle password visibility"
                        >
                          {showSettingsPassword ? (
                            <EyeOff className="w-4 h-4" />
                          ) : (
                            <Eye className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    </div>

                    {/* Confirm Password */}
                    <div>
                      <label
                        htmlFor="settings-confirm-password"
                        className="block text-xs font-bengali text-[#E2E8F5]/85 mb-1.5"
                      >
                        পাসওয়ার্ড নিশ্চিত করুন (Confirm Password)
                      </label>
                      <input
                        id="settings-confirm-password"
                        type={showSettingsPassword ? 'text' : 'password'}
                        value={settingsConfirmPassword}
                        onChange={(e) => setSettingsConfirmPassword(e.target.value)}
                        placeholder={isBn ? 'পুনরায় নতুন পাসওয়ার্ড লিখুন' : 'Re-enter new password'}
                        className="w-full px-4 py-3 rounded-xl bg-[#0B1026] border border-[#20284A] focus:border-[#42D8D5] focus:outline-none focus:ring-1 focus:ring-[#42D8D5] text-white text-sm"
                      />
                    </div>
                  </div>

                  <p className="text-[11px] text-[#E2E8F5]/60 font-bengali">
                    * {isBn
                      ? 'পাসওয়ার্ড পরিবর্তন করতে না চাইলে উপরের পাসওয়ার্ড ঘর দুটি ফাঁকা রাখুন। পরিবর্তন করলে কমপক্ষে ৬ অক্ষরের পাসওয়ার্ড দিন।'
                      : 'Leave password fields blank to keep your existing password, or enter at least 6 characters to change it.'}
                  </p>

                  {settingsError && (
                    <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/40 text-xs sm:text-sm text-rose-300 flex items-center gap-2 font-bengali">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>{settingsError}</span>
                    </div>
                  )}

                  {settingsSuccess && (
                    <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/40 text-xs sm:text-sm text-emerald-300 flex items-start gap-2.5 font-bengali">
                      <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />
                      <span>{settingsSuccess}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={settingsSaving}
                    className="inline-flex items-center justify-center gap-2 py-3.5 px-6 rounded-xl bg-[#283E86] hover:bg-[#324db0] disabled:opacity-60 text-white font-semibold text-sm transition-all border border-[#42D8D5]/40 shadow-lg cursor-pointer"
                  >
                    {settingsSaving ? (
                      <Loader2 className="w-4 h-4 animate-spin text-[#42D8D5]" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4 text-[#42D8D5]" />
                    )}
                    <span className="font-bengali">
                      {isBn
                        ? 'সুপাবেস (admin_account)-এ সেভ করুন'
                        : 'Save Changes to Supabase (admin_account)'}
                    </span>
                  </button>
                </form>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
