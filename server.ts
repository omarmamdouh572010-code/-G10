/**
 * ============================================================================
 * خادم Express الكامل للمصادقة الحقيقية بالبريد وكلمة المرور وخدمة تطبيق Vite
 * Full-Stack Express Server for Real Email/Password Auth + Vite App Serving
 * ============================================================================
 */

import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AuthStore, AuthStoreError } from './server/authStore.ts';
import type { PublicUser } from './server/authStore.ts';
import { verifyFirebaseIdToken } from './server/firebaseTokenVerify.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const SESSION_COOKIE_NAME = 'stem_session';
const SESSION_MAX_AGE_SEC = 7 * 24 * 60 * 60;

// Persistent SQLite database stored inside workspace ./data directory
const dbPath = path.resolve(__dirname, 'data', 'stem_auth.db');
const authStore = new AuthStore(dbPath);

interface LeaderboardIdentity {
  userId: string;
  displayName: string;
  school: string;
}

interface AuthenticatedRequest extends Request {
  authUser?: PublicUser;
  sessionToken?: string;
  leaderboardUser?: LeaderboardIdentity;
}

/**
 * تحليل ترويسة Cookie بأمان بدون مكتبات إضافية
 * Safe minimal cookie header parser
 */
function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (!cookieHeader) return cookies;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        cookies[key] = decodeURIComponent(val);
      } catch {
        cookies[key] = val;
      }
    }
  }
  return cookies;
}

/**
 * إصدار كوكي الجلسة HttpOnly مع إعدادات متوافقة مع iframe HTTPS و localhost
 * Emit HttpOnly session cookie (SameSite=None; Secure; Partitioned in HTTPS iframe, Lax on local HTTP)
 */
function setSessionCookie(req: Request, res: Response, token: string): void {
  const isHttps = req.secure || req.get('x-forwarded-proto') === 'https';
  const attrs = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'HttpOnly',
    'Path=/',
    `Max-Age=${SESSION_MAX_AGE_SEC}`,
  ];
  if (isHttps) {
    attrs.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    attrs.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', attrs.join('; '));
}

function clearSessionCookie(req: Request, res: Response): void {
  const isHttps = req.secure || req.get('x-forwarded-proto') === 'https';
  const attrs = [
    `${SESSION_COOKIE_NAME}=`,
    'HttpOnly',
    'Path=/',
    'Max-Age=0',
  ];
  if (isHttps) {
    attrs.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    attrs.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', attrs.join('; '));
}

/**
 * محدّد معدل الطلبات لمنع هجمات التخمين المتكرر (Rate Limiting)
 * Simple sliding-window in-memory rate limiter for auth endpoints
 */
const rateBuckets = new Map<string, { count: number; resetAt: number }>();
function authRateLimit(req: Request, res: Response, next: NextFunction): void {
  const key = req.ip || 'unknown';
  const now = Date.now();
  const windowMs = 15 * 60 * 1000;
  const maxAttempts = 30;
  const bucket = rateBuckets.get(key);

  if (!bucket || bucket.resetAt <= now) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return next();
  }
  if (bucket.count >= maxAttempts) {
    res.status(429).json({
      error: 'تم تجاوز عدد المحاولات المسموح به مؤقتاً. انتظر قليلاً ثم أعد المحاولة.',
    });
    return;
  }
  bucket.count += 1;
  next();
}

/**
 * حماية CSRF على الطلبات التغييرية المعتمدة على الكوكيز
 * CSRF protection requiring custom XMLHttpRequest header on state-changing API routes
 */
function requireCsrfHeader(req: Request, res: Response, next: NextFunction): void {
  if (req.get('x-requested-with') !== 'XMLHttpRequest') {
    res.status(403).json({ error: 'طلب غير مصرح به.' });
    return;
  }
  next();
}

/**
 * التحقق الإلزامي من جلسة المستخدم على الخادم لكل مسار محمي
 * Server-side session verification middleware for all protected API routes
 */
