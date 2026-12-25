import React, { useEffect, useState } from 'react';
import { signOut, updateProfile, type User } from 'firebase/auth';
import { AnimatePresence, motion } from 'framer-motion';
import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  CalendarDays,
  Home,
  Loader2,
  LogOut,
  MessageSquareText,
  Sparkles,
  Trophy,
} from 'lucide-react';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import { BUTTON_TAP, PAGE_TRANSITION, SPRING_INDICATOR } from '../utils/motion';
import {
  BLUEPRINT_CONSTRAINTS,
  hasValidationErrors,
  validateStudyNoteInput,
  type StudyNoteErrors,
} from '../utils/authValidation';
import {
  awardServerGamification,
  clearMyExamAttempts,
  completeServerNote,
  createServerNote,
  deleteServerBookmark,
  deleteServerNote,
  fetchGamificationProfile,
  fetchLeaderboard,
  listServerNotes,
  logoutServerSession,
  recordServerQuizCompletion,
  saveServerBookmark,
  submitExamAttempt,
  updateServerProfile,
  type BookmarkedQuestionDto,
  type ExamAttemptDto,
  type ServerAuthUser,
  type SubjectProgressDto,
} from '../utils/sessionApi';
import {
  awardGamificationAtomic,
  fetchSubjectProgressList,
  listQuestionBookmarks,
  recordQuizCompletionAtomic,
  removeQuestionBookmark,
  resetUserGamificationAtomic,
  saveQuestionBookmark,
  syncUserAndLeaderboardProfile,
} from '../services/db';
import {
  detectRankPromotion,
  getChessRankForElo,
  type ChessRankTier,
} from '../utils/chessRanking';
import type { GeneratedMcqQuestion, QuestionDifficulty } from '../utils/questionGenerator';
import {
  getAvatarGradientById,
  isSafeAvatarDataUrl,
  loadProfilePreferences,
  saveProfilePreferences,
  type ProfilePreferences,
} from '../utils/profileGamification';
import { ChessPieceIcon } from './ChessPieceIcon';
import { LanguageToggleButton } from './LanguageToggleButton';
import { LeaderboardView } from './LeaderboardView';
import { ProfileAccountView } from './ProfileAccountView';
import { PromotionModal } from './PromotionModal';
import { PWAInstallButton } from './PWAInstallButton';
import { QuestionGeneratorView } from './QuestionGeneratorView';
import { StemTutorView } from './StemTutorView';
import { StudyAgentView, type PlatformNavigateTarget } from './StudyAgentView';
import { ThemeToggleButton } from './ThemeToggleButton';
import { useAppLanguage } from '../hooks/useAppLanguage';
import { LANGUAGE_MESSAGE_TYPE } from '../utils/language';
import { THEME_MESSAGE_TYPE, type AppTheme } from '../utils/theme';
import type { PlatformProgressSnapshot } from '../utils/studyAgent';
import {
  loadUserStreaksFromFirestore,
  saveUserStreaksToFirestore,
  type UserStreaksPayload,
} from '../utils/streaksFirestore';

export type ActiveSession =
  | { kind: 'firebase'; firebaseUser: User }
  | { kind: 'server'; user: ServerAuthUser };

interface ProtectedPlatformProps {
  session: ActiveSession;
  theme: AppTheme;
  onToggleTheme: () => void;
  onServerUserUpdated: (user: ServerAuthUser) => void;
  onServerLoggedOut: () => void;
}

type ProtectedTab = 'platform' | 'generator' | 'tutor' | 'agent' | 'leaderboard' | 'account';

interface StudyNoteRecord {
  id: string;
  ownerId: string;
  subject: string;
  title: string;
  content: string;
  status: 'active' | 'completed';
}

const STEM_SUBJECTS = [
  'Mathematics',
  'Physics',
  'Chemistry',
  'Biology',
  'Geology',
  'Mechanics',
  'Computer Science',
  'Capstone & EDP',
  'English C1',
  'Arabic',
  'Social Studies',
] as const;

/**
 * مساحة العمل المحمية بتصميم تحريري مسطّح (ورق دافئ + حبر داكن + لون تأكيد واحد)
 * Protected Authenticated Workspace — mounts STEM G10 platform, live Leaderboard, and private notes
 */
