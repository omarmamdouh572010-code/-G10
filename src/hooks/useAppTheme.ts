import { useCallback, useEffect, useRef, useState } from 'react';
import {
  getNextTheme,
  getThemeMetaColor,
  isThemeChangeMessage,
  normalizeTheme,
  THEME_MESSAGE_TYPE,
  THEME_STORAGE_KEY,
  THEME_TRANSITION_CLASS,
  THEME_TRANSITION_DURATION_MS,
  type AppTheme,
} from '../utils/theme';

function readStoredTheme(): AppTheme {
  try {
    return normalizeTheme(window.localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return 'light';
  }
}

function prefersReducedMotion(): boolean {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

function applyThemeToDocument(theme: AppTheme): void {
  const isDark = theme === 'dark';
  document.documentElement.classList.toggle('dark-mode', isDark);
  document.body.classList.toggle('dark-mode', isDark);
  document.documentElement.dataset.theme = theme;

  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', getThemeMetaColor(theme));
  }

  const appleBar = document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]');
  if (appleBar) {
    appleBar.setAttribute('content', isDark ? 'black-translucent' : 'default');
  }
}

function broadcastThemeToIframes(theme: AppTheme, animate: boolean): void {
  const iframes = document.querySelectorAll('iframe');
  iframes.forEach((frame) => {
    try {
      frame.contentWindow?.postMessage(
        { type: THEME_MESSAGE_TYPE, theme, animate },
        window.location.origin,
      );
    } catch {
      // Ignore cross-origin or unmounted frames
    }
  });
}

/**
 * خطاف مزامنة الوضع النهاري/الليلي بانتقال ناعم متزامن عبر جميع واجهات التطبيق والمنصة المدمجة
 * Synchronized smooth Light/Dark theme across AuthView, ProtectedPlatform, Leaderboard, Account, and embedded iframe
 */
export function useAppTheme() {
  const [theme, setThemeState] = useState<AppTheme>(() => readStoredTheme());
  const transitionTimerRef = useRef<number | null>(null);

  const runSmoothTransition = useCallback(() => {
    if (prefersReducedMotion()) return;
    if (transitionTimerRef.current !== null) {
      window.clearTimeout(transitionTimerRef.current);
    }
    document.documentElement.classList.add(THEME_TRANSITION_CLASS);
    transitionTimerRef.current = window.setTimeout(() => {
      document.documentElement.classList.remove(THEME_TRANSITION_CLASS);
      transitionTimerRef.current = null;
    }, THEME_TRANSITION_DURATION_MS);
  }, []);

  const applyAndSync = useCallback(
    (nextTheme: AppTheme, persist = true, animate = false) => {
      if (animate) {
        runSmoothTransition();
      }
      setThemeState(nextTheme);
      applyThemeToDocument(nextTheme);
      if (persist) {
        try {
          window.localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
        } catch {
          // Ignore storage quota / privacy mode errors
        }
      }
      broadcastThemeToIframes(nextTheme, animate);
    },
    [runSmoothTransition],
  );

  // Ensure DOM + any mounted iframes match initial theme without unnecessary initial transition
  useEffect(() => {
    applyThemeToDocument(theme);
    broadcastThemeToIframes(theme, false);
  }, [theme]);

  // Cleanup any pending transition timer on unmount
  useEffect(() => {
    return () => {
      if (transitionTimerRef.current !== null) {
        window.clearTimeout(transitionTimerRef.current);
        document.documentElement.classList.remove(THEME_TRANSITION_CLASS);
      }
    };
  }, []);

  // Listen for theme toggles initiated inside the embedded STEM G10 iframe or other tabs
  useEffect(() => {
    const handleMessage = (event: MessageEvent): void => {
      if (event.origin !== window.location.origin) return;
      if (!isThemeChangeMessage(event.data)) return;
      setThemeState((prev) => {
        if (prev === event.data.theme) return prev;
        if (event.data.animate !== false) {
          runSmoothTransition();
        }
        applyThemeToDocument(event.data.theme);
        try {
          window.localStorage.setItem(THEME_STORAGE_KEY, event.data.theme);
        } catch {
          // Ignore storage error
        }
        return event.data.theme;
      });
    };

    const handleStorage = (event: StorageEvent): void => {
      if (event.key !== THEME_STORAGE_KEY) return;
      const next = normalizeTheme(event.newValue);
      runSmoothTransition();
      setThemeState(next);
      applyThemeToDocument(next);
      broadcastThemeToIframes(next, true);
    };

    window.addEventListener('message', handleMessage);
    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener('message', handleMessage);
      window.removeEventListener('storage', handleStorage);
    };
  }, [runSmoothTransition]);

  const toggleTheme = useCallback(() => {
    applyAndSync(getNextTheme(theme), true, true);
  }, [applyAndSync, theme]);

  return {
    theme,
    isDark: theme === 'dark',
    setTheme: (next: AppTheme) => applyAndSync(next, true, true),
    toggleTheme,
  };
}
