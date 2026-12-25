export type AppTheme = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'stem_g10_editorial_theme_v2';
export const THEME_MESSAGE_TYPE = 'STEM_THEME_CHANGE';
export const THEME_TRANSITION_CLASS = 'theme-transitioning';
export const THEME_TRANSITION_DURATION_MS = 320;

export interface ThemeChangeMessage {
  type: typeof THEME_MESSAGE_TYPE;
  theme: AppTheme;
  animate?: boolean;
}

export function normalizeTheme(value: unknown): AppTheme {
  return value === 'dark' ? 'dark' : 'light';
}

export function getNextTheme(current: AppTheme): AppTheme {
  return current === 'dark' ? 'light' : 'dark';
}

export function getThemeMetaColor(theme: AppTheme): string {
  return theme === 'dark' ? '#0F172A' : '#F8FAFC';
}

export function isThemeChangeMessage(data: unknown): data is ThemeChangeMessage {
  if (!data || typeof data !== 'object') return false;
  const candidate = data as { type?: unknown; theme?: unknown; animate?: unknown };
  return (
    candidate.type === THEME_MESSAGE_TYPE &&
    (candidate.theme === 'light' || candidate.theme === 'dark') &&
    (candidate.animate === undefined || typeof candidate.animate === 'boolean')
  );
}

export type InstallPlatform = 'ios' | 'android' | 'windows' | 'desktop';

export function detectInstallPlatform(userAgent: string): InstallPlatform {
  const ua = userAgent.toLowerCase();
  if (/iphone|ipad|ipod/.test(ua)) return 'ios';
  if (/android/.test(ua)) return 'android';
  if (/windows/.test(ua)) return 'windows';
  return 'desktop';
}
