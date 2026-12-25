/**
 * Shared Framer Motion configuration & pure animation helpers for STEMate.
 * Strictly GPU-accelerated (transform & opacity only) with snappy 150-300ms curves.
 */

export const EASE_OUT_EXPO = [0.22, 1, 0.36, 1] as const;

export const PAGE_TRANSITION = {
  duration: 0.22,
  ease: EASE_OUT_EXPO,
} as const;

export const MODAL_TRANSITION = {
  duration: 0.2,
  ease: EASE_OUT_EXPO,
} as const;

export const BACKDROP_TRANSITION = {
  duration: 0.16,
  ease: 'easeOut' as const,
};

export const SPRING_INDICATOR = {
  type: 'spring' as const,
  stiffness: 460,
  damping: 36,
  mass: 0.8,
};

export const SPRING_PROGRESS = {
  type: 'spring' as const,
  stiffness: 260,
  damping: 28,
  mass: 0.6,
};

export const CARD_HOVER = {
  y: -3,
  transition: { duration: 0.18, ease: EASE_OUT_EXPO },
} as const;

export const BUTTON_TAP = {
  scale: 0.97,
} as const;

/** Lightweight startup & post-login splash timings (always bounded within 0.8s–1.2s). */
export const STARTUP_SPLASH_MS = 800;
export const WELCOME_SPLASH_MS = 900;

/**
 * Computes the horizontal entry/exit slide offset (in px) for directional transitions
 * (e.g., Next/Previous quiz question), automatically mirrored for RTL Arabic mode.
 */
export function getSlideOffset(direction: 1 | -1, isRtl: boolean, distance = 22): number {
  const safeDistance = Math.max(0, Math.abs(distance));
  const rtlMultiplier = isRtl ? -1 : 1;
  return direction * rtlMultiplier * safeDistance;
}

/**
 * Extracts a friendly first name for the post-login welcome splash screen.
 * Falls back cleanly to an empty string when no usable display name is available.
 */
export function extractFirstName(displayName?: string | null, email?: string | null): string {
  const trimmedName = (displayName ?? '').trim();
  if (trimmedName.length > 0) {
    const firstToken = trimmedName.split(/\s+/)[0] ?? '';
    if (firstToken.length > 0) {
      return firstToken.slice(0, 24);
    }
  }

  const trimmedEmail = (email ?? '').trim();
  const atIndex = trimmedEmail.indexOf('@');
  if (atIndex > 0) {
    const localPart = trimmedEmail.slice(0, atIndex).split(/[._-]+/)[0] ?? '';
    if (localPart.length >= 2) {
      return localPart.charAt(0).toUpperCase() + localPart.slice(1, 20);
    }
  }

  return '';
}

/**
 * Checks whether the current URL query string should bypass the Landing Page
 * and jump straight into AuthView (e.g. email verification, Firebase password reset, or ?autostart=1).
 */
export function shouldBypassLandingForUrl(search: string): boolean {
  if (!search) return false;
  const params = new URLSearchParams(search);
  if (params.get('verify_email')) return true;
  if (params.get('mode') === 'resetPassword' && params.get('oobCode')) return true;
  if (params.get('autostart') === '1') return true;
  const authParam = params.get('auth');
  if (authParam === 'login' || authParam === 'signup') return true;
  return false;
}
