/**
 * Safe configurable WhatsApp support & community link helpers.
 * Never hard-codes personal phone numbers and never embeds PINs, addresses, or payment data.
 */

const ALLOWED_WHATSAPP_HOSTS = new Set(['wa.me', 'chat.whatsapp.com', 'api.whatsapp.com']);
const SENSITIVE_PATTERN = /\b(?:pickup\s*pin|delivery\s*pin|otp|password|token|secret)\b/gi;

export function validateWhatsAppSupportUrl(rawUrl: string): string | null {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    if (!ALLOWED_WHATSAPP_HOSTS.has(parsed.hostname.toLowerCase())) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function buildSafeWhatsAppSupportLink(
  baseUrl: string | undefined | null,
  safeTopicText?: string
): string | null {
  const valid = validateWhatsAppSupportUrl(baseUrl || '');
  if (!valid) return null;
  if (!safeTopicText) return valid;

  const cleanText = safeTopicText
    .replace(SENSITIVE_PATTERN, '[REDACTED]')
    .replace(/\b\d{6}\b/g, '[CODE]')
    .trim()
    .slice(0, 140);

  const u = new URL(valid);
  if (u.hostname.toLowerCase() === 'wa.me' && cleanText) {
    u.searchParams.set('text', cleanText);
  }
  return u.toString();
}
