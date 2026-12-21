import { UserRole } from '@/types/auth';

export function getDashboardPathForRole(role: UserRole): string {
  switch (role) {
    case 'SHOP':
      return '/business/dashboard';
    case 'TRAVELLER':
      return '/partner/home';
    case 'ADMIN':
      return '/admin/dashboard';
    case 'CUSTOMER':
    default:
      return '/customer/dashboard';
  }
}

/**
 * Ensures post-login redirect targets are strictly site-relative paths (prevents open redirects).
 */
export function sanitizeRelativeRedirect(rawUrl?: string | null): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  // Reject backslashes, control characters, protocol-relative URLs (//evil.com), or schemes
  if (
    !trimmed.startsWith('/') ||
    trimmed.startsWith('//') ||
    trimmed.startsWith('/\\') ||
    trimmed.includes('\\') ||
    /[\x00-\x1f\x7f]/.test(trimmed)
  ) {
    return null;
  }

  // Prevent redirect loops back into auth pages
  const pathname = trimmed.split('?')[0].split('#')[0];
  if (pathname === '/login' || pathname === '/register') {
    return null;
  }

  return trimmed;
}
