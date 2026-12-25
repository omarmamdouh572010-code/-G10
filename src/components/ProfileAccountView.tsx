import React, { useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { motion } from 'framer-motion';
import {
  AlertCircle,
  AlertTriangle,
  Bookmark,
  Camera,
  CheckCircle2,
  Flame,
  Loader2,
  Lock,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  TrendingUp,
  User as UserIcon,
  X,
} from 'lucide-react';
import { ChangePasswordCard, type ProfileAuthMode } from './ChangePasswordCard';
import { SPRING_INDICATOR } from '../utils/motion';
import {
  BLUEPRINT_CONSTRAINTS,
  type StudyNoteErrors,
} from '../utils/authValidation';
import {
  AVATAR_GRADIENTS,
  calculateProfileXpAndLevel,
  compressAvatarImageFile,
  getAvatarGradientById,
  isSafeAvatarDataUrl,
  sanitizeUsername,
  type AvatarGradientId,
  type ProfilePreferences,
} from '../utils/profileGamification';
import {
  CHESS_STEM_TIERS,
  getEloProgressSummary,
} from '../utils/chessRanking';
import { ChessPieceIcon } from './ChessPieceIcon';
import { SubjectLogoBadge } from './SubjectLogoBadge';
import type {
  BookmarkedQuestionDto,
  ExamAttemptDto,
  SubjectProgressDto,
} from '../utils/sessionApi';
import type { PlatformProgressSnapshot } from '../utils/studyAgent';
import { useAppLanguage } from '../hooks/useAppLanguage';

export interface ProfileStudyNoteItem {
  id: string;
  ownerId: string;
  subject: string;
  title: string;
  content: string;
  status: 'active' | 'completed';
}

interface ProfileAccountViewProps {
  userEmail: string;
  displayName: string;
  school: string;
  onDisplayNameChange: (value: string) => void;
  onSchoolChange: (value: string) => void;
  profileSaving: boolean;
  profileFeedback: string | null;
  onSaveProfile: (event: React.FormEvent<HTMLFormElement>, nextPrefs: ProfilePreferences) => Promise<void> | void;
  preferences: ProfilePreferences;
  onPreferencesChange: (next: ProfilePreferences) => void;
  examScoresPercent: number[];
  progressSnapshot: PlatformProgressSnapshot | null;
  resettingProgress: boolean;
  onResetProgress: () => Promise<void>;
  // Live Chess × STEM Gamification, Subject Mastery & Bookmarks
  eloRating?: number;
  totalXp?: number;
  streak?: number;
  subjectProgress?: SubjectProgressDto[];
  bookmarks?: BookmarkedQuestionDto[];
  recentAttempts?: ExamAttemptDto[];
  onRemoveBookmark?: (bookmarkId: string) => Promise<void> | void;
  onOpenAiPractice?: () => void;
  // Preserved Study Notes props (100% of old features)
  subjects: readonly string[];
  notes: ProfileStudyNoteItem[];
  notesLoading: boolean;
  profileReady: boolean;
  noteSubject: string;
  noteTitle: string;
  noteContent: string;
  noteErrors: StudyNoteErrors;
  noteSubmitting: boolean;
  noteActionError?: string | null;
  authMode: ProfileAuthMode;
  firebaseUser?: User | null;
  onNoteSubjectChange: (value: string) => void;
  onNoteTitleChange: (value: string) => void;
  onNoteContentChange: (value: string) => void;
  onAddNote: (event: React.FormEvent<HTMLFormElement>) => void;
  onCompleteNote: (noteId: string) => void;
  onDeleteNote: (noteId: string) => void;
}

export const ProfileAccountView: React.FC<ProfileAccountViewProps> = ({
  userEmail,
  displayName,
  school,
  onDisplayNameChange,
  onSchoolChange,
  profileSaving,
  profileFeedback,
  onSaveProfile,
  preferences,
  onPreferencesChange,
  examScoresPercent,
  progressSnapshot,
  resettingProgress,
  onResetProgress,
  eloRating = 0,
  totalXp,
  streak = 1,
  subjectProgress = [],
  bookmarks = [],
  recentAttempts = [],
  onRemoveBookmark,
  onOpenAiPractice,
  subjects,
  notes,
  notesLoading,
  profileReady,
  noteSubject,
  noteTitle,
  noteContent,
  noteErrors,
  noteSubmitting,
  noteActionError,
  authMode,
  firebaseUser,
  onNoteSubjectChange,
  onNoteTitleChange,
  onNoteContentChange,
  onAddNote,
  onCompleteNote,
  onDeleteNote,
}) => {
  const { t, lang } = useAppLanguage();
  const [profileTab, setProfileTab] = useState<'progress' | 'saved' | 'notes' | 'security'>('progress');
  const [usernameDraft, setUsernameDraft] = useState(preferences.username);
  const [confirmingReset, setConfirmingReset] = useState(false);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const [avatarImgFailed, setAvatarImgFailed] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Sync draft when preferences reload for a different user
  React.useEffect(() => {
    setUsernameDraft(preferences.username);
  }, [preferences.username]);

  React.useEffect(() => {
    setAvatarImgFailed(false);
  }, [preferences.avatarImageDataUrl]);

  const completedNotesCount = useMemo(
    () => notes.filter((n) => n.status === 'completed').length,
    [notes],
  );

  const xpSummary = useMemo(
    () =>
      calculateProfileXpAndLevel({
        examScoresPercent,
        completedNotesCount,
        progressSnapshot,
      }),
    [examScoresPercent, completedNotesCount, progressSnapshot],
  );

  const effectiveXp = Math.max(xpSummary.xp, totalXp ?? 0);
  const eloProgress = useMemo(() => getEloProgressSummary(eloRating), [eloRating]);
  const currentRank = eloProgress.currentTier;

  const activeGradient = getAvatarGradientById(preferences.avatarGradientId);
  const cleanHandlePreview = sanitizeUsername(usernameDraft, userEmail);
  const visibleName = displayName.trim() || t('STEM Student', 'طالب STEM');
  const hasCustomAvatar = isSafeAvatarDataUrl(preferences.avatarImageDataUrl) && !avatarImgFailed;

  const handleAvatarFileSelected = async (event: React.ChangeEvent<HTMLInputElement>): Promise<void> => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setAvatarError(null);
    setAvatarUploading(true);
    try {
      const compressedDataUrl = await compressAvatarImageFile(file, 256);
      setAvatarImgFailed(false);
      onPreferencesChange({
        ...preferences,
        username: cleanHandlePreview,
        avatarImageDataUrl: compressedDataUrl,
      });
    } catch (err) {
      setAvatarError(err instanceof Error ? err.message : t('Failed to upload profile photo.', 'تعذّر رفع الصورة الشخصية.'));
    } finally {
      setAvatarUploading(false);
    }
  };

  const handleRemoveAvatarPhoto = (): void => {
    setAvatarError(null);
    setAvatarImgFailed(false);
    onPreferencesChange({
      ...preferences,
      username: cleanHandlePreview,
      avatarImageDataUrl: null,
    });
  };

  const handleSelectGradient = (gradientId: AvatarGradientId): void => {
    onPreferencesChange({
      ...preferences,
      username: cleanHandlePreview,
      avatarGradientId: gradientId,
    });
  };

  const handleProfileFormSubmit = (event: React.FormEvent<HTMLFormElement>): void => {
    const normalizedHandle = sanitizeUsername(usernameDraft, userEmail);
    setUsernameDraft(normalizedHandle);
    const nextPrefs: ProfilePreferences = {
      ...preferences,
      username: normalizedHandle,
    };
    onPreferencesChange(nextPrefs);
    void onSaveProfile(event, nextPrefs);
  };

  const handleConfirmReset = async (): Promise<void> => {
    await onResetProgress();
    setConfirmingReset(false);
  };

  return (
    <div className="max-w-6xl w-full min-w-0 mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 lg:py-10 space-y-6 overflow-x-clip">
      {/* ── Card 1: Profile Identity & Editable Details (Matches Reference Layout) ── */}
      <section
        aria-labelledby="profile-identity-heading"
        className="w-full min-w-0 rounded-2xl bg-[var(--surface)] border border-[var(--border)] p-5 sm:p-7 lg:p-8 shadow-xs"
      >
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 lg:gap-8 items-center">
          {/* Avatar + Photo Upload + Identity + 8 Gradient Swatches */}
          <div className="min-w-0 lg:col-span-4 flex flex-col items-center text-center space-y-4">
            <input
              ref={fileInputRef}
              id="profile-avatar-upload"
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              onChange={(e) => void handleAvatarFileSelected(e)}
              className="sr-only"
              aria-label={t('Choose profile photo', 'اختيار صورة للبروفايل')}
            />

            <div className="relative group">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={avatarUploading}
                aria-label={
                  hasCustomAvatar
                    ? t('Change profile photo', 'تغيير صورة البروفايل')
                    : t('Add profile photo', 'إضافة صورة للبروفايل')
                }
                className="relative w-24 h-24 sm:w-28 sm:h-28 rounded-full flex items-center justify-center shadow-lg transition-transform duration-200 hover:scale-[1.03] cursor-pointer overflow-hidden p-[3px]"
                style={{ background: activeGradient.gradient }}
              >
                <span className="w-full h-full rounded-full overflow-hidden flex items-center justify-center">
                  {hasCustomAvatar ? (
                    <img
                      src={preferences.avatarImageDataUrl!}
                      alt={t(`Profile photo for ${visibleName}`, `صورة البروفايل لـ ${visibleName}`)}
                      referrerPolicy="no-referrer"
                      onError={() => setAvatarImgFailed(true)}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <UserIcon className="w-11 h-11 sm:w-12 sm:h-12 text-white" strokeWidth={1.75} aria-hidden="true" />
                  )}
                </span>
                <span
                  className="absolute inset-0 rounded-full bg-black/45 opacity-0 group-hover:opacity-100 transition-opacity duration-150 flex items-center justify-center text-white"
                  aria-hidden="true"
                >
                  {avatarUploading ? (
                    <Loader2 className="w-6 h-6 animate-spin" />
                  ) : (
                    <Camera className="w-6 h-6" strokeWidth={1.8} />
                  )}
                </span>
              </button>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={avatarUploading}
                aria-label={t('Upload profile photo', 'رفع صورة شخصية')}
                className="absolute -bottom-0.5 -end-0.5 w-8 h-8 rounded-full bg-[#5B5BF6] hover:bg-[#4F46E5] text-white border-2 border-[var(--surface)] shadow-md flex items-center justify-center transition-colors cursor-pointer"
              >
                {avatarUploading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Camera className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
                )}
              </button>
            </div>

            <div className="space-y-1 max-w-full">
              <h1
                id="profile-identity-heading"
                className="font-sans text-xl sm:text-2xl font-extrabold text-[var(--ink)] tracking-tight break-words"
              >
                {visibleName}
              </h1>
              <p
                className="text-xs sm:text-sm text-[var(--ink-sec)] font-medium tabular-nums flex items-center justify-center flex-wrap gap-1.5"
                dir="ltr"
              >
                <span>@{cleanHandlePreview}</span>
                <span aria-hidden="true">•</span>
                <span className="font-bold" style={{ color: currentRank.accentHex }}>
                  {currentRank.titleEn}
                </span>
                <span aria-hidden="true">•</span>
                <span className="text-[var(--ink)] font-bold">
                  {eloProgress.eloRating.toLocaleString()} Elo
                </span>
                <span aria-hidden="true">•</span>
                <span className="text-[#5B5BF6] dark:text-[#818CF8] font-semibold">
                  {effectiveXp.toLocaleString()} XP
                </span>
              </p>
            </div>

            {/* Direct Photo Upload / Remove Actions */}
            <div className="flex flex-wrap items-center justify-center gap-2 text-xs">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={avatarUploading}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--subtle)] hover:bg-[#5B5BF6]/15 text-[var(--ink)] hover:text-[#5B5BF6] dark:hover:text-[#818CF8] border border-[var(--border)] font-semibold transition-colors cursor-pointer"
              >
                <Camera className="w-3.5 h-3.5 shrink-0" strokeWidth={1.8} aria-hidden="true" />
                <span>{hasCustomAvatar ? t('Change Photo', 'تغيير الصورة') : t('Add Photo', 'إضافة صورة')}</span>
              </button>
              {hasCustomAvatar && (
                <button
                  type="button"
                  onClick={handleRemoveAvatarPhoto}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 border border-rose-500/20 font-semibold transition-colors cursor-pointer"
                >
                  <X className="w-3.5 h-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
                  <span>{t('Remove Photo', 'إزالة الصورة')}</span>
                </button>
              )}
            </div>

            {avatarError && (
              <p role="alert" className="text-xs font-semibold text-[var(--err)] max-w-xs">
                {avatarError}
              </p>
            )}

            {/* 8 Circular Avatar Color Swatches */}
            <div
              role="group"
              aria-label={t('Choose avatar accent color', 'اختيار لون الصورة الشخصية')}
              className="flex items-center justify-center flex-wrap gap-2 pt-1"
            >
              {AVATAR_GRADIENTS.map((option) => {
                const isSelected = option.id === preferences.avatarGradientId;
                return (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => handleSelectGradient(option.id)}
                    aria-label={t(`Select ${option.id} color`, `اختيار اللون ${option.labelAr}`)}
                    aria-pressed={isSelected}
                    className={`w-8 h-8 rounded-full transition-transform duration-150 cursor-pointer shrink-0 ${
                      isSelected
                        ? 'scale-105 ring-2 ring-offset-2 ring-offset-[var(--surface)]'
                        : 'hover:scale-105 opacity-90 hover:opacity-100'
                    }`}
                    style={{
                      background: option.gradient,
                      ...(isSelected ? { boxShadow: `0 0 0 2px ${option.ringColor}` } : {}),
                    }}
                  />
                );
              })}
            </div>
          </div>

          {/* Profile Form & Actions Column */}
          <form onSubmit={handleProfileFormSubmit} className="min-w-0 lg:col-span-8 space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Full Name */}
              <div className="min-w-0">
                <label
                  htmlFor="profile-name"
                  className="block text-xs sm:text-sm font-semibold text-[var(--ink-sec)] mb-1.5"
                >
                  {t('Full Name', 'الاسم الكامل')}
                </label>
                <input
                  id="profile-name"
                  type="text"
                  value={displayName}
                  onChange={(e) => onDisplayNameChange(e.target.value)}
                  maxLength={BLUEPRINT_CONSTRAINTS.displayName.maxLength}
                  placeholder={t('Enter your full name', 'أدخل اسمك الكامل')}
                  className="w-full min-w-0 px-3.5 py-2.5 text-sm font-medium bg-[var(--subtle)] text-[var(--ink)] border border-[var(--border)] focus:border-[#5B5BF6] rounded-xl transition-colors"
                />
              </div>

              {/* Username */}
              <div className="min-w-0">
                <label
                  htmlFor="profile-username"
                  className="block text-xs sm:text-sm font-semibold text-[var(--ink-sec)] mb-1.5"
                >
                  {t('Username', 'اسم المستخدم')}
                </label>
                <input
                  id="profile-username"
                  type="text"
                  dir="ltr"
                  value={usernameDraft}
                  onChange={(e) => setUsernameDraft(e.target.value)}
                  maxLength={28}
                  placeholder="stem_student"
                  className="w-full min-w-0 px-3.5 py-2.5 text-sm font-mono text-left bg-[var(--subtle)] text-[var(--ink)] border border-[var(--border)] focus:border-[#5B5BF6] rounded-xl transition-colors"
                />
              </div>

              {/* School */}
              <div className="min-w-0">
                <label
                  htmlFor="profile-school"
                  className="block text-xs sm:text-sm font-semibold text-[var(--ink-sec)] mb-1.5"
                >
                  {t('STEM School', 'المدرسة')}
                </label>
                <input
                  id="profile-school"
                  type="text"
                  value={school}
                  onChange={(e) => onSchoolChange(e.target.value)}
                  maxLength={BLUEPRINT_CONSTRAINTS.school.maxLength}
                  placeholder={t('e.g., STEM October, STEM El-Arish', 'مثال: STEM El-Arish')}
                  className="w-full min-w-0 px-3.5 py-2.5 text-sm font-medium bg-[var(--subtle)] text-[var(--ink)] border border-[var(--border)] focus:border-[#5B5BF6] rounded-xl transition-colors"
                />
              </div>

              {/* Email */}
              <div className="min-w-0">
                <label
                  htmlFor="profile-email"
                  className="block text-xs sm:text-sm font-semibold text-[var(--ink-sec)] mb-1.5"
                >
                  {t('Email Address', 'البريد الإلكتروني')}
                </label>
                <input
                  id="profile-email"
                  type="email"
                  dir="ltr"
                  value={userEmail}
                  disabled
                  className="w-full min-w-0 px-3.5 py-2.5 text-sm font-mono text-left bg-[var(--bg)] text-[var(--ink-muted)] border border-[var(--border)] rounded-xl opacity-85 cursor-not-allowed"
                />
              </div>
            </div>

            {/* Action Buttons Row */}
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="submit"
                disabled={profileSaving}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#5B5BF6] hover:bg-[#4F46E5] disabled:opacity-50 text-white text-sm font-bold shadow-sm transition-colors duration-150 cursor-pointer whitespace-nowrap"
              >
                {profileSaving && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                <span>{profileSaving ? t('Saving...', 'جاري الحفظ...') : t('Save Changes', 'حفظ التغييرات')}</span>
              </button>

              <button
                type="button"
                onClick={() => setConfirmingReset((prev) => !prev)}
                disabled={resettingProgress}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-rose-500/12 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 border border-rose-500/20 disabled:opacity-50 text-sm font-bold transition-colors duration-150 cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-4 h-4 shrink-0" strokeWidth={1.8} aria-hidden="true" />
                <span>{t('Reset Progress', 'إعادة ضبط التقدم')}</span>
              </button>
            </div>

            {/* Inline Reset Confirmation Panel (Never uses window.confirm) */}
            {confirmingReset && (
              <div
                role="alert"
                className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/25 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <AlertTriangle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" aria-hidden="true" />
                  <p className="text-xs sm:text-sm text-[var(--ink)] leading-relaxed">
                    {t(
                      'Reset your quiz scores and study plan progress back to 0 XP? Your study notes will stay safe.',
                      'هل تريد تصفير نتائج اختباراتك وتقدم خطة المذاكرة إلى 0 XP؟ ستبقى ملاحظاتك محفوظة.',
                    )}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleConfirmReset()}
                    disabled={resettingProgress}
                    className="px-3.5 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {resettingProgress ? t('Resetting...', 'جاري التصفير...') : t('Yes, Reset Now', 'نعم، صفّر الآن')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmingReset(false)}
                    disabled={resettingProgress}
                    className="px-3.5 py-2 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-[var(--ink)] text-xs font-semibold hover:bg-[var(--subtle)] transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {t('Cancel', 'إلغاء')}
                  </button>
                </div>
              </div>
            )}

            {profileFeedback && (
              <p role="status" className="text-xs sm:text-sm font-semibold text-[var(--ok)]">
                {profileFeedback}
              </p>
            )}
          </form>
        </div>
      </section>

      {/* ── Focused Profile Section Switcher ── */}
      <div
        role="tablist"
        aria-label={t('Profile sections', 'أقسام الحساب')}
        className="grid grid-cols-2 sm:inline-flex items-center gap-1 p-1 rounded-xl bg-[var(--subtle)] border border-[var(--border)] w-full sm:w-auto shadow-2xs"
      >
        {(
          [
            { id: 'progress', label: t('Rank & Mastery', 'الرتبة والإتقان'), testId: undefined },
            {
              id: 'saved',
              label: `${t('Saved & History', 'المحفوظات والسجل')}${bookmarks.length > 0 ? ` (${bookmarks.length})` : ''}`,
              testId: undefined,
            },
            {
              id: 'notes',
              label: `${t('Study Notes', 'ملاحظاتي')}${notes.length > 0 ? ` (${notes.length})` : ''}`,
              testId: undefined,
            },
            { id: 'security', label: t('Security', 'الأمان'), testId: 'profile-tab-security' },
          ] as const
        ).map(({ id, label, testId }) => {
          const isActive = profileTab === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              data-testid={testId}
              aria-selected={isActive}
              onClick={() => setProfileTab(id)}
              className={`relative px-3 sm:px-4 py-2 rounded-lg text-xs sm:text-sm font-bold transition-colors cursor-pointer whitespace-nowrap truncate ${
                isActive ? 'text-[var(--ink)]' : 'text-[var(--ink-sec)] hover:text-[var(--ink)]'
              }`}
            >
              {isActive && (
                <motion.span
                  layoutId="profile-tab-indicator"
                  transition={SPRING_INDICATOR}
                  aria-hidden="true"
                  className="absolute inset-0 rounded-lg bg-[var(--surface)] shadow-xs"
                />
              )}
              <span className="relative z-10">{label}</span>
            </button>
          );
        })}
      </div>

      {/* ── Tab 1: Chess × STEM Ladder & Subject Mastery ── */}
      {profileTab === 'progress' && (
        <>
          <section
            aria-labelledby="chess-rank-ladder-heading"
            data-testid="chess-rank-section"
            className="w-full min-w-0 rounded-2xl bg-[var(--surface)] border border-[var(--border)] p-5 sm:p-7 space-y-6 shadow-xs"
          >
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-[var(--border)] pb-5">
              <div className="flex items-center gap-3.5 min-w-0">
                <div
                  className="w-14 h-14 rounded-2xl flex items-center justify-center shrink-0 border border-[var(--border)] shadow-xs"
                  style={{
                    background:
                      currentRank.tier === 7
                        ? 'linear-gradient(135deg, #4F46E5 0%, #F59E0B 100%)'
                        : `${currentRank.accentHex}18`,
                    color: currentRank.tier === 7 ? '#FFFFFF' : currentRank.accentHex,
                  }}
                >
                  <ChessPieceIcon piece={currentRank.piece} className="w-8 h-8" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[var(--accent)]">
                    {t('Your Current Rank', 'رتبتك الحالية')}
                  </p>
                  <h2
                    id="chess-rank-ladder-heading"
                    className="font-display text-lg sm:text-2xl font-extrabold text-[var(--ink)] flex flex-wrap items-baseline gap-2"
                  >
                    <span dir="ltr">{currentRank.titleEn}</span>
                    {lang === 'ar' && (
                      <span className="text-sm font-semibold text-[var(--ink-sec)]">
                        ({currentRank.subtitleAr})
                      </span>
                    )}
                  </h2>
                </div>
              </div>

          {/* 3 Compact Live Metric Readouts */}
          <div className="flex flex-wrap items-center gap-4 sm:gap-6 font-mono tabular-nums" dir="ltr">
            <div>
              <p className="text-[11px] font-sans font-semibold text-[var(--ink-muted)]">Elo Rating</p>
              <p className="text-xl font-extrabold text-[var(--ink)]">{eloProgress.eloRating.toLocaleString()}</p>
            </div>
            <div className="border-s border-[var(--border)] ps-4">
              <p className="text-[11px] font-sans font-semibold text-[var(--ink-muted)]">Total XP</p>
              <p className="text-xl font-extrabold text-[var(--accent)]">{effectiveXp.toLocaleString()}</p>
            </div>
            <div className="border-s border-[var(--border)] ps-4">
              <p className="text-[11px] font-sans font-semibold text-[var(--ink-muted)]">Streak</p>
              <p className="text-xl font-extrabold text-orange-600 dark:text-orange-400 inline-flex items-center gap-1">
                <Flame className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{Math.max(1, streak)}d</span>
              </p>
            </div>
          </div>
        </div>

        {/* Promotion Progress Bar */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm font-semibold">
            <span className="text-[var(--ink)]">
              {eloProgress.isMaxTier
                ? t('Maximum Tier Achieved — STEMate Grandmaster!', 'أعلى رتبة محققة — جراند ماستر ستيم!')
                : t(
                    `Next Promotion: ${eloProgress.nextTier!.titleEn} (${eloProgress.nextTier!.minElo.toLocaleString()} Elo)`,
                    `الترقية القادمة: ${eloProgress.nextTier!.titleEn} — ${eloProgress.nextTier!.subtitleAr} (${eloProgress.nextTier!.minElo.toLocaleString()} Elo)`,
                  )}
            </span>
            <span className="font-mono font-bold text-[var(--accent)] tabular-nums">
              {eloProgress.isMaxTier
                ? '100%'
                : t(
                    `${eloProgress.pointsToNextPromotion.toLocaleString()} Elo to go`,
                    `متبقي ${eloProgress.pointsToNextPromotion.toLocaleString()} Elo`,
                  )}
            </span>
          </div>
          <div
            className="h-3 w-full rounded-full bg-[var(--subtle)] border border-[var(--border)] overflow-hidden"
            role="progressbar"
            aria-valuenow={eloProgress.progressPercent}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={t('Progress toward next Chess x STEM rank', 'التقدم نحو الرتبة القادمة')}
          >
            <div
              className="h-full rounded-full transition-all duration-500"
              style={{
                width: `${Math.max(4, eloProgress.progressPercent)}%`,
                background:
                  currentRank.tier === 7
                    ? 'linear-gradient(90deg, #4F46E5 0%, #F59E0B 100%)'
                    : currentRank.accentHex,
              }}
            />
          </div>
        </div>

        {/* All 7 Chess × STEM Tiers Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {CHESS_STEM_TIERS.map((tier) => {
            const isCurrent = tier.tier === currentRank.tier;
            const isUnlocked = eloProgress.eloRating >= tier.minElo;
            const isGrandmaster = tier.tier === 7;
            const eloRangeLabel =
              tier.maxElo === null
                ? `${tier.minElo.toLocaleString()}+ Elo`
                : `${tier.minElo.toLocaleString()} – ${tier.maxElo.toLocaleString()} Elo`;

            return (
              <div
                key={tier.tier}
                className={`rounded-2xl p-4 border transition-all space-y-2.5 ${
                  isCurrent
                    ? 'border-[var(--accent)] bg-[var(--accent)]/8 shadow-xs ring-1 ring-[var(--accent)]/30'
                    : isUnlocked
                      ? 'border-[var(--border)] bg-[var(--subtle)]/70'
                      : 'border-dashed border-[var(--border)] bg-[var(--bg)]/60 opacity-75'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="w-9 h-9 rounded-xl flex items-center justify-center border border-[var(--border)]"
                    style={{
                      background: isGrandmaster && isUnlocked
                        ? 'linear-gradient(135deg, #4F46E5 0%, #F59E0B 100%)'
                        : isUnlocked
                          ? `${tier.accentHex}18`
                          : 'var(--subtle)',
                      color: isGrandmaster && isUnlocked ? '#FFFFFF' : isUnlocked ? tier.accentHex : 'var(--ink-muted)',
                    }}
                  >
                    <ChessPieceIcon piece={tier.piece} className="w-5 h-5" />
                  </span>
                  <span className="text-[11px] font-mono font-bold tabular-nums text-[var(--ink-muted)]" dir="ltr">
                    {isCurrent ? (
                      <span className="text-[var(--accent)] font-extrabold">{t('Active', 'الحالي')}</span>
                    ) : isUnlocked ? (
                      <span className="text-emerald-600 dark:text-emerald-400">{t('Unlocked', 'مفتوح')}</span>
                    ) : (
                      <span className="inline-flex items-center gap-1">
                        <Lock className="w-3 h-3" aria-hidden="true" />
                        T{tier.tier}
                      </span>
                    )}
                  </span>
                </div>
                <div className="space-y-0.5">
                  <p className="text-sm font-extrabold text-[var(--ink)] leading-snug" dir="ltr">
                    {tier.titleEn}
                  </p>
                  <p className="text-xs font-medium text-[var(--ink-sec)]">
                    {lang === 'ar' ? tier.subtitleAr : `Tier ${tier.tier} of 7`}
                  </p>
                </div>
                <p className="text-[11px] font-mono font-semibold text-[var(--ink-muted)] tabular-nums" dir="ltr">
                  {eloRangeLabel}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      <section
        aria-labelledby="subject-mastery-heading"
        className="w-full min-w-0 rounded-2xl bg-[var(--surface)] border border-[var(--border)] p-5 sm:p-7 space-y-4 shadow-xs"
      >
        <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] pb-3">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-5 h-5 text-[var(--accent)] shrink-0" strokeWidth={2} aria-hidden="true" />
            <h2 id="subject-mastery-heading" className="font-display text-base sm:text-lg font-extrabold text-[var(--ink)]">
              {t('Subject Mastery', 'إتقان المواد')}
            </h2>
          </div>
          <span className="text-xs font-mono font-semibold text-[var(--ink-muted)] tabular-nums">
            {subjectProgress.length} {t('tracked', 'مواد')}
          </span>
        </div>

        {subjectProgress.length === 0 ? (
          <div className="py-5 space-y-3">
            <p className="text-sm text-[var(--ink-sec)] leading-relaxed">
              {t(
                'Practice questions or take a quiz to see your mastery progress by subject.',
                'تدرّب على الأسئلة أو خض اختباراً لمتابعة مستوى إتقانك في كل مادة.',
              )}
            </p>
            {onOpenAiPractice && (
              <button
                type="button"
                onClick={onOpenAiPractice}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t('Start Practicing', 'ابدأ التدريب')}</span>
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            {subjectProgress.map((sp) => (
              <div key={sp.subjectId} className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-xs sm:text-sm">
                  <div className="flex items-center gap-2 min-w-0">
                    <SubjectLogoBadge subjectKey={sp.subjectId} size="sm" />
                    <span className="font-bold text-[var(--ink)] capitalize truncate">
                      {sp.subjectId.replace(/_/g, ' ')}
                    </span>
                    {sp.completedLOs.length > 0 && (
                      <span className="text-[11px] font-mono text-[var(--accent)] font-semibold" dir="ltr">
                        ({sp.completedLOs.slice(0, 3).join(', ')})
                      </span>
                    )}
                  </div>
                  <span className="font-mono text-xs font-extrabold text-[var(--ink)] tabular-nums shrink-0" dir="ltr">
                    {sp.masteryPercent}% · {sp.correctSolved}/{sp.totalSolved}
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-[var(--subtle)] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[var(--accent)] transition-all duration-300"
                    style={{ width: `${Math.max(4, Math.min(100, sp.masteryPercent))}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
        </>
      )}

      {/* ── Tab 2: Saved Questions & Recent Quiz History ── */}
      {profileTab === 'saved' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <section
            aria-labelledby="profile-bookmarks-heading"
            className="lg:col-span-7 rounded-2xl bg-[var(--surface)] border border-[var(--border)] p-5 sm:p-6 space-y-4 shadow-xs"
          >
            <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] pb-3">
              <div className="flex items-center gap-2">
                <Bookmark className="w-5 h-5 text-amber-500 shrink-0" strokeWidth={2} aria-hidden="true" />
                <h2 id="profile-bookmarks-heading" className="font-display text-base sm:text-lg font-extrabold text-[var(--ink)]">
                  {t('Saved Questions', 'الأسئلة المحفوظة')}
                </h2>
              </div>
              <span className="text-xs font-mono font-bold text-[var(--ink-muted)] tabular-nums">
                {bookmarks.length}
              </span>
            </div>

            {bookmarks.length === 0 ? (
              <div className="py-4 space-y-3">
                <p className="text-sm text-[var(--ink-sec)] leading-relaxed">
                  {t(
                    'Save tricky practice questions so you can review them anytime before exams.',
                    'احفظ الأسئلة الصعبة أثناء التدريب لتراجعها بسهولة قبل الامتحانات.',
                  )}
                </p>
                {onOpenAiPractice && (
                  <button
                    type="button"
                    onClick={onOpenAiPractice}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{t('Start Practicing', 'ابدأ التدريب')}</span>
                  </button>
                )}
              </div>
            ) : (
              <ul className="divide-y divide-[var(--border)] max-h-[380px] overflow-y-auto pe-1">
                {bookmarks.slice(0, 12).map((bm) => (
                  <li key={bm.id} className="py-3 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-mono font-bold text-[var(--accent)]" dir="ltr">
                        {bm.subject} · {bm.lo_code} · {bm.difficulty}
                      </span>
                      {onRemoveBookmark && (
                        <button
                          type="button"
                          onClick={() => void onRemoveBookmark(bm.id)}
                          aria-label={t('Remove saved question', 'إزالة السؤال المحفوظ')}
                          className="p-1 text-[var(--ink-muted)] hover:text-rose-600 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                    <p className="text-xs font-semibold text-[var(--ink)] line-clamp-2 text-left" dir="ltr">
                      {bm.question}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section
            aria-labelledby="recent-quiz-history-heading"
            className="lg:col-span-5 rounded-2xl bg-[var(--surface)] border border-[var(--border)] p-5 sm:p-6 space-y-4 shadow-xs"
          >
            <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] pb-3">
              <h2 id="recent-quiz-history-heading" className="font-display text-base sm:text-lg font-extrabold text-[var(--ink)]">
                {t('Recent Quizzes', 'أحدث الاختبارات')}
              </h2>
              <span className="text-xs font-mono font-bold text-[var(--ink-muted)] tabular-nums">
                {recentAttempts.length}
              </span>
            </div>

            {recentAttempts.length === 0 ? (
              <p className="text-sm text-[var(--ink-sec)] leading-relaxed py-2">
                {t(
                  'Your completed quiz scores will show up here.',
                  'ستظهر درجات اختباراتك المكتملة هنا.',
                )}
              </p>
            ) : (
              <ul className="divide-y divide-[var(--border)]">
                {recentAttempts.slice(0, 8).map((att) => (
                  <li key={att.id} className="py-2.5 flex items-center justify-between gap-2 text-xs sm:text-sm">
                    <span className="font-semibold text-[var(--ink)] truncate">
                      {att.subject} — {att.examLabel || t('Quiz', 'اختبار')}
                    </span>
                    <span className="font-mono font-extrabold text-emerald-600 dark:text-emerald-400 tabular-nums shrink-0">
                      {att.scorePercent.toFixed(0)}%
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}

      {/* ── Tab 3: Private Study Notes Section ── */}
      {profileTab === 'notes' && (
      <section
        aria-labelledby="study-notes-heading"
        className="w-full min-w-0 rounded-2xl bg-[var(--surface)] border border-[var(--border)] p-5 sm:p-7 space-y-6 shadow-xs"
      >
        <div className="flex flex-wrap items-end justify-between gap-2 border-b border-[var(--border)] pb-4">
          <div className="space-y-1 min-w-0">
            <h2 id="study-notes-heading" className="text-xl sm:text-2xl font-bold text-[var(--ink)]">
              {t('Study Notes', 'ملاحظات المذاكرة')}
            </h2>
            <p className="text-xs sm:text-sm text-[var(--ink-sec)]">
              {t(
                'Save key concepts and tricky questions to revisit later (+25 XP for each completed note).',
                'سجّل النقاط المهمة والأسئلة التي تحتاج إلى مراجعة لاحقاً (تُمنح 25 XP عند إتمام كل ملاحظة).',
              )}
            </p>
          </div>
          <span className="text-xs font-mono text-[var(--ink-sec)] tabular-nums">
            {notes.length} {t(notes.length === 1 ? 'note' : 'notes', notes.length === 1 ? 'ملاحظة' : 'ملاحظات')}
          </span>
        </div>

        {noteActionError && (
          <div
            role="alert"
            className="p-3.5 rounded-xl border border-[var(--err)]/35 bg-[var(--err)]/8 text-xs sm:text-sm font-semibold text-[var(--err)] flex items-start gap-2.5"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={2} aria-hidden="true" />
            <span>{noteActionError}</span>
          </div>
        )}

        <form onSubmit={onAddNote} noValidate className="space-y-4 border-b border-[var(--border)] pb-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div className="min-w-0">
              <label htmlFor="note-subject" className="block text-xs font-semibold text-[var(--ink-sec)] mb-1.5">
                {t('Subject', 'المادة')}
              </label>
              <select
                id="note-subject"
                value={noteSubject}
                onChange={(e) => onNoteSubjectChange(e.target.value)}
                className="w-full min-w-0 px-3.5 py-2.5 text-sm bg-[var(--subtle)] text-[var(--ink)] border border-[var(--border)] focus:border-[#5B5BF6] rounded-xl"
              >
                {subjects.map((subj) => (
                  <option key={subj} value={subj}>
                    {subj}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2 min-w-0">
              <label htmlFor="note-title" className="block text-xs font-semibold text-[var(--ink-sec)] mb-1.5">
                {t('Note Title', 'عنوان الملاحظة')}
              </label>
              <input
                id="note-title"
                type="text"
                value={noteTitle}
                onChange={(e) => onNoteTitleChange(e.target.value)}
                placeholder={t('e.g., Conservation of Energy formulas (PH.1.04)', 'مثال: مراجعة قوانين حفظ الطاقة')}
                className="w-full min-w-0 px-3.5 py-2.5 text-sm bg-[var(--subtle)] text-[var(--ink)] border border-[var(--border)] focus:border-[#5B5BF6] rounded-xl"
              />
              {noteErrors.title && (
                <p role="alert" className="mt-1 text-xs font-semibold text-[var(--err)]">
                  {noteErrors.title}
                </p>
              )}
            </div>
          </div>

          <div className="min-w-0">
            <label htmlFor="note-content" className="block text-xs font-semibold text-[var(--ink-sec)] mb-1.5">
              {t('Details & Key Takeaways', 'تفاصيل الملاحظة أو النقاط الصعبة')}
            </label>
            <textarea
              id="note-content"
              rows={3}
              value={noteContent}
              onChange={(e) => onNoteContentChange(e.target.value)}
              placeholder={t(
                'Write a short summary, equations, or question numbers to review later...',
                'اكتب ملخصاً قصيراً أو أرقام الأسئلة التي تريد مراجعتها لاحقاً...',
              )}
              className="w-full min-w-0 px-3.5 py-2.5 text-sm bg-[var(--subtle)] text-[var(--ink)] border border-[var(--border)] focus:border-[#5B5BF6] rounded-xl"
            />
            {noteErrors.content && (
              <p role="alert" className="mt-1 text-xs font-semibold text-[var(--err)]">
                {noteErrors.content}
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={noteSubmitting || !profileReady}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-bold text-white bg-[#5B5BF6] hover:bg-[#4F46E5] disabled:opacity-45 rounded-xl transition-colors duration-150 cursor-pointer"
          >
            <Plus className="w-4 h-4" strokeWidth={1.8} aria-hidden="true" />
            <span>{noteSubmitting ? t('Adding...', 'جاري الإضافة...') : t('Add Note', 'إضافة ملاحظة')}</span>
          </button>
        </form>

        {notesLoading ? (
          <p className="text-sm text-[var(--ink-sec)]">{t('Loading your notes...', 'جاري تحميل ملاحظاتك...')}</p>
        ) : notes.length === 0 ? (
          <p className="text-sm text-[var(--ink-sec)]">
            {t('No study notes saved yet. Add your first note above.', 'لا توجد ملاحظات محفوظة بعد. أضف أول ملاحظة للمراجعة الآن.')}
          </p>
        ) : (
          <ul className="divide-y divide-[var(--border)]">
            {notes.map((note) => (
              <li key={note.id} className="py-4 flex items-start justify-between gap-3 sm:gap-4">
                <div className="space-y-1 min-w-0 flex-1 break-words">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--ink-sec)]">
                    <span className="font-semibold text-[#5B5BF6] dark:text-[#818CF8]">{note.subject}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {note.status === 'completed'
                        ? t('Completed (+25 XP)', 'مكتملة (+25 XP)')
                        : t('In Review', 'قيد المراجعة')}
                    </span>
                  </div>
                  <h3
                    className={`text-base font-bold break-words ${
                      note.status === 'completed' ? 'line-through text-[var(--ink-muted)]' : 'text-[var(--ink)]'
                    }`}
                  >
                    {note.title}
                  </h3>
                  <p className="text-sm text-[var(--ink-sec)] whitespace-pre-wrap break-words leading-relaxed">
                    {note.content}
                  </p>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {note.status === 'active' && (
                    <button
                      type="button"
                      onClick={() => onCompleteNote(note.id)}
                      aria-label={t(`Mark "${note.title}" as completed`, `تحديد الملاحظة "${note.title}" كمكتملة`)}
                      className="p-2 text-[var(--ok)] hover:bg-[var(--subtle)] rounded-lg transition-colors duration-150 cursor-pointer"
                    >
                      <CheckCircle2 className="w-4 h-4" strokeWidth={1.8} aria-hidden="true" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onDeleteNote(note.id)}
                    aria-label={t(`Delete note "${note.title}"`, `حذف الملاحظة "${note.title}"`)}
                    className="p-2 text-[var(--ink-sec)] hover:text-[var(--err)] hover:bg-[var(--subtle)] rounded-lg transition-colors duration-150 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" strokeWidth={1.8} aria-hidden="true" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
      )}

      {/* ── Tab 4: Security & Change Password ── */}
      {profileTab === 'security' && (
        <ChangePasswordCard
          authMode={authMode}
          firebaseUser={firebaseUser ?? null}
          userEmail={userEmail}
        />
      )}
    </div>
  );
};
