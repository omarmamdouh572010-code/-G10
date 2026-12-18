import React, { useEffect, useState } from 'react';
import { signOut, updateProfile, type User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { CheckCircle2, Loader2, LogOut, Plus, Trash2 } from 'lucide-react';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import {
  BLUEPRINT_CONSTRAINTS,
  hasValidationErrors,
  validateStudyNoteInput,
  type StudyNoteErrors,
} from '../utils/authValidation';
import {
  completeServerNote,
  createServerNote,
  deleteServerNote,
  listServerNotes,
  logoutServerSession,
  submitExamAttempt,
  updateServerProfile,
  type ServerAuthUser,
} from '../utils/sessionApi';
import { LeaderboardView } from './LeaderboardView';
import { PWAInstallButton } from './PWAInstallButton';
import { ThemeToggleButton } from './ThemeToggleButton';
import { THEME_MESSAGE_TYPE, type AppTheme } from '../utils/theme';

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

type ProtectedTab = 'platform' | 'leaderboard' | 'account';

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
  const [activeTab, setActiveTab] = useState<ProtectedTab>('platform');
  const [loggingOut, setLoggingOut] = useState(false);
  const iframeRef = React.useRef<HTMLIFrameElement | null>(null);

  const syncIframeTheme = React.useCallback(() => {
    try {
      iframeRef.current?.contentWindow?.postMessage(
        { type: THEME_MESSAGE_TYPE, theme },
        window.location.origin,
      );
    } catch {
      // Ignore if iframe is not yet ready
    }
  }, [theme]);

  useEffect(() => {
    syncIframeTheme();
  }, [syncIframeTheme]);

  const isFirebase = session.kind === 'firebase';
  const firebaseUser = isFirebase ? session.firebaseUser : null;
  const serverUser = !isFirebase ? session.user : null;

  const userEmail = firebaseUser ? (firebaseUser.email ?? '') : serverUser!.email;
  const initialName = firebaseUser ? (firebaseUser.displayName ?? '') : serverUser!.displayName;
  const initialSchool = serverUser ? serverUser.school : '';

  // Profile state
  const [profileDisplayName, setProfileDisplayName] = useState(initialName);
  const [profileSchool, setProfileSchool] = useState(initialSchool);
  const [profileReady, setProfileReady] = useState(!isFirebase);
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileFeedback, setProfileFeedback] = useState<string | null>(null);

  // Private study notes state
  const [notes, setNotes] = useState<StudyNoteRecord[]>([]);
  const [notesLoading, setNotesLoading] = useState(false);
  const [noteSubject, setNoteSubject] = useState<string>(STEM_SUBJECTS[0]);
  const [noteTitle, setNoteTitle] = useState('');
  const [noteContent, setNoteContent] = useState('');
  const [noteErrors, setNoteErrors] = useState<StudyNoteErrors>({});
  const [noteSubmitting, setNoteSubmitting] = useState(false);
  const [runtimeError, setRuntimeError] = useState<Error | null>(null);
  const [leaderboardRefresh, setLeaderboardRefresh] = useState(0);
  const [autoSyncBanner, setAutoSyncBanner] = useState<string | null>(null);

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
            scorePercent?: number;
            examLabel?: string;
            attemptNonce?: string;
          }
        | null;
      if (!data || data.type !== 'STEM_EXAM_COMPLETED') return;
      if (typeof data.subject !== 'string' || typeof data.scorePercent !== 'number') return;

      if (typeof data.attemptNonce === 'string' && data.attemptNonce.length > 0) {
        if (handledNoncesRef.current.has(data.attemptNonce)) return;
        handledNoncesRef.current.add(data.attemptNonce);
      }

      try {
        const token = await getLeaderboardBearerToken();
        await submitExamAttempt(
          {
            subject: data.subject,
            scorePercent: data.scorePercent,
            examLabel: typeof data.examLabel === 'string' ? data.examLabel : 'امتحان المنصة',
            displayName: profileDisplayName.trim() || initialName || userEmail || 'طالب STEM',
            school: profileSchool.trim(),
          },
          token,
        );
        setLeaderboardRefresh((c) => c + 1);
        setAutoSyncBanner(`تم تسجيل نتيجتك في ${data.subject} (${data.scorePercent}%) وتحديث لوحة المتصدرين.`);
        window.setTimeout(() => setAutoSyncBanner(null), 7000);
      } catch {
        if (typeof data.attemptNonce === 'string') {
          handledNoncesRef.current.delete(data.attemptNonce);
        }
      }
    };

    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [getLeaderboardBearerToken, profileDisplayName, initialName, userEmail, profileSchool]);

  // Sync Firebase Google user profile with Firestore /users/{uid}
  useEffect(() => {
    if (!firebaseUser) {
      setProfileDisplayName(serverUser?.displayName ?? '');
      setProfileSchool(serverUser?.school ?? '');
      setProfileReady(true);
      return;
    }

    let cancelled = false;
    const uid = firebaseUser.uid;
    const profilePath = `users/${uid}`;

    async function syncFirebaseProfile(): Promise<void> {
      const profileRef = doc(db, 'users', uid);
      try {
        const snapshot = await getDoc(profileRef);
        if (cancelled) return;

        if (snapshot.exists()) {
          const data = snapshot.data();
          setProfileDisplayName(typeof data.displayName === 'string' ? data.displayName : firebaseUser!.displayName ?? '');
          setProfileSchool(typeof data.school === 'string' ? data.school : '');
          setProfileReady(true);
          return;
        }

        if (!firebaseUser!.emailVerified || !firebaseUser!.email) {
          setProfileReady(false);
          return;
        }

        const safeName = (firebaseUser!.displayName?.trim() || firebaseUser!.email.split('@')[0] || 'STEM Student')
          .slice(0, BLUEPRINT_CONSTRAINTS.displayName.maxLength);
        const normalizedName = safeName.length >= 2 ? safeName : 'STEM Student';

        await setDoc(profileRef, {
          uid,
          displayName: normalizedName,
          email: firebaseUser!.email,
          school: '',
          provider: 'google.com',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        if (!cancelled) {
          setProfileDisplayName(normalizedName);
          setProfileReady(true);
        }
      } catch (error) {
        if (!cancelled) {
          try {
            handleFirestoreError(error, OperationType.WRITE, profilePath);
          } catch (wrapped) {
            setRuntimeError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
          }
        }
      }
    }

    void syncFirebaseProfile();
    return () => {
      cancelled = true;
    };
  }, [firebaseUser, serverUser]);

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

  const handleSaveProfile = async (event: React.FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    setProfileFeedback(null);
    const cleanName = profileDisplayName.trim().slice(0, BLUEPRINT_CONSTRAINTS.displayName.maxLength);
    const cleanSchool = profileSchool.trim().slice(0, BLUEPRINT_CONSTRAINTS.school.maxLength);

    if (cleanName.length < BLUEPRINT_CONSTRAINTS.displayName.minLength) {
      setProfileFeedback('الاسم يجب أن يتكون من حرفين على الأقل.');
      return;
    }

    setProfileSaving(true);
    try {
      if (firebaseUser) {
        const profilePath = `users/${firebaseUser.uid}`;
        try {
          await updateProfile(firebaseUser, { displayName: cleanName });
          if (firebaseUser.emailVerified && profileReady) {
            await updateDoc(doc(db, 'users', firebaseUser.uid), {
              displayName: cleanName,
              school: cleanSchool,
              updatedAt: serverTimestamp(),
            });
          }
          setProfileFeedback('تم تحديث بيانات الحساب بنجاح.');
        } catch (error) {
          handleFirestoreError(error, OperationType.UPDATE, profilePath);
        }
      } else {
        const updated = await updateServerProfile({ displayName: cleanName, school: cleanSchool });
        onServerUserUpdated(updated);
        setProfileFeedback('تم تحديث بيانات الحساب بنجاح.');
      }
    } catch (error) {
      setProfileFeedback(error instanceof Error ? error.message : 'تعذّر حفظ التعديلات.');
    } finally {
      setProfileSaving(false);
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
    try {
      if (firebaseUser) {
        const uid = firebaseUser.uid;
        const noteId = `note_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        const notePath = `users/${uid}/notes/${noteId}`;
        try {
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
        } catch (error) {
          handleFirestoreError(error, OperationType.CREATE, notePath);
        }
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
      setRuntimeError(error instanceof Error ? error : new Error(String(error)));
    } finally {
      setNoteSubmitting(false);
    }
  };

  const handleCompleteNote = async (noteId: string): Promise<void> => {
    try {
      if (firebaseUser) {
        const notePath = `users/${firebaseUser.uid}/notes/${noteId}`;
        try {
          await updateDoc(doc(db, 'users', firebaseUser.uid, 'notes', noteId), {
            status: 'completed',
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.UPDATE, notePath);
        }
      } else {
        await completeServerNote(noteId);
        setNotes((prev) => prev.map((n) => (n.id === noteId ? { ...n, status: 'completed' } : n)));
      }
    } catch (error) {
      setRuntimeError(error instanceof Error ? error : new Error(String(error)));
    }
  };

  const handleDeleteNote = async (noteId: string): Promise<void> => {
    try {
      if (firebaseUser) {
        const notePath = `users/${firebaseUser.uid}/notes/${noteId}`;
        try {
          await deleteDoc(doc(db, 'users', firebaseUser.uid, 'notes', noteId));
        } catch (error) {
          handleFirestoreError(error, OperationType.DELETE, notePath);
        }
      } else {
        await deleteServerNote(noteId);
        setNotes((prev) => prev.filter((n) => n.id !== noteId));
      }
    } catch (error) {
      setRuntimeError(error instanceof Error ? error : new Error(String(error)));
    }
  };

  const displayIdentity = profileDisplayName.trim() || initialName || userEmail || 'طالب STEM G10';

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--ink)] flex flex-col">
      {/* Crisp Architectural 3-Zone Top Bar with STEM Spectrum Ribbon */}
      <header className="bg-[var(--surface)] border-b border-[var(--border)] sticky top-0 z-30">
        <div className="h-1 w-full stem-spectrum-bar" aria-hidden="true" />
        <div className="max-w-[1440px] mx-auto px-3 sm:px-6 h-16 flex items-center justify-between gap-2 sm:gap-6">
          {/* Zone 1: Display Brand Wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('platform')}
            className="font-display text-lg sm:text-2xl font-bold tracking-tight text-[var(--ink)] hover:text-[var(--accent)] whitespace-nowrap shrink-0 cursor-pointer transition-colors duration-150"
          >
            منصة STEM G10
          </button>

          {/* Zone 2: Concise Single-Line Navigation */}
          <nav aria-label="أقسام المنصة" className="hidden md:flex items-center gap-8 text-sm font-semibold">
            <button
              type="button"
              onClick={() => setActiveTab('platform')}
              className={`py-1.5 border-b-2 transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'platform'
                  ? 'border-[var(--accent)] text-[var(--ink)]'
                  : 'border-transparent text-[var(--ink-sec)] hover:text-[var(--ink)]'
              }`}
            >
              المنصة الدراسية
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('leaderboard')}
              className={`py-1.5 border-b-2 transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'leaderboard'
                  ? 'border-[var(--accent)] text-[var(--ink)]'
                  : 'border-transparent text-[var(--ink-sec)] hover:text-[var(--ink)]'
              }`}
            >
              لوحة المتصدرين
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('account')}
              className={`py-1.5 border-b-2 transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'account'
                  ? 'border-[var(--accent)] text-[var(--ink)]'
                  : 'border-transparent text-[var(--ink-sec)] hover:text-[var(--ink)]'
              }`}
            >
              حسابي وملاحظاتي
            </button>
          </nav>

          {/* Zone 3: PWA Install + Theme Sync + User Identity + Logout */}
          <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
            <PWAInstallButton />
            <ThemeToggleButton theme={theme} onToggle={onToggleTheme} />
            <div className="hidden xl:flex flex-col items-end leading-tight max-w-[190px]">
              <span className="text-xs font-bold text-[var(--ink)] truncate max-w-full">{displayIdentity}</span>
              {userEmail && (
                <span className="text-[11px] font-mono text-[var(--ink-sec)] truncate max-w-full" dir="ltr">
                  {userEmail}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={handleLogout}
              disabled={loggingOut}
              className="inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-4 py-1.5 sm:py-2 text-xs sm:text-sm font-semibold text-[var(--bg)] bg-[var(--ink)] hover:bg-[var(--accent)] hover:text-[#FDFCF9] disabled:opacity-45 rounded-[2px] transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {loggingOut ? (
                <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.6} aria-hidden="true" />
              ) : (
                <LogOut className="w-4 h-4" strokeWidth={1.6} aria-hidden="true" />
              )}
              <span className="hidden sm:inline">تسجيل الخروج</span>
              <span className="sm:hidden">خروج</span>
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Navigation Strip */}
      <div className="md:hidden bg-[var(--bg)] border-b border-[var(--border)] px-4 py-2.5 flex items-center justify-around text-xs font-semibold">
        <button
          type="button"
          onClick={() => setActiveTab('platform')}
          className={`whitespace-nowrap shrink-0 cursor-pointer ${
            activeTab === 'platform' ? 'text-[var(--accent)] underline underline-offset-4' : 'text-[var(--ink-sec)]'
          }`}
        >
          المنصة الدراسية
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('leaderboard')}
          className={`whitespace-nowrap shrink-0 cursor-pointer ${
            activeTab === 'leaderboard' ? 'text-[var(--accent)] underline underline-offset-4' : 'text-[var(--ink-sec)]'
          }`}
        >
          المتصدرون
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('account')}
          className={`whitespace-nowrap shrink-0 cursor-pointer ${
            activeTab === 'account' ? 'text-[var(--accent)] underline underline-offset-4' : 'text-[var(--ink-sec)]'
          }`}
        >
          حسابي وملاحظاتي
        </button>
      </div>

      {autoSyncBanner && (
        <div
          role="status"
          className="bg-[var(--subtle)] border-b border-[var(--border)] px-4 py-2.5 text-center text-xs sm:text-sm font-semibold text-[var(--ink)] flex items-center justify-center gap-3"
        >
          <span>{autoSyncBanner}</span>
          {activeTab !== 'leaderboard' && (
            <button
              type="button"
              onClick={() => setActiveTab('leaderboard')}
              className="text-[var(--accent)] underline underline-offset-4 cursor-pointer"
            >
              عرض الترتيب
            </button>
          )}
        </div>
      )}

      {/* Main Protected Area */}
      <main className="flex-1 flex flex-col">
        {/* Keep STEM G10 iframe mounted so active exams and results are never reset when checking Leaderboard */}
        <div className={activeTab === 'platform' ? 'flex-1 flex flex-col' : 'hidden'}>
          <iframe
            ref={iframeRef}
            onLoad={syncIframeTheme}
            src="/assets/aistudio/STEM_G10_Final_Complete_426a8e81.html"
            title="منصة STEM G10 — الامتحانات والشرح وخطة المذاكرة"
            className="w-full flex-1 min-h-[calc(100vh-4rem)] border-0 bg-[var(--bg)]"
          />
        </div>

        {activeTab === 'leaderboard' && (
          <LeaderboardView
            getBearerToken={getLeaderboardBearerToken}
            onGoToExams={() => setActiveTab('platform')}
            refreshTrigger={leaderboardRefresh}
          />
        )}

        {activeTab === 'account' && (
          <div className="max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 lg:py-10">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-0 items-start">
              {/* Flat Account Details Column (5 Cols) */}
              <section className="lg:col-span-5 lg:pl-10 lg:border-l lg:border-[var(--border)] space-y-6">
                <div className="space-y-1.5 border-b border-[var(--border)] pb-5">
                  <h1 className="text-3xl font-bold text-[var(--ink)]">بيانات الحساب</h1>
                  <p className="text-xs text-[var(--ink-sec)]">
                    تحديث الاسم والمدرسة الظاهرين في حسابك ولوحة المتصدرين.
                  </p>
                </div>

                <form onSubmit={handleSaveProfile} className="space-y-4">
                  <div>
                    <label htmlFor="profile-email" className="block text-sm font-semibold text-[var(--ink)] mb-1.5">
                      البريد الإلكتروني
                    </label>
                    <input
                      id="profile-email"
                      type="email"
                      dir="ltr"
                      value={userEmail}
                      disabled
                      className="w-full px-3.5 py-2.5 text-sm font-mono text-left bg-[var(--subtle)] text-[var(--ink-sec)] border border-[var(--border)] rounded-[2px]"
                    />
                  </div>

                  <div>
                    <label htmlFor="profile-name" className="block text-sm font-semibold text-[var(--ink)] mb-1.5">
                      الاسم الظاهر
                    </label>
                    <input
                      id="profile-name"
                      type="text"
                      value={profileDisplayName}
                      onChange={(e) => setProfileDisplayName(e.target.value)}
                      maxLength={BLUEPRINT_CONSTRAINTS.displayName.maxLength}
                      className="w-full px-3.5 py-2.5 text-sm bg-[var(--surface)] border border-[var(--ink)]/25 focus:border-[var(--accent)] rounded-[2px]"
                    />
                  </div>

                  <div>
                    <label htmlFor="profile-school" className="block text-sm font-semibold text-[var(--ink)] mb-1.5">
                      المدرسة
                    </label>
                    <input
                      id="profile-school"
                      type="text"
                      value={profileSchool}
                      onChange={(e) => setProfileSchool(e.target.value)}
                      maxLength={BLUEPRINT_CONSTRAINTS.school.maxLength}
                      placeholder="مثال: STEM El-Arish"
                      className="w-full px-3.5 py-2.5 text-sm bg-[var(--surface)] border border-[var(--ink)]/25 focus:border-[var(--accent)] rounded-[2px]"
                    />
                  </div>

                  {profileFeedback && (
                    <p role="status" className="text-xs font-semibold text-[var(--ok)]">
                      {profileFeedback}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={profileSaving}
                    className="w-full py-2.5 px-4 bg-[var(--ink)] hover:bg-[var(--accent)] hover:text-[#FDFCF9] disabled:opacity-45 text-[var(--bg)] text-sm font-semibold rounded-[2px] transition-colors duration-150 cursor-pointer"
                  >
                    {profileSaving ? 'جاري الحفظ...' : 'حفظ التعديلات'}
                  </button>
                </form>
              </section>

              {/* Flat Private Study Notes Ledger (7 Cols) */}
              <section className="lg:col-span-7 lg:pr-10 space-y-6">
                <div className="space-y-1.5 border-b border-[var(--border)] pb-5">
                  <h2 className="text-3xl font-bold text-[var(--ink)]">ملاحظات المذاكرة</h2>
                  <p className="text-xs text-[var(--ink-sec)]">
                    سجّل النقاط المهمة والأسئلة التي تحتاج إلى مراجعة لاحقاً.
                  </p>
                </div>

                <form onSubmit={handleAddNote} noValidate className="space-y-4 border-b border-[var(--border)] pb-6">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label htmlFor="note-subject" className="block text-xs font-semibold text-[var(--ink)] mb-1.5">
                        المادة
                      </label>
                      <select
                        id="note-subject"
                        value={noteSubject}
                        onChange={(e) => setNoteSubject(e.target.value)}
                        className="w-full px-3 py-2 text-sm bg-[var(--surface)] border border-[var(--ink)]/25 focus:border-[var(--accent)] rounded-[2px]"
                      >
                        {STEM_SUBJECTS.map((subj) => (
                          <option key={subj} value={subj}>
                            {subj}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-2">
                      <label htmlFor="note-title" className="block text-xs font-semibold text-[var(--ink)] mb-1.5">
                        عنوان الملاحظة
                      </label>
                      <input
                        id="note-title"
                        type="text"
                        value={noteTitle}
                        onChange={(e) => setNoteTitle(e.target.value)}
                        placeholder="مثال: مراجعة قوانين حفظ الطاقة"
                        className="w-full px-3 py-2 text-sm bg-[var(--surface)] border border-[var(--ink)]/25 focus:border-[var(--accent)] rounded-[2px]"
                      />
                      {noteErrors.title && (
                        <p role="alert" className="mt-1 text-xs font-semibold text-[var(--err)]">
                          {noteErrors.title}
                        </p>
                      )}
                    </div>
                  </div>

                  <div>
                    <label htmlFor="note-content" className="block text-xs font-semibold text-[var(--ink)] mb-1.5">
                      تفاصيل الملاحظة أو النقاط الصعبة
                    </label>
                    <textarea
                      id="note-content"
                      rows={3}
                      value={noteContent}
                      onChange={(e) => setNoteContent(e.target.value)}
                      placeholder="اكتب ملخصاً قصيراً أو أرقام الأسئلة التي تريد مراجعتها لاحقاً..."
                      className="w-full px-3 py-2 text-sm bg-[var(--surface)] border border-[var(--ink)]/25 focus:border-[var(--accent)] rounded-[2px]"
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
                    className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-[var(--bg)] bg-[var(--ink)] hover:bg-[var(--accent)] hover:text-[#FDFCF9] disabled:opacity-45 rounded-[2px] transition-colors duration-150 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" strokeWidth={1.6} aria-hidden="true" />
                    <span>{noteSubmitting ? 'جاري الإضافة...' : 'إضافة ملاحظة'}</span>
                  </button>
                </form>

                {notesLoading ? (
                  <p className="text-sm text-[var(--ink-sec)]">جاري تحميل ملاحظاتك...</p>
                ) : notes.length === 0 ? (
                  <p className="text-sm text-[var(--ink-sec)]">
                    لا توجد ملاحظات محفوظة بعد. أضف أول ملاحظة للمراجعة الآن.
                  </p>
                ) : (
                  <ul className="divide-y divide-[var(--border)]">
                    {notes.map((note) => (
                      <li key={note.id} className="py-4 flex items-start justify-between gap-4">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2 text-xs text-[var(--ink-sec)]">
                            <span className="font-semibold text-[var(--accent)]">{note.subject}</span>
                            <span aria-hidden="true">·</span>
                            <span>{note.status === 'completed' ? 'مكتملة' : 'قيد المراجعة'}</span>
                          </div>
                          <h3
                            className={`text-base font-bold ${
                              note.status === 'completed' ? 'line-through text-[var(--ink-muted)]' : 'text-[var(--ink)]'
                            }`}
                          >
                            {note.title}
                          </h3>
                          <p className="text-sm text-[var(--ink-sec)] whitespace-pre-wrap leading-relaxed">{note.content}</p>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          {note.status === 'active' && (
                            <button
                              type="button"
                              onClick={() => handleCompleteNote(note.id)}
                              aria-label={`تحديد الملاحظة "${note.title}" كمكتملة`}
                              className="p-2 text-[var(--ok)] hover:bg-[var(--subtle)] rounded-[2px] transition-colors duration-150 cursor-pointer"
                            >
                              <CheckCircle2 className="w-4 h-4" strokeWidth={1.6} aria-hidden="true" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleDeleteNote(note.id)}
                            aria-label={`حذف الملاحظة "${note.title}"`}
                            className="p-2 text-[var(--ink-sec)] hover:text-[var(--err)] hover:bg-[var(--subtle)] rounded-[2px] transition-colors duration-150 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" strokeWidth={1.6} aria-hidden="true" />
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
