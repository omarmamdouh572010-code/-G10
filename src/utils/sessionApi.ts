/**
 * ============================================================================
 * عميل واجهة المصادقة بالبريد وكلمة المرور وملاحظات الخادم (HttpOnly Session)
 * Frontend Client for Server-Side Email/Password Auth & Private Notes API
 * ============================================================================
 *
 * - جميع الطلبات تستخدم credentials: 'include' لإرسال كوكي الجلسة HttpOnly تلقائياً.
 * - لا يُخزَّن أي رمز مصادقة أو كلمة مرور في localStorage أو sessionStorage.
 */

export interface ServerAuthUser {
  id: string;
  displayName: string;
  email: string;
  school: string;
  provider: 'password';
}

export interface ServerNoteRecord {
  id: string;
  ownerId: string;
  subject: string;
  title: string;
  content: string;
  status: 'active' | 'completed';
}

export class ApiRequestError extends Error {
  status: number;
  code?: string;
  remainingAttempts?: number;
  lockedUntil?: number;
  remainingSeconds?: number;
  previewVerificationToken?: string;
  email?: string;

  constructor(
    message: string,
    status: number,
    payload?: {
      code?: string;
      remainingAttempts?: number;
      lockedUntil?: number;
      remainingSeconds?: number;
      previewVerificationToken?: string;
      email?: string;
    },
  ) {
    super(message);
    this.status = status;
    this.code = payload?.code;
    this.remainingAttempts = payload?.remainingAttempts;
    this.lockedUntil = payload?.lockedUntil;
    this.remainingSeconds = payload?.remainingSeconds;
    this.previewVerificationToken = payload?.previewVerificationToken;
    this.email = payload?.email;
  }
}

export interface SignUpVerificationResponse {
  requiresEmailVerification: true;
  email: string;
  displayName: string;
  previewVerificationToken: string;
}

export interface TwoFactorChallengeResponse {
  requiresTwoFactor: true;
  mode: 'verify' | 'setup';
  challengeToken: string;
  email: string;
  displayName: string;
  maxAttempts: number;
  remainingAttempts: number;
}

async function apiRequest<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'XMLHttpRequest',
  };
  if (options.body) {
    headers['Content-Type'] = 'application/json';
  }

  const response = await fetch(url, {
    ...options,
    credentials: 'include',
    headers: {
      ...headers,
      ...(options.headers as Record<string, string> | undefined),
    },
  });

  const payload = (await response.json().catch(() => ({}))) as {
    error?: string;
    code?: string;
    remainingAttempts?: number;
    lockedUntil?: number;
    remainingSeconds?: number;
    previewVerificationToken?: string;
    email?: string;
  } & T;

  if (!response.ok) {
    throw new ApiRequestError(
      payload.error || 'تعذّر الاتصال بالخادم. يرجى المحاولة مرة أخرى.',
      response.status,
      payload,
    );
  }
  return payload;
}

export async function fetchServerSession(): Promise<ServerAuthUser | null> {
  try {
    const data = await apiRequest<{ user: ServerAuthUser | null }>('/api/auth/me', { method: 'GET' });
    return data.user ?? null;
  } catch {
    return null;
  }
}

