import React, { useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { auth } from './firebase';
import { LandingView } from './components/LandingView';
import { AuthView } from './components/AuthView';
import { ProtectedPlatform, type ActiveSession } from './components/ProtectedPlatform';
import { SplashScreen } from './components/SplashScreen';
import { fetchServerSession, type ServerAuthUser } from './utils/sessionApi';
import { useAppTheme } from './hooks/useAppTheme';
import { LanguageProvider } from './hooks/useAppLanguage';
import {
  PAGE_TRANSITION,
  STARTUP_SPLASH_MS,
  WELCOME_SPLASH_MS,
  extractFirstName,
  shouldBypassLandingForUrl,
} from './utils/motion';

function getInitialAuthMode(): 'login' | 'signup' {
  if (typeof window === 'undefined') return 'login';
  const params = new URLSearchParams(window.location.search);
  return params.get('auth') === 'signup' ? 'signup' : 'login';
}

export function App() {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [serverUser, setServerUser] = useState<ServerAuthUser | null>(null);
  const [firebaseReady, setFirebaseReady] = useState(false);
  const [serverReady, setServerReady] = useState(false);
  const { theme, toggleTheme } = useAppTheme();

  // Unauthenticated navigation state: Welcome Landing Page vs Auth Portal
  const [unauthView, setUnauthView] = useState<'landing' | 'auth'>(() =>
    typeof window !== 'undefined' && shouldBypassLandingForUrl(window.location.search)
      ? 'auth'
      : 'landing',
  );
  const [authInitialMode, setAuthInitialMode] = useState<'login' | 'signup'>(getInitialAuthMode);

  // Fast, lightweight startup & post-login splash screen state
  const [startupTimerDone, setStartupTimerDone] = useState(false);
  const [welcomeSplashName, setWelcomeSplashName] = useState<string | null>(null);
  const authInitializedRef = useRef(false);
  const prevAuthenticatedRef = useRef(false);

  // Minimum brief startup splash display (0.8s) so logo & progress bar feel intentional without delaying entry
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setStartupTimerDone(true);
    }, STARTUP_SPLASH_MS);
    return () => window.clearTimeout(timer);
  }, []);

  // Listen to Firebase Google Sign-In state
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setFirebaseUser(currentUser);
      setFirebaseReady(true);
    });
    return () => unsubscribe();
  }, []);

  // Check secure HttpOnly server-backed session (Email + Password + Mandatory 2FA)
  useEffect(() => {
    let active = true;
    fetchServerSession()
      .then((user) => {
        if (active) setServerUser(user);
      })
      .catch(() => {
        if (active) setServerUser(null);
      })
      .finally(() => {
        if (active) setServerReady(true);
      });
    return () => {
      active = false;
    };
  }, []);

  const authReady = firebaseReady && serverReady;
  const activeSession: ActiveSession | null = firebaseUser
    ? { kind: 'firebase', firebaseUser }
    : serverUser
      ? { kind: 'server', user: serverUser }
      : null;
  const isAuthenticated = activeSession !== null;
  const showStartupSplash = !authReady || !startupTimerDone;

  // Trigger brief post-login Welcome Splash whenever a logged-out user signs in or registers
  useEffect(() => {
    if (!authReady) return;

    if (!authInitializedRef.current) {
      authInitializedRef.current = true;
      prevAuthenticatedRef.current = isAuthenticated;
      return;
    }

    let timer: number | undefined;
    if (!prevAuthenticatedRef.current && isAuthenticated) {
      const firstName = extractFirstName(
        firebaseUser?.displayName || serverUser?.displayName,
        firebaseUser?.email || serverUser?.email,
      );
      setWelcomeSplashName(firstName);
      timer = window.setTimeout(() => {
        setWelcomeSplashName(null);
      }, WELCOME_SPLASH_MS);
    } else if (prevAuthenticatedRef.current && !isAuthenticated) {
      setWelcomeSplashName(null);
    }

    prevAuthenticatedRef.current = isAuthenticated;
    return () => {
      if (timer !== undefined) {
        window.clearTimeout(timer);
      }
    };
  }, [authReady, isAuthenticated, firebaseUser, serverUser]);

  const openAuth = (targetMode: 'login' | 'signup') => {
    setAuthInitialMode(targetMode);
    setUnauthView('auth');
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const backToLanding = () => {
    setUnauthView('landing');
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const activeSplashVariant: 'startup' | 'welcome' | null = showStartupSplash
    ? 'startup'
    : welcomeSplashName !== null
      ? 'welcome'
      : null;

  const activeShellKey = isAuthenticated
    ? 'shell-protected'
    : unauthView === 'landing'
      ? 'shell-landing'
      : 'shell-auth';

  return (
    <LanguageProvider>
      <MotionConfig reducedMotion="user">
      {/* Lightweight Startup & Post-Login Splash Overlay */}
      <AnimatePresence>
        {activeSplashVariant && (
          <SplashScreen
            key={`splash-overlay-${activeSplashVariant}`}
            variant={activeSplashVariant}
            firstName={welcomeSplashName ?? undefined}
          />
        )}
      </AnimatePresence>

      {/* Main Application Shell with Crisp Fade + Slight Slide Transitions */}
      {authReady && (
        <AnimatePresence mode="wait">
          {activeSession ? (
            <motion.div
              key={activeShellKey}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={PAGE_TRANSITION}
              className="min-h-screen w-full"
            >
              <ProtectedPlatform
                session={activeSession}
                theme={theme}
                onToggleTheme={toggleTheme}
                onServerUserUpdated={(updatedUser) => setServerUser(updatedUser)}
                onServerLoggedOut={() => {
                  setServerUser(null);
                  setUnauthView('landing');
                }}
              />
            </motion.div>
          ) : unauthView === 'landing' ? (
            <motion.div
              key={activeShellKey}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={PAGE_TRANSITION}
              className="min-h-screen w-full"
            >
              <LandingView
                theme={theme}
                onToggleTheme={toggleTheme}
                onGetStarted={() => openAuth('signup')}
                onLogIn={() => openAuth('login')}
              />
            </motion.div>
          ) : (
            <motion.div
              key={activeShellKey}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={PAGE_TRANSITION}
              className="min-h-screen w-full"
            >
              <AuthView
                theme={theme}
                onToggleTheme={toggleTheme}
                initialMode={authInitialMode}
                onBackToLanding={backToLanding}
                onServerAuthSuccess={(user) => setServerUser(user)}
              />
            </motion.div>
          )}
        </AnimatePresence>
      )}
      </MotionConfig>
    </LanguageProvider>
  );
}

export default App;
