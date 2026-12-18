export type AppTheme = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'stem_g10_editorial_theme_v2';
export const THEME_MESSAGE_TYPE = 'STEM_THEME_CHANGE';

export interface ThemeChangeMessage {
  type: typeof THEME_MESSAGE_TYPE;
  theme: AppTheme;
}

export function normalizeTheme(value: unknown): AppTheme {
  return value === 'dark' ? 'dark' : 'light';
}

export function getNextTheme(current: AppTheme): AppTheme {
  return current === 'dark' ? 'light' : 'dark';
}

export function getThemeMetaColor(theme: AppTheme): string {
  return theme === 'dark' ? '#0B1120' : '#F5F7FC';
}

export function isThemeChangeMessage(data: unknown): data is ThemeChangeMessage {
  if (!data || typeof data !== 'object') return false;
  const candidate = data as { type?: unknown; theme?: unknown };
  return (
    candidate.type === THEME_MESSAGE_TYPE &&
    (candidate.theme === 'light' || candidate.theme === 'dark')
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