export async function signUpWithEmailPassword(input: {
  displayName: string;
  email: string;
  school?: string;
  password: string;
  securityPin: string;
}): Promise<SignUpVerificationResponse> {
  return apiRequest<SignUpVerificationResponse>('/api/auth/signup', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function verifyEmailAddress(
  token: string,
): Promise<{ verified: true; email: string; displayName: string }> {
  return apiRequest<{ verified: true; email: string; displayName: string }>('/api/auth/verify-email', {
    method: 'POST',
    body: JSON.stringify({ token }),
  });
}

export async function resendVerificationEmail(
  email: string,
): Promise<{ email: string; previewVerificationToken: string }> {
  return apiRequest<{ email: string; previewVerificationToken: string }>('/api/auth/resend-verification', {
    method: 'POST',
    body: JSON.stringify({ email }),
  });
}

export async function loginWithEmailPassword(input: {
  email: string;
  password: string;
}): Promise<TwoFactorChallengeResponse> {
  return apiRequest<TwoFactorChallengeResponse>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function verifyTwoFactorPin(input: {
  challengeToken: string;
  securityPin: string;
}): Promise<ServerAuthUser> {
  const data = await apiRequest<{ user: ServerAuthUser }>('/api/auth/2fa/verify', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return data.user;
}

export async function setupTwoFactorPin(input: {
  challengeToken: string;
  securityPin: string;
}): Promise<ServerAuthUser> {
  const data = await apiRequest<{ user: ServerAuthUser }>('/api/auth/2fa/setup', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return data.user;
}

export async function logoutServerSession(): Promise<void> {
  await apiRequest<{ ok: boolean }>('/api/auth/logout', { method: 'POST' });
}

export async function updateServerProfile(input: {
  displayName: string;
  school: string;
}): Promise<ServerAuthUser> {
  const data = await apiRequest<{ user: ServerAuthUser }>('/api/auth/profile', {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
  return data.user;
}

export async function listServerNotes(): Promise<ServerNoteRecord[]> {
  const data = await apiRequest<{ notes: ServerNoteRecord[] }>('/api/notes', { method: 'GET' });
  return data.notes ?? [];
}

export async function createServerNote(input: {
  subject: string;
  title: string;
  content: string;
}): Promise<ServerNoteRecord> {
  const data = await apiRequest<{ note: ServerNoteRecord }>('/api/notes', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return data.note;
}

export async function completeServerNote(noteId: string): Promise<void> {
  await apiRequest<{ ok: boolean }>(`/api/notes/${encodeURIComponent(noteId)}/complete`, {
    method: 'PATCH',
  });
}

export async function deleteServerNote(noteId: string): Promise<void> {
  await apiRequest<{ ok: boolean }>(`/api/notes/${encodeURIComponent(noteId)}`, {
    method: 'DELETE',
  });
}

export interface LeaderboardEntryDto {
  rank: number;
  userId: string;
  displayName: string;
  school: string;
  averageScore: number;
  examsCount: number;
  bestScore: number;
  lastExamAt: number;
}

export interface ExamAttemptDto {
  id: string;
  userId: string;
  displayName: string;
  school: string;
  subject: string;
  examLabel: string;
  scorePercent: number;
  createdAt: number;
}

export interface LeaderboardResponseDto {
  currentUserId: string;
  entries: LeaderboardEntryDto[];
  myAttempts: ExamAttemptDto[];
}

function buildAuthHeaders(bearerToken?: string): Record<string, string> {
  return bearerToken ? { Authorization: `Bearer ${bearerToken}` } : {};
}

export async function fetchLeaderboard(
  subjectFilter?: string,
  bearerToken?: string,
): Promise<LeaderboardResponseDto> {
  const qs = subjectFilter && subjectFilter !== 'all' ? `?subject=${encodeURIComponent(subjectFilter)}` : '';
  return apiRequest<LeaderboardResponseDto>(`/api/leaderboard${qs}`, {
    method: 'GET',
    headers: buildAuthHeaders(bearerToken),
  });
}

export async function submitExamAttempt(
  input: {
    subject: string;
    scorePercent: number;
    examLabel?: string;
    displayName?: string;
    school?: string;
  },
  bearerToken?: string,
): Promise<LeaderboardResponseDto & { attempt: ExamAttemptDto }> {
  return apiRequest<LeaderboardResponseDto & { attempt: ExamAttemptDto }>('/api/leaderboard/attempts', {
    method: 'POST',
    headers: buildAuthHeaders(bearerToken),
    body: JSON.stringify(input),
  });
}

export async function removeExamAttempt(
  attemptId: string,
  bearerToken?: string,
): Promise<LeaderboardResponseDto> {
  return apiRequest<LeaderboardResponseDto>(`/api/leaderboard/attempts/${encodeURIComponent(attemptId)}`, {
    method: 'DELETE',
    headers: buildAuthHeaders(bearerToken),
  });
}

