/**
 * ============================================================================
 * التحقق التشفيري من رموز Firebase ID Tokens على الخادم (RS256)
 * Cryptographic Firebase ID Token Verification (RS256 via Google Public Certs)
 * ============================================================================
 *
 * يتيح للمستخدمين المسجلين عبر Google (Firebase Auth) المشاركة بأمان في نفس
 * لوحة المتصدرين على الخادم دون الحاجة إلى Firebase Admin SDK أو IAM.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

let cachedCerts: Record<string, string> | null = null;
let certsExpiresAt = 0;

function readProjectId(): string {
  const cfgPath = path.resolve(__dirname, '..', 'firebase-applet-config.json');
  const raw = fs.readFileSync(cfgPath, 'utf8');
  const parsed = JSON.parse(raw) as { projectId?: string };
  if (!parsed.projectId) {
    throw new Error('Missing projectId in firebase-applet-config.json');
  }
  return parsed.projectId;
}

const FIREBASE_PROJECT_ID = readProjectId();

async function getGooglePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (cachedCerts && now < certsExpiresAt) {
    return cachedCerts;
  }

  const res = await fetch(CERTS_URL);
  if (!res.ok) {
    throw new Error('Failed to fetch Google public certificates');
  }

  const cacheControl = res.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeSec = maxAgeMatch ? Number(maxAgeMatch[1]) : 3600;

  cachedCerts = (await res.json()) as Record<string, string>;
  certsExpiresAt = now + Math.max(60, maxAgeSec) * 1000;
  return cachedCerts;
}

function decodeBase64UrlJson<T>(segment: string): T {
  const jsonStr = Buffer.from(segment, 'base64url').toString('utf8');
  return JSON.parse(jsonStr) as T;
}

export interface VerifiedFirebaseIdentity {
  uid: string;
  displayName: string;
  email: string;
}

/**
 * التحقق من صحة توقيع وتاريخ صلاحية Firebase ID Token
 * Verify RS256 signature, issuer, audience, and expiration of a Firebase ID token
 */
export async function verifyFirebaseIdToken(idToken: string): Promise<VerifiedFirebaseIdentity | null> {
  const parts = idToken.split('.');
  if (parts.length !== 3) return null;

  try {
    const [headerB64, payloadB64, sigB64] = parts;
    const header = decodeBase64UrlJson<{ alg?: string; kid?: string }>(headerB64);
    if (header.alg !== 'RS256' || !header.kid) return null;

    const certs = await getGooglePublicCerts();
    const certPem = certs[header.kid];
    if (!certPem) return null;

    const signingInput = Buffer.from(`${headerB64}.${payloadB64}`);
    const signature = Buffer.from(sigB64, 'base64url');
    const isValidSig = crypto.verify('RSA-SHA256', signingInput, certPem, signature);
    if (!isValidSig) return null;

    const payload = decodeBase64UrlJson<{
      iss?: string;
      aud?: string;
      sub?: string;
      exp?: number;
      iat?: number;
      name?: string;
      email?: string;
    }>(payloadB64);

    const nowSec = Math.floor(Date.now() / 1000);
    if (payload.aud !== FIREBASE_PROJECT_ID) return null;
    if (payload.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`) return null;
    if (!payload.sub || payload.sub.length > 128) return null;
    if (typeof payload.exp !== 'number' || payload.exp <= nowSec) return null;
    if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) return null;

    const email = typeof payload.email === 'string' ? payload.email : '';
    const rawName =
      typeof payload.name === 'string' && payload.name.trim().length >= 2
        ? payload.name.trim()
        : email.split('@')[0] || 'طالب STEM';

    return {
      uid: `fb_${payload.sub}`,
      displayName: rawName.slice(0, 80),
      email,
    };
  } catch {
    return null;
  }
}
