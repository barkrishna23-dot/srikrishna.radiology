/**
 * Safe URL & input validation helpers to prevent unsafe schemes and malformed links.
 */

export function isSafeImageUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/')) return !trimmed.startsWith('//');
  if (/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return trimmed.length <= 450_000;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function safeTelHref(phone: string | null | undefined): string {
  const cleaned = String(phone || '').replace(/[^\d+]/g, '');
  return cleaned.length >= 3 ? `tel:${cleaned}` : '#';
}

export function safeMailtoHref(email: string | null | undefined): string {
  const trimmed = String(email || '').trim();
  if (!trimmed || /[\r\n"<>]/.test(trimmed)) return '#';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) return '#';
  return `mailto:${encodeURIComponent(trimmed).replace(/%40/g, '@')}`;
}

export function safeWhatsAppHref(phone: string | null | undefined, message: string): string {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length < 7) return '#';
  const waNumber = digits.length === 10 ? `91${digits}` : digits;
  return `https://wa.me/${waNumber}?text=${encodeURIComponent(message)}`;
}

export function clampText(value: string | null | undefined, maxLen: number): string {
  return String(value ?? '').trim().slice(0, maxLen);
}
