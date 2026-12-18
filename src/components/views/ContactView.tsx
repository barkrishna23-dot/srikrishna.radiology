import React, { useState } from 'react';
import { siteConfig } from '../../data/content';
import { useLanguage } from '../../context/LanguageContext';
import { useOwnerProfile } from '../../context/OwnerProfileContext';
import { checkAppointmentStatus, isNetworkError, submitAppointment } from '../../lib/supabase';
import { safeMailtoHref, safeTelHref } from '../../lib/security';
import { AppointmentStatusResult } from '../../types';
import {
  Mail,
  Phone,
  MapPin,
  Send,
  CheckCircle,
  AlertCircle,
  Calendar,
  Clock,
  Stethoscope,
  Loader2,
  MessageSquare,
  ShieldAlert,
  Search,
  Copy,
  Check,
  Info,
} from 'lucide-react';

type ContactTab = 'appointment' | 'message' | 'status';

export const ContactView: React.FC = () => {
  const { t, language } = useLanguage();
  const { ownerInfo } = useOwnerProfile();
  const isBn = language === 'bn';

  const livePhoneDisplay = ownerInfo.phone || siteConfig.phoneDisplay;
  const livePhoneHref = safeTelHref(livePhoneDisplay);
  const liveEmail = ownerInfo.email || siteConfig.email;
  const liveEmailHref = safeMailtoHref(liveEmail);
  const liveOwnerName = ownerInfo.name || siteConfig.ownerName;

  const [activeTab, setActiveTab] = useState<ContactTab>('appointment');

  // Appointment Booking Form State
  const [bookingData, setBookingData] = useState({
    patientName: '',
    phone: '',
    email: '',
    serviceType: 'MRI Scan',
    preferredDate: '',
    preferredTime: 'Morning (9:00 AM - 12:00 PM)',
    notes: '',
  });
  const [safetyChecks, setSafetyChecks] = useState({
    noMetalOrPacemaker: false,
    bringingReports: false,
    pregnancyChecked: false,
  });
  const [bookingErrors, setBookingErrors] = useState<{ [key: string]: string }>({});
  const [bookingSubmitting, setBookingSubmitting] = useState(false);
  const [bookingSubmitError, setBookingSubmitError] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const [lastSubmitAt, setLastSubmitAt] = useState(0);
  const [copiedRef, setCopiedRef] = useState(false);
  const [bookingSuccess, setBookingSuccess] = useState<{
    bookingRef: string;
    patientName: string;
    serviceType: string;
    preferredDate: string;
    preferredTime: string;
  } | null>(null);

  // Direct Message Form State
  const [formData, setFormData] = useState({
    name: '',
    contact: '',
    subject: '',
    message: '',
  });
  const [errors, setErrors] = useState<{ [key: string]: string }>({});
  const [msgSubmitting, setMsgSubmitting] = useState(false);
  const [msgSubmitError, setMsgSubmitError] = useState('');
  const [draftGenerated, setDraftGenerated] = useState(false);

  // Status Tracker State
  const [trackPhone, setTrackPhone] = useState('');
  const [trackRef, setTrackRef] = useState('');
  const [trackLoading, setTrackLoading] = useState(false);
  const [trackError, setTrackError] = useState('');
  const [trackResults, setTrackResults] = useState<AppointmentStatusResult[] | null>(
    null
  );

  const isImagingScan =
    bookingData.serviceType.includes('MRI') ||
    bookingData.serviceType.includes('CT') ||
    bookingData.serviceType.includes('X-Ray');

  const getPrepTips = (service: string): string[] => {
    if (service.includes('MRI')) {
      return isBn
        ? [
            'স্ক্যান রুমে প্রবেশের আগে ঘড়ি, মোবাইল, গয়না, চাবি ও যেকোনো ধাতব বস্তু খুলে রাখুন।',
            'শরীরে পেসমেকার, ককলিয়ার ইমপ্লান্ট বা ধাতব স্টেন্ট থাকলে অবশ্যই আগেই জানান।',
            'পূর্বের প্রেসক্রিপশন ও পুরোনো রিপোর্ট সাথে আনুন।',
          ]
        : [
            'Remove watches, phones, jewelry, coins, and all metallic items before entering the MRI room.',
            'Inform the technologist beforehand if you have a pacemaker, metallic implant, or stent.',
            'Bring your doctor’s prescription and any previous scan reports.',
          ];
    }
    if (service.includes('CT')) {
      return isBn
        ? [
            'কনট্রাস্ট (Contrast) সিটি স্ক্যান হলে স্ক্যানের ৪ ঘণ্টা আগে থেকে খালি পেটে থাকতে হতে পারে।',
            'সাম্প্রতিক সিরাম ক্রিয়াটিনিন (Serum Creatinine) রিপোর্ট ও প্রেসক্রিপশন সাথে আনুন।',
            'কোনো ওষুধ বা খাবারে অ্যালার্জি থাকলে আগে থেকেই অবগত করুন।',
          ]
        : [
            'If contrast CT is advised, 4 hours of fasting may be required before the scan.',
            'Bring your recent Serum Creatinine report and doctor’s prescription.',
            'Please inform us in advance about any drug or contrast allergies.',
          ];
    }
    if (service.includes('X-Ray')) {
      return isBn
        ? [
            'এক্স-রে করার জায়গায় ধাতব বোতাম, জিপার বা চেইন থাকলে খুলে রাখুন।',
            'গর্ভাবস্থা (Pregnancy) থাকলে বা সন্দেহ হলে পরীক্ষার আগে অবশ্যই টেকনিশিয়ানকে জানান।',
          ]
        : [
            'Remove metallic buttons, zippers, or jewelry over the area being imaged.',
            'Inform the technologist prior to exposure if you are pregnant or suspect pregnancy.',
          ];
    }
    return [];
  };

  const validateBooking = () => {
    const errs: { [key: string]: string } = {};
    if (!bookingData.patientName.trim()) {
      errs.patientName = isBn
        ? 'অনুগ্রহ করে রোগীর বা আপনার নাম লিখুন।'
        : 'Please enter patient or your full name.';
    }
    if (!bookingData.phone.trim() || bookingData.phone.trim().length < 7) {
      errs.phone = isBn
        ? 'অনুগ্রহ করে সঠিক ফোন নম্বর দিন।'
        : 'Please enter a valid phone number.';
    }
    if (!bookingData.preferredDate.trim()) {
      errs.preferredDate = isBn
        ? 'অনুগ্রহ করে পছন্দের তারিখ নির্বাচন করুন।'
        : 'Please select a preferred date.';
    }
    setBookingErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleBookingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBookingSubmitError('');
    if (honeypot.trim()) return;
    if (Date.now() - lastSubmitAt < 5000) {
      setBookingSubmitError(
        isBn
          ? 'অনুগ্রহ করে কয়েক সেকেন্ড অপেক্ষা করে আবার চেষ্টা করুন।'
          : 'Please wait a few seconds before submitting again.'
      );
      return;
    }
    if (!validateBooking()) return;

    // Compose safety screening notes if applicable
    const screeningNotes: string[] = [];
    if (isImagingScan) {
      if (safetyChecks.noMetalOrPacemaker) {
        screeningNotes.push('No Pacemaker/Metal Implant confirmed');
      }
      if (safetyChecks.bringingReports) {
        screeningNotes.push('Bringing Prescription/Previous Reports');
      }
      if (safetyChecks.pregnancyChecked) {
        screeningNotes.push('Pregnancy Precaution Checked');
      }
    }

    const combinedNotes = [
      bookingData.notes.trim(),
      screeningNotes.length > 0 ? `Safety Checklist: ${screeningNotes.join(' | ')}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    setBookingSubmitting(true);
    const res = await submitAppointment({
      patient_name: bookingData.patientName,
      phone: bookingData.phone,
      email: bookingData.email,
      service_type: bookingData.serviceType,
      preferred_date: bookingData.preferredDate,
      preferred_time: bookingData.preferredTime,
      notes: combinedNotes,
    });
    setBookingSubmitting(false);

    if (!res.success) {
      if (res.needsSchema) {
        setBookingSubmitError(
          isBn
            ? 'ডাটাবেস টেবিল এখনো সেটআপ করা হয়নি। অ্যাডমিন প্যানেলে লগইন করে ১-ক্লিক SQL সেটআপ সম্পন্ন করুন।'
            : 'Database tables are not initialized yet. Please open the Admin Portal in the footer to complete the 1-step SQL setup.'
        );
      } else if (res.networkError || isNetworkError(res.error)) {
        setBookingSubmitError(
          isBn
            ? 'সার্ভারের সাথে সংযোগ হচ্ছে না। ইন্টারনেট চেক করে আবার চেষ্টা করুন।'
            : 'Unable to reach the server. Please check your connection and try again.'
        );
      } else {
        setBookingSubmitError(
          res.error ||
            (isBn
              ? 'অ্যাপয়েন্টমেন্ট সংরক্ষণ করতে সমস্যা হয়েছে। আবার চেষ্টা করুন।'
              : 'Failed to save appointment. Please try again.')
        );
      }
      return;
    }

    setLastSubmitAt(Date.now());

    setBookingSuccess({
      bookingRef: res.bookingRef || 'SK-CONFIRMED',
      patientName: bookingData.patientName,
      serviceType: bookingData.serviceType,
      preferredDate: bookingData.preferredDate,
      preferredTime: bookingData.preferredTime,
    });

    setBookingData({
      patientName: '',
      phone: '',
      email: '',
      serviceType: 'MRI Scan',
      preferredDate: '',
      preferredTime: 'Morning (9:00 AM - 12:00 PM)',
      notes: '',
    });
    setSafetyChecks({
      noMetalOrPacemaker: false,
      bringingReports: false,
      pregnancyChecked: false,
    });
  };

  const handleCopyRef = async (refCode: string) => {
    try {
      await navigator.clipboard.writeText(refCode);
      setCopiedRef(true);
      setTimeout(() => setCopiedRef(false), 2000);
    } catch {
      // ignore
    }
  };

  const validateMessage = () => {
    const errs: { [key: string]: string } = {};
    if (!formData.name.trim()) {
      errs.name = t.contact.errors.name;
    }
    if (!formData.contact.trim()) {
      errs.contact = t.contact.errors.contact;
    }
    if (!formData.subject.trim()) {
      errs.subject = t.contact.errors.subject;
    }
    if (!formData.message.trim() || formData.message.trim().length < 10) {
      errs.message = t.contact.errors.message;
    }
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleMessageSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsgSubmitError('');
    if (honeypot.trim()) return;
    if (Date.now() - lastSubmitAt < 5000) {
      setMsgSubmitError(
        isBn
          ? 'অনুগ্রহ করে কয়েক সেকেন্ড অপেক্ষা করে আবার চেষ্টা করুন।'
          : 'Please wait a few seconds before submitting again.'
      );
      return;
    }
    if (!validateMessage()) return;

    setMsgSubmitting(true);
    const contactValue = formData.contact.trim();
    const isEmail = contactValue.includes('@');

    const res = await submitAppointment({
      patient_name: formData.name,
      phone: isEmail ? 'Via Email' : contactValue,
      email: isEmail ? contactValue : undefined,
      service_type: `Direct Message: ${formData.subject.trim()}`,
      notes: formData.message,
    });
    setMsgSubmitting(false);

    if (!res.success) {
      setMsgSubmitError(
        res.networkError || isNetworkError(res.error)
          ? isBn
            ? 'সার্ভারের সাথে সংযোগ হচ্ছে না। ইন্টারনেট চেক করে আবার চেষ্টা করুন।'
            : 'Unable to reach the server. Please check your connection and try again.'
          : res.error ||
              (isBn ? 'বার্তা সংরক্ষণ করা যায়নি।' : 'Could not save your message.')
      );
      return;
    }

    setLastSubmitAt(Date.now());
    setDraftGenerated(true);
    setFormData({ name: '', contact: '', subject: '', message: '' });
  };

  const handleTrackStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    setTrackError('');
    setTrackResults(null);

    if (trackPhone.trim().length < 7) {
      setTrackError(
        isBn
          ? 'অনুগ্রহ করে বুকিংয়ের সময় দেওয়া সঠিক ফোন নম্বর লিখুন।'
          : 'Please enter the phone number used during booking.'
      );
      return;
    }

    setTrackLoading(true);
    const res = await checkAppointmentStatus(trackPhone, trackRef);
    setTrackLoading(false);

    if (!res.success) {
      if (res.needsUpgrade) {
        setTrackError(
          isBn
            ? 'স্ট্যাটাস ট্র্যাকার সক্রিয় করতে Admin Dashboard থেকে সর্বশেষ SQL আপডেটটি Run করুন।'
            : 'Please run the latest SQL update from the Admin Dashboard to enable live status lookup.'
        );
      } else if (res.networkError || isNetworkError(res.error)) {
        setTrackError(
          isBn
            ? 'সার্ভারের সাথে সংযোগ হচ্ছে না। ইন্টারনেট চেক করে আবার চেষ্টা করুন।'
            : 'Unable to reach the server. Please check your connection and try again.'
        );
      } else {
        setTrackError(
          res.error ||
            (isBn ? 'তথ্য যাচাই করা যায়নি।' : 'Could not look up booking status.')
        );
      }
      return;
    }

    setTrackResults(res.results);
  };

  const serviceOptions = isBn
    ? [
        { value: 'MRI Scan', label: 'MRI Scan (ম্যাগনেটিক রেজোন্যান্স ইমেজিং)' },
        {
          value: 'MRI Special Case Protocol',
          label: 'MRI Special Case (Epilepsy / Stroke / MRA / MRS / Pituitary)',
        },
        { value: 'CT Scan', label: 'CT Scan (কম্পিউটেড টমোগ্রাফি)' },
        { value: 'Digital X-Ray', label: 'Digital X-Ray (ডিজিটাল এক্স-রে)' },
        {
          value: 'Radiology Consultation / Report Discussion',
          label: 'রেডিওলজি পরামর্শ / রিপোর্ট আলোচনা',
        },
        {
          value: 'Creative / Web / Other Inquiry',
          label: 'ক্রিয়েটিভ / ওয়েব প্রজেক্ট / অন্যান্য',
        },
      ]
    : [
        { value: 'MRI Scan', label: 'MRI Scan (Magnetic Resonance Imaging)' },
        {
          value: 'MRI Special Case Protocol',
          label: 'MRI Special Case (Epilepsy / Stroke / MRA / MRS / Pituitary)',
        },
        { value: 'CT Scan', label: 'CT Scan (Computed Tomography)' },
        { value: 'Digital X-Ray', label: 'Digital X-Ray (DR & CR)' },
        {
          value: 'Radiology Consultation / Report Discussion',
          label: 'Radiology Consultation / Report Discussion',
        },
        {
          value: 'Creative / Web / Other Inquiry',
          label: 'Creative / Web Project / Other Inquiry',
        },
      ];

  const timeSlots = isBn
    ? [
        {
          value: 'Morning (9:00 AM - 12:00 PM)',
          label: 'সকাল (৯:০০ AM – ১২:০০ PM)',
        },
        {
          value: 'Afternoon (12:00 PM - 4:00 PM)',
          label: 'দুপুর (১২:০০ PM – ৪:০০ PM)',
        },
        {
          value: 'Evening (4:00 PM - 8:00 PM)',
          label: 'বিকাল / সন্ধ্যা (৪:০০ PM – ৮:০০ PM)',
        },
        {
          value: 'Flexible / Any Time',
          label: 'যেকোনো সুবিধাজনক সময় (Flexible)',
        },
      ]
    : [
        {
          value: 'Morning (9:00 AM - 12:00 PM)',
          label: 'Morning (9:00 AM – 12:00 PM)',
        },
        {
          value: 'Afternoon (12:00 PM - 4:00 PM)',
          label: 'Afternoon (12:00 PM – 4:00 PM)',
        },
        {
          value: 'Evening (4:00 PM - 8:00 PM)',
          label: 'Evening (4:00 PM – 8:00 PM)',
        },
        { value: 'Flexible / Any Time', label: 'Flexible / Any Time' },
      ];

  const prepTips = getPrepTips(bookingData.serviceType);

  return (
    <div className="w-full py-6 md:py-10 max-w-[1150px] mx-auto space-y-10 animate-fade-in">
      {/* Breadcrumb */}
      <div className="flex items-center gap-2 text-xs font-mono-tech text-[#42D8D5]">
        <span className="text-[#E2E8F5]/50">HOME</span>
        <span>/</span>
        <span>APPOINTMENT &amp; CONTACT</span>
      </div>

      {/* Header */}
      <div className="space-y-3">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-mono-tech bg-[#151D38] text-[#38BDF8] border border-[#38BDF8]/30">
          <Calendar className="w-3.5 h-3.5" />
          <span>{isBn ? 'APPOINTMENT BOOKING & CONTACT' : t.contact.badge}</span>
        </div>
        <h1 className="text-3xl sm:text-4xl lg:text-5xl font-bold text-white tracking-tight font-bengali">
          {isBn
            ? 'অ্যাপয়েন্টমেন্ট বুকিং ও সরাসরি যোগাযোগ।'
            : 'Appointment Booking & Direct Contact.'}
        </h1>
        <p className="text-base sm:text-lg text-[#E2E8F5]/85 font-bengali max-w-3xl leading-relaxed">
          {t.contact.subtitle}
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left Column: Contact Methods & Address */}
        <div className="lg:col-span-5 space-y-6">
          {/* Quick Contact Cards */}
          <div className="rounded-2xl bg-[#151D38] border border-[#20284A] p-6 space-y-4 shadow-xl">
            <h2 className="text-lg font-bold text-white font-bengali">
              {t.contact.directTitle}
            </h2>

            <div className="space-y-3">
              {/* Phone */}
              <a
                href={livePhoneHref}
                className="p-3.5 rounded-xl bg-[#0B1026] hover:bg-[#20284A] border border-[#20284A] hover:border-[#42D8D5]/50 transition-all flex items-center gap-3.5 group"
              >
                <div className="w-10 h-10 rounded-lg bg-[#151D38] flex items-center justify-center text-[#42D8D5] group-hover:scale-105 transition-transform">
                  <Phone className="w-5 h-5" />
                </div>
                <div>
                  <span className="text-[11px] font-mono-tech text-[#E2E8F5]/60 block">
                    {t.contact.callLabel}
                  </span>
                  <span className="text-sm sm:text-base font-bold text-white group-hover:text-[#42D8D5] transition-colors font-mono-tech">
                    {livePhoneDisplay}
                  </span>
                </div>
              </a>

              {/* Email */}
              <a
                href={liveEmailHref}
                className="p-3.5 rounded-xl bg-[#0B1026] hover:bg-[#20284A] border border-[#20284A] hover:border-[#FF873B]/50 transition-all flex items-center gap-3.5 group"
              >
                <div className="w-10 h-10 rounded-lg bg-[#151D38] flex items-center justify-center text-[#FF873B] group-hover:scale-105 transition-transform">
                  <Mail className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <span className="text-[11px] font-mono-tech text-[#E2E8F5]/60 block">
                    {t.contact.emailLabel}
                  </span>
                  <span className="text-xs sm:text-sm font-bold text-white group-hover:text-[#FF873B] transition-colors font-mono-tech truncate block">
                    {liveEmail}
                  </span>
                </div>
              </a>
            </div>

            {/* Social Media Row */}
            <div className="pt-4 border-t border-[#20284A] space-y-3">
              <span className="text-xs font-mono-tech text-[#E2E8F5]/60 block">
                {t.contact.socialLabel}
              </span>
              <div className="grid grid-cols-3 gap-2">
                {/* Facebook */}
                <a
                  href={siteConfig.socialLinks.facebook}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-3 rounded-xl bg-[#0B1026] hover:bg-[#20284A] border border-[#20284A] hover:border-[#42D8D5]/50 text-center text-xs font-mono-tech text-white hover:text-[#42D8D5] transition-all flex flex-col items-center gap-1.5"
                >
                  <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24"><path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/></svg>
                  <span>Facebook</span>
                </a>
                {/* Instagram */}
                <a
                  href={siteConfig.socialLinks.instagram}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-3 rounded-xl bg-[#0B1026] hover:bg-[#20284A] border border-[#20284A] hover:border-[#FF873B]/50 text-center text-xs font-mono-tech text-white hover:text-[#FF873B] transition-all flex flex-col items-center gap-1.5"
                >
                  <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24"><path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z"/></svg>
                  <span>Instagram</span>
                </a>
                {/* YouTube */}
                <a
                  href={siteConfig.socialLinks.youtube}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-3 rounded-xl bg-[#0B1026] hover:bg-[#20284A] border border-[#20284A] hover:border-[#E44CA5]/50 text-center text-xs font-mono-tech text-white hover:text-[#E44CA5] transition-all flex flex-col items-center gap-1.5"
                >
                  <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24"><path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z"/></svg>
                  <span>YouTube</span>
                </a>
              </div>
            </div>
          </div>

          {/* Postal Address Block */}
          <div className="rounded-2xl bg-[#151D38] border border-[#20284A] p-6 space-y-3 shadow-xl">
            <div className="flex items-center gap-2 text-xs font-mono-tech text-[#42D8D5]">
              <MapPin className="w-4 h-4" />
              <span>{t.contact.addressTitle}</span>
            </div>
            <address className="not-italic text-sm text-[#E2E8F5]/90 space-y-1 font-mono-tech leading-relaxed">
              <div className="text-white font-bold text-base">{liveOwnerName}</div>
              <div>Village &amp; P.O.: {siteConfig.address.village}</div>
              <div>Police Station: {siteConfig.address.policeStation}</div>
              <div>District: {siteConfig.address.district}</div>
              <div>State: {siteConfig.address.state}, {siteConfig.address.country}</div>
              <div className="text-[#FF873B] font-semibold">PIN Code: {siteConfig.address.postalCode}</div>
            </address>
          </div>
        </div>

        {/* Right Column: Appointment Booking, Direct Message & Status Tracker */}
        <div className="lg:col-span-7">
          <div className="rounded-2xl bg-[#151D38] border border-[#20284A] p-6 sm:p-8 space-y-6 shadow-xl">
            {/* Mode Switcher Tabs */}
            <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-[#0B1026] border border-[#20284A]">
              <button
                type="button"
                onClick={() => setActiveTab('appointment')}
                className={`py-2.5 px-2 sm:px-3 rounded-lg text-[11px] sm:text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                  activeTab === 'appointment'
                    ? 'bg-[#283E86] text-white border border-[#42D8D5]/40 shadow-sm'
                    : 'text-[#E2E8F5]/70 hover:text-white'
                }`}
              >
                <Calendar className="w-3.5 h-3.5 text-[#42D8D5] shrink-0" />
                <span className="font-bengali truncate">
                  {isBn ? 'অ্যাপয়েন্টমেন্ট' : 'Book Scan'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('status')}
                className={`py-2.5 px-2 sm:px-3 rounded-lg text-[11px] sm:text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                  activeTab === 'status'
                    ? 'bg-[#283E86] text-white border border-[#42D8D5]/40 shadow-sm'
                    : 'text-[#E2E8F5]/70 hover:text-white'
                }`}
              >
                <Search className="w-3.5 h-3.5 text-[#42D8D5] shrink-0" />
                <span className="font-bengali truncate">
                  {isBn ? 'স্ট্যাটাস দেখুন' : 'Track Status'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('message')}
                className={`py-2.5 px-2 sm:px-3 rounded-lg text-[11px] sm:text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                  activeTab === 'message'
                    ? 'bg-[#283E86] text-white border border-[#42D8D5]/40 shadow-sm'
                    : 'text-[#E2E8F5]/70 hover:text-white'
                }`}
              >
                <MessageSquare className="w-3.5 h-3.5 text-[#FF873B] shrink-0" />
                <span className="font-bengali truncate">
                  {isBn ? 'সরাসরি বার্তা' : 'Message'}
                </span>
              </button>
            </div>

            {/* TAB 1: Appointment Booking Form */}
            {activeTab === 'appointment' && (
              <>
                <div>
                  <h2 className="text-xl sm:text-2xl font-bold text-white font-bengali">
                    {isBn ? 'অ্যাপয়েন্টমেন্ট বুকিং ফর্ম' : 'Appointment Booking Form'}
                  </h2>
                  <p className="text-xs sm:text-sm text-[#E2E8F5]/75 font-bengali mt-1">
                    {isBn
                      ? 'আপনার প্রয়োজনীয় স্ক্যান বা পরামর্শের জন্য নিচের ফর্মটি পূরণ করুন—তথ্য সরাসরি সুপাবেস (Supabase) ডাটাবেসে সংরক্ষিত হবে।'
                      : 'Fill out the form below to book your radiology scan or consultation—all details are saved securely to our Supabase backend.'}
                  </p>
                </div>

                {bookingSuccess ? (
                  <div className="rounded-2xl bg-[#0B1026] border border-[#42D8D5]/50 p-6 space-y-4">
                    <div className="flex items-start gap-3">
                      <CheckCircle className="w-7 h-7 text-[#42D8D5] shrink-0 mt-0.5" />
                      <div className="space-y-1">
                        <h3 className="text-lg font-bold text-white font-bengali">
                          {isBn
                            ? 'আপনার অ্যাপয়েন্টমেন্ট সফলভাবে জমা হয়েছে!'
                            : 'Your Appointment Has Been Booked!'}
                        </h3>
                        <p className="text-xs sm:text-sm text-[#E2E8F5]/80 font-bengali">
                          {isBn
                            ? 'আপনার বুকিং তথ্য সুপাবেস ডাটাবেসে সংরক্ষিত হয়েছে। নিচের রেফারেন্স আইডিটি সংরক্ষণ করে রাখুন।'
                            : 'Your booking details are saved in Supabase. Keep your Booking Reference ID below to track status.'}
                        </p>
                      </div>
                    </div>

                    {/* Booking Reference Box */}
                    <div className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[#151D38] border border-[#42D8D5]/40">
                      <div>
                        <span className="text-[10px] font-mono-tech text-[#E2E8F5]/60 block uppercase">
                          BOOKING REFERENCE ID
                        </span>
                        <span className="text-lg font-bold font-mono-tech text-[#42D8D5] tracking-wider">
                          {bookingSuccess.bookingRef}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCopyRef(bookingSuccess.bookingRef)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0B1026] hover:bg-[#20284A] border border-[#20284A] text-xs font-mono-tech text-white cursor-pointer"
                      >
                        {copiedRef ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5 text-[#42D8D5]" />
                        )}
                        <span>{copiedRef ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[#20284A] text-xs font-mono-tech">
                      <div>
                        <span className="text-[#E2E8F5]/50 block">PATIENT / NAME</span>
                        <span className="text-white font-bold">{bookingSuccess.patientName}</span>
                      </div>
                      <div>
                        <span className="text-[#E2E8F5]/50 block">SERVICE / SCAN</span>
                        <span className="text-[#42D8D5] font-bold">{bookingSuccess.serviceType}</span>
                      </div>
                      <div>
                        <span className="text-[#E2E8F5]/50 block">PREFERRED DATE</span>
                        <span className="text-white">{bookingSuccess.preferredDate}</span>
                      </div>
                      <div>
                        <span className="text-[#E2E8F5]/50 block">PREFERRED TIME</span>
                        <span className="text-[#FF873B]">{bookingSuccess.preferredTime}</span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setBookingSuccess(null)}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#283E86] hover:bg-[#324db0] text-white text-xs font-semibold border border-[#42D8D5]/40 cursor-pointer"
                    >
                      <Calendar className="w-3.5 h-3.5 text-[#42D8D5]" />
                      <span>
                        {isBn ? 'আরেকটি অ্যাপয়েন্টমেন্ট বুক করুন' : 'Book Another Appointment'}
                      </span>
                    </button>
                  </div>
                ) : (
                  <form onSubmit={handleBookingSubmit} className="space-y-4" noValidate>
                    {/* Invisible anti-bot honeypot field */}
                    <input
                      type="text"
                      name="website"
                      value={honeypot}
                      onChange={(e) => setHoneypot(e.target.value)}
                      tabIndex={-1}
                      autoComplete="off"
                      aria-hidden="true"
                      className="hidden"
                    />
                    {/* Patient Name */}
                    <div>
                      <label
                        htmlFor="booking-name"
                        className="block text-xs font-mono-tech text-[#E2E8F5]/80 mb-1.5"
                      >
                        {isBn ? 'রোগী / আপনার নাম (Full Name) *' : 'Patient / Full Name *'}
                      </label>
                      <input
                        id="booking-name"
                        type="text"
                        value={bookingData.patientName}
                        onChange={(e) =>
                          setBookingData({ ...bookingData, patientName: e.target.value })
                        }
                        placeholder={isBn ? 'যেমন: অনির্বাণ চক্রবর্তী' : 'e.g. Anirban Chakraborty'}
                        className="w-full px-4 py-3 rounded-xl bg-[#0B1026] border border-[#20284A] focus:border-[#42D8D5] focus:outline-none focus:ring-1 focus:ring-[#42D8D5] text-white text-sm"
                      />
                      {bookingErrors.patientName && (
                        <p className="text-xs text-[#FF6B4A] flex items-center gap-1 mt-1 font-bengali">
                          <AlertCircle className="w-3.5 h-3.5" />
                          <span>{bookingErrors.patientName}</span>
                        </p>
                      )}
                    </div>

                    {/* Phone & Email */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label
                          htmlFor="booking-phone"
                          className="block text-xs font-mono-tech text-[#E2E8F5]/80 mb-1.5"
                        >
                          {isBn ? 'ফোন নম্বর (Phone Number) *' : 'Phone Number *'}
                        </label>
                        <input
                          id="booking-phone"
                          type="tel"
                          value={bookingData.phone}
                          onChange={(e) =>
                            setBookingData({ ...bookingData, phone: e.target.value })
                          }
                          placeholder="+91 98XXXXXXXX"
                          className="w-full px-4 py-3 rounded-xl bg-[#0B1026] border border-[#20284A] focus:border-[#42D8D5] focus:outline-none focus:ring-1 focus:ring-[#42D8D5] text-white text-sm"
                        />
                        {bookingErrors.phone && (
                          <p className="text-xs text-[#FF6B4A] flex items-center gap-1 mt-1 font-bengali">
                            <AlertCircle className="w-3.5 h-3.5" />
                            <span>{bookingErrors.phone}</span>
                          </p>
                        )}
                      </div>

                      <div>
                        <label
                          htmlFor="booking-email"
                          className="block text-xs font-mono-tech text-[#E2E8F5]/80 mb-1.5"
                        >
                          {isBn ? 'ইমেল আইডি (Email - ঐচ্ছিক)' : 'Email ID (Optional)'}
                        </label>
                        <input
                          id="booking-email"
                          type="email"
                          value={bookingData.email}
                          onChange={(e) =>
                            setBookingData({ ...bookingData, email: e.target.value })
                          }
                          placeholder="name@example.com"
                          className="w-full px-4 py-3 rounded-xl bg-[#0B1026] border border-[#20284A] focus:border-[#42D8D5] focus:outline-none focus:ring-1 focus:ring-[#42D8D5] text-white text-sm"
                        />
                      </div>
                    </div>

                    {/* Service / Scan Type */}
                    <div>
                      <label
                        htmlFor="booking-service"
                        className="block text-xs font-mono-tech text-[#E2E8F5]/80 mb-1.5"
                      >
                        <span className="inline-flex items-center gap-1.5">
                          <Stethoscope className="w-3.5 h-3.5 text-[#42D8D5]" />
                          <span>
                            {isBn
                              ? 'স্ক্যান / পরিষেবার ধরন (Service / Scan Type) *'
                              : 'Scan / Service Type *'}
                          </span>
                        </span>
                      </label>
                      <select
                        id="booking-service"
                        value={bookingData.serviceType}
                        onChange={(e) =>
                          setBookingData({ ...bookingData, serviceType: e.target.value })
                        }
                        className="w-full px-4 py-3 rounded-xl bg-[#0B1026] border border-[#20284A] focus:border-[#42D8D5] focus:outline-none focus:ring-1 focus:ring-[#42D8D5] text-white text-sm cursor-pointer"
                      >
                        {serviceOptions.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Dynamic Scan Preparation Guide */}
                    {prepTips.length > 0 && (
                      <div className="rounded-xl bg-[#0B1026]/80 border border-[#42D8D5]/30 p-3.5 space-y-2">
                        <div className="flex items-center gap-2 text-xs font-semibold text-[#42D8D5] font-bengali">
                          <Info className="w-4 h-4 shrink-0" />
                          <span>
                            {isBn
                              ? `${bookingData.serviceType} — স্ক্যানের পূর্ব-প্রস্তুতি:`
                              : `${bookingData.serviceType} — Patient Preparation Guide:`}
                          </span>
                        </div>
                        <ul className="space-y-1 pl-1">
                          {prepTips.map((tip, i) => (
                            <li
                              key={i}
                              className="text-[11px] sm:text-xs text-[#E2E8F5]/80 font-bengali flex items-start gap-1.5 leading-relaxed"
                            >
                              <span className="text-[#FF873B] font-bold">•</span>
                              <span>{tip}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {/* Preferred Date & Time */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label
                          htmlFor="booking-date"
                          className="block text-xs font-mono-tech text-[#E2E8F5]/80 mb-1.5"
                        >
                          <span className="inline-flex items-center gap-1.5">
                            <Calendar className="w-3.5 h-3.5 text-[#42D8D5]" />
                            <span>
                              {isBn ? 'পছন্দের তারিখ (Preferred Date) *' : 'Preferred Date *'}
                            </span>
                          </span>
                        </label>
                        <input
                          id="booking-date"
                          type="date"
                          value={bookingData.preferredDate}
                          onChange={(e) =>
                            setBookingData({
                              ...bookingData,
                              preferredDate: e.target.value,
                            })
                          }
                          className="w-full px-4 py-3 rounded-xl bg-[#0B1026] border border-[#20284A] focus:border-[#42D8D5] focus:outline-none focus:ring-1 focus:ring-[#42D8D5] text-white text-sm [color-scheme:dark]"
                        />
                        {bookingErrors.preferredDate && (
                          <p className="text-xs text-[#FF6B4A] flex items-center gap-1 mt-1 font-bengali">
                            <AlertCircle className="w-3.5 h-3.5" />
                            <span>{bookingErrors.preferredDate}</span>
                          </p>
                        )}
                      </div>

                      <div>
                        <label
                          htmlFor="booking-time"
                          className="block text-xs font-mono-tech text-[#E2E8F5]/80 mb-1.5"
                        >
                          <span className="inline-flex items-center gap-1.5">
                            <Clock className="w-3.5 h-3.5 text-[#FF873B]" />
                            <span>
                              {isBn ? 'পছন্দের সময় (Preferred Time)' : 'Preferred Time Slot'}
                            </span>
                          </span>
                        </label>
                        <select
                          id="booking-time"
                          value={bookingData.preferredTime}
                          onChange={(e) =>
                            setBookingData({
                              ...bookingData,
                              preferredTime: e.target.value,
                            })
                          }
                          className="w-full px-4 py-3 rounded-xl bg-[#0B1026] border border-[#20284A] focus:border-[#42D8D5] focus:outline-none focus:ring-1 focus:ring-[#42D8D5] text-white text-sm cursor-pointer"
                        >
                          {timeSlots.map((slot) => (
                            <option key={slot.value} value={slot.value}>
                              {slot.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {/* Scan Safety Screening Checklist */}
                    {isImagingScan && (
                      <div className="rounded-xl bg-[#0B1026]/70 border border-[#20284A] p-3.5 space-y-2.5">
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-[#FF873B] font-bengali">
                          <ShieldAlert className="w-4 h-4 shrink-0" />
                          <span>
                            {isBn
                              ? 'সেফটি স্ক্রিনিং চেকলিস্ট (ঐচ্ছিক):'
                              : 'Scan Safety Screening Checklist (Optional):'}
                          </span>
                        </div>
                        <div className="space-y-2 text-xs text-[#E2E8F5]/85 font-bengali">
                          <label className="flex items-center gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={safetyChecks.noMetalOrPacemaker}
                              onChange={(e) =>
                                setSafetyChecks({
                                  ...safetyChecks,
                                  noMetalOrPacemaker: e.target.checked,
                                })
                              }
                              className="rounded border-[#20284A] bg-[#151D38] text-[#42D8D5] focus:ring-[#42D8D5]"
                            />
                            <span>
                              {isBn
                                ? 'শরীরে কোনো পেসমেকার বা ধাতব ইমপ্লান্ট নেই'
                                : 'No pacemaker or metallic implant'}
                            </span>
                          </label>
                          <label className="flex items-center gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={safetyChecks.bringingReports}
                              onChange={(e) =>
                                setSafetyChecks({
                                  ...safetyChecks,
                                  bringingReports: e.target.checked,
                                })
                              }
                              className="rounded border-[#20284A] bg-[#151D38] text-[#42D8D5] focus:ring-[#42D8D5]"
                            />
                            <span>
                              {isBn
                                ? 'ডাক্তারের প্রেসক্রিপশন ও পুরোনো রিপোর্ট সাথে নিয়ে আসব'
                                : 'Bringing doctor prescription & previous reports'}
                            </span>
                          </label>
                          <label className="flex items-center gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={safetyChecks.pregnancyChecked}
                              onChange={(e) =>
                                setSafetyChecks({
                                  ...safetyChecks,
                                  pregnancyChecked: e.target.checked,
                                })
                              }
                              className="rounded border-[#20284A] bg-[#151D38] text-[#42D8D5] focus:ring-[#42D8D5]"
                            />
                            <span>
                              {isBn
                                ? 'গর্ভাবস্থা সংক্রান্ত সতর্কতা যাচাই করা হয়েছে'
                                : 'Pregnancy safety precaution acknowledged'}
                            </span>
                          </label>
                        </div>
                      </div>
                    )}

                    {/* Additional Notes */}
                    <div>
                      <label
                        htmlFor="booking-notes"
                        className="block text-xs font-mono-tech text-[#E2E8F5]/80 mb-1.5"
                      >
                        {isBn
                          ? 'অতিরিক্ত তথ্য / রেফারেন্স বিবরণ (ঐচ্ছিক)'
                          : 'Additional Notes / Prescription Details (Optional)'}
                      </label>
                      <textarea
                        id="booking-notes"
                        rows={3}
                        value={bookingData.notes}
                        onChange={(e) =>
                          setBookingData({ ...bookingData, notes: e.target.value })
                        }
                        placeholder={
                          isBn
                            ? 'যেমন: MRI Brain / ডাক্তারের পরামর্শ বা জরুরি তথ্য লিখুন...'
                            : 'e.g. MRI Brain protocol, contrast requirement, or clinical notes...'
                        }
                        className="w-full px-4 py-3 rounded-xl bg-[#0B1026] border border-[#20284A] focus:border-[#42D8D5] focus:outline-none focus:ring-1 focus:ring-[#42D8D5] text-white text-sm resize-none"
                      />
                    </div>

                    {bookingSubmitError && (
                      <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/40 text-xs sm:text-sm text-rose-300 flex items-start gap-2 font-bengali">
                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>{bookingSubmitError}</span>
                      </div>
                    )}

                    <div className="pt-2 space-y-2.5">
                      <button
                        type="submit"
                        disabled={bookingSubmitting}
                        className="w-full py-3.5 px-6 rounded-xl bg-[#283E86] hover:bg-[#324db0] disabled:opacity-60 text-white font-semibold text-sm transition-all flex items-center justify-center gap-2 border border-[#42D8D5]/30 hover:border-[#42D8D5] shadow-md cursor-pointer"
                      >
                        {bookingSubmitting ? (
                          <Loader2 className="w-4 h-4 animate-spin text-[#42D8D5]" />
                        ) : (
                          <Calendar className="w-4 h-4 text-[#42D8D5]" />
                        )}
                        <span className="font-bengali">
                          {bookingSubmitting
                            ? isBn
                              ? 'সংরক্ষণ করা হচ্ছে...'
                              : 'Saving Booking...'
                            : isBn
                            ? 'অ্যাপয়েন্টমেন্ট বুক করুন'
                            : 'Confirm Appointment Booking'}
                        </span>
                      </button>
                      <p className="text-xs text-[#E2E8F5]/60 font-bengali text-center">
                        {isBn
                          ? '* বুকিংয়ের তথ্য সরাসরি Supabase ব্যাকএন্ড ডাটাবেসে নিরাপদে সংরক্ষিত হয়।'
                          : '* Booking details are stored directly and securely in the Supabase backend database.'}
                      </p>
                    </div>
                  </form>
                )}
              </>
            )}

            {/* TAB 2: Track Booking Status */}
            {activeTab === 'status' && (
              <div className="space-y-5">
                <div>
                  <h2 className="text-xl sm:text-2xl font-bold text-white font-bengali">
                    {isBn
                      ? 'আপনার অ্যাপয়েন্টমেন্ট স্ট্যাটাস দেখুন'
                      : 'Check Your Appointment Status'}
                  </h2>
                  <p className="text-xs sm:text-sm text-[#E2E8F5]/75 font-bengali mt-1">
                    {isBn
                      ? 'বুকিংয়ের সময় দেওয়া আপনার ফোন নম্বর (এবং চাইলে রেফারেন্স আইডি) দিয়ে লাইভ স্ট্যাটাস যাচাই করুন।'
                      : 'Enter the phone number used during booking (and optional Booking Ref ID) to check live status.'}
                  </p>
                </div>

                <form onSubmit={handleTrackStatus} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label
                        htmlFor="track-phone"
                        className="block text-xs font-mono-tech text-[#E2E8F5]/80 mb-1.5"
                      >
                        {isBn ? 'ফোন নম্বর (Phone Number) *' : 'Phone Number *'}
                      </label>
                      <input
                        id="track-phone"
                        type="tel"
                        value={trackPhone}
                        onChange={(e) => setTrackPhone(e.target.value)}
                        placeholder="+91 98XXXXXXXX"
                        className="w-full px-4 py-3 rounded-xl bg-[#0B1026] border border-[#20284A] focus:border-[#42D8D5] focus:outline-none text-white text-sm"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="track-ref"
                        className="block text-xs font-mono-tech text-[#E2E8F5]/80 mb-1.5"
                      >
                        {isBn ? 'রেফারেন্স আইডি (ঐচ্ছিক)' : 'Booking Ref ID (Optional)'}
                      </label>
                      <input
                        id="track-ref"
                        type="text"
                        value={trackRef}
                        onChange={(e) => setTrackRef(e.target.value)}
                        placeholder="SK-123456"
                        className="w-full px-4 py-3 rounded-xl bg-[#0B1026] border border-[#20284A] focus:border-[#42D8D5] focus:outline-none text-white text-sm font-mono-tech uppercase"
                      />
                    </div>
                  </div>

                  {trackError && (
                    <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/40 text-xs text-rose-300 flex items-start gap-2 font-bengali">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{trackError}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={trackLoading}
                    className="w-full py-3 px-6 rounded-xl bg-[#283E86] hover:bg-[#324db0] disabled:opacity-60 text-white font-semibold text-sm transition-all flex items-center justify-center gap-2 border border-[#42D8D5]/30 cursor-pointer"
                  >
                    {trackLoading ? (
                      <Loader2 className="w-4 h-4 animate-spin text-[#42D8D5]" />
                    ) : (
                      <Search className="w-4 h-4 text-[#42D8D5]" />
                    )}
                    <span className="font-bengali">
                      {isBn ? 'স্ট্যাটাস খুঁজুন' : 'Check Live Status'}
                    </span>
                  </button>
                </form>

                {trackResults && (
                  <div className="space-y-3 pt-2">
                    {trackResults.length === 0 ? (
                      <div className="p-5 rounded-xl bg-[#0B1026] border border-[#20284A] text-center text-xs sm:text-sm text-[#E2E8F5]/75 font-bengali">
                        {isBn
                          ? 'এই ফোন নম্বরে কোনো বুকিং পাওয়া যায়নি।'
                          : 'No appointments found matching that phone number.'}
                      </div>
                    ) : (
                      trackResults.map((item, idx) => (
                        <div
                          key={idx}
                          className="p-4 rounded-xl bg-[#0B1026] border border-[#20284A] space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <span className="text-xs font-mono-tech font-bold text-[#42D8D5]">
                              REF: {item.booking_ref}
                            </span>
                            <span
                              className={`text-[11px] font-mono-tech uppercase px-2.5 py-0.5 rounded-full border ${
                                item.status === 'confirmed'
                                  ? 'bg-[#42D8D5]/15 text-[#42D8D5] border-[#42D8D5]/40'
                                  : item.status === 'completed'
                                  ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/40'
                                  : item.status === 'cancelled'
                                  ? 'bg-rose-500/15 text-rose-400 border-rose-500/40'
                                  : 'bg-[#FF873B]/15 text-[#FF873B] border-[#FF873B]/40'
                              }`}
                            >
                              {item.status}
                            </span>
                          </div>
                          <div className="text-sm font-bold text-white">
                            {item.patient_name} —{' '}
                            <span className="text-[#42D8D5] font-normal">
                              {item.service_type}
                            </span>
                          </div>
                          <div className="flex flex-wrap gap-4 text-xs font-mono-tech text-[#E2E8F5]/70">
                            {item.preferred_date && <span>Date: {item.preferred_date}</span>}
                            {item.preferred_time && <span>Time: {item.preferred_time}</span>}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            )}

            {/* TAB 3: Direct Message Form (Also saved to Supabase) */}
            {activeTab === 'message' && (
              <>
                <div>
                  <h2 className="text-xl sm:text-2xl font-bold text-white font-bengali">
                    {t.contact.formTitle}
                  </h2>
                  <p className="text-xs sm:text-sm text-[#E2E8F5]/75 font-bengali mt-1">
                    {isBn
                      ? 'যেকোনো প্রশ্ন বা আলোচনার জন্য বার্তা পাঠান — সরাসরি সুপাবেস ডাটাবেসে সংরক্ষিত হবে।'
                      : 'Send a direct inquiry or message — saved securely to our Supabase backend.'}
                  </p>
                </div>

                <form onSubmit={handleMessageSubmit} className="space-y-4" noValidate>
                  {/* Name */}
                  <div>
                    <label
                      htmlFor="contact-name"
                      className="block text-xs font-mono-tech text-[#E2E8F5]/80 mb-1.5"
                    >
                      {t.contact.nameLabel}
                    </label>
                    <input
                      id="contact-name"
                      type="text"
                      value={formData.name}
                      onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                      placeholder={t.contact.namePlaceholder}
                      className="w-full px-4 py-3 rounded-xl bg-[#0B1026] border border-[#20284A] focus:border-[#42D8D5] focus:outline-none focus:ring-1 focus:ring-[#42D8D5] text-white text-sm"
                    />
                    {errors.name && (
                      <p className="text-xs text-[#FF6B4A] flex items-center gap-1 mt-1 font-bengali">
                        <AlertCircle className="w-3.5 h-3.5" />
                        <span>{errors.name}</span>
                      </p>
                    )}
                  </div>

                  {/* Contact (Email or Phone) */}
                  <div>
                    <label
                      htmlFor="contact-detail"
                      className="block text-xs font-mono-tech text-[#E2E8F5]/80 mb-1.5"
                    >
                      {t.contact.contactLabel}
                    </label>
                    <input
                      id="contact-detail"
                      type="text"
                      value={formData.contact}
                      onChange={(e) => setFormData({ ...formData, contact: e.target.value })}
                      placeholder={t.contact.contactPlaceholder}
                      className="w-full px-4 py-3 rounded-xl bg-[#0B1026] border border-[#20284A] focus:border-[#42D8D5] focus:outline-none focus:ring-1 focus:ring-[#42D8D5] text-white text-sm"
                    />
                    {errors.contact && (
                      <p className="text-xs text-[#FF6B4A] flex items-center gap-1 mt-1 font-bengali">
                        <AlertCircle className="w-3.5 h-3.5" />
                        <span>{errors.contact}</span>
                      </p>
                    )}
                  </div>

                  {/* Subject */}
                  <div>
                    <label
                      htmlFor="contact-subject"
                      className="block text-xs font-mono-tech text-[#E2E8F5]/80 mb-1.5"
                    >
                      {t.contact.subjectLabel}
                    </label>
                    <input
                      id="contact-subject"
                      type="text"
                      value={formData.subject}
                      onChange={(e) => setFormData({ ...formData, subject: e.target.value })}
                      placeholder={t.contact.subjectPlaceholder}
                      className="w-full px-4 py-3 rounded-xl bg-[#0B1026] border border-[#20284A] focus:border-[#42D8D5] focus:outline-none focus:ring-1 focus:ring-[#42D8D5] text-white text-sm"
                    />
                    {errors.subject && (
                      <p className="text-xs text-[#FF6B4A] flex items-center gap-1 mt-1 font-bengali">
                        <AlertCircle className="w-3.5 h-3.5" />
                        <span>{errors.subject}</span>
                      </p>
                    )}
                  </div>

                  {/* Message */}
                  <div>
                    <label
                      htmlFor="contact-message"
                      className="block text-xs font-mono-tech text-[#E2E8F5]/80 mb-1.5"
                    >
                      {t.contact.messageLabel}
                    </label>
                    <textarea
                      id="contact-message"
                      rows={4}
                      value={formData.message}
                      onChange={(e) => setFormData({ ...formData, message: e.target.value })}
                      placeholder={t.contact.messagePlaceholder}
                      className="w-full px-4 py-3 rounded-xl bg-[#0B1026] border border-[#20284A] focus:border-[#42D8D5] focus:outline-none focus:ring-1 focus:ring-[#42D8D5] text-white text-sm resize-none"
                    />
                    {errors.message && (
                      <p className="text-xs text-[#FF6B4A] flex items-center gap-1 mt-1 font-bengali">
                        <AlertCircle className="w-3.5 h-3.5" />
                        <span>{errors.message}</span>
                      </p>
                    )}
                  </div>

                  {msgSubmitError && (
                    <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/40 text-xs text-rose-300 flex items-center gap-2 font-bengali">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>{msgSubmitError}</span>
                    </div>
                  )}

                  {/* Submission Button */}
                  <div className="pt-2 space-y-3">
                    <button
                      type="submit"
                      disabled={msgSubmitting}
                      className="w-full py-3.5 px-6 rounded-xl bg-[#283E86] hover:bg-[#324db0] disabled:opacity-60 text-white font-semibold text-sm transition-all flex items-center justify-center gap-2 border border-[#42D8D5]/30 hover:border-[#42D8D5] shadow-md cursor-pointer"
                    >
                      {msgSubmitting ? (
                        <Loader2 className="w-4 h-4 animate-spin text-[#42D8D5]" />
                      ) : (
                        <Send className="w-4 h-4 text-[#42D8D5]" />
                      )}
                      <span>{isBn ? 'বার্তা পাঠান' : 'Send Message'}</span>
                    </button>
                  </div>

                  {draftGenerated && (
                    <div className="p-4 rounded-xl bg-[#0B1026] border border-[#42D8D5]/50 flex items-center gap-2.5 text-xs sm:text-sm text-[#42D8D5] font-bengali">
                      <CheckCircle className="w-5 h-5 shrink-0" />
                      <span>
                        {isBn
                          ? 'আপনার বার্তা সফলভাবে সুপাবেস ডাটাবেসে সংরক্ষিত হয়েছে!'
                          : 'Your message has been saved successfully to Supabase!'}
                      </span>
                    </div>
                  )}
                </form>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
