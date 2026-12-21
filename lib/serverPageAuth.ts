import { redirect } from 'next/navigation';
import { getAuthenticatedSession } from './auth';
import { sanitizeRelativeRedirect } from './redirects';
import { UserRole, UserSession } from '@/types/auth';

export type PageGuardResult =
  | { allowed: true; session: UserSession }
  | { allowed: false; session: UserSession };

/**
 * Server-side page/layout guard:
 * - Unauthenticated requests are redirected to /login?redirect=<safeRelativePath>
 * - Authenticated users with an activeRole mismatch receive `{ allowed: false, session }`
 *   so callers render `<RoleAccessDenied />` without leaking protected UI.
 */
export async function requirePageRole(
  requiredRole: UserRole,
  currentRelativePath: string
): Promise<PageGuardResult> {
  const session = await getAuthenticatedSession();
  if (!session) {
    const safeTarget = sanitizeRelativeRedirect(currentRelativePath);
    const loginHref = safeTarget
      ? `/login?redirect=${encodeURIComponent(safeTarget)}`
      : '/login';
    redirect(loginHref);
  }

  if (session.activeRole !== requiredRole) {
    return { allowed: false, session };
  }

  return { allowed: true, session };
}

export function buildQueryString(
  searchParams?: Record<string, string | string[] | undefined>
): string {
  if (!searchParams) return '';
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(searchParams)) {
    if (Array.isArray(v)) {
      v.forEach((item) => {
        if (typeof item === 'string') params.append(k, item);
      });
    } else if (typeof v === 'string') {
      params.set(k, v);
    }
  }
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}
