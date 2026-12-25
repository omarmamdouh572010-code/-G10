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
import {
  isValidIsoDate,
  sanitizeTaskId,
  STUDY_TASK_CONSTRAINTS,
  validateManualTaskInput,
  type StudyAgentMode,
  type StudyAgentOutput,
  type StudyPlanLogRecord,
  type StudyTaskPriority,
  type StudyTaskRecord,
} from '../src/utils/studyAgent.ts';

import {
  calculateQuizCompletionReward,
  computeLegacyEloFromScores,
  detectRankPromotion,
  getChessRankForElo,
  type ChessRankTier,
  type QuizDifficultyLevel,
} from '../src/utils/chessRanking.ts';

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

export type ServerLeaderboardSortBy = 'eloRating' | 'xp' | 'streak';

export interface ServerGamificationProfile {
  userId: string;
  displayName: string;
  school: string;
  xp: number;
  eloRating: number;
  rankTitle: string;
  streak: number;
  examsCount: number;
  averageScore: number;
  lastActiveDay: string;
  updatedAt: number;
}

export interface ServerChessLeaderboardEntry {
  rank: number;
  uid: string;
  displayName: string;
  school: string;
  eloRating: number;
  xp: number;
  rankTitle: string;
  streak: number;
  examsCount: number;
  averageScore: number;
  updatedAt: number;
}

export interface ServerMyRankSummary extends ServerChessLeaderboardEntry {
  pointsToNextRank: number;
  nextRankAboveName: string | null;
}

export interface ServerSubjectProgress {
  subjectId: string;
  completedLOs: string[];
  totalSolved: number;
  correctSolved: number;
  accuracyRate: number;
  masteryPercent: number;
  updatedAt: number;
}

export interface ServerBookmarkedQuestion {
  id: string;
  subject: string;
  lo_code: string;
  difficulty: QuizDifficultyLevel;
  question: string;
  options: [string, string, string, string];
  correct_index: number;
  explanation: string;
  distractor_analysis: Record<string, string>;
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
const PASSWORD_RESET_TTL_MS = 15 * 60 * 1000; // 15 minutes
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