function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const cookies = parseCookies(req.headers.cookie);
  const token = cookies[SESSION_COOKIE_NAME];
  const user = authStore.getUserBySessionToken(token);
  if (!user) {
    res.status(401).json({ error: 'يجب تسجيل الدخول أولاً للوصول إلى هذا المحتوى.' });
    return;
  }
  req.authUser = user;
  req.sessionToken = token;
  next();
}

/**
 * مصادقة موحّدة لمسارات لوحة المتصدرين (تقبل جلسة HttpOnly أو Firebase ID Token موثّق)
 * Unified auth middleware for leaderboard routes (supports both HttpOnly cookie & RS256 Firebase Bearer token)
 */
async function requireLeaderboardAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const cookies = parseCookies(req.headers.cookie);
  const serverUser = authStore.getUserBySessionToken(cookies[SESSION_COOKIE_NAME]);
  if (serverUser) {
    req.leaderboardUser = {
      userId: serverUser.id,
      displayName: serverUser.displayName,
      school: serverUser.school,
    };
    return next();
  }

  const authHeader = req.get('authorization') || '';
  if (authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    const verified = await verifyFirebaseIdToken(token);
    if (verified) {
      req.leaderboardUser = {
        userId: verified.uid,
        displayName: verified.displayName,
        school: '',
      };
      return next();
    }
  }

  res.status(401).json({ error: 'يجب تسجيل الدخول للوصول إلى لوحة المتصدرين.' });
}