export const ProtectedPlatform: React.FC<ProtectedPlatformProps> = ({
  session,
  theme,
  onToggleTheme,
  onServerUserUpdated,
  onServerLoggedOut,
}) => {
  const { lang, t } = useAppLanguage();
  const [activeTab, setActiveTab] = useState<ProtectedTab>('platform');
  const [generatorPreset, setGeneratorPreset] = useState<{ subjectId?: string; loCode?: string }>({});
  const [loggingOut, setLoggingOut] = useState(false);
  const iframeRef = React.useRef<HTMLIFrameElement | null>(null);

  const latestStreaksRef = React.useRef<UserStreaksPayload | null>(null);

  const syncIframeTheme = React.useCallback(() => {
    try {
      iframeRef.current?.contentWindow?.postMessage(
        { type: THEME_MESSAGE_TYPE, theme },
        window.location.origin,
      );
      iframeRef.current?.contentWindow?.postMessage(
        { type: LANGUAGE_MESSAGE_TYPE, lang },
        window.location.origin,
      );
      iframeRef.current?.contentWindow?.postMessage(
        { type: 'STEM_REQUEST_PROGRESS' },
        window.location.origin,
      );
      if (latestStreaksRef.current) {
        iframeRef.current?.contentWindow?.postMessage(
          { type: 'STEM_STREAK_HYDRATE', state: latestStreaksRef.current },
          window.location.origin,
        );
      }
    } catch {
      // Ignore if iframe is not yet ready
    }
  }, [theme, lang]);

  useEffect(() => {
    syncIframeTheme();
  }, [syncIframeTheme]);

  const [progressSnapshot, setProgressSnapshot] = useState<PlatformProgressSnapshot | null>(null);

  const handleNavigatePlatform = React.useCallback((target: PlatformNavigateTarget) => {
    setActiveTab('platform');
    window.setTimeout(() => {
      try {
        iframeRef.current?.contentWindow?.postMessage(
          { type: 'STEM_NAVIGATE', ...target },
          window.location.origin,
        );
      } catch {
        // Ignore if iframe is not yet mounted
      }
    }, 60);
  }, []);

  const isFirebase = session.kind === 'firebase';
  const firebaseUser = isFirebase ? session.firebaseUser : null;
  const serverUser = !isFirebase ? session.user : null;

  const userKey = firebaseUser ? firebaseUser.uid : serverUser!.id;
  const userEmail = firebaseUser ? (firebaseUser.email ?? '') : serverUser!.email;
  const initialName = firebaseUser ? (firebaseUser.displayName ?? '') : serverUser!.displayName;
  const initialSchool = serverUser ? serverUser.school : '';

  // Profile state
  const [profileDisplayName, setProfileDisplayName] = useState(initialName);
  const [profileSchool, setProfileSchool] = useState(initialSchool);
  const [profilePreferences, setProfilePreferences] = useState<ProfilePreferences>(() =>
    loadProfilePreferences(userKey, userEmail),
  );
  const [profileReady, setProfileReady] = useState(!isFirebase);
  const [profileSaving, setProfileSaving] = useState(false);
  const [resettingProgress, setResettingProgress] = useState(false);
  const [profileFeedback, setProfileFeedback] = useState<string | null>(null);
  const [myExamScores, setMyExamScores] = useState<number[]>([]);

  // Unified Chess × STEM Gamification, Subject Mastery & Bookmarks state
  const [gamificationXp, setGamificationXp] = useState<number>(0);
  const [gamificationElo, setGamificationElo] = useState<number>(0);
  const [gamificationStreak, setGamificationStreak] = useState<number>(1);
  const [subjectProgress, setSubjectProgress] = useState<SubjectProgressDto[]>([]);
  const [bookmarks, setBookmarks] = useState<BookmarkedQuestionDto[]>([]);
  const [recentAttempts, setRecentAttempts] = useState<ExamAttemptDto[]>([]);
  const [promotionEvent, setPromotionEvent] = useState<{
    tier: ChessRankTier;
    previousElo: number;
    currentElo: number;
  } | null>(null);

  // Private study notes state
  const [notes, setNotes] = useState<StudyNoteRecord[]>([]);
  const [notesLoading, setNotesLoading] = useState(false);
  const [noteSubject, setNoteSubject] = useState<string>(STEM_SUBJECTS[0]);
  const [noteTitle, setNoteTitle] = useState('');
  const [noteContent, setNoteContent] = useState('');
  const [noteErrors, setNoteErrors] = useState<StudyNoteErrors>({});
  const [noteSubmitting, setNoteSubmitting] = useState(false);
  const [noteActionError, setNoteActionError] = useState<string | null>(null);
  const [runtimeError, setRuntimeError] = useState<Error | null>(null);
  const [leaderboardRefresh, setLeaderboardRefresh] = useState(0);
  const [autoSyncBanner, setAutoSyncBanner] = useState<string | null>(null);

  useEffect(() => {
    setProfilePreferences(loadProfilePreferences(userKey, userEmail));
  }, [userKey, userEmail]);

  const handlePreferencesChange = React.useCallback(
    (next: ProfilePreferences) => {
      setProfilePreferences(next);
      saveProfilePreferences(userKey, next);
    },
    [userKey],
  );

  if (runtimeError) {
    throw runtimeError;
  }

  const getLeaderboardBearerToken = React.useCallback(async (): Promise<string | undefined> => {
    if (!firebaseUser) return undefined;
    return firebaseUser.getIdToken();
  }, [firebaseUser]);

  const handledNoncesRef = React.useRef<Set<string>>(new Set());

  // Automatically capture finished exam scores sent from the same-origin STEM G10 iframe
  useEffect(() => {
    const onMessage = async (event: MessageEvent): Promise<void> => {
      if (event.origin !== window.location.origin) return;
      const data = event.data as
        | {
            type?: string;
            subject?: string;
            subjectId?: string;
            loCode?: string;
            scorePercent?: number;
            examLabel?: string;
            attemptNonce?: string;
            snapshot?: PlatformProgressSnapshot;
            state?: unknown;
          }
        | null;
      if (!data) return;
      if (data.type === 'STEM_OPEN_AI_GENERATOR') {
        setGeneratorPreset({
          subjectId: typeof data.subjectId === 'string' ? data.subjectId : undefined,
          loCode: typeof data.loCode === 'string' ? data.loCode : undefined,
        });
        setActiveTab('generator');
        return;
      }
      if (data.type === 'STEM_PROGRESS_SNAPSHOT' && data.snapshot) {
        setProgressSnapshot(data.snapshot);
        return;
      }
      if (data.type === 'STEM_STREAK_SYNC' && data.state) {
        if (firebaseUser && firebaseUser.emailVerified && profileReady) {
          saveUserStreaksToFirestore(firebaseUser.uid, data.state).catch((err) => {
            console.warn('[Streaks] Firestore sync deferred:', err instanceof Error ? err.message : err);
          });
        }
        return;
      }
      if (data.type !== 'STEM_EXAM_COMPLETED') return;
      if (typeof data.subject !== 'string' || typeof data.scorePercent !== 'number') return;

      if (typeof data.attemptNonce === 'string' && data.attemptNonce.length > 0) {
        if (handledNoncesRef.current.has(data.attemptNonce)) return;
        handledNoncesRef.current.add(data.attemptNonce);
      }

      try {
        const prevElo = gamificationElo;
        const token = await getLeaderboardBearerToken();
        await submitExamAttempt(
          {
            subject: data.subject,
            scorePercent: data.scorePercent,
            examLabel: typeof data.examLabel === 'string' ? data.examLabel : 'STEMate Practice Exam',
            displayName: profileDisplayName.trim() || initialName || userEmail || 'STEM Student',
            school: profileSchool.trim(),
          },
          token,
        );
        const refreshed = await fetchGamificationProfile(token).catch(() => null);
        if (refreshed) {
          setGamificationXp(refreshed.profile.xp);
          setGamificationElo(refreshed.profile.eloRating);
          setGamificationStreak(refreshed.profile.streak);
          setSubjectProgress(refreshed.subjectProgress);
          setRecentAttempts(refreshed.recentAttempts);
          const promo = detectRankPromotion(prevElo, refreshed.profile.eloRating);
          if (promo.promoted) {
            setPromotionEvent({
              tier: promo.toTier,
              previousElo: prevElo,
              currentElo: refreshed.profile.eloRating,
            });
          }
          if (firebaseUser && firebaseUser.emailVerified && profileReady) {
            void syncUserAndLeaderboardProfile(firebaseUser.uid, {
              displayName: refreshed.profile.displayName,
              email: firebaseUser.email ?? userEmail,
              photoURL: firebaseUser.photoURL ?? '',
              school: refreshed.profile.school,
              language: lang,
              streak: refreshed.profile.streak,
            }).catch(() => {
              // Offline cache or transient Firestore sync deferred
            });
          }
        }
        setLeaderboardRefresh((c) => c + 1);
        setAutoSyncBanner(
          t(
            `Recorded your ${data.subject} score (${data.scorePercent}%) and updated the Leaderboard.`,
            `تم تسجيل نتيجتك في ${data.subject} (${data.scorePercent}%) وتحديث لوحة المتصدرين.`,
          ),
        );
        window.setTimeout(() => setAutoSyncBanner(null), 7000);
      } catch {
        if (typeof data.attemptNonce === 'string') {
          handledNoncesRef.current.delete(data.attemptNonce);
        }
      }
    };

    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [
    firebaseUser,
    profileReady,
    getLeaderboardBearerToken,
    profileDisplayName,
    initialName,
    userEmail,
    profileSchool,
    gamificationElo,
    lang,
    t,
  ]);

  // Sync & migrate Firebase Google user profile + public leaderboard mirror atomically before enabling subcollections
  useEffect(() => {
    if (!firebaseUser) {
      setProfileDisplayName(serverUser?.displayName ?? '');
      setProfileSchool(serverUser?.school ?? '');
      setProfileReady(true);
      return;
    }

    let cancelled = false;
    const uid = firebaseUser.uid;

    async function syncFirebaseProfile(): Promise<void> {
      if (!firebaseUser!.emailVerified || !firebaseUser!.email) {
        if (!cancelled) setProfileReady(false);
        return;
      }

      const safeName = (
        firebaseUser!.displayName?.trim() ||
        firebaseUser!.email.split('@')[0] ||
        'STEM Student'
      ).slice(0, BLUEPRINT_CONSTRAINTS.displayName.maxLength);
      const normalizedName = safeName.length >= 2 ? safeName : 'STEM Student';

      try {
        const hasGoogleProvider = firebaseUser!.providerData.some((p) => p.providerId === 'google.com');
        const synced = await syncUserAndLeaderboardProfile(uid, {
          displayName: normalizedName,
          email: firebaseUser!.email,
          photoURL: firebaseUser!.photoURL ?? '',
          language: lang,
          provider: hasGoogleProvider ? 'google.com' : 'password',
          streak: 1,
        });
        if (cancelled) return;

        if (synced) {
          setProfileDisplayName(synced.displayName);
          setProfileSchool(synced.school);
          setGamificationXp((prev) => Math.max(prev, synced.xp));
          setGamificationElo((prev) => Math.max(prev, synced.eloRating));
          setGamificationStreak((prev) => Math.max(prev, synced.streak));
        } else {
          setProfileDisplayName(normalizedName);
        }
        setProfileReady(true);
      } catch (error) {
        if (!cancelled) {
          setRuntimeError(error instanceof Error ? error : new Error(String(error)));
        }
      }
    }

    void syncFirebaseProfile();
    return () => {
      cancelled = true;
    };
  }, [firebaseUser, serverUser]);

  // Hydrate unified Chess × STEM Gamification, Subject Progress & Bookmarks on login
  useEffect(() => {
    let cancelled = false;
    async function hydrateGamification(): Promise<void> {
      try {
        const token = await getLeaderboardBearerToken();
        const serverState = await fetchGamificationProfile(token).catch(() => null);
        if (cancelled) return;

        let mergedXp = serverState?.profile.xp ?? 0;
        let mergedElo = serverState?.profile.eloRating ?? 0;
        let mergedStreak = serverState?.profile.streak ?? 1;
        let mergedSubjects = serverState?.subjectProgress ?? [];
        let mergedBookmarks = serverState?.bookmarks ?? [];
        const mergedAttempts = serverState?.recentAttempts ?? [];

        if (firebaseUser && firebaseUser.emailVerified && profileReady) {
          const [fsSubjects, fsBookmarks] = await Promise.all([
            fetchSubjectProgressList(firebaseUser.uid).catch(() => []),
            listQuestionBookmarks(firebaseUser.uid).catch(() => []),
          ]);
          if (cancelled) return;
          if (fsSubjects.length > mergedSubjects.length) {
            mergedSubjects = fsSubjects.map((s) => ({
              subjectId: s.subjectId,
              completedLOs: s.completedLOs,
              totalSolved: s.totalSolved,
              correctSolved: s.correctSolved,
              accuracyRate: s.accuracyRate,
              masteryPercent: s.masteryPercent,
              updatedAt: Date.now(),
            }));
          }
          if (fsBookmarks.length > mergedBookmarks.length) {
            mergedBookmarks = fsBookmarks.map((b) => ({
              id: b.id,
              subject: b.subject,
              lo_code: b.lo_code,
              difficulty: b.difficulty,
              question: b.question,
              options: b.options,
              correct_index: b.correct_index,
              explanation: b.explanation,
              distractor_analysis: b.distractor_analysis ?? {},
              createdAt: Date.now(),
            }));
          }
        }

        if (!cancelled) {
          setGamificationXp(mergedXp);
          setGamificationElo(mergedElo);
          setGamificationStreak(mergedStreak);
          setSubjectProgress(mergedSubjects);
          setBookmarks(mergedBookmarks);
          setRecentAttempts(mergedAttempts);
        }
      } catch {
        // Non-blocking hydration fallback
      }
    }

    void hydrateGamification();
    return () => {
      cancelled = true;
    };
  }, [firebaseUser, profileReady, getLeaderboardBearerToken, userKey, lang]);

  // Hydrate Cloud Firestore streaks into the STEM platform once the verified user profile is ready
  useEffect(() => {
    if (!firebaseUser || !firebaseUser.emailVerified || !profileReady) return;
    let cancelled = false;
    loadUserStreaksFromFirestore(firebaseUser.uid)
      .then((remoteStreaks) => {
        if (cancelled || !remoteStreaks) return;
        latestStreaksRef.current = remoteStreaks;
        try {
          iframeRef.current?.contentWindow?.postMessage(
            { type: 'STEM_STREAK_HYDRATE', state: remoteStreaks },
            window.location.origin,
          );
        } catch {
          // Ignore if iframe is not yet mounted
        }
      })
      .catch((err) => {
        console.warn('[Streaks] Firestore hydration deferred:', err instanceof Error ? err.message : err);
      });
    return () => {
      cancelled = true;
    };
  }, [firebaseUser, profileReady]);

  // Load user's exam scores for accurate Profile XP & Level when opening Account tab or after exams
  useEffect(() => {
    if (activeTab !== 'account') return;
    let cancelled = false;
    getLeaderboardBearerToken()
      .then((token) => fetchLeaderboard('all', token))
      .then((data) => {
        if (!cancelled) {
          setMyExamScores(data.myAttempts.map((a) => a.scorePercent));
        }
      })
      .catch(() => {
        // Ignore transient network errors when computing XP
      });
    try {
      iframeRef.current?.contentWindow?.postMessage(
        { type: 'STEM_REQUEST_PROGRESS' },
        window.location.origin,
      );
    } catch {
      // Ignore if iframe is not mounted
    }
    return () => {
      cancelled = true;
    };
  }, [activeTab, getLeaderboardBearerToken, leaderboardRefresh]);

  // Load private notes when opening the Account & Notes tab
  useEffect(() => {
    if (activeTab !== 'account') return;

    if (firebaseUser) {
      setNotesLoading(true);
      const uid = firebaseUser.uid;
      const notesPath = `users/${uid}/notes`;
      const notesQuery = query(
        collection(db, 'users', uid, 'notes'),
        where('ownerId', '==', uid),
        orderBy('createdAt', 'desc'),
        limit(30),
      );

      const unsubscribe = onSnapshot(
        notesQuery,
        (snapshot) => {
          const list: StudyNoteRecord[] = snapshot.docs.map((item) => {
            const d = item.data();
            return {
              id: item.id,
              ownerId: String(d.ownerId ?? uid),
              subject: String(d.subject ?? ''),
              title: String(d.title ?? ''),
              content: String(d.content ?? ''),
              status: d.status === 'completed' ? 'completed' : 'active',
            };
          });
          setNotes(list);
          setNotesLoading(false);
        },
        (error) => {
          setNotesLoading(false);
          try {
            handleFirestoreError(error, OperationType.LIST, notesPath);
          } catch (wrapped) {
            setRuntimeError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
          }
        },
      );
      return unsubscribe;
    }

    let cancelled = false;
    setNotesLoading(true);
    listServerNotes()
      .then((list) => {
        if (!cancelled) {
          setNotes(list);
          setNotesLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setNotesLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [activeTab, firebaseUser]);

  const handleLogout = async (): Promise<void> => {
    setLoggingOut(true);
    try {
      if (firebaseUser) {
        await signOut(auth);
      } else {
        await logoutServerSession();
        onServerLoggedOut();
      }
    } finally {
      setLoggingOut(false);
    }
  };

  const handleSaveProfile = async (
    event: React.FormEvent<HTMLFormElement>,
    nextPrefs?: ProfilePreferences,
  ): Promise<void> => {
    event.preventDefault();
    setProfileFeedback(null);
    const cleanName = profileDisplayName.trim().slice(0, BLUEPRINT_CONSTRAINTS.displayName.maxLength);
    const cleanSchool = profileSchool.trim().slice(0, BLUEPRINT_CONSTRAINTS.school.maxLength);

    if (cleanName.length < BLUEPRINT_CONSTRAINTS.displayName.minLength) {
      setProfileFeedback(t('Name must be at least 2 characters.', 'الاسم يجب أن يتكون من حرفين على الأقل.'));
      return;
    }

    if (nextPrefs) {
      handlePreferencesChange(nextPrefs);
    }

    setProfileSaving(true);
    try {
      if (firebaseUser) {
        try {
          await updateProfile(firebaseUser, { displayName: cleanName });
          if (firebaseUser.emailVerified && profileReady) {
            await syncUserAndLeaderboardProfile(firebaseUser.uid, {
              displayName: cleanName,
              email: firebaseUser.email ?? userEmail,
              photoURL: firebaseUser.photoURL ?? '',
              school: cleanSchool,
              language: lang,
              streak: gamificationStreak,
            });
          }
          setProfileFeedback(t('Profile saved.', 'تم حفظ التعديلات.'));
        } catch (error) {
          console.error('[Profile] Firestore update failed:', error);
          setProfileFeedback(
            t(
              'Could not save your profile right now. Please try again.',
              'تعذّر حفظ التعديلات حالياً. يرجى المحاولة مرة أخرى.',
            ),
          );
        }
      } else {
        const updated = await updateServerProfile({ displayName: cleanName, school: cleanSchool });
        onServerUserUpdated(updated);
        setLeaderboardRefresh((c) => c + 1);
        setProfileFeedback(t('Profile saved.', 'تم حفظ التعديلات.'));
      }
    } catch (error) {
      setProfileFeedback(
        error instanceof Error ? error.message : t('Could not save changes. Try again.', 'تعذّر حفظ التعديلات. حاول مرة أخرى.'),
      );
    } finally {
      setProfileSaving(false);
    }
  };

  const handleResetProgress = async (): Promise<void> => {
    setResettingProgress(true);
    setProfileFeedback(null);
    try {
      const token = await getLeaderboardBearerToken();
      await clearMyExamAttempts(token);
      if (firebaseUser && firebaseUser.emailVerified && profileReady) {
        await resetUserGamificationAtomic(firebaseUser.uid).catch((err) => {
          console.warn('[Reset] Firestore gamification reset deferred:', err instanceof Error ? err.message : err);
        });
      }
      setMyExamScores([]);
      setGamificationXp(0);
      setGamificationElo(0);
      setSubjectProgress([]);
      setRecentAttempts([]);
      setProgressSnapshot({
        checklistDeadline: '2027-01-01',
        completedLOs: [],
        practicedLOs: [],
        writtenSubjectsViewed: [],
        videoSubjectsViewed: [],
        bestScoresBySubject: {},
      });
      handlePreferencesChange({
        ...profilePreferences,
        equippedTitleId: 'stem_explorer',
      });
      try {
        iframeRef.current?.contentWindow?.postMessage(
          { type: 'STEM_RESET_PROGRESS' },
          window.location.origin,
        );
      } catch {
        // Ignore if iframe is not mounted
      }
      setLeaderboardRefresh((c) => c + 1);
      setProfileFeedback(
        t(
          'Progress reset to 0 XP.',
          'تمت إعادة التقدم إلى 0 XP.',
        ),
      );
    } catch (error) {
      setProfileFeedback(
        error instanceof Error
          ? error.message
          : t('Could not reset progress. Try again.', 'تعذّرت إعادة ضبط التقدم حالياً.'),
      );
    } finally {
      setResettingProgress(false);
    }
  };

  const handleAddNote = async (event: React.FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    const errors = validateStudyNoteInput({
      subject: noteSubject,
      title: noteTitle,
      content: noteContent,
    });
    setNoteErrors(errors);
    if (hasValidationErrors(errors) || !profileReady) {
      return;
    }

    setNoteSubmitting(true);
    setNoteActionError(null);
    try {
      if (firebaseUser) {
        const uid = firebaseUser.uid;
        const noteId = `note_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        await setDoc(doc(db, 'users', uid, 'notes', noteId), {
          id: noteId,
          ownerId: uid,
          subject: noteSubject.trim().slice(0, BLUEPRINT_CONSTRAINTS.noteSubject.maxLength),
          title: noteTitle.trim().slice(0, BLUEPRINT_CONSTRAINTS.noteTitle.maxLength),
          content: noteContent.trim().slice(0, BLUEPRINT_CONSTRAINTS.noteContent.maxLength),
          status: 'active',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        const created = await createServerNote({
          subject: noteSubject.trim().slice(0, BLUEPRINT_CONSTRAINTS.noteSubject.maxLength),
          title: noteTitle.trim().slice(0, BLUEPRINT_CONSTRAINTS.noteTitle.maxLength),
          content: noteContent.trim().slice(0, BLUEPRINT_CONSTRAINTS.noteContent.maxLength),
        });
        setNotes((prev) => [created, ...prev]);
      }

      setNoteTitle('');
      setNoteContent('');
      setNoteErrors({});
    } catch (error) {
      console.error('[Notes] Failed to add note:', error);
      setNoteActionError(
        t(
          'Could not save your note right now. Please try again.',
          'تعذّر حفظ الملاحظة حالياً. يرجى المحاولة مرة أخرى.',
        ),
      );
    } finally {
      setNoteSubmitting(false);
    }
  };

  const handleCompleteNote = async (noteId: string): Promise<void> => {
    setNoteActionError(null);
    try {
      if (firebaseUser) {
        await updateDoc(doc(db, 'users', firebaseUser.uid, 'notes', noteId), {
          status: 'completed',
          updatedAt: serverTimestamp(),
        });
      } else {
        await completeServerNote(noteId);
        setNotes((prev) => prev.map((n) => (n.id === noteId ? { ...n, status: 'completed' } : n)));
      }
      try {
        iframeRef.current?.contentWindow?.postMessage(
          { type: 'STEM_STREAK_RECORD_STUDY' },
          window.location.origin,
        );
      } catch {
        // Ignore if iframe is not mounted
      }
    } catch (error) {
      console.error('[Notes] Failed to complete note:', error);
      setNoteActionError(
        t(
          'Could not update this note right now. Please try again.',
          'تعذّر تحديث هذه الملاحظة حالياً. يرجى المحاولة مرة أخرى.',
        ),
      );
    }
  };

  const handleDeleteNote = async (noteId: string): Promise<void> => {
    setNoteActionError(null);
    try {
      if (firebaseUser) {
        await deleteDoc(doc(db, 'users', firebaseUser.uid, 'notes', noteId));
      } else {
        await deleteServerNote(noteId);
        setNotes((prev) => prev.filter((n) => n.id !== noteId));
      }
    } catch (error) {
      console.error('[Notes] Failed to delete note:', error);
      setNoteActionError(
        t(
          'Could not delete this note right now. Please try again.',
          'تعذّر حذف هذه الملاحظة حالياً. يرجى المحاولة مرة أخرى.',
        ),
      );
    }
  };

  const handlePracticeAnswerAwarded = React.useCallback(
    async (payload: {
      question: GeneratedMcqQuestion;
      subjectId: string;
      isCorrect: boolean;
      xpEarned: number;
      eloEarned: number;
    }): Promise<void> => {
      const prevXp = gamificationXp;
      const prevElo = gamificationElo;
      const optimisticXp = prevXp + payload.xpEarned;
      const optimisticElo = prevElo + payload.eloEarned;

      setGamificationXp(optimisticXp);
      setGamificationElo(optimisticElo);

      const immediatePromo = detectRankPromotion(prevElo, optimisticElo);
      if (immediatePromo.promoted) {
        setPromotionEvent({
          tier: immediatePromo.toTier,
          previousElo: prevElo,
          currentElo: optimisticElo,
        });
      }

      try {
        const token = await getLeaderboardBearerToken();
        const result = await awardServerGamification(
          {
            xpDelta: payload.xpEarned,
            eloDelta: payload.eloEarned,
            subjectId: payload.subjectId,
            loCode: payload.question.lo_code,
            isCorrect: payload.isCorrect,
          },
          token,
        );
        setGamificationXp(result.profile.xp);
        setGamificationElo(result.profile.eloRating);
        setGamificationStreak(result.profile.streak);
        setSubjectProgress(result.subjectProgress);

        if (firebaseUser && firebaseUser.emailVerified && profileReady) {
          void awardGamificationAtomic(firebaseUser.uid, {
            displayName: profileDisplayName.trim() || firebaseUser.displayName || 'STEM Student',
            photoURL: firebaseUser.photoURL ?? '',
            school: profileSchool.trim(),
            xpDelta: payload.xpEarned,
            eloDelta: payload.eloEarned,
            streak: result.profile.streak,
          }).catch(() => {
            // Transient Firestore error gracefully retried on next sync
          });
        }
        setLeaderboardRefresh((c) => c + 1);
      } catch {
        // Rollback optimistic values if backend write failed
        setGamificationXp(prevXp);
        setGamificationElo(prevElo);
      }
    },
    [
      gamificationXp,
      gamificationElo,
      getLeaderboardBearerToken,
      firebaseUser,
      profileReady,
      profileDisplayName,
      profileSchool,
    ],
  );

  const handlePracticeBatchCompleted = React.useCallback(
    async (payload: {
      subjectId: string;
      loCode: string;
      difficulty: QuestionDifficulty;
      correctCount: number;
      totalQuestions: number;
      answers: Array<{
        questionId: string;
        selectedIndex: number;
        correctIndex: number;
        isCorrect: boolean;
      }>;
    }): Promise<void> => {
      const prevElo = gamificationElo;
      try {
        const token = await getLeaderboardBearerToken();
        const result = await recordServerQuizCompletion(
          {
            subjectId: payload.subjectId,
            loCode: payload.loCode,
            difficulty: payload.difficulty,
            correctCount: payload.correctCount,
            totalQuestions: payload.totalQuestions,
            alreadyAwardedPerQuestion: true,
          },
          token,
        );
        setGamificationXp(result.profile.xp);
        setGamificationElo(result.profile.eloRating);
        setGamificationStreak(result.profile.streak);
        setSubjectProgress(result.subjectProgress);

        const promo = detectRankPromotion(prevElo, result.profile.eloRating);
        if (promo.promoted) {
          setPromotionEvent({
            tier: promo.toTier,
            previousElo: prevElo,
            currentElo: result.profile.eloRating,
          });
        }

        if (firebaseUser && firebaseUser.emailVerified && profileReady) {
          void recordQuizCompletionAtomic(firebaseUser.uid, {
            subjectId: payload.subjectId,
            subjectLabel: payload.subjectId,
            loCode: payload.loCode,
            difficulty: payload.difficulty,
            correctCount: payload.correctCount,
            totalQuestions: payload.totalQuestions,
            answers: payload.answers,
            includePerQuestionXp: false,
            streak: result.profile.streak,
          }).catch(() => {
            // Firestore attempt sync deferred
          });
        }
        setLeaderboardRefresh((c) => c + 1);
      } catch {
        // Keep UI smooth without crashing on transient error
      }
    },
    [
      gamificationElo,
      getLeaderboardBearerToken,
      firebaseUser,
      profileReady,
    ],
  );

  const handleToggleBookmark = React.useCallback(
    async (question: GeneratedMcqQuestion, isCurrentlyBookmarked: boolean): Promise<void> => {
      const prevBookmarks = bookmarks;
      const token = await getLeaderboardBearerToken();

      if (isCurrentlyBookmarked) {
        setBookmarks((prev) => prev.filter((b) => b.id !== question.id));
        try {
          const res = await deleteServerBookmark(question.id, token);
          setBookmarks(res.bookmarks);
          if (firebaseUser && firebaseUser.emailVerified && profileReady) {
            void removeQuestionBookmark(firebaseUser.uid, question.id).catch(() => undefined);
          }
        } catch {
          setBookmarks(prevBookmarks);
        }
        return;
      }

      const optimisticItem: BookmarkedQuestionDto = {
        id: question.id,
        subject: question.subject,
        lo_code: question.lo_code,
        difficulty: question.difficulty,
        question: question.question,
        options: question.options,
        correct_index: question.correct_index,
        explanation: question.explanation,
        distractor_analysis: question.distractor_analysis,
        createdAt: Date.now(),
      };
      setBookmarks((prev) => [optimisticItem, ...prev.filter((b) => b.id !== question.id)]);

      try {
        const res = await saveServerBookmark(
          {
            id: question.id,
            subject: question.subject,
            lo_code: question.lo_code,
            difficulty: question.difficulty,
            question: question.question,
            options: question.options,
            correct_index: question.correct_index,
            explanation: question.explanation,
            distractor_analysis: question.distractor_analysis,
          },
          token,
        );
        setBookmarks(res.bookmarks);
        if (firebaseUser && firebaseUser.emailVerified && profileReady) {
          void saveQuestionBookmark(firebaseUser.uid, {
            id: question.id,
            subject: question.subject,
            lo_code: question.lo_code,
            difficulty: question.difficulty,
            question: question.question,
            options: question.options,
            correct_index: question.correct_index,
            explanation: question.explanation,
            distractor_analysis: question.distractor_analysis,
          }).catch(() => undefined);
        }
      } catch {
        setBookmarks(prevBookmarks);
      }
    },
    [bookmarks, getLeaderboardBearerToken, firebaseUser, profileReady],
  );

  const handleRemoveBookmarkById = React.useCallback(
    async (bookmarkId: string): Promise<void> => {
      const prevBookmarks = bookmarks;
      setBookmarks((prev) => prev.filter((b) => b.id !== bookmarkId));
      try {
        const token = await getLeaderboardBearerToken();
        const res = await deleteServerBookmark(bookmarkId, token);
        setBookmarks(res.bookmarks);
        if (firebaseUser && firebaseUser.emailVerified && profileReady) {
          void removeQuestionBookmark(firebaseUser.uid, bookmarkId).catch(() => undefined);
        }
      } catch {
        setBookmarks(prevBookmarks);
      }
    },
    [bookmarks, getLeaderboardBearerToken, firebaseUser, profileReady],
  );

  const displayIdentity = profileDisplayName.trim() || initialName || userEmail || 'STEM Student';
  const currentChessRank = getChessRankForElo(gamificationElo);
  const profileAuthMode = firebaseUser
    ? firebaseUser.providerData.some((p) => p.providerId === 'password')
      ? 'firebase-password'
      : 'google-only'
    : 'server-password';

  return (
    <div className="min-h-screen w-full overflow-x-clip bg-[var(--bg)] text-[var(--ink)] flex flex-col">
      {/* Crisp Architectural 3-Zone Top Bar with STEM Spectrum Ribbon */}
      <header className="bg-[var(--surface)] border-b border-[var(--border)] sticky top-0 z-30">
        <div className="h-1 w-full stem-spectrum-bar" aria-hidden="true" />
        <div className="max-w-[1440px] mx-auto px-2.5 sm:px-5 lg:px-6 h-14 sm:h-16 flex items-center justify-between gap-1.5 sm:gap-4">
          {/* Zone 1: Display Brand Wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('platform')}
            className="inline-flex items-center gap-2 sm:gap-2.5 text-start whitespace-nowrap shrink-0 cursor-pointer group"
          >
            <img src="/icon.svg" alt="" className="w-7 h-7 sm:w-8 sm:h-8 rounded-xl shadow-xs shrink-0" aria-hidden="true" />
            <span className="font-display text-base sm:text-xl xl:text-2xl font-extrabold tracking-tight text-[var(--ink)] group-hover:text-[var(--accent)] transition-colors duration-150">
              STEMate
            </span>
          </button>

          {/* Zone 2: Concise 5-Link Single-Line Navigation (Desktop lg+) */}
          <nav
            aria-label={t('Main Navigation', 'التنقل الرئيسي')}
            className="hidden lg:flex items-center gap-4 xl:gap-6 text-sm font-semibold"
          >
            {(
              [
                { id: 'platform', label: t('Home', 'الرئيسية'), Icon: Home, testId: undefined },
                { id: 'generator', label: t('Practice', 'التدريب'), Icon: Sparkles, testId: 'nav-ai-practice' },
                { id: 'tutor', label: t('AI Tutor', 'المعلم الذكي'), Icon: MessageSquareText, testId: undefined },
                { id: 'agent', label: t('Study Plan', 'خطة المذاكرة'), Icon: CalendarDays, testId: undefined },
                { id: 'leaderboard', label: t('Leaderboard', 'المتصدرون'), Icon: Trophy, testId: undefined },
              ] as const
            ).map(({ id, label, Icon, testId }) => {
              const isActive = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  data-testid={testId}
                  onClick={() => setActiveTab(id)}
                  className={`relative inline-flex items-center gap-1.5 py-2 transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                    isActive
                      ? 'text-[var(--ink)]'
                      : 'text-[var(--ink-sec)] hover:text-[var(--ink)]'
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 shrink-0 transition-colors ${isActive ? 'text-[var(--accent)]' : ''}`}
                    strokeWidth={1.9}
                    aria-hidden="true"
                  />
                  <span>{label}</span>
                  {isActive && (
                    <motion.span
                      layoutId="desktop-nav-active"
                      transition={SPRING_INDICATOR}
                      aria-hidden="true"
                      className="absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-[var(--accent)]"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Language Switcher + PWA Install + Theme Sync + Profile Avatar + Sign Out */}
          <div className="flex items-center gap-1 sm:gap-2 xl:gap-2.5 shrink-0">
            <LanguageToggleButton />
            <div className="hidden sm:inline-flex">
              <PWAInstallButton />
            </div>
            <ThemeToggleButton theme={theme} onToggle={onToggleTheme} />
            {/* Compact Chess × STEM Rank & Elo Badge (md+ so mobile 390px header never clips) */}
            <motion.button
              type="button"
              whileTap={BUTTON_TAP}
              data-testid="navbar-chess-elo-badge"
              onClick={() => setActiveTab('leaderboard')}
              title={`${currentChessRank.titleEn} · ${gamificationElo.toLocaleString()} Elo`}
              className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[var(--subtle)] hover:bg-[var(--bg)] border border-[var(--border)] text-xs font-mono font-extrabold text-[var(--ink)] tabular-nums transition-colors cursor-pointer shrink-0"
            >
              <span style={{ color: currentChessRank.accentHex }} className="shrink-0">
                <ChessPieceIcon piece={currentChessRank.piece} className="w-4 h-4" />
              </span>
              <span dir="ltr">{gamificationElo.toLocaleString()} Elo</span>
            </motion.button>
            <button
              type="button"
              onClick={() => setActiveTab('account')}
              aria-label={t('Open Profile', 'فتح البروفايل')}
              title={t('My Profile', 'ملفي الشخصي')}
              className={`inline-flex items-center gap-2 rounded-xl p-0.5 sm:px-1.5 sm:py-1 transition-colors cursor-pointer ${
                activeTab === 'account'
                  ? 'ring-2 ring-[var(--accent)]/40 bg-[var(--subtle)]'
                  : 'hover:bg-[var(--subtle)]'
              }`}
            >
              <div className="hidden xl:flex flex-col items-end leading-tight min-w-0 max-w-[150px]">
                <span className="text-xs font-bold text-[var(--ink)] truncate max-w-full">{displayIdentity}</span>
                <span
                  className="text-[11px] font-semibold truncate max-w-full"
                  style={{ color: currentChessRank.accentHex }}
                  dir="ltr"
                >
                  {currentChessRank.titleEn}
                </span>
              </div>
              <span
                className="w-7 h-7 sm:w-8 sm:h-8 rounded-full shrink-0 overflow-hidden flex items-center justify-center p-[2px]"
                style={{ background: getAvatarGradientById(profilePreferences.avatarGradientId).gradient }}
                aria-hidden="true"
              >
                {isSafeAvatarDataUrl(profilePreferences.avatarImageDataUrl) ? (
                  <img
                    src={profilePreferences.avatarImageDataUrl}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="w-full h-full rounded-full object-cover"
                  />
                ) : (
                  <span className="text-xs font-extrabold text-white">
                    {displayIdentity.slice(0, 1).toUpperCase()}
                  </span>
                )}
              </span>
            </button>
            <motion.button
              type="button"
              whileTap={BUTTON_TAP}
              onClick={handleLogout}
              disabled={loggingOut}
              aria-label={t('Sign Out', 'تسجيل الخروج')}
              title={t('Sign Out', 'تسجيل الخروج')}
              className="inline-flex items-center justify-center gap-1.5 px-2 sm:px-3 xl:px-3.5 py-1.5 sm:py-2 text-xs sm:text-sm font-bold text-[var(--bg)] bg-[var(--ink)] hover:bg-[var(--accent)] hover:text-white disabled:opacity-45 rounded-xl transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
            >
              {loggingOut ? (
                <Loader2 className="w-4 h-4 animate-spin shrink-0" strokeWidth={1.8} aria-hidden="true" />
              ) : (
                <LogOut className="w-4 h-4 shrink-0" strokeWidth={1.8} aria-hidden="true" />
              )}
              <span className="hidden xl:inline">{t('Sign Out', 'تسجيل الخروج')}</span>
            </motion.button>
          </div>
        </div>
      </header>

      {/* Mobile & Tablet Navigation Strip (< lg) */}
      <nav
        aria-label={t('Mobile Navigation', 'التنقل للهاتف')}
        className="lg:hidden bg-[var(--bg)] border-b border-[var(--border)] px-2 sm:px-6 py-1.5 sm:py-2 flex items-center justify-between gap-1 sm:gap-1.5 overflow-x-auto text-center text-[11px] sm:text-sm font-semibold"
      >
        {(
          [
            { id: 'platform', label: t('Home', 'الرئيسية'), Icon: Home },
            { id: 'generator', label: t('Practice', 'التدريب'), Icon: Sparkles },
            { id: 'tutor', label: t('AI Tutor', 'المعلم'), Icon: MessageSquareText },
            { id: 'agent', label: t('Plan', 'الخطة'), Icon: CalendarDays },
            { id: 'leaderboard', label: t('Ranks', 'المتصدرون'), Icon: Trophy },
          ] as const
        ).map(({ id, label, Icon }) => {
          const isActive = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`relative shrink-0 inline-flex items-center gap-1 py-1.5 px-2.5 sm:px-3 rounded-xl whitespace-nowrap cursor-pointer transition-colors ${
                isActive ? 'text-[var(--accent)]' : 'text-[var(--ink-sec)] hover:text-[var(--ink)]'
              }`}
            >
              {isActive && (
                <motion.span
                  layoutId="mobile-nav-active"
                  transition={SPRING_INDICATOR}
                  aria-hidden="true"
                  className="absolute inset-0 rounded-xl bg-[var(--surface)] border border-[var(--border)] shadow-2xs"
                />
              )}
              <Icon className="relative z-10 w-3.5 h-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
              <span className="relative z-10">{label}</span>
            </button>
          );
        })}
      </nav>

      {autoSyncBanner && (
        <div
          role="status"
          className="bg-[var(--subtle)] border-b border-[var(--border)] px-4 py-2.5 text-center text-xs sm:text-sm font-semibold text-[var(--ink)] flex flex-wrap items-center justify-center gap-2 sm:gap-3"
        >
          <span>{autoSyncBanner}</span>
          {activeTab !== 'leaderboard' && (
            <button
              type="button"
              onClick={() => setActiveTab('leaderboard')}
              className="text-[var(--accent)] underline underline-offset-4 cursor-pointer"
            >
              {t('View Rankings', 'عرض الترتيب')}
            </button>
          )}
        </div>
      )}

      {/* Main Protected Area */}
      <main className="flex-1 flex flex-col min-w-0">
        {/* Keep STEMate iframe mounted so active exams and results are never reset when switching tabs */}
        <motion.div
          animate={{ opacity: activeTab === 'platform' ? 1 : 0 }}
          transition={PAGE_TRANSITION}
          className={activeTab === 'platform' ? 'flex-1 flex flex-col min-w-0' : 'hidden'}
        >
          <iframe
            ref={iframeRef}
            onLoad={syncIframeTheme}
            src="/assets/aistudio/STEM_G10_Final_Complete_426a8e81.html"
            title="STEMate — Your Smart Companion for STEM Grade 10"
            className="w-full flex-1 min-h-[calc(100dvh-7.25rem)] lg:min-h-[calc(100dvh-4.25rem)] border-0 bg-[var(--bg)]"
          />
        </motion.div>

        <AnimatePresence mode="wait">
          {activeTab === 'generator' && (
            <motion.div
              key="tab-generator"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={PAGE_TRANSITION}
              className="w-full min-w-0"
            >
              <QuestionGeneratorView
                getBearerToken={getLeaderboardBearerToken}
                initialSubjectId={generatorPreset.subjectId}
                initialLoCode={generatorPreset.loCode}
                onPracticeQuestionAnswered={(isCorrect) => {
                  try {
                    iframeRef.current?.contentWindow?.postMessage(
                      { type: 'STEM_STREAK_RECORD_QUESTION', isCorrect },
                      window.location.origin,
                    );
                  } catch {
                    // Ignore if iframe is not mounted
                  }
                }}
                onAnswerAwarded={handlePracticeAnswerAwarded}
                onBatchCompleted={handlePracticeBatchCompleted}
                bookmarks={bookmarks}
                onToggleBookmark={handleToggleBookmark}
              />
            </motion.div>
          )}

          {activeTab === 'tutor' && (
            <motion.div
              key="tab-tutor"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={PAGE_TRANSITION}
              className="w-full min-w-0"
            >
              <StemTutorView
                userKey={userKey}
                displayName={displayIdentity}
                getBearerToken={getLeaderboardBearerToken}
                onNavigatePlatform={handleNavigatePlatform}
              />
            </motion.div>
          )}

          {activeTab === 'agent' && (
            <motion.div
              key="tab-agent"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={PAGE_TRANSITION}
              className="w-full min-w-0"
            >
              <StudyAgentView
                firebaseUser={firebaseUser}
                serverUserId={serverUser?.id ?? null}
                profileReady={profileReady}
                progressSnapshot={progressSnapshot}
                getBearerToken={getLeaderboardBearerToken}
                onNavigatePlatform={handleNavigatePlatform}
              />
            </motion.div>
          )}

          {activeTab === 'leaderboard' && (
            <motion.div
              key="tab-leaderboard"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={PAGE_TRANSITION}
              className="w-full min-w-0"
            >
              <LeaderboardView
                getBearerToken={getLeaderboardBearerToken}
                onGoToExams={() => setActiveTab('platform')}
                onGoToAiPractice={() => setActiveTab('generator')}
                refreshTrigger={leaderboardRefresh}
                isFirebaseUser={isFirebase}
                currentUserId={userKey}
                currentUserDisplayName={profileDisplayName || initialName}
                currentUserSchool={profileSchool}
                currentUserAvatarDataUrl={profilePreferences.avatarImageDataUrl}
                currentUserAvatarGradientId={profilePreferences.avatarGradientId}
                currentUserElo={gamificationElo}
                currentUserXp={gamificationXp}
                currentUserStreak={gamificationStreak}
              />
            </motion.div>
          )}

          {activeTab === 'account' && (
            <motion.div
              key="tab-account"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={PAGE_TRANSITION}
              className="w-full min-w-0"
            >
              <ProfileAccountView
                userEmail={userEmail}
                displayName={profileDisplayName}
                school={profileSchool}
                onDisplayNameChange={setProfileDisplayName}
                onSchoolChange={setProfileSchool}
                profileSaving={profileSaving}
                profileFeedback={profileFeedback}
                onSaveProfile={handleSaveProfile}
                preferences={profilePreferences}
                onPreferencesChange={handlePreferencesChange}
                examScoresPercent={myExamScores}
                progressSnapshot={progressSnapshot}
                resettingProgress={resettingProgress}
                onResetProgress={handleResetProgress}
                eloRating={gamificationElo}
                totalXp={gamificationXp}
                streak={gamificationStreak}
                subjectProgress={subjectProgress}
                bookmarks={bookmarks}
                recentAttempts={recentAttempts}
                onRemoveBookmark={handleRemoveBookmarkById}
                onOpenAiPractice={() => setActiveTab('generator')}
                subjects={STEM_SUBJECTS}
                notes={notes}
                notesLoading={notesLoading}
                profileReady={profileReady}
                noteSubject={noteSubject}
                noteTitle={noteTitle}
                noteContent={noteContent}
                noteErrors={noteErrors}
                noteSubmitting={noteSubmitting}
                noteActionError={noteActionError}
                authMode={profileAuthMode}
                firebaseUser={firebaseUser}
                onNoteSubjectChange={setNoteSubject}
                onNoteTitleChange={setNoteTitle}
                onNoteContentChange={setNoteContent}
                onAddNote={handleAddNote}
                onCompleteNote={handleCompleteNote}
                onDeleteNote={handleDeleteNote}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {/* Celebratory Chess × STEM Rank Promotion Modal */}
      <PromotionModal
        promotedTier={promotionEvent?.tier ?? null}
        previousElo={promotionEvent?.previousElo ?? 0}
        currentElo={promotionEvent?.currentElo ?? gamificationElo}
        onClose={() => setPromotionEvent(null)}
      />
    </div>
  );
};
