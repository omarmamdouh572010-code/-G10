/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { Loader2 } from 'lucide-react';
import { auth } from './firebase';
import { AuthView } from './components/AuthView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { OfflineIndicator } from './components/OfflineIndicator';
import { ProtectedPlatform, type ActiveSession } from './components/ProtectedPlatform';
import { useAppTheme } from './hooks/useAppTheme';
import { fetchServerSession, type ServerAuthUser } from './utils/sessionApi';

/**
 * الجذر الرئيسي للتطبيق وحارس المصادقة الموحّد (Firebase Google + الخادم بمصادقة ثنائية)
 * Root App & Unified Auth Readiness Gate (Firebase Google + Server 2FA HttpOnly Session)
 */
export default function App() {
  const { theme, toggleTheme } = useAppTheme();
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [serverUser, setServerUser] = useState<ServerAuthUser | null>(null);
  const [firebaseReady, setFirebaseReady] = useState(false);
  const [serverReady, setServerReady] = useState(false);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setFirebaseUser(nextUser);
      setFirebaseReady(true);
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetchServerSession().then((user) => {
      if (!cancelled) {
        setServerUser(user);
        setServerReady(true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!firebaseReady || !serverReady) {
    return (
      <div className="min-h-screen bg-[var(--bg)] flex flex-col items-center justify-center gap-3 p-6 text-[var(--ink)]">
        <Loader2 className="w-6 h-6 text-[var(--accent)] animate-spin" strokeWidth={1.6} aria-hidden="true" />
        <p className="text-sm font-medium text-[var(--ink-sec)]">جاري التحميل...</p>
      </div>
    );
  }

  const activeSession: ActiveSession | null = firebaseUser
    ? { kind: 'firebase', firebaseUser }
    : serverUser
      ? { kind: 'server', user: serverUser }
      : null;

  return (
    <ErrorBoundary>
      {activeSession ? (
        <ProtectedPlatform
          session={activeSession}
          theme={theme}
          onToggleTheme={toggleTheme}
          onServerUserUpdated={(updated) => setServerUser(updated)}
          onServerLoggedOut={() => setServerUser(null)}
        />
      ) : (
        <AuthView
          theme={theme}
          onToggleTheme={toggleTheme}
          onServerAuthSuccess={(user) => setServerUser(user)}
        />
      )}
      <OfflineIndicator />
    </ErrorBoundary>
  );
}