function handleRouteError(res: Response, err: unknown): void {
  if (err instanceof AuthStoreError) {
    res.status(err.status).json({
      error: err.message,
      code: err.code,
      ...(err.details ?? {}),
    });
    return;
  }
  console.error('Server route error:', err);
  res.status(500).json({ error: 'حدث خطأ داخلي في الخادم. يرجى المحاولة مرة أخرى.' });
}

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '64kb' }));
  app.use('/api', (_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  // ── Authentication Routes (/api/auth/*) ──────────────────────────────────
  app.get('/api/auth/me', (req: Request, res: Response) => {
    const cookies = parseCookies(req.headers.cookie);
    const user = authStore.getUserBySessionToken(cookies[SESSION_COOKIE_NAME]);
    res.json({ user });
  });

  app.post('/api/auth/signup', requireCsrfHeader, authRateLimit, async (req: Request, res: Response) => {
    try {
      const { displayName, email, school, password, securityPin } = req.body ?? {};
      const result = await authStore.signUp({ displayName, email, school, password, securityPin });
      res.status(201).json({
        requiresEmailVerification: true,
        email: result.email,
        displayName: result.displayName,
        // Preview/demo mode direct verification token for testing the email link flow end-to-end
        previewVerificationToken: result.verificationToken,
      });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post('/api/auth/verify-email', requireCsrfHeader, authRateLimit, (req: Request, res: Response) => {
    try {
      const { token } = req.body ?? {};
      const result = authStore.verifyEmail(String(token ?? ''));
      res.json(result);
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post('/api/auth/resend-verification', requireCsrfHeader, authRateLimit, (req: Request, res: Response) => {
    try {
      const { email } = req.body ?? {};
      const result = authStore.resendEmailVerification(String(email ?? ''));
      res.json({
        email: result.email,
        previewVerificationToken: result.verificationToken,
      });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post('/api/auth/login', requireCsrfHeader, authRateLimit, async (req: Request, res: Response) => {
    try {
      const { email, password } = req.body ?? {};
      const challenge = await authStore.login({ email, password });
      // Never issue HttpOnly session cookie on Step 1 — Step 2 (2FA PIN) is mandatory
      res.json(challenge);
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post('/api/auth/2fa/verify', requireCsrfHeader, authRateLimit, async (req: Request, res: Response) => {
    try {
      const { challengeToken, securityPin } = req.body ?? {};
      const result = await authStore.verifyTwoFactor({ challengeToken, securityPin });
      setSessionCookie(req, res, result.sessionToken);
      res.json({ user: result.user });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post('/api/auth/2fa/setup', requireCsrfHeader, authRateLimit, async (req: Request, res: Response) => {
    try {
      const { challengeToken, securityPin } = req.body ?? {};
      const result = await authStore.setupTwoFactor({ challengeToken, securityPin });
      setSessionCookie(req, res, result.sessionToken);
      res.json({ user: result.user });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post('/api/auth/logout', requireCsrfHeader, (req: Request, res: Response) => {
    const cookies = parseCookies(req.headers.cookie);
    authStore.revokeSession(cookies[SESSION_COOKIE_NAME]);
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  app.patch('/api/auth/profile', requireCsrfHeader, requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const { displayName, school } = req.body ?? {};
      const updated = authStore.updateProfile(req.authUser!.id, { displayName, school });
      res.json({ user: updated });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // ── Protected Private Study Notes Routes (/api/notes/*) ──────────────────
  app.get('/api/notes', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const notes = authStore.listNotes(req.authUser!.id);
      res.json({ notes });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post('/api/notes', requireCsrfHeader, requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const { subject, title, content } = req.body ?? {};
      const note = authStore.createNote(req.authUser!.id, { subject, title, content });
      res.status(201).json({ note });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.patch(
    '/api/notes/:id/complete',
    requireCsrfHeader,
    requireAuth,
    (req: AuthenticatedRequest, res: Response) => {
      try {
        authStore.completeNote(req.authUser!.id, String(req.params.id ?? ''));
        res.json({ ok: true });
      } catch (err) {
        handleRouteError(res, err);
      }
    },
  );

  app.delete('/api/notes/:id', requireCsrfHeader, requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      authStore.deleteNote(req.authUser!.id, String(req.params.id ?? ''));
      res.json({ ok: true });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // ── Live Leaderboard & Exam Attempts Routes (/api/leaderboard/*) ─────────
  app.get('/api/leaderboard', requireLeaderboardAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const subject = typeof req.query.subject === 'string' ? req.query.subject : undefined;
      const entries = authStore.getLeaderboard(subject);
      const myAttempts = authStore.listUserExamAttempts(req.leaderboardUser!.userId);
      res.json({
        currentUserId: req.leaderboardUser!.userId,
        entries,
        myAttempts,
      });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post(
    '/api/leaderboard/attempts',
    requireCsrfHeader,
    requireLeaderboardAuth,
    (req: AuthenticatedRequest, res: Response) => {
      try {
        const { subject, scorePercent, examLabel, displayName, school } = req.body ?? {};
        const identity = {
          userId: req.leaderboardUser!.userId,
          displayName:
            typeof displayName === 'string' && displayName.trim().length >= 2
              ? displayName.trim()
              : req.leaderboardUser!.displayName,
          school:
            typeof school === 'string' && school.trim().length > 0
              ? school.trim()
              : req.leaderboardUser!.school,
        };
        const attempt = authStore.recordExamAttempt(identity, {
          subject,
          scorePercent: Number(scorePercent),
          examLabel,
        });
        const entries = authStore.getLeaderboard();
        const myAttempts = authStore.listUserExamAttempts(identity.userId);
        res.status(201).json({
          attempt,
          currentUserId: identity.userId,
          entries,
          myAttempts,
        });
      } catch (err) {
        handleRouteError(res, err);
      }
    },
  );

  app.delete(
    '/api/leaderboard/attempts/:id',
    requireCsrfHeader,
    requireLeaderboardAuth,
    (req: AuthenticatedRequest, res: Response) => {
      try {
        authStore.deleteExamAttempt(req.leaderboardUser!.userId, String(req.params.id ?? ''));
        const entries = authStore.getLeaderboard();
        const myAttempts = authStore.listUserExamAttempts(req.leaderboardUser!.userId);
        res.json({
          ok: true,
          currentUserId: req.leaderboardUser!.userId,
          entries,
          myAttempts,
        });
      } catch (err) {
        handleRouteError(res, err);
      }
    },
  );

  // ── Vite Dev Middleware (dev) or Built Static Assets (production) ────────
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`STEM G10 Auth Server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
