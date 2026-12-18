/**
 * ============================================================================
 * مخزن المصادقة الآمن على الخادم (scrypt + 2FA PIN إجباري + تفعيل البريد + SQLite)
 * Server-Side Authentication Store (scrypt + Mandatory Non-OTP 2FA PIN + Email Verification)
 * ============================================================================
 *
 * ملاحظات أمنية / Security Guarantees:
 * 1. كلمات المرور ورموز الـ PIN السرية لا تُخزَّن نصياً أبداً — تُشفَّر بـ scrypt مع Salt
 *    عشوائي مستقل لكل قيمة وتُقارن عبر crypto.timingSafeEqual لمنع هجمات التوقيت.
 * 2. لا تُصدر جلسة HttpOnly بعد كلمة المرور فقط — يجب اجتياز خطوة 2FA الإجبارية.
 * 3. بعد 3 محاولات خاطئة في خطوة 2FA يُقفل التحقق مؤقتاً لمدة 5 دقائق في قاعدة البيانات.
 * 4. جميع الرموز (الجلسات، تحدي 2FA، رابط تفعيل البريد) عشوائية 256-bit ومخزنة بـ SHA-256.
 * 5. جميع استعلامات SQL تستخدم معاملات مقيّدة (Parameterized Queries) بالكامل.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  evaluatePasswordStrength,
  validateEmail,
  validateSecurityPin,
} from '../src/utils/authValidation.ts';
import {
  buildRankedLeaderboard,
  validateExamAttemptInput,
  type LeaderboardEntry,
  type RawStudentScoreRow,
} from './leaderboard.ts';

export interface PublicUser {
  id: string;
  displayName: string;
  email: string;
  school: string;
  provider: 'password';
}

export interface ServerStudyNote {
  id: string;
  ownerId: string;
  subject: string;
  title: string;
  content: string;
  status: 'active' | 'completed';
}

export interface ExamAttemptRecord {
  id: string;
  userId: string;
  displayName: string;
  school: string;
  subject: string;
  examLabel: string;
  scorePercent: number;
  createdAt: number;
}

export interface SignUpPendingVerificationResult {
  requiresEmailVerification: true;
  email: string;
  displayName: string;
  verificationToken: string;
}

export interface LoginTwoFactorChallengeResult {
  requiresTwoFactor: true;
  mode: 'verify' | 'setup';
  challengeToken: string;
  email: string;
  displayName: string;
  maxAttempts: number;
  remainingAttempts: number;
}

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const VERIFICATION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const TWO_FACTOR_CHALLENGE_TTL_MS = 10 * 60 * 1000; // 10 minutes
export const MAX_TWO_FACTOR_ATTEMPTS = 3;
export const TWO_FACTOR_LOCKOUT_MS = 5 * 60 * 1000; // 5 minutes

function hashOpaqueToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function hashPassword(secret: string): Promise<{ salt: string; hash: string }> {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(16).toString('hex');
    crypto.scrypt(secret, salt, 64, { N: 16384, r: 8, p: 1 }, (err, derivedKey) => {
      if (err) return reject(err);
      resolve({ salt, hash: derivedKey.toString('hex') });
    });
  });
}

export function verifyPassword(secret: string, salt: string, expectedHashHex: string): Promise<boolean> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(secret, salt, 64, { N: 16384, r: 8, p: 1 }, (err, derivedKey) => {
      if (err) return reject(err);
      const expectedBuf = Buffer.from(expectedHashHex, 'hex');
      if (expectedBuf.length !== derivedKey.length) {
        return resolve(false);
      }
      resolve(crypto.timingSafeEqual(expectedBuf, derivedKey));
    });
  });
}

export class AuthStoreError extends Error {
  status: number;
  code: string;
  details?: Record<string, unknown>;

  constructor(status: number, code: string, message: string, details?: Record<string, unknown>) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export class AuthStore {
  private db: DatabaseSync;

  constructor(dbPath: string) {
    if (dbPath !== ':memory:') {
      const dir = path.dirname(dbPath);
      fs.mkdirSync(dir, { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.initSchema();
  }

  private initSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        display_name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        school TEXT NOT NULL DEFAULT '',
        password_salt TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        email_verified INTEGER NOT NULL DEFAULT 1,
        two_factor_salt TEXT NOT NULL DEFAULT '',
        two_factor_hash TEXT NOT NULL DEFAULT '',
        two_factor_failed_attempts INTEGER NOT NULL DEFAULT 0,
        two_factor_locked_until INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS sessions (
        token_hash TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        expires_at INTEGER NOT NULL,
        created_at INTEGER NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

      CREATE TABLE IF NOT EXISTS email_verification_tokens (
        token_hash TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        expires_at INTEGER NOT NULL,
        created_at INTEGER NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_email_verif_user ON email_verification_tokens(user_id);

      CREATE TABLE IF NOT EXISTS pending_2fa_challenges (
        token_hash TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        mode TEXT NOT NULL DEFAULT 'verify',
        expires_at INTEGER NOT NULL,
        created_at INTEGER NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_pending_2fa_user ON pending_2fa_challenges(user_id);

      CREATE TABLE IF NOT EXISTS notes (
        id TEXT PRIMARY KEY,
        owner_id TEXT NOT NULL,
        subject TEXT NOT NULL,
        title TEXT NOT NULL,
        content TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'active',
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_notes_owner ON notes(owner_id, created_at DESC);

      CREATE TABLE IF NOT EXISTS exam_attempts (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        display_name TEXT NOT NULL,
        school TEXT NOT NULL DEFAULT '',
        subject TEXT NOT NULL,
        exam_label TEXT NOT NULL DEFAULT '',
        score_percent REAL NOT NULL,
        created_at INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_exam_attempts_user ON exam_attempts(user_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_exam_attempts_subject ON exam_attempts(subject);
    `);

    this.ensureUserSecurityColumns();
  }

  private ensureUserSecurityColumns(): void {
    const existingCols = new Set(
      (this.db.prepare('PRAGMA table_info(users)').all() as Array<{ name: string }>).map((c) => c.name),
    );

    const migrations: Array<{ col: string; sql: string }> = [
      { col: 'email_verified', sql: 'ALTER TABLE users ADD COLUMN email_verified INTEGER NOT NULL DEFAULT 1' },
      { col: 'two_factor_salt', sql: "ALTER TABLE users ADD COLUMN two_factor_salt TEXT NOT NULL DEFAULT ''" },
      { col: 'two_factor_hash', sql: "ALTER TABLE users ADD COLUMN two_factor_hash TEXT NOT NULL DEFAULT ''" },
      {
        col: 'two_factor_failed_attempts',
        sql: 'ALTER TABLE users ADD COLUMN two_factor_failed_attempts INTEGER NOT NULL DEFAULT 0',
      },
      {
        col: 'two_factor_locked_until',
        sql: 'ALTER TABLE users ADD COLUMN two_factor_locked_until INTEGER NOT NULL DEFAULT 0',
      },
    ];

    for (const migration of migrations) {
      if (!existingCols.has(migration.col)) {
        this.db.exec(migration.sql);
      }
    }
  }

  private issueVerificationToken(userId: string): string {
    const rawToken = crypto.randomBytes(32).toString('base64url');
    const tokenHash = hashOpaqueToken(rawToken);
    const now = Date.now();
    const expiresAt = now + VERIFICATION_TTL_MS;

    this.db.prepare('DELETE FROM email_verification_tokens WHERE expires_at < ?').run(now);
    this.db
      .prepare('INSERT INTO email_verification_tokens (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)')
      .run(tokenHash, userId, expiresAt, now);

    return rawToken;
  }

  private issueTwoFactorChallenge(userId: string, mode: 'verify' | 'setup'): string {
    const rawToken = crypto.randomBytes(32).toString('base64url');
    const tokenHash = hashOpaqueToken(rawToken);
    const now = Date.now();
    const expiresAt = now + TWO_FACTOR_CHALLENGE_TTL_MS;

    this.db.prepare('DELETE FROM pending_2fa_challenges WHERE user_id = ? OR expires_at < ?').run(userId, now);
    this.db
      .prepare(
        'INSERT INTO pending_2fa_challenges (token_hash, user_id, mode, expires_at, created_at) VALUES (?, ?, ?, ?, ?)',
      )
      .run(tokenHash, userId, mode, expiresAt, now);

    return rawToken;
  }

  async signUp(input: {
    displayName: string;
    email: string;
    school?: string;
    password: string;
    securityPin: string;
  }): Promise<SignUpPendingVerificationResult> {
    const displayName = typeof input.displayName === 'string' ? input.displayName.trim() : '';
    const rawEmail = typeof input.email === 'string' ? input.email : '';
    const email = rawEmail.trim().toLowerCase();
    const school = typeof input.school === 'string' ? input.school.trim() : '';
    const password = typeof input.password === 'string' ? input.password : '';
    const securityPin = typeof input.securityPin === 'string' ? input.securityPin.trim() : '';

    if (displayName.length < 2 || displayName.length > 80) {
      throw new AuthStoreError(400, 'INVALID_NAME', 'الاسم الكامل يجب أن يكون بين حرفين و80 حرفاً.');
    }

    const emailError = validateEmail(rawEmail);
    if (emailError) {
      throw new AuthStoreError(400, 'INVALID_EMAIL', emailError);
    }

    if (school.length > 120) {
      throw new AuthStoreError(400, 'INVALID_SCHOOL', 'اسم المدرسة يجب ألا يتجاوز 120 حرفاً.');
    }

    const strength = evaluatePasswordStrength(password);
    if (password.length > 128 || !strength.isAcceptable) {
      throw new AuthStoreError(
        400,
        'WEAK_PASSWORD',
        'كلمة المرور يجب أن تحتوي على 8 أحرف على الأقل، وحرف كبير، وحرف صغير، ورقم، ورمز خاص.',
      );
    }

    const pinError = validateSecurityPin(securityPin);
    if (pinError) {
      throw new AuthStoreError(400, 'INVALID_SECURITY_PIN', pinError);
    }

    const existing = this.db.prepare('SELECT id FROM users WHERE email = ?').get(email);
    if (existing) {
      throw new AuthStoreError(
        409,
        'EMAIL_IN_USE',
        'هذا البريد الإلكتروني مسجل بالفعل. جرّب تسجيل الدخول بدلاً من ذلك.',
      );
    }

    const id = `usr_${crypto.randomBytes(12).toString('hex')}`;
    const now = Date.now();
    const [pwdHash, pinHash] = await Promise.all([hashPassword(password), hashPassword(securityPin)]);

    this.db
      .prepare(
        `INSERT INTO users (
          id, display_name, email, school,
          password_salt, password_hash,
          email_verified,
          two_factor_salt, two_factor_hash,
          two_factor_failed_attempts, two_factor_locked_until,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, 0, 0, ?, ?)`,
      )
      .run(id, displayName, email, school, pwdHash.salt, pwdHash.hash, pinHash.salt, pinHash.hash, now, now);

    const verificationToken = this.issueVerificationToken(id);

    return {
      requiresEmailVerification: true,
      email,
      displayName,
      verificationToken,
    };
  }

  verifyEmail(rawToken: string): { verified: true; email: string; displayName: string } {
    const token = typeof rawToken === 'string' ? rawToken.trim() : '';
    if (!token || token.length < 20 || token.length > 128) {
      throw new AuthStoreError(400, 'INVALID_VERIFICATION_TOKEN', 'رابط تفعيل البريد الإلكتروني غير صالح.');
    }

    const tokenHash = hashOpaqueToken(token);
    const now = Date.now();
    const row = this.db
      .prepare(
        `SELECT t.user_id, u.email, u.display_name
         FROM email_verification_tokens t
         JOIN users u ON u.id = t.user_id
         WHERE t.token_hash = ? AND t.expires_at > ?`,
      )
      .get(tokenHash, now) as { user_id: string; email: string; display_name: string } | undefined;

    if (!row) {
      throw new AuthStoreError(
        400,
        'EXPIRED_VERIFICATION_TOKEN',
        'رابط التفعيل منتهي الصلاحية أو مستخدم من قبل. يمكنك طلب رابط جديد.',
      );
    }

    this.db.prepare('UPDATE users SET email_verified = 1, updated_at = ? WHERE id = ?').run(now, row.user_id);
    this.db.prepare('DELETE FROM email_verification_tokens WHERE user_id = ?').run(row.user_id);

    return {
      verified: true,
      email: row.email,
      displayName: row.display_name,
    };
  }

  resendEmailVerification(rawEmail: string): { email: string; verificationToken: string } {
    const emailError = validateEmail(rawEmail);
    if (emailError) {
      throw new AuthStoreError(400, 'INVALID_EMAIL', emailError);
    }
    const email = rawEmail.trim().toLowerCase();
    const row = this.db
      .prepare('SELECT id, email, email_verified FROM users WHERE email = ?')
      .get(email) as { id: string; email: string; email_verified: number } | undefined;

    if (!row) {
      throw new AuthStoreError(404, 'USER_NOT_FOUND', 'لا يوجد حساب مسجل بهذا البريد الإلكتروني.');
    }
    if (row.email_verified === 1) {
      throw new AuthStoreError(400, 'ALREADY_VERIFIED', 'هذا البريد الإلكتروني مفعّل بالفعل. يمكنك تسجيل الدخول الآن.');
    }

    const verificationToken = this.issueVerificationToken(row.id);
    return { email: row.email, verificationToken };
  }

  async login(input: { email: string; password: string }): Promise<LoginTwoFactorChallengeResult> {
    const rawEmail = typeof input.email === 'string' ? input.email : '';
    const email = rawEmail.trim().toLowerCase();
    const password = typeof input.password === 'string' ? input.password : '';

    const emailError = validateEmail(rawEmail);
    if (emailError || !password || password.length > 128) {
      throw new AuthStoreError(400, 'INVALID_INPUT', emailError || 'يرجى إدخال بريد إلكتروني وكلمة مرور صالحة.');
    }

    const row = this.db
      .prepare(
        `SELECT id, display_name, email, school,
                password_salt, password_hash,
                email_verified,
                two_factor_salt, two_factor_hash,
                two_factor_failed_attempts, two_factor_locked_until
         FROM users WHERE email = ?`,
      )
      .get(email) as
      | {
          id: string;
          display_name: string;
          email: string;
          school: string;
          password_salt: string;
          password_hash: string;
          email_verified: number;
          two_factor_salt: string;
          two_factor_hash: string;
          two_factor_failed_attempts: number;
          two_factor_locked_until: number;
        }
      | undefined;

    if (!row) {
      throw new AuthStoreError(401, 'INVALID_CREDENTIALS', 'البريد الإلكتروني أو كلمة المرور غير صحيحة.');
    }

    const valid = await verifyPassword(password, row.password_salt, row.password_hash);
    if (!valid) {
      throw new AuthStoreError(401, 'INVALID_CREDENTIALS', 'البريد الإلكتروني أو كلمة المرور غير صحيحة.');
    }

    if (row.email_verified !== 1) {
      const verificationToken = this.issueVerificationToken(row.id);
      throw new AuthStoreError(
        403,
        'EMAIL_NOT_VERIFIED',
        'لم يتم تأكيد بريدك الإلكتروني بعد. يرجى تأكيد البريد الإلكتروني أولاً.',
        {
          email: row.email,
          previewVerificationToken: verificationToken,
        },
      );
    }

    const now = Date.now();
    if (row.two_factor_locked_until > now) {
      const remainingSeconds = Math.ceil((row.two_factor_locked_until - now) / 1000);
      throw new AuthStoreError(
        423,
        'TWO_FACTOR_LOCKED',
        'تم إيقاف المحاولات مؤقتاً. يرجى الانتظار قبل إعادة المحاولة.',
        {
          lockedUntil: row.two_factor_locked_until,
          remainingSeconds,
          remainingAttempts: 0,
        },
      );
    }

    // Clear stale failed-attempt counter if a prior lockout has already expired
    let currentFailedAttempts = Number(row.two_factor_failed_attempts) || 0;
    if (row.two_factor_locked_until > 0 && row.two_factor_locked_until <= now) {
      currentFailedAttempts = 0;
      this.db
        .prepare('UPDATE users SET two_factor_failed_attempts = 0, two_factor_locked_until = 0 WHERE id = ?')
        .run(row.id);
    }

    const mode: 'verify' | 'setup' = row.two_factor_hash ? 'verify' : 'setup';
    const challengeToken = this.issueTwoFactorChallenge(row.id, mode);

    return {
      requiresTwoFactor: true,
      mode,
      challengeToken,
      email: row.email,
      displayName: row.display_name,
      maxAttempts: MAX_TWO_FACTOR_ATTEMPTS,
      remainingAttempts: Math.max(1, MAX_TWO_FACTOR_ATTEMPTS - currentFailedAttempts),
    };
  }

  async verifyTwoFactor(input: {
    challengeToken: string;
    securityPin: string;
  }): Promise<{ user: PublicUser; sessionToken: string }> {
    const rawChallenge = typeof input.challengeToken === 'string' ? input.challengeToken.trim() : '';
    const pin = typeof input.securityPin === 'string' ? input.securityPin.trim() : '';

    if (!rawChallenge || rawChallenge.length < 20 || rawChallenge.length > 128) {
      throw new AuthStoreError(
        401,
        'CHALLENGE_EXPIRED',
        'انتهت صلاحية الجلسة. يرجى تسجيل الدخول من جديد.',
      );
    }

    if (!/^\d{6}$/.test(pin)) {
      throw new AuthStoreError(400, 'INVALID_PIN_FORMAT', 'يرجى إدخال رمز الأمان المكون من 6 أرقام.');
    }

    const tokenHash = hashOpaqueToken(rawChallenge);
    const now = Date.now();
    const row = this.db
      .prepare(
        `SELECT c.mode, u.id, u.display_name, u.email, u.school,
                u.two_factor_salt, u.two_factor_hash,
                u.two_factor_failed_attempts, u.two_factor_locked_until
         FROM pending_2fa_challenges c
         JOIN users u ON u.id = c.user_id
         WHERE c.token_hash = ? AND c.expires_at > ?`,
      )
      .get(tokenHash, now) as
      | {
          mode: string;
          id: string;
          display_name: string;
          email: string;
          school: string;
          two_factor_salt: string;
          two_factor_hash: string;
          two_factor_failed_attempts: number;
          two_factor_locked_until: number;
        }
      | undefined;

    if (!row || row.mode !== 'verify' || !row.two_factor_hash) {
      throw new AuthStoreError(
        401,
        'CHALLENGE_EXPIRED',
        'انتهت صلاحية الجلسة. يرجى إعادة تسجيل الدخول.',
      );
    }

    if (row.two_factor_locked_until > now) {
      const remainingSeconds = Math.ceil((row.two_factor_locked_until - now) / 1000);
      throw new AuthStoreError(
        423,
        'TWO_FACTOR_LOCKED',
        'تم إيقاف المحاولات مؤقتاً. يرجى الانتظار قبل المحاولة مجدداً.',
        {
          lockedUntil: row.two_factor_locked_until,
          remainingSeconds,
          remainingAttempts: 0,
        },
      );
    }

    const validPin = await verifyPassword(pin, row.two_factor_salt, row.two_factor_hash);
    if (!validPin) {
      const nextAttempts = (Number(row.two_factor_failed_attempts) || 0) + 1;
      if (nextAttempts >= MAX_TWO_FACTOR_ATTEMPTS) {
        const lockedUntil = now + TWO_FACTOR_LOCKOUT_MS;
        this.db
          .prepare('UPDATE users SET two_factor_failed_attempts = ?, two_factor_locked_until = ? WHERE id = ?')
          .run(nextAttempts, lockedUntil, row.id);
        this.db.prepare('DELETE FROM pending_2fa_challenges WHERE user_id = ?').run(row.id);

        throw new AuthStoreError(
          423,
          'TWO_FACTOR_LOCKED',
          'تم إيقاف المحاولات مؤقتاً لمدة 5 دقائق. يرجى المحاولة لاحقاً.',
          {
            lockedUntil,
            remainingSeconds: Math.ceil(TWO_FACTOR_LOCKOUT_MS / 1000),
            remainingAttempts: 0,
          },
        );
      }

      this.db
        .prepare('UPDATE users SET two_factor_failed_attempts = ? WHERE id = ?')
        .run(nextAttempts, row.id);

      const remaining = MAX_TWO_FACTOR_ATTEMPTS - nextAttempts;
      throw new AuthStoreError(
        401,
        'INVALID_TWO_FACTOR_PIN',
        remaining === 1
          ? 'رمز الأمان غير صحيح. تتبقى محاولة واحدة فقط.'
          : `رمز الأمان غير صحيح. يتبقى لك ${remaining} محاولات.`,
        { remainingAttempts: remaining },
      );
    }

    // Valid 2FA PIN -> clear attempts, consume challenge, issue real session cookie!
    this.db
      .prepare('UPDATE users SET two_factor_failed_attempts = 0, two_factor_locked_until = 0 WHERE id = ?')
      .run(row.id);
    this.db.prepare('DELETE FROM pending_2fa_challenges WHERE user_id = ?').run(row.id);

    const sessionToken = this.createSession(row.id);
    return {
      user: {
        id: row.id,
        displayName: row.display_name,
        email: row.email,
        school: row.school,
        provider: 'password',
      },
      sessionToken,
    };
  }

  async setupTwoFactor(input: {
    challengeToken: string;
    securityPin: string;
  }): Promise<{ user: PublicUser; sessionToken: string }> {
    const rawChallenge = typeof input.challengeToken === 'string' ? input.challengeToken.trim() : '';
    const pin = typeof input.securityPin === 'string' ? input.securityPin.trim() : '';

    if (!rawChallenge || rawChallenge.length < 20 || rawChallenge.length > 128) {
      throw new AuthStoreError(401, 'CHALLENGE_EXPIRED', 'انتهت صلاحية جلسة الإعداد. يرجى تسجيل الدخول من جديد.');
    }

    const pinError = validateSecurityPin(pin);
    if (pinError) {
      throw new AuthStoreError(400, 'INVALID_SECURITY_PIN', pinError);
    }

    const tokenHash = hashOpaqueToken(rawChallenge);
    const now = Date.now();
    const row = this.db
      .prepare(
        `SELECT c.mode, u.id, u.display_name, u.email, u.school, u.two_factor_hash
         FROM pending_2fa_challenges c
         JOIN users u ON u.id = c.user_id
         WHERE c.token_hash = ? AND c.expires_at > ?`,
      )
      .get(tokenHash, now) as
      | {
          mode: string;
          id: string;
          display_name: string;
          email: string;
          school: string;
          two_factor_hash: string;
        }
      | undefined;

    if (!row || row.mode !== 'setup' || row.two_factor_hash) {
      throw new AuthStoreError(401, 'CHALLENGE_EXPIRED', 'انتهت صلاحية الجلسة. يرجى تسجيل الدخول من جديد.');
    }

    const { salt, hash } = await hashPassword(pin);
    this.db
      .prepare(
        `UPDATE users
         SET two_factor_salt = ?, two_factor_hash = ?,
             two_factor_failed_attempts = 0, two_factor_locked_until = 0,
             updated_at = ?
         WHERE id = ?`,
      )
      .run(salt, hash, now, row.id);
    this.db.prepare('DELETE FROM pending_2fa_challenges WHERE user_id = ?').run(row.id);

    const sessionToken = this.createSession(row.id);
    return {
      user: {
        id: row.id,
        displayName: row.display_name,
        email: row.email,
        school: row.school,
        provider: 'password',
      },
      sessionToken,
    };
  }

  createSession(userId: string): string {
    const rawToken = crypto.randomBytes(32).toString('base64url');
    const tokenHash = hashOpaqueToken(rawToken);
    const now = Date.now();
    const expiresAt = now + SESSION_TTL_MS;

    // Clean up expired sessions periodically
    this.db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(now);
    this.db
      .prepare('INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)')
      .run(tokenHash, userId, expiresAt, now);

    return rawToken;
  }

  getUserBySessionToken(rawToken: string | undefined): PublicUser | null {
    if (!rawToken || rawToken.length < 20 || rawToken.length > 128) {
      return null;
    }
    const tokenHash = hashOpaqueToken(rawToken);
    const now = Date.now();
    const row = this.db
      .prepare(
        `SELECT u.id, u.display_name, u.email, u.school
         FROM sessions s
         JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = ? AND s.expires_at > ?`,
      )
      .get(tokenHash, now) as
      | { id: string; display_name: string; email: string; school: string }
      | undefined;

    if (!row) {
      return null;
    }

    return {
      id: row.id,
      displayName: row.display_name,
      email: row.email,
      school: row.school,
      provider: 'password',
    };
  }

  revokeSession(rawToken: string | undefined): void {
    if (!rawToken) return;
    const tokenHash = hashOpaqueToken(rawToken);
    this.db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
  }

  updateProfile(userId: string, input: { displayName: string; school: string }): PublicUser {
    const displayName = typeof input.displayName === 'string' ? input.displayName.trim() : '';
    const school = typeof input.school === 'string' ? input.school.trim() : '';

    if (displayName.length < 2 || displayName.length > 80) {
      throw new AuthStoreError(400, 'INVALID_NAME', 'الاسم يجب أن يتكون من حرفين إلى 80 حرفاً.');
    }
    if (school.length > 120) {
      throw new AuthStoreError(400, 'INVALID_SCHOOL', 'اسم المدرسة يجب ألا يتجاوز 120 حرفاً.');
    }

    const now = Date.now();
    this.db
      .prepare('UPDATE users SET display_name = ?, school = ?, updated_at = ? WHERE id = ?')
      .run(displayName, school, now, userId);
    this.db
      .prepare('UPDATE exam_attempts SET display_name = ?, school = ? WHERE user_id = ?')
      .run(displayName, school, userId);

    const row = this.db
      .prepare('SELECT id, display_name, email, school FROM users WHERE id = ?')
      .get(userId) as { id: string; display_name: string; email: string; school: string } | undefined;

    if (!row) {
      throw new AuthStoreError(404, 'USER_NOT_FOUND', 'تعذّر العثور على الحساب.');
    }

    return {
      id: row.id,
      displayName: row.display_name,
      email: row.email,
      school: row.school,
      provider: 'password',
    };
  }

  listNotes(ownerId: string): ServerStudyNote[] {
    const rows = this.db
      .prepare(
        `SELECT id, owner_id, subject, title, content, status
         FROM notes
         WHERE owner_id = ?
         ORDER BY created_at DESC
         LIMIT 50`,
      )
      .all(ownerId) as Array<{
      id: string;
      owner_id: string;
      subject: string;
      title: string;
      content: string;
      status: string;
    }>;

    return rows.map((r) => ({
      id: r.id,
      ownerId: r.owner_id,
      subject: r.subject,
      title: r.title,
      content: r.content,
      status: r.status === 'completed' ? 'completed' : 'active',
    }));
  }

  createNote(
    ownerId: string,
    input: { subject: string; title: string; content: string },
  ): ServerStudyNote {
    const subject = typeof input.subject === 'string' ? input.subject.trim() : '';
    const title = typeof input.title === 'string' ? input.title.trim() : '';
    const content = typeof input.content === 'string' ? input.content.trim() : '';

    if (subject.length < 1 || subject.length > 60) {
      throw new AuthStoreError(400, 'INVALID_SUBJECT', 'يرجى اختيار مادة دراسية صالحة.');
    }
    if (title.length < 2 || title.length > 120) {
      throw new AuthStoreError(400, 'INVALID_TITLE', 'عنوان الملاحظة يجب أن يكون بين حرفين و120 حرفاً.');
    }
    if (content.length < 1 || content.length > 2000) {
      throw new AuthStoreError(400, 'INVALID_CONTENT', 'محتوى الملاحظة يجب ألا يتجاوز 2000 حرف.');
    }

    const id = `note_${crypto.randomBytes(10).toString('hex')}`;
    const now = Date.now();
    this.db
      .prepare(
        `INSERT INTO notes (id, owner_id, subject, title, content, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'active', ?, ?)`,
      )
      .run(id, ownerId, subject, title, content, now, now);

    return { id, ownerId, subject, title, content, status: 'active' };
  }

  completeNote(ownerId: string, noteId: string): void {
    const now = Date.now();
    const res = this.db
      .prepare("UPDATE notes SET status = 'completed', updated_at = ? WHERE id = ? AND owner_id = ? AND status = 'active'")
      .run(now, noteId, ownerId);
    if (res.changes === 0) {
      throw new AuthStoreError(404, 'NOTE_NOT_FOUND', 'الملاحظة غير موجودة أو مكتملة بالفعل.');
    }
  }

  deleteNote(ownerId: string, noteId: string): void {
    const res = this.db.prepare('DELETE FROM notes WHERE id = ? AND owner_id = ?').run(noteId, ownerId);
    if (res.changes === 0) {
      throw new AuthStoreError(404, 'NOTE_NOT_FOUND', 'تعذّر العثور على الملاحظة.');
    }
  }

  recordExamAttempt(
    identity: { userId: string; displayName: string; school?: string },
    input: { subject: string; scorePercent: number; examLabel?: string },
  ): ExamAttemptRecord {
    const errors = validateExamAttemptInput(input);
    const firstError = errors.subject || errors.scorePercent || errors.examLabel;
    if (firstError) {
      throw new AuthStoreError(400, 'INVALID_EXAM_SCORE', firstError);
    }

    const userId = identity.userId.trim().slice(0, 128);
    const displayName = (identity.displayName.trim() || 'طالب STEM').slice(0, 80);
    const school = (identity.school ?? '').trim().slice(0, 120);
    const subject = input.subject.trim().slice(0, 60);
    const examLabel = (input.examLabel ?? '').trim().slice(0, 100);
    const scorePercent = Math.round(Number(input.scorePercent) * 10) / 10;
    const id = `att_${crypto.randomBytes(10).toString('hex')}`;
    const createdAt = Date.now();

    this.db
      .prepare(
        `INSERT INTO exam_attempts (id, user_id, display_name, school, subject, exam_label, score_percent, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(id, userId, displayName, school, subject, examLabel, scorePercent, createdAt);

    // Keep latest display name / school consistent across the student's entries
    this.db
      .prepare('UPDATE exam_attempts SET display_name = ?, school = ? WHERE user_id = ?')
      .run(displayName, school, userId);

    return { id, userId, displayName, school, subject, examLabel, scorePercent, createdAt };
  }

  listUserExamAttempts(userId: string): ExamAttemptRecord[] {
    const rows = this.db
      .prepare(
        `SELECT id, user_id, display_name, school, subject, exam_label, score_percent, created_at
         FROM exam_attempts
         WHERE user_id = ?
         ORDER BY created_at DESC
         LIMIT 50`,
      )
      .all(userId) as Array<{
      id: string;
      user_id: string;
      display_name: string;
      school: string;
      subject: string;
      exam_label: string;
      score_percent: number;
      created_at: number;
    }>;

    return rows.map((r) => ({
      id: r.id,
      userId: r.user_id,
      displayName: r.display_name,
      school: r.school,
      subject: r.subject,
      examLabel: r.exam_label,
      scorePercent: Number(r.score_percent),
      createdAt: Number(r.created_at),
    }));
  }

  deleteExamAttempt(userId: string, attemptId: string): void {
    const res = this.db
      .prepare('DELETE FROM exam_attempts WHERE id = ? AND user_id = ?')
      .run(attemptId, userId);
    if (res.changes === 0) {
      throw new AuthStoreError(404, 'ATTEMPT_NOT_FOUND', 'تعذّر العثور على نتيجة الامتحان.');
    }
  }

  getLeaderboard(subjectFilter?: string): LeaderboardEntry[] {
    const cleanSubject = typeof subjectFilter === 'string' ? subjectFilter.trim() : '';
    const rows = (
      cleanSubject && cleanSubject !== 'all'
        ? this.db
            .prepare(
              `SELECT user_id, display_name, school, score_percent, created_at
               FROM exam_attempts
               WHERE subject = ?
               ORDER BY created_at DESC`,
            )
            .all(cleanSubject)
        : this.db
            .prepare(
              `SELECT user_id, display_name, school, score_percent, created_at
               FROM exam_attempts
               ORDER BY created_at DESC`,
            )
            .all()
    ) as Array<{
      user_id: string;
      display_name: string;
      school: string;
      score_percent: number;
      created_at: number;
    }>;

    const grouped = new Map<string, RawStudentScoreRow>();
    for (const row of rows) {
      const existing = grouped.get(row.user_id);
      if (existing) {
        existing.scores.push(Number(row.score_percent));
        if (Number(row.created_at) > existing.lastExamAt) {
          existing.lastExamAt = Number(row.created_at);
          existing.displayName = row.display_name;
          existing.school = row.school;
        }
      } else {
        grouped.set(row.user_id, {
          userId: row.user_id,
          displayName: row.display_name,
          school: row.school,
          scores: [Number(row.score_percent)],
          lastExamAt: Number(row.created_at),
        });
      }
    }

    return buildRankedLeaderboard(Array.from(grouped.values()));
  }

  close(): void {
    this.db.close();
  }
}
