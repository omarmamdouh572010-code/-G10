/**
 * ============================================================================
 * عميل واجهة المصادقة بالبريد وكلمة المرور وملاحظات الخادم (HttpOnly Session)
 * Frontend Client for Server-Side Email/Password Auth & Private Notes API
 * ============================================================================
 *
 * - جميع الطلبات تستخدم credentials: 'include' لإرسال كوكي الجلسة HttpOnly تلقائياً.
 * - لا يُخزَّن أي رمز مصادقة أو كلمة مرور في localStorage أو sessionStorage.
 */

import type {
  StudyAgentMode,
  StudyAgentOutput,
  StudyAgentRequestPayload,
  StudyPlanLogRecord,
  StudyTaskPriority,
  StudyTaskRecord,
} from './studyAgent';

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

export type ServerPasswordResetInitResponse =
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
    };

export async function requestServerPasswordReset(
  email: string,
): Promise<ServerPasswordResetInitResponse> {
  return apiRequest<ServerPasswordResetInitResponse>('/api/auth/forgot-password', {
    method: 'POST',
    body: JSON.stringify({ email }),
  });
}

export async function confirmServerPasswordReset(input: {
  resetToken: string;
  securityPin: string;
  newPassword: string;
}): Promise<{ reset: true; email: string }> {
  return apiRequest<{ reset: true; email: string }>('/api/auth/reset-password', {
    method: 'POST',
    body: JSON.stringify(input),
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

export async function changeServerPassword(input: {
  currentPassword: string;
  newPassword: string;
}): Promise<{ ok: true }> {
  return apiRequest<{ ok: true }>('/api/auth/change-password', {
    method: 'POST',
    body: JSON.stringify(input),
  });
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
  totalXp?: number;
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

export type ChessLeaderboardSortBy = 'eloRating' | 'xp' | 'streak';

export interface ChessLeaderboardEntryDto {
  rank: number;
  uid: string;
  displayName: string;
  school: string;
  photoURL?: string;
  eloRating: number;
  xp: number;
  rankTitle: string;
  streak: number;
  examsCount: number;
  averageScore: number;
  updatedAt: number;
}

export interface MyChessRankDto extends ChessLeaderboardEntryDto {
  pointsToNextRank: number;
  nextRankAboveName: string | null;
}

export interface GamificationProfileDto {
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

export interface SubjectProgressDto {
  subjectId: string;
  completedLOs: string[];
  totalSolved: number;
  correctSolved: number;
  accuracyRate: number;
  masteryPercent: number;
  updatedAt: number;
}

export interface BookmarkedQuestionDto {
  id: string;
  subject: string;
  lo_code: string;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  question: string;
  options: [string, string, string, string];
  correct_index: number;
  explanation: string;
  distractor_analysis: Record<string, string>;
  createdAt: number;
}

export interface LeaderboardResponseDto {
  currentUserId: string;
  sortBy?: ChessLeaderboardSortBy;
  entries: LeaderboardEntryDto[];
  myAttempts: ExamAttemptDto[];
  chessEntries?: ChessLeaderboardEntryDto[];
  myRankEntry?: MyChessRankDto | null;
}

function buildAuthHeaders(bearerToken?: string): Record<string, string> {
  return bearerToken ? { Authorization: `Bearer ${bearerToken}` } : {};
}

export async function fetchLeaderboard(
  subjectFilter?: string,
  bearerToken?: string,
  sortBy: ChessLeaderboardSortBy = 'eloRating',
): Promise<LeaderboardResponseDto> {
  const params = new URLSearchParams();
  if (subjectFilter && subjectFilter !== 'all') {
    params.set('subject', subjectFilter);
  }
  if (sortBy) {
    params.set('sortBy', sortBy);
  }
  const qs = params.toString() ? `?${params.toString()}` : '';
  return apiRequest<LeaderboardResponseDto>(`/api/leaderboard${qs}`, {
    method: 'GET',
    headers: buildAuthHeaders(bearerToken),
  });
}

export async function fetchGamificationProfile(
  bearerToken?: string,
): Promise<{
  profile: GamificationProfileDto;
  subjectProgress: SubjectProgressDto[];
  bookmarks: BookmarkedQuestionDto[];
  recentAttempts: ExamAttemptDto[];
}> {
  return apiRequest('/api/gamification/profile', {
    method: 'GET',
    headers: buildAuthHeaders(bearerToken),
  });
}

export async function awardServerGamification(
  input: {
    xpDelta: number;
    eloDelta: number;
    subjectId?: string;
    loCode?: string;
    isCorrect?: boolean;
  },
  bearerToken?: string,
): Promise<{
  profile: GamificationProfileDto;
  previousElo: number;
  promotedTo: { tier: number; titleEn: string; titleAr: string } | null;
  subjectProgress: SubjectProgressDto[];
}> {
  return apiRequest('/api/gamification/award', {
    method: 'POST',
    headers: buildAuthHeaders(bearerToken),
    body: JSON.stringify(input),
  });
}

export async function recordServerQuizCompletion(
  input: {
    subjectId: string;
    loCode: string;
    difficulty: 'Easy' | 'Medium' | 'Hard';
    correctCount: number;
    totalQuestions: number;
    examLabel?: string;
    alreadyAwardedPerQuestion?: boolean;
  },
  bearerToken?: string,
): Promise<{
  profile: GamificationProfileDto;
  previousElo: number;
  promotedTo: { tier: number; titleEn: string; titleAr: string } | null;
  accuracyPercent: number;
  xpEarned: number;
  eloEarned: number;
  earnedHighAccuracyBonus: boolean;
  subjectProgress: SubjectProgressDto[];
}> {
  return apiRequest('/api/gamification/quiz-complete', {
    method: 'POST',
    headers: buildAuthHeaders(bearerToken),
    body: JSON.stringify(input),
  });
}

export async function listServerBookmarks(bearerToken?: string): Promise<BookmarkedQuestionDto[]> {
  const data = await apiRequest<{ bookmarks: BookmarkedQuestionDto[] }>('/api/bookmarks', {
    method: 'GET',
    headers: buildAuthHeaders(bearerToken),
  });
  return data.bookmarks ?? [];
}

export async function saveServerBookmark(
  input: Omit<BookmarkedQuestionDto, 'createdAt'>,
  bearerToken?: string,
): Promise<{ bookmark: BookmarkedQuestionDto; bookmarks: BookmarkedQuestionDto[] }> {
  return apiRequest('/api/bookmarks', {
    method: 'POST',
    headers: buildAuthHeaders(bearerToken),
    body: JSON.stringify(input),
  });
}

export async function deleteServerBookmark(
  bookmarkId: string,
  bearerToken?: string,
): Promise<{ ok: boolean; bookmarks: BookmarkedQuestionDto[] }> {
  return apiRequest(`/api/bookmarks/${encodeURIComponent(bookmarkId)}`, {
    method: 'DELETE',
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

export async function clearMyExamAttempts(
  bearerToken?: string,
): Promise<LeaderboardResponseDto & { clearedCount: number }> {
  return apiRequest<LeaderboardResponseDto & { clearedCount: number }>('/api/leaderboard/attempts', {
    method: 'DELETE',
    headers: buildAuthHeaders(bearerToken),
  });
}

export async function requestStudyAgentPlan(
  payload: StudyAgentRequestPayload,
  bearerToken?: string,
): Promise<StudyAgentOutput> {
  const data = await apiRequest<{ plan: StudyAgentOutput }>('/api/study-agent/plan', {
    method: 'POST',
    headers: buildAuthHeaders(bearerToken),
    body: JSON.stringify(payload),
  });
  return data.plan;
}

export async function listServerTasks(): Promise<StudyTaskRecord[]> {
  const data = await apiRequest<{ tasks: StudyTaskRecord[] }>('/api/tasks', { method: 'GET' });
  return data.tasks ?? [];
}

export async function createServerTask(input: {
  title: string;
  subject: string;
  lo: string;
  due_date: string;
  duration_min: number;
  priority?: StudyTaskPriority;
  reason?: string;
}): Promise<StudyTaskRecord> {
  const data = await apiRequest<{ task: StudyTaskRecord }>('/api/tasks', {
    method: 'POST',
    body: JSON.stringify({ ...input, source: 'manual' }),
  });
  return data.task;
}

export async function updateServerTask(
  taskId: string,
  patch: {
    due_date?: string;
    status?: 'pending' | 'completed';
    title?: string;
    duration_min?: number;
    priority?: StudyTaskPriority;
  },
): Promise<StudyTaskRecord> {
  const data = await apiRequest<{ task: StudyTaskRecord }>(`/api/tasks/${encodeURIComponent(taskId)}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
  return data.task;
}

export async function deleteServerTask(taskId: string): Promise<void> {
  await apiRequest<{ ok: boolean }>(`/api/tasks/${encodeURIComponent(taskId)}`, {
    method: 'DELETE',
  });
}

export async function syncServerPlanAndTasks(
  mode: StudyAgentMode,
  plan: StudyAgentOutput,
): Promise<{ tasks: StudyTaskRecord[]; planLog: StudyPlanLogRecord }> {
  return apiRequest<{ tasks: StudyTaskRecord[]; planLog: StudyPlanLogRecord }>('/api/tasks/sync', {
    method: 'POST',
    body: JSON.stringify({ mode, plan }),
  });
}

export async function listServerStudyPlans(): Promise<StudyPlanLogRecord[]> {
  const data = await apiRequest<{ plans: StudyPlanLogRecord[] }>('/api/study-plans', { method: 'GET' });
  return data.plans ?? [];
}