      CREATE TABLE IF NOT EXISTS password_reset_tokens (
        token_hash TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        expires_at INTEGER NOT NULL,
        created_at INTEGER NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_password_reset_user ON password_reset_tokens(user_id);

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

      CREATE TABLE IF NOT EXISTS study_tasks (
        id TEXT NOT NULL,
        owner_id TEXT NOT NULL,
        title TEXT NOT NULL,
        subject TEXT NOT NULL,
        lo TEXT NOT NULL,
        due_date TEXT NOT NULL,
        duration_min INTEGER NOT NULL DEFAULT 45,
        priority TEXT NOT NULL DEFAULT 'medium',
        reason TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'pending',
        source TEXT NOT NULL DEFAULT 'agent',
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (owner_id, id),
        FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_study_tasks_owner_due ON study_tasks(owner_id, due_date ASC);

      CREATE TABLE IF NOT EXISTS study_plans (
        id TEXT PRIMARY KEY,
        owner_id TEXT NOT NULL,
        mode TEXT NOT NULL,
        target_date TEXT NOT NULL,
        daily_hours REAL NOT NULL,
        buffer_days INTEGER NOT NULL,
        summary_ar TEXT NOT NULL,
        assumptions_json TEXT NOT NULL DEFAULT '[]',
        task_updates_count INTEGER NOT NULL DEFAULT 0,
        checkpoints_count INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_study_plans_owner ON study_plans(owner_id, created_at DESC);

      CREATE TABLE IF NOT EXISTS user_gamification (
        user_id TEXT PRIMARY KEY,
        display_name TEXT NOT NULL,
        school TEXT NOT NULL DEFAULT '',
        xp INTEGER NOT NULL DEFAULT 0,
        elo_rating INTEGER NOT NULL DEFAULT 0,
        rank_title TEXT NOT NULL DEFAULT 'Lab Pawn',
        streak INTEGER NOT NULL DEFAULT 1,
        exams_count INTEGER NOT NULL DEFAULT 0,
        average_score REAL NOT NULL DEFAULT 0,
        last_active_day TEXT NOT NULL DEFAULT '',
        updated_at INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_gamification_elo ON user_gamification(elo_rating DESC, updated_at DESC);
      CREATE INDEX IF NOT EXISTS idx_gamification_xp ON user_gamification(xp DESC, updated_at DESC);
      CREATE INDEX IF NOT EXISTS idx_gamification_streak ON user_gamification(streak DESC, updated_at DESC);

      CREATE TABLE IF NOT EXISTS subject_progress (
        owner_id TEXT NOT NULL,
        subject_id TEXT NOT NULL,
        completed_los_json TEXT NOT NULL DEFAULT '[]',
        total_solved INTEGER NOT NULL DEFAULT 0,
        correct_solved INTEGER NOT NULL DEFAULT 0,
        accuracy_rate REAL NOT NULL DEFAULT 0,
        mastery_percent INTEGER NOT NULL DEFAULT 0,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (owner_id, subject_id)
      );

      CREATE TABLE IF NOT EXISTS question_bookmarks (
        id TEXT NOT NULL,
        owner_id TEXT NOT NULL,
        subject TEXT NOT NULL,
        lo_code TEXT NOT NULL,
        difficulty TEXT NOT NULL,
        question TEXT NOT NULL,
        options_json TEXT NOT NULL,
        correct_index INTEGER NOT NULL,
        explanation TEXT NOT NULL,
        distractor_json TEXT NOT NULL DEFAULT '{}',
        created_at INTEGER NOT NULL,
        PRIMARY KEY (owner_id, id)
      );

      CREATE INDEX IF NOT EXISTS idx_bookmarks_owner ON question_bookmarks(owner_id, created_at DESC);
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

  private issuePasswordResetToken(userId: string): string {
    const rawToken = crypto.randomBytes(32).toString('base64url');
    const tokenHash = hashOpaqueToken(rawToken);
    const now = Date.now();
    const expiresAt = now + PASSWORD_RESET_TTL_MS;

    this.db.prepare('DELETE FROM password_reset_tokens WHERE user_id = ? OR expires_at < ?').run(userId, now);
    this.db
      .prepare(
        'INSERT INTO password_reset_tokens (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)',
      )
      .run(tokenHash, userId, expiresAt, now);

    return rawToken;
  }

  requestPasswordReset(rawEmail: string):
    | {
        accountType: 'stemate_password';
        email: string;
        displayName: string;
        resetToken: string;
        requiresSecurityPin: boolean;
        maxAttempts: number;
      }
    | {
        accountType: 'firebase_or_unknown';
        email: string;
      } {
    const emailError = validateEmail(rawEmail);
    if (emailError) {
      throw new AuthStoreError(400, 'INVALID_EMAIL', emailError);
    }
    const email = rawEmail.trim().toLowerCase();
    const row = this.db
      .prepare(
        `SELECT id, display_name, email, two_factor_salt, two_factor_hash, two_factor_locked_until
         FROM users WHERE email = ?`,
      )
      .get(email) as
      | {
          id: string;
          display_name: string;
          email: string;
          two_factor_salt: string;
          two_factor_hash: string;
          two_factor_locked_until: number;
        }
      | undefined;

    if (!row) {
      return { accountType: 'firebase_or_unknown', email };
    }

    const now = Date.now();
    if (row.two_factor_locked_until > now) {
      const remainingSeconds = Math.ceil((row.two_factor_locked_until - now) / 1000);
      throw new AuthStoreError(
        429,
        'TWO_FACTOR_LOCKED',
        `الحساب مقفول مؤقتاً بعد عدة محاولات خاطئة. يرجى الانتظار ${remainingSeconds} ثانية ثم المحاولة مجدداً.`,
        { lockedUntil: row.two_factor_locked_until, remainingSeconds },
      );
    }

    const resetToken = this.issuePasswordResetToken(row.id);
    return {
      accountType: 'stemate_password',
      email: row.email,
      displayName: row.display_name,
      resetToken,
      requiresSecurityPin: Boolean(row.two_factor_salt && row.two_factor_hash),
      maxAttempts: MAX_TWO_FACTOR_ATTEMPTS,
    };
  }

  async confirmPasswordReset(input: {
    resetToken: string;
    securityPin: string;
    newPassword: string;
  }): Promise<{ reset: true; email: string }> {
    const token = typeof input.resetToken === 'string' ? input.resetToken.trim() : '';
    const securityPin = typeof input.securityPin === 'string' ? input.securityPin.trim() : '';
    const newPassword = typeof input.newPassword === 'string' ? input.newPassword : '';

    if (!token || token.length < 20 || token.length > 128) {
      throw new AuthStoreError(
        400,
        'EXPIRED_RESET_TOKEN',
        'طلب إعادة تعيين كلمة المرور غير صالح أو منتهي الصلاحية. اطلب إعادة التعيين من جديد.',
      );
    }

    const tokenHash = hashOpaqueToken(token);
    const now = Date.now();
    const row = this.db
      .prepare(
        `SELECT t.user_id, u.email,
                u.two_factor_salt, u.two_factor_hash,
                u.two_factor_failed_attempts, u.two_factor_locked_until
         FROM password_reset_tokens t
         JOIN users u ON u.id = t.user_id
         WHERE t.token_hash = ? AND t.expires_at > ?`,
      )
      .get(tokenHash, now) as
      | {
          user_id: string;
          email: string;
          two_factor_salt: string;
          two_factor_hash: string;
          two_factor_failed_attempts: number;
          two_factor_locked_until: number;
        }
      | undefined;

    if (!row) {
      throw new AuthStoreError(
        400,
        'EXPIRED_RESET_TOKEN',
        'طلب إعادة تعيين كلمة المرور منتهي الصلاحية أو تم استخدامه بالفعل. يرجى البدء من جديد.',
      );
    }

    if (row.two_factor_locked_until > now) {
      const remainingSeconds = Math.ceil((row.two_factor_locked_until - now) / 1000);
      throw new AuthStoreError(
        429,
        'TWO_FACTOR_LOCKED',
        `تم قفل المحاولات مؤقتاً. يرجى الانتظار ${remainingSeconds} ثانية ثم المحاولة مجدداً.`,
        { lockedUntil: row.two_factor_locked_until, remainingSeconds },
      );
    }

    // Verify 6-digit Security PIN when configured on account
    if (row.two_factor_salt && row.two_factor_hash) {
      if (!/^\d{6}$/.test(securityPin)) {
        throw new AuthStoreError(400, 'INVALID_SECURITY_PIN', 'يرجى إدخال رمز الأمان المكون من 6 أرقام.');
      }

      const pinMatches = await verifyPassword(securityPin, row.two_factor_salt, row.two_factor_hash);
      if (!pinMatches) {
        const nextAttempts = (row.two_factor_failed_attempts ?? 0) + 1;
        if (nextAttempts >= MAX_TWO_FACTOR_ATTEMPTS) {
          const lockedUntil = now + TWO_FACTOR_LOCKOUT_MS;
          this.db
            .prepare(
              'UPDATE users SET two_factor_failed_attempts = 0, two_factor_locked_until = ?, updated_at = ? WHERE id = ?',
            )
            .run(lockedUntil, now, row.user_id);
          this.db.prepare('DELETE FROM password_reset_tokens WHERE user_id = ?').run(row.user_id);
          throw new AuthStoreError(
            429,
            'TWO_FACTOR_LOCKED',
            'تم إدخال رمز الأمان بشكل خاطئ 3 مرات. تم قفل المحاولات لمدة 5 دقائق لحماية حسابك.',
            { lockedUntil, remainingSeconds: Math.ceil(TWO_FACTOR_LOCKOUT_MS / 1000), remainingAttempts: 0 },
          );
        }

        const remainingAttempts = MAX_TWO_FACTOR_ATTEMPTS - nextAttempts;
        this.db
          .prepare('UPDATE users SET two_factor_failed_attempts = ?, updated_at = ? WHERE id = ?')
          .run(nextAttempts, now, row.user_id);
        throw new AuthStoreError(
          401,
          'INVALID_SECURITY_PIN',
          `رمز الأمان غير صحيح. متبقي ${remainingAttempts} ${remainingAttempts === 1 ? 'محاولة' : 'محاولات'}.`,
          { remainingAttempts },
        );
      }
    }

    const strength = evaluatePasswordStrength(newPassword);
    if (newPassword.length > 128 || !strength.isAcceptable) {
      throw new AuthStoreError(
        400,
        'WEAK_PASSWORD',
        'كلمة المرور الجديدة يجب أن تحتوي على 8 أحرف على الأقل، وحرف كبير، وحرف صغير، ورقم، ورمز خاص.',
      );
    }

    const pwdHash = await hashPassword(newPassword);
    this.db
      .prepare(
        `UPDATE users
         SET password_salt = ?, password_hash = ?,
             email_verified = 1,
             two_factor_failed_attempts = 0, two_factor_locked_until = 0,
             updated_at = ?
         WHERE id = ?`,
      )
      .run(pwdHash.salt, pwdHash.hash, now, row.user_id);

    // Single-use token cleanup + revoke all existing sessions & pending 2FA challenges
    this.db.prepare('DELETE FROM password_reset_tokens WHERE user_id = ?').run(row.user_id);
    this.db.prepare('DELETE FROM sessions WHERE user_id = ?').run(row.user_id);
    this.db.prepare('DELETE FROM pending_2fa_challenges WHERE user_id = ?').run(row.user_id);

    return { reset: true, email: row.email };
  }

  async changePassword(
    userId: string,
    input: {
      currentPassword: string;
      newPassword: string;
    },
  ): Promise<{ changed: true; sessionToken: string }> {
    const currentPassword = typeof input.currentPassword === 'string' ? input.currentPassword : '';
    const newPassword = typeof input.newPassword === 'string' ? input.newPassword : '';

    if (!currentPassword || currentPassword.length > 128) {
      throw new AuthStoreError(400, 'WRONG_CURRENT_PASSWORD', 'يرجى إدخال كلمة المرور الحالية بشكل صحيح.');
    }

    const row = this.db
      .prepare('SELECT id, password_salt, password_hash FROM users WHERE id = ?')
      .get(userId) as { id: string; password_salt: string; password_hash: string } | undefined;

    if (!row) {
      throw new AuthStoreError(404, 'USER_NOT_FOUND', 'تعذّر العثور على الحساب.');
    }

    const validCurrent = await verifyPassword(currentPassword, row.password_salt, row.password_hash);
    if (!validCurrent) {
      throw new AuthStoreError(
        401,
        'WRONG_CURRENT_PASSWORD',
        'كلمة المرور الحالية غير صحيحة. يرجى التأكد وإعادة المحاولة.',
      );
    }

    if (newPassword === currentPassword) {
      throw new AuthStoreError(
        400,
        'SAME_PASSWORD',
        'كلمة المرور الجديدة يجب أن تختلف عن كلمة المرور الحالية.',
      );
    }

    const strength = evaluatePasswordStrength(newPassword);
    if (newPassword.length > 128 || !strength.isAcceptable) {
      throw new AuthStoreError(
        400,
        'WEAK_PASSWORD',
        'كلمة المرور الجديدة يجب أن تحتوي على 8 أحرف على الأقل، وحرف كبير، وحرف صغير، ورقم، ورمز خاص.',
      );
    }

    const now = Date.now();
    const pwdHash = await hashPassword(newPassword);
    this.db
      .prepare('UPDATE users SET password_salt = ?, password_hash = ?, updated_at = ? WHERE id = ?')
      .run(pwdHash.salt, pwdHash.hash, now, row.id);

    // Revoke all old sessions and issue a fresh rotated session for the active browser
    this.db.prepare('DELETE FROM sessions WHERE user_id = ?').run(row.id);
    const sessionToken = this.createSession(row.id);

    return { changed: true, sessionToken };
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

    // Atomically award Chess x STEM XP & Elo for completed exam
    const examXp = Math.max(10, Math.round(scorePercent * 1.2));
    const examElo = Math.round(scorePercent * 0.25) + (scorePercent >= 80 ? 25 : 0);
    const allScores = (
      this.db
        .prepare('SELECT score_percent FROM exam_attempts WHERE user_id = ?')
        .all(userId) as Array<{ score_percent: number }>
    ).map((r) => Number(r.score_percent));
    const examsCount = allScores.length;
    const avgScore =
      examsCount > 0
        ? Math.round((allScores.reduce((acc, s) => acc + s, 0) / examsCount) * 10) / 10
        : scorePercent;

    this.awardGamification(
      { userId, displayName, school },
      {
        xpDelta: examXp,
        eloDelta: examElo,
        subjectId: subject,
        isCorrect: scorePercent >= 60,
        examsCountOverride: examsCount,
        averageScoreOverride: avgScore,
      },
    );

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

  clearUserExamAttempts(userId: string): number {
    const res = this.db
      .prepare('DELETE FROM exam_attempts WHERE user_id = ?')
      .run(userId);
    this.db
      .prepare(
        `UPDATE user_gamification
         SET xp = 0, elo_rating = 0, rank_title = 'Lab Pawn', exams_count = 0, average_score = 0, updated_at = ?
         WHERE user_id = ?`,
      )
      .run(Date.now(), userId);
    this.db.prepare('DELETE FROM subject_progress WHERE owner_id = ?').run(userId);
    return Number(res.changes ?? 0);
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

  // ── Study Agent Tasks & Synced Plan Logs (Server-Session Users) ──────────
  listStudyTasks(ownerId: string): StudyTaskRecord[] {
    const rows = this.db
      .prepare(
        `SELECT id, owner_id, title, subject, lo, due_date, duration_min, priority, reason, status, source, updated_at
         FROM study_tasks
         WHERE owner_id = ?
         ORDER BY CASE WHEN status = 'completed' THEN 1 ELSE 0 END ASC, due_date ASC, updated_at DESC
         LIMIT 120`,
      )
      .all(ownerId) as Array<{
      id: string;
      owner_id: string;
      title: string;
      subject: string;
      lo: string;
      due_date: string;
      duration_min: number;
      priority: string;
      reason: string;
      status: string;
      source: string;
      updated_at: number;
    }>;

    return rows.map((r) => ({
      id: r.id,
      ownerId: r.owner_id,
      title: r.title,
      subject: r.subject,
      lo: r.lo,
      due_date: r.due_date,
      duration_min: Number(r.duration_min),
      priority: r.priority === 'high' || r.priority === 'low' ? r.priority : 'medium',
      reason: r.reason,
      status: r.status === 'completed' ? 'completed' : 'pending',
      source: r.source === 'manual' ? 'manual' : 'agent',
      updatedAtMs: Number(r.updated_at),
    }));
  }

  createStudyTask(
    ownerId: string,
    input: {
      id?: string;
      title: string;
      subject: string;
      lo: string;
      due_date: string;
      duration_min: number;
      priority?: StudyTaskPriority;
      reason?: string;
      source?: 'agent' | 'manual';
    },
  ): StudyTaskRecord {
    const errors = validateManualTaskInput({
      title: String(input.title ?? ''),
      subject: String(input.subject ?? ''),
      lo: String(input.lo ?? ''),
      due_date: String(input.due_date ?? ''),
      duration_min: Number(input.duration_min),
    });
    const firstErr = errors.title || errors.subject || errors.lo || errors.due_date || errors.duration_min;
    if (firstErr) {
      throw new AuthStoreError(400, 'INVALID_TASK', firstErr);
    }

    const id = input.id
      ? sanitizeTaskId(input.id, 0)
      : `task_${crypto.randomBytes(8).toString('hex')}`;
    const title = input.title.trim().slice(0, STUDY_TASK_CONSTRAINTS.title.maxLength);
    const subject = input.subject.trim().slice(0, STUDY_TASK_CONSTRAINTS.subject.maxLength);
    const lo = input.lo.trim().slice(0, STUDY_TASK_CONSTRAINTS.lo.maxLength);
    const dueDate = input.due_date.trim();
    const durationMin = Math.round(Number(input.duration_min));
    const priority: StudyTaskPriority =
      input.priority === 'high' || input.priority === 'low' ? input.priority : 'medium';
    const reason = (typeof input.reason === 'string' ? input.reason.trim() : '').slice(
      0,
      STUDY_TASK_CONSTRAINTS.reason.maxLength,
    );
    const source: 'agent' | 'manual' = input.source === 'agent' ? 'agent' : 'manual';
    const now = Date.now();

    this.db
      .prepare(
        `INSERT INTO study_tasks (
          id, owner_id, title, subject, lo, due_date, duration_min, priority, reason, status, source, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)`,
      )
      .run(id, ownerId, title, subject, lo, dueDate, durationMin, priority, reason, source, now, now);

    return {
      id,
      ownerId,
      title,
      subject,
      lo,
      due_date: dueDate,
      duration_min: durationMin,
      priority,
      reason,
      status: 'pending',
      source,
      updatedAtMs: now,
    };
  }

  updateStudyTask(
    ownerId: string,
    taskId: string,
    patch: {
      due_date?: string;
      status?: 'pending' | 'completed';
      title?: string;
      duration_min?: number;
      priority?: StudyTaskPriority;
    },
  ): StudyTaskRecord {
    const existing = this.db
      .prepare(
        `SELECT id, owner_id, title, subject, lo, due_date, duration_min, priority, reason, status, source
         FROM study_tasks WHERE id = ? AND owner_id = ?`,
      )
      .get(taskId, ownerId) as
      | {
          id: string;
          owner_id: string;
          title: string;
          subject: string;
          lo: string;
          due_date: string;
          duration_min: number;
          priority: string;
          reason: string;
          status: string;
          source: string;
        }
      | undefined;

    if (!existing) {
      throw new AuthStoreError(404, 'TASK_NOT_FOUND', 'تعذّر العثور على المهمة المطلوبة.');
    }
    if (existing.status === 'completed') {
      throw new AuthStoreError(409, 'TASK_ALREADY_COMPLETED', 'لا يمكن تعديل مهمة مكتملة مسبقاً.');
    }

    const nextDueDate =
      typeof patch.due_date === 'string' ? patch.due_date.trim() : existing.due_date;
    if (!isValidIsoDate(nextDueDate)) {
      throw new AuthStoreError(400, 'INVALID_DUE_DATE', 'صيغة تاريخ الاستحقاق غير صالحة (YYYY-MM-DD).');
    }

    const nextTitle =
      typeof patch.title === 'string' && patch.title.trim().length >= 2
        ? patch.title.trim().slice(0, STUDY_TASK_CONSTRAINTS.title.maxLength)
        : existing.title;
    const nextDuration =
      patch.duration_min !== undefined
        ? Math.round(Number(patch.duration_min))
        : Number(existing.duration_min);
    if (
      !Number.isFinite(nextDuration) ||
      nextDuration < STUDY_TASK_CONSTRAINTS.durationMin.min ||
      nextDuration > STUDY_TASK_CONSTRAINTS.durationMin.max
    ) {
      throw new AuthStoreError(400, 'INVALID_DURATION', 'مدة المهمة يجب أن تكون بين 5 و480 دقيقة.');
    }

    const nextPriority: StudyTaskPriority =
      patch.priority === 'high' || patch.priority === 'medium' || patch.priority === 'low'
        ? patch.priority
        : existing.priority === 'high' || existing.priority === 'low'
          ? existing.priority
          : 'medium';
    const nextStatus: 'pending' | 'completed' =
      patch.status === 'completed' ? 'completed' : 'pending';
    const now = Date.now();

    this.db
      .prepare(
        `UPDATE study_tasks
         SET title = ?, due_date = ?, duration_min = ?, priority = ?, status = ?, updated_at = ?
         WHERE id = ? AND owner_id = ?`,
      )
      .run(nextTitle, nextDueDate, nextDuration, nextPriority, nextStatus, now, taskId, ownerId);

    return {
      id: existing.id,
      ownerId: existing.owner_id,
      title: nextTitle,
      subject: existing.subject,
      lo: existing.lo,
      due_date: nextDueDate,
      duration_min: nextDuration,
      priority: nextPriority,
      reason: existing.reason,
      status: nextStatus,
      source: existing.source === 'manual' ? 'manual' : 'agent',
      updatedAtMs: now,
    };
  }

  deleteStudyTask(ownerId: string, taskId: string): void {
    const existing = this.db
      .prepare('SELECT status FROM study_tasks WHERE id = ? AND owner_id = ?')
      .get(taskId, ownerId) as { status: string } | undefined;
    if (!existing) {
      throw new AuthStoreError(404, 'TASK_NOT_FOUND', 'تعذّر العثور على المهمة.');
    }
    if (existing.status === 'completed') {
      throw new AuthStoreError(409, 'TASK_ALREADY_COMPLETED', 'المهام المكتملة محفوظة ولا يمكن حذفها.');
    }
    this.db.prepare('DELETE FROM study_tasks WHERE id = ? AND owner_id = ?').run(taskId, ownerId);
  }

  syncStudyPlanAndTasks(
    ownerId: string,
    input: { mode: StudyAgentMode; output: StudyAgentOutput },
  ): { tasks: StudyTaskRecord[]; planLog: StudyPlanLogRecord } {
    const now = Date.now();
    const existingRows = this.db
      .prepare('SELECT id, status FROM study_tasks WHERE owner_id = ?')
      .all(ownerId) as Array<{ id: string; status: string }>;
    const existingStatus = new Map<string, string>(existingRows.map((r) => [r.id, r.status]));

    let appliedWrites = 0;
    for (let i = 0; i < input.output.task_updates.length; i++) {
      const upd = input.output.task_updates[i];
      if (upd.action === 'keep') continue;
      const safeId = sanitizeTaskId(upd.id, i);
      const currentStatus = existingStatus.get(safeId);
      if (currentStatus === 'completed') {
        // Never overwrite or delete completed tasks
        continue;
      }

      if (currentStatus === 'pending') {
        this.db
          .prepare(
            `UPDATE study_tasks
             SET title = ?, subject = ?, lo = ?, due_date = ?, duration_min = ?, priority = ?, reason = ?, source = 'agent', updated_at = ?
             WHERE id = ? AND owner_id = ? AND status = 'pending'`,
          )
          .run(
            upd.title.slice(0, STUDY_TASK_CONSTRAINTS.title.maxLength),
            upd.subject.slice(0, STUDY_TASK_CONSTRAINTS.subject.maxLength),
            upd.lo.slice(0, STUDY_TASK_CONSTRAINTS.lo.maxLength),
            upd.due_date,
            upd.duration_min,
            upd.priority,
            upd.reason.slice(0, STUDY_TASK_CONSTRAINTS.reason.maxLength),
            now,
            safeId,
            ownerId,
          );
        appliedWrites += 1;
      } else {
        this.db
          .prepare(
            `INSERT INTO study_tasks (
              id, owner_id, title, subject, lo, due_date, duration_min, priority, reason, status, source, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 'agent', ?, ?)`,
          )
          .run(
            safeId,
            ownerId,
            upd.title.slice(0, STUDY_TASK_CONSTRAINTS.title.maxLength),
            upd.subject.slice(0, STUDY_TASK_CONSTRAINTS.subject.maxLength),
            upd.lo.slice(0, STUDY_TASK_CONSTRAINTS.lo.maxLength),
            upd.due_date,
            upd.duration_min,
            upd.priority,
            upd.reason.slice(0, STUDY_TASK_CONSTRAINTS.reason.maxLength),
            now,
            now,
          );
        appliedWrites += 1;
      }
    }

    const planId = `plan_${crypto.randomBytes(8).toString('hex')}`;
    const assumptions = input.output.plan_meta.assumptions.slice(0, STUDY_TASK_CONSTRAINTS.maxAssumptions);
    this.db
      .prepare(
        `INSERT INTO study_plans (
          id, owner_id, mode, target_date, daily_hours, buffer_days,
          summary_ar, assumptions_json, task_updates_count, checkpoints_count, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        planId,
        ownerId,
        input.mode,
        input.output.plan_meta.target_date,
        input.output.plan_meta.daily_hours,
        input.output.plan_meta.buffer_days,
        input.output.summary_ar.slice(0, STUDY_TASK_CONSTRAINTS.summaryAr.maxLength),
        JSON.stringify(assumptions),
        appliedWrites,
        input.output.checkpoints.length,
        now,
      );

    return {
      tasks: this.listStudyTasks(ownerId),
      planLog: {
        id: planId,
        ownerId,
        mode: input.mode,
        target_date: input.output.plan_meta.target_date,
        daily_hours: input.output.plan_meta.daily_hours,
        buffer_days: input.output.plan_meta.buffer_days,
        summary_ar: input.output.summary_ar.slice(0, STUDY_TASK_CONSTRAINTS.summaryAr.maxLength),
        assumptions,
        task_updates_count: appliedWrites,
        checkpoints_count: input.output.checkpoints.length,
        createdAtMs: now,
      },
    };
  }

  listStudyPlans(ownerId: string): StudyPlanLogRecord[] {
    const rows = this.db
      .prepare(
        `SELECT id, owner_id, mode, target_date, daily_hours, buffer_days,
                summary_ar, assumptions_json, task_updates_count, checkpoints_count, created_at
         FROM study_plans
         WHERE owner_id = ?
         ORDER BY created_at DESC
         LIMIT 20`,
      )
      .all(ownerId) as Array<{
      id: string;
      owner_id: string;
      mode: string;
      target_date: string;
      daily_hours: number;
      buffer_days: number;
      summary_ar: string;
      assumptions_json: string;
      task_updates_count: number;
      checkpoints_count: number;
      created_at: number;
    }>;

    return rows.map((r) => {
      let assumptions: string[] = [];
      try {
        const parsed = JSON.parse(r.assumptions_json);
        if (Array.isArray(parsed)) {
          assumptions = parsed.filter((x): x is string => typeof x === 'string');
        }
      } catch {
        assumptions = [];
      }
      return {
        id: r.id,
        ownerId: r.owner_id,
        mode: r.mode === 'replan_overdue' ? 'replan_overdue' : 'generate',
        target_date: r.target_date,
        daily_hours: Number(r.daily_hours),
        buffer_days: Number(r.buffer_days),
        summary_ar: r.summary_ar,
        assumptions,
        task_updates_count: Number(r.task_updates_count),
        checkpoints_count: Number(r.checkpoints_count),
        createdAtMs: Number(r.created_at),
      };
    });
  }

  // ── Chess × STEM Gamification, Subject Progress & Bookmarks ───────────────
  private getTodayIsoDate(nowMs: number = Date.now()): string {
    return new Date(nowMs).toISOString().slice(0, 10);
  }

  private computeNextStreak(currentStreak: number, lastActiveDay: string, nowMs: number): {
    streak: number;
    activeDay: string;
  } {
    const today = this.getTodayIsoDate(nowMs);
    const safeCurrent = Math.max(1, Math.floor(Number.isFinite(currentStreak) ? currentStreak : 1));
    if (!lastActiveDay) {
      return { streak: safeCurrent, activeDay: today };
    }
    if (lastActiveDay === today) {
      return { streak: safeCurrent, activeDay: today };
    }
    const yesterday = this.getTodayIsoDate(nowMs - 24 * 60 * 60 * 1000);
    if (lastActiveDay === yesterday) {
      return { streak: Math.min(3650, safeCurrent + 1), activeDay: today };
    }
    return { streak: 1, activeDay: today };
  }

  private normalizeSubjectKey(raw: string): string {
    const clean = raw.trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '');
    return (clean || 'general').slice(0, 48);
  }

  ensureGamificationProfile(identity: {
    userId: string;
    displayName: string;
    school?: string;
  }): ServerGamificationProfile {
    const userId = identity.userId.trim().slice(0, 128);
    const displayName = (identity.displayName.trim() || 'STEM Student').slice(0, 80);
    const school = (identity.school ?? '').trim().slice(0, 120);
    const now = Date.now();
    const today = this.getTodayIsoDate(now);

    const existing = this.db
      .prepare(
        `SELECT user_id, display_name, school, xp, elo_rating, rank_title, streak, exams_count, average_score, last_active_day, updated_at
         FROM user_gamification WHERE user_id = ?`,
      )
      .get(userId) as
      | {
          user_id: string;
          display_name: string;
          school: string;
          xp: number;
          elo_rating: number;
          rank_title: string;
          streak: number;
          exams_count: number;
          average_score: number;
          last_active_day: string;
          updated_at: number;
        }
      | undefined;

    if (existing) {
      if (existing.display_name !== displayName || (school && existing.school !== school)) {
        this.db
          .prepare('UPDATE user_gamification SET display_name = ?, school = ?, updated_at = ? WHERE user_id = ?')
          .run(displayName, school || existing.school, now, userId);
      }
      const rank = getChessRankForElo(Number(existing.elo_rating));
      return {
        userId: existing.user_id,
        displayName,
        school: school || existing.school,
        xp: Math.max(0, Math.round(Number(existing.xp))),
        eloRating: Math.max(0, Math.round(Number(existing.elo_rating))),
        rankTitle: rank.titleEn,
        streak: Math.max(1, Math.round(Number(existing.streak))),
        examsCount: Math.max(0, Math.round(Number(existing.exams_count))),
        averageScore: Math.max(0, Math.min(100, Number(existing.average_score))),
        lastActiveDay: existing.last_active_day || today,
        updatedAt: Number(existing.updated_at),
      };
    }

    // Backfill from existing exam_attempts if any exist for this user
    const scoreRows = this.db
      .prepare('SELECT score_percent FROM exam_attempts WHERE user_id = ?')
      .all(userId) as Array<{ score_percent: number }>;
    const scores = scoreRows.map((r) => Number(r.score_percent));
    const examsCount = scores.length;
    const avgScore =
      examsCount > 0 ? Math.round((scores.reduce((a, b) => a + b, 0) / examsCount) * 10) / 10 : 0;
    const seededElo = computeLegacyEloFromScores(scores);
    const seededXp = scores.reduce((acc, s) => acc + Math.max(10, Math.round(s * 1.2)), 0);
    const rank = getChessRankForElo(seededElo);

    this.db
      .prepare(
        `INSERT INTO user_gamification (
          user_id, display_name, school, xp, elo_rating, rank_title, streak, exams_count, average_score, last_active_day, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)`,
      )
      .run(userId, displayName, school, seededXp, seededElo, rank.titleEn, examsCount, avgScore, today, now);

    return {
      userId,
      displayName,
      school,
      xp: seededXp,
      eloRating: seededElo,
      rankTitle: rank.titleEn,
      streak: 1,
      examsCount,
      averageScore: avgScore,
      lastActiveDay: today,
      updatedAt: now,
    };
  }

  syncGamificationIdentity(userId: string, displayName: string, school: string): void {
    const cleanName = (displayName.trim() || 'STEM Student').slice(0, 80);
    const cleanSchool = school.trim().slice(0, 120);
    this.db
      .prepare('UPDATE user_gamification SET display_name = ?, school = ?, updated_at = ? WHERE user_id = ?')
      .run(cleanName, cleanSchool, Date.now(), userId);
  }

  private upsertSubjectProgressRow(
    ownerId: string,
    subjectRaw: string,
    opts: { totalDelta: number; correctDelta: number; loCode?: string },
  ): ServerSubjectProgress {
    const subjectId = this.normalizeSubjectKey(subjectRaw);
    const now = Date.now();
    const existing = this.db
      .prepare(
        `SELECT completed_los_json, total_solved, correct_solved
         FROM subject_progress WHERE owner_id = ? AND subject_id = ?`,
      )
      .get(ownerId, subjectId) as
      | { completed_los_json: string; total_solved: number; correct_solved: number }
      | undefined;

    let completedLOs: string[] = [];
    if (existing) {
      try {
        const parsed = JSON.parse(existing.completed_los_json);
        if (Array.isArray(parsed)) {
          completedLOs = parsed.filter((x): x is string => typeof x === 'string').slice(0, 40);
        }
      } catch {
        completedLOs = [];
      }
    }

    const cleanLo = typeof opts.loCode === 'string' ? opts.loCode.trim().toUpperCase().slice(0, 32) : '';
    if (cleanLo && cleanLo !== 'ALL' && opts.correctDelta > 0 && !completedLOs.includes(cleanLo)) {
      completedLOs = [...completedLOs, cleanLo].slice(0, 40);
    }

    const totalSolved = Math.max(0, (existing ? Number(existing.total_solved) : 0) + Math.max(0, Math.round(opts.totalDelta)));
    const correctSolved = Math.min(
      totalSolved,
      Math.max(0, (existing ? Number(existing.correct_solved) : 0) + Math.max(0, Math.round(opts.correctDelta))),
    );
    const accuracyRate = totalSolved > 0 ? Math.round((correctSolved / totalSolved) * 1000) / 10 : 0;
    const masteryPercent =
      totalSolved > 0
        ? Math.min(100, Math.round(accuracyRate * 0.75 + Math.min(25, completedLOs.length * 5)))
        : 0;

    this.db
      .prepare(
        `INSERT INTO subject_progress (
          owner_id, subject_id, completed_los_json, total_solved, correct_solved, accuracy_rate, mastery_percent, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(owner_id, subject_id) DO UPDATE SET
          completed_los_json = excluded.completed_los_json,
          total_solved = excluded.total_solved,
          correct_solved = excluded.correct_solved,
          accuracy_rate = excluded.accuracy_rate,
          mastery_percent = excluded.mastery_percent,
          updated_at = excluded.updated_at`,
      )
      .run(ownerId, subjectId, JSON.stringify(completedLOs), totalSolved, correctSolved, accuracyRate, masteryPercent, now);

    return {
      subjectId,
      completedLOs,
      totalSolved,
      correctSolved,
      accuracyRate,
      masteryPercent,
      updatedAt: now,
    };
  }

  awardGamification(
    identity: { userId: string; displayName: string; school?: string },
    input: {
      xpDelta: number;
      eloDelta: number;
      subjectId?: string;
      loCode?: string;
      isCorrect?: boolean;
      examsCountOverride?: number;
      averageScoreOverride?: number;
    },
  ): {
    profile: ServerGamificationProfile;
    previousElo: number;
    promotedTo: ChessRankTier | null;
    subjectProgress: ServerSubjectProgress[];
  } {
    const current = this.ensureGamificationProfile(identity);
    const xpDelta = Math.max(0, Math.min(2500, Math.round(Number(input.xpDelta) || 0)));
    const eloDelta = Math.max(0, Math.min(500, Math.round(Number(input.eloDelta) || 0)));
    const now = Date.now();

    const previousElo = current.eloRating;
    const nextXp = Math.max(0, current.xp + xpDelta);
    const nextElo = Math.max(0, previousElo + eloDelta);
    const nextRank = getChessRankForElo(nextElo);
    const promoEvent = detectRankPromotion(previousElo, nextElo);
    const promotedTo = promoEvent.promoted ? promoEvent.toTier : null;
    const { streak, activeDay } = this.computeNextStreak(current.streak, current.lastActiveDay, now);

    const examsCount =
      typeof input.examsCountOverride === 'number'
        ? Math.max(0, Math.round(input.examsCountOverride))
        : current.examsCount;
    const averageScore =
      typeof input.averageScoreOverride === 'number'
        ? Math.max(0, Math.min(100, Math.round(input.averageScoreOverride * 10) / 10))
        : current.averageScore;

    this.db
      .prepare(
        `UPDATE user_gamification
         SET display_name = ?, school = ?, xp = ?, elo_rating = ?, rank_title = ?, streak = ?,
             exams_count = ?, average_score = ?, last_active_day = ?, updated_at = ?
         WHERE user_id = ?`,
      )
      .run(
        current.displayName,
        current.school,
        nextXp,
        nextElo,
        nextRank.titleEn,
        streak,
        examsCount,
        averageScore,
        activeDay,
        now,
        current.userId,
      );

    if (input.subjectId && input.subjectId.trim().length > 0) {
      this.upsertSubjectProgressRow(current.userId, input.subjectId, {
        totalDelta: 1,
        correctDelta: input.isCorrect ? 1 : 0,
        loCode: input.loCode,
      });
    }

    return {
      profile: {
        userId: current.userId,
        displayName: current.displayName,
        school: current.school,
        xp: nextXp,
        eloRating: nextElo,
        rankTitle: nextRank.titleEn,
        streak,
        examsCount,
        averageScore,
        lastActiveDay: activeDay,
        updatedAt: now,
      },
      previousElo,
      promotedTo,
      subjectProgress: this.listSubjectProgress(current.userId),
    };
  }

  recordQuizCompletion(
    identity: { userId: string; displayName: string; school?: string },
    input: {
      subjectId: string;
      loCode: string;
      difficulty: QuizDifficultyLevel;
      correctCount: number;
      totalQuestions: number;
      examLabel?: string;
      alreadyAwardedPerQuestion?: boolean;
    },
  ): {
    profile: ServerGamificationProfile;
    previousElo: number;
    promotedTo: ChessRankTier | null;
    accuracyPercent: number;
    xpEarned: number;
    eloEarned: number;
    earnedHighAccuracyBonus: boolean;
    subjectProgress: ServerSubjectProgress[];
  } {
    const total = Math.max(1, Math.min(100, Math.round(Number(input.totalQuestions) || 1)));
    const correct = Math.max(0, Math.min(total, Math.round(Number(input.correctCount) || 0)));
    const difficulty: QuizDifficultyLevel =
      input.difficulty === 'Easy' || input.difficulty === 'Hard' ? input.difficulty : 'Medium';

    const reward = calculateQuizCompletionReward({
      correctCount: correct,
      totalQuestions: total,
      difficulty,
      includePerQuestionXp: !input.alreadyAwardedPerQuestion,
    });
    const xpDelta = reward.xpDelta;
    const eloDelta = reward.eloDelta;

    // Record attempt in exam_attempts table directly without double-awarding via recordExamAttempt
    const userId = identity.userId.trim().slice(0, 128);
    const displayName = (identity.displayName.trim() || 'STEM Student').slice(0, 80);
    const school = (identity.school ?? '').trim().slice(0, 120);
    const subject = (input.subjectId.trim() || 'General').slice(0, 60);
    const loCode = (input.loCode.trim() || 'ALL').slice(0, 32);
    const examLabel = (input.examLabel?.trim() || `AI Practice · ${loCode} (${difficulty})`).slice(0, 100);
    const now = Date.now();
    const attemptId = `att_${crypto.randomBytes(10).toString('hex')}`;

    this.db
      .prepare(
        `INSERT INTO exam_attempts (id, user_id, display_name, school, subject, exam_label, score_percent, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(attemptId, userId, displayName, school, subject, examLabel, reward.accuracyPercent, now);

    const allScores = (
      this.db
        .prepare('SELECT score_percent FROM exam_attempts WHERE user_id = ?')
        .all(userId) as Array<{ score_percent: number }>
    ).map((r) => Number(r.score_percent));
    const examsCount = allScores.length;
    const averageScore =
      examsCount > 0
        ? Math.round((allScores.reduce((acc, s) => acc + s, 0) / examsCount) * 10) / 10
        : reward.accuracyPercent;

    const awarded = this.awardGamification(
      { userId, displayName, school },
      {
        xpDelta,
        eloDelta,
        examsCountOverride: examsCount,
        averageScoreOverride: averageScore,
      },
    );

    if (!input.alreadyAwardedPerQuestion) {
      this.upsertSubjectProgressRow(userId, subject, {
        totalDelta: total,
        correctDelta: correct,
        loCode,
      });
    }

    return {
      profile: awarded.profile,
      previousElo: awarded.previousElo,
      promotedTo: awarded.promotedTo,
      accuracyPercent: reward.accuracyPercent,
      xpEarned: xpDelta,
      eloEarned: eloDelta,
      earnedHighAccuracyBonus: reward.highAccuracyBonusApplied,
      subjectProgress: this.listSubjectProgress(userId),
    };
  }

  listSubjectProgress(ownerId: string): ServerSubjectProgress[] {
    const rows = this.db
      .prepare(
        `SELECT subject_id, completed_los_json, total_solved, correct_solved, accuracy_rate, mastery_percent, updated_at
         FROM subject_progress WHERE owner_id = ? ORDER BY mastery_percent DESC, updated_at DESC`,
      )
      .all(ownerId) as Array<{
      subject_id: string;
      completed_los_json: string;
      total_solved: number;
      correct_solved: number;
      accuracy_rate: number;
      mastery_percent: number;
      updated_at: number;
    }>;

    return rows.map((r) => {
      let completedLOs: string[] = [];
      try {
        const parsed = JSON.parse(r.completed_los_json);
        if (Array.isArray(parsed)) {
          completedLOs = parsed.filter((x): x is string => typeof x === 'string');
        }
      } catch {
        completedLOs = [];
      }
      return {
        subjectId: r.subject_id,
        completedLOs,
        totalSolved: Number(r.total_solved),
        correctSolved: Number(r.correct_solved),
        accuracyRate: Number(r.accuracy_rate),
        masteryPercent: Number(r.mastery_percent),
        updatedAt: Number(r.updated_at),
      };
    });
  }

  listChessLeaderboard(
    sortBy: ServerLeaderboardSortBy = 'eloRating',
    maxResults: number = 50,
    currentUserIdentity?: { userId: string; displayName: string; school?: string },
  ): {
    entries: ServerChessLeaderboardEntry[];
    myRankEntry: ServerMyRankSummary | null;
  } {
    if (currentUserIdentity) {
      this.ensureGamificationProfile(currentUserIdentity);
    }

    const safeLimit = Math.max(1, Math.min(50, Math.round(maxResults)));
    const orderColumn =
      sortBy === 'xp' ? 'xp' : sortBy === 'streak' ? 'streak' : 'elo_rating';

    // Strictly select PII-free columns (NEVER email)
    const rows = this.db
      .prepare(
        `SELECT user_id, display_name, school, elo_rating, xp, rank_title, streak, exams_count, average_score, updated_at
         FROM user_gamification
         ORDER BY ${orderColumn} DESC, elo_rating DESC, xp DESC, updated_at DESC, user_id ASC
         LIMIT ?`,
      )
      .all(safeLimit) as Array<{
      user_id: string;
      display_name: string;
      school: string;
      elo_rating: number;
      xp: number;
      rank_title: string;
      streak: number;
      exams_count: number;
      average_score: number;
      updated_at: number;
    }>;

    const entries: ServerChessLeaderboardEntry[] = rows.map((r, idx) => {
      const elo = Math.max(0, Math.round(Number(r.elo_rating)));
      return {
        rank: idx + 1,
        uid: r.user_id,
        displayName: r.display_name,
        school: r.school,
        eloRating: elo,
        xp: Math.max(0, Math.round(Number(r.xp))),
        rankTitle: getChessRankForElo(elo).titleEn,
        streak: Math.max(1, Math.round(Number(r.streak))),
        examsCount: Math.max(0, Math.round(Number(r.exams_count))),
        averageScore: Math.max(0, Math.min(100, Number(r.average_score))),
        updatedAt: Number(r.updated_at),
      };
    });

    if (!currentUserIdentity) {
      return { entries, myRankEntry: null };
    }

    const myIndex = entries.findIndex((e) => e.uid === currentUserIdentity.userId);
    if (myIndex >= 0) {
      const me = entries[myIndex];
      const above = myIndex > 0 ? entries[myIndex - 1] : null;
      const metric = (e: ServerChessLeaderboardEntry) =>
        sortBy === 'xp' ? e.xp : sortBy === 'streak' ? e.streak : e.eloRating;
      const gap = above ? Math.max(1, metric(above) - metric(me)) : 0;
      return {
        entries,
        myRankEntry: {
          ...me,
          pointsToNextRank: gap,
          nextRankAboveName: above ? above.displayName : null,
        },
      };
    }

    // Outside Top 50: compute exact rank directly in SQLite
    const meProfile = this.ensureGamificationProfile(currentUserIdentity);
    const myVal =
      sortBy === 'xp' ? meProfile.xp : sortBy === 'streak' ? meProfile.streak : meProfile.eloRating;
    const countRow = this.db
      .prepare(`SELECT COUNT(*) AS above_count FROM user_gamification WHERE ${orderColumn} > ?`)
      .get(myVal) as { above_count: number };
    const aboveRow = this.db
      .prepare(
        `SELECT display_name, ${orderColumn} AS metric_val
         FROM user_gamification
         WHERE ${orderColumn} > ?
         ORDER BY ${orderColumn} ASC
         LIMIT 1`,
      )
      .get(myVal) as { display_name: string; metric_val: number } | undefined;

    return {
      entries,
      myRankEntry: {
        rank: Number(countRow?.above_count ?? 0) + 1,
        uid: meProfile.userId,
        displayName: meProfile.displayName,
        school: meProfile.school,
        eloRating: meProfile.eloRating,
        xp: meProfile.xp,
        rankTitle: meProfile.rankTitle,
        streak: meProfile.streak,
        examsCount: meProfile.examsCount,
        averageScore: meProfile.averageScore,
        updatedAt: meProfile.updatedAt,
        pointsToNextRank: aboveRow ? Math.max(1, Math.round(Number(aboveRow.metric_val) - myVal)) : 0,
        nextRankAboveName: aboveRow ? aboveRow.display_name : null,
      },
    };
  }

  listBookmarks(ownerId: string): ServerBookmarkedQuestion[] {
    const rows = this.db
      .prepare(
        `SELECT id, subject, lo_code, difficulty, question, options_json, correct_index, explanation, distractor_json, created_at
         FROM question_bookmarks
         WHERE owner_id = ?
         ORDER BY created_at DESC
         LIMIT 60`,
      )
      .all(ownerId) as Array<{
      id: string;
      subject: string;
      lo_code: string;
      difficulty: string;
      question: string;
      options_json: string;
      correct_index: number;
      explanation: string;
      distractor_json: string;
      created_at: number;
    }>;

    return rows.map((r) => {
      let options: [string, string, string, string] = ['', '', '', ''];
      try {
        const parsed = JSON.parse(r.options_json);
        if (Array.isArray(parsed) && parsed.length === 4) {
          options = [String(parsed[0]), String(parsed[1]), String(parsed[2]), String(parsed[3])];
        }
      } catch {
        options = ['', '', '', ''];
      }
      let distractor: Record<string, string> = {};
      try {
        const parsed = JSON.parse(r.distractor_json);
        if (parsed && typeof parsed === 'object') {
          distractor = parsed as Record<string, string>;
        }
      } catch {
        distractor = {};
      }
      const diff: QuizDifficultyLevel =
        r.difficulty === 'Easy' || r.difficulty === 'Hard' ? r.difficulty : 'Medium';
      return {
        id: r.id,
        subject: r.subject,
        lo_code: r.lo_code,
        difficulty: diff,
        question: r.question,
        options,
        correct_index: Math.max(0, Math.min(3, Math.round(Number(r.correct_index)))),
        explanation: r.explanation,
        distractor_analysis: distractor,
        createdAt: Number(r.created_at),
      };
    });
  }

  saveBookmark(
    ownerId: string,
    input: {
      id: string;
      subject: string;
      lo_code: string;
      difficulty: QuizDifficultyLevel;
      question: string;
      options: string[];
      correct_index: number;
      explanation: string;
      distractor_analysis?: Record<string, string>;
    },
  ): ServerBookmarkedQuestion {
    const cleanId = String(input.id ?? '')
      .trim()
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 80) || `bm_${crypto.randomBytes(6).toString('hex')}`;
    const subject = String(input.subject ?? 'General').trim().slice(0, 60) || 'General';
    const loCode = String(input.lo_code ?? 'ALL').trim().slice(0, 32) || 'ALL';
    const difficulty: QuizDifficultyLevel =
      input.difficulty === 'Easy' || input.difficulty === 'Hard' ? input.difficulty : 'Medium';
    const question = String(input.question ?? '').trim().slice(0, 1200);
    if (question.length < 4) {
      throw new AuthStoreError(400, 'INVALID_BOOKMARK', 'Question text is required.');
    }
    const rawOptions = Array.isArray(input.options) ? input.options : [];
    if (rawOptions.length !== 4) {
      throw new AuthStoreError(400, 'INVALID_BOOKMARK_OPTIONS', 'Exactly 4 options are required.');
    }
    const options: [string, string, string, string] = [
      String(rawOptions[0] ?? '').trim().slice(0, 400),
      String(rawOptions[1] ?? '').trim().slice(0, 400),
      String(rawOptions[2] ?? '').trim().slice(0, 400),
      String(rawOptions[3] ?? '').trim().slice(0, 400),
    ];
    const correctIndex = Math.max(0, Math.min(3, Math.round(Number(input.correct_index) || 0)));
    const explanation = String(input.explanation ?? '').trim().slice(0, 1800);
    const distractor: Record<string, string> = {};
    if (input.distractor_analysis && typeof input.distractor_analysis === 'object') {
      for (const k of ['0', '1', '2', '3']) {
        const val = input.distractor_analysis[k];
        if (typeof val === 'string' && val.trim()) {
          distractor[k] = val.trim().slice(0, 400);
        }
      }
    }
    const now = Date.now();

    this.db
      .prepare(
        `INSERT INTO question_bookmarks (
          id, owner_id, subject, lo_code, difficulty, question, options_json, correct_index, explanation, distractor_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(owner_id, id) DO UPDATE SET
          subject = excluded.subject,
          lo_code = excluded.lo_code,
          difficulty = excluded.difficulty,
          question = excluded.question,
          options_json = excluded.options_json,
          correct_index = excluded.correct_index,
          explanation = excluded.explanation,
          distractor_json = excluded.distractor_json,
          created_at = excluded.created_at`,
      )
      .run(
        cleanId,
        ownerId,
        subject,
        loCode,
        difficulty,
        question,
        JSON.stringify(options),
        correctIndex,
        explanation,
        JSON.stringify(distractor),
        now,
      );

    return {
      id: cleanId,
      subject,
      lo_code: loCode,
      difficulty,
      question,
      options,
      correct_index: correctIndex,
      explanation,
      distractor_analysis: distractor,
      createdAt: now,
    };
  }

  deleteBookmark(ownerId: string, bookmarkId: string): void {
    this.db
      .prepare('DELETE FROM question_bookmarks WHERE owner_id = ? AND id = ?')
      .run(ownerId, bookmarkId);
  }

  close(): void {
    this.db.close();
  }
}
