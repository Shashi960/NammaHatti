import { SignJWT, jwtVerify } from 'jose';
import { cookies } from 'next/headers';
import { UserSession } from '@/types/auth';
import { getJwtSecretString } from './config';

const COOKIE_NAME = 'lm_session';

function getEncodedKey(): Uint8Array {
  return new TextEncoder().encode(getJwtSecretString());
}

export async function createSessionToken(payload: UserSession): Promise<string> {
  const days = Math.max(1, parseInt(process.env.SESSION_EXPIRY_DAYS || '7', 10) || 7);
  return new SignJWT({ ...payload })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(`${days}d`)
    .sign(getEncodedKey());
}

export async function verifySessionToken(token: string): Promise<UserSession | null> {
  try {
    const { payload } = await jwtVerify(token, getEncodedKey(), {
      algorithms: ['HS256'],
    });
    return payload as unknown as UserSession;
  } catch {
    return null;
  }
}

export async function getCurrentSession(): Promise<UserSession | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;
  if (!token) return null;
  return verifySessionToken(token);
}

export function getSessionCookieName(): string {
  return COOKIE_NAME;
}
