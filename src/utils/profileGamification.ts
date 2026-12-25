import type { PlatformProgressSnapshot } from './studyAgent';

export type AvatarGradientId =
  | 'violet'
  | 'emerald'
  | 'amber'
  | 'rose'
  | 'ocean'
  | 'orchid'
  | 'forest'
  | 'cobalt';

export interface AvatarGradientOption {
  id: AvatarGradientId;
  labelAr: string;
  gradient: string;
  ringColor: string;
}

export const AVATAR_GRADIENTS: readonly AvatarGradientOption[] = [
  {
    id: 'violet',
    labelAr: 'بنفسجي ملكي',
    gradient: 'linear-gradient(135deg, #8B5CF6 0%, #6366F1 100%)',
    ringColor: '#818CF8',
  },
  {
    id: 'emerald',
    labelAr: 'زمردي داكن',
    gradient: 'linear-gradient(135deg, #10B981 0%, #0F766E 100%)',
    ringColor: '#34D399',
  },
  {
    id: 'amber',
    labelAr: 'نحاسي دافئ',
    gradient: 'linear-gradient(135deg, #EA580C 0%, #B45309 100%)',
    ringColor: '#FB923C',
  },
  {
    id: 'rose',
    labelAr: 'ياقوتي وردي',
    gradient: 'linear-gradient(135deg, #E11D48 0%, #9F1239 100%)',
    ringColor: '#FB7185',
  },
  {
    id: 'ocean',
    labelAr: 'أزرق محيطي',
    gradient: 'linear-gradient(135deg, #0EA5E9 0%, #1D4ED8 100%)',
    ringColor: '#38BDF8',
  },
  {
    id: 'orchid',
    labelAr: 'أرجواني عميق',
    gradient: 'linear-gradient(135deg, #A855F7 0%, #6B21A8 100%)',
    ringColor: '#C084FC',
  },
  {
    id: 'forest',
    labelAr: 'أخضر حيوي',
    gradient: 'linear-gradient(135deg, #22C55E 0%, #15803D 100%)',
    ringColor: '#4ADE80',
  },
  {
    id: 'cobalt',
    labelAr: 'أزرق كوبالت',
    gradient: 'linear-gradient(135deg, #3B82F6 0%, #3730A3 100%)',
    ringColor: '#60A5FA',
  },
] as const;

export type PerformanceTitleId =
  | 'stem_explorer'
  | 'concept_architect'
  | 'lo_master'
  | 'stem_legend';

export interface PerformanceTitleDefinition {
  id: PerformanceTitleId;
  titleEn: string;
  subtitleAr: string;
  subtitleEn: string;
  requiredXp: number;
  icon: 'compass' | 'blocks' | 'target' | 'crown';
}

export const PERFORMANCE_TITLES: readonly PerformanceTitleDefinition[] = [
  {
    id: 'stem_explorer',
    titleEn: 'STEM Explorer',
    subtitleAr: 'لقب البداية لطلاب STEM',
    subtitleEn: 'Starter title for new students',
    requiredXp: 0,
    icon: 'compass',
  },
  {
    id: 'concept_architect',
    titleEn: 'Concept Architect',
    subtitleAr: 'الوصول إلى 500 XP',
    subtitleEn: 'Reach 500 XP',
    requiredXp: 500,
    icon: 'blocks',
  },
  {
    id: 'lo_master',
    titleEn: 'LO Master',
    subtitleAr: 'الوصول إلى 1,200 XP',
    subtitleEn: 'Reach 1,200 XP',
    requiredXp: 1200,
    icon: 'target',
  },
  {
    id: 'stem_legend',
    titleEn: 'STEM Legend',
    subtitleAr: 'الوصول إلى 2,500 XP',
    subtitleEn: 'Reach 2,500 XP',
    requiredXp: 2500,
    icon: 'crown',
  },
] as const;

export interface ProfilePreferences {
  username: string;
  avatarGradientId: AvatarGradientId;
  equippedTitleId: PerformanceTitleId;
  avatarImageDataUrl?: string | null;
}

export const AVATAR_ALLOWED_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
] as const;

export const AVATAR_MAX_INPUT_BYTES = 5 * 1024 * 1024; // 5 MB
export const AVATAR_MAX_DATA_URL_LENGTH = 350_000;

export function validateAvatarFile(file: { type: string; size: number }): string | null {
  const mime = (file.type || '').toLowerCase().trim();
  if (!(AVATAR_ALLOWED_MIME_TYPES as readonly string[]).includes(mime)) {
    return 'يرجى اختيار صورة بصيغة JPG أو PNG أو WebP أو GIF فقط.';
  }
  if (!Number.isFinite(file.size) || file.size <= 0) {
    return 'الملف المختار غير صالح.';
  }
  if (file.size > AVATAR_MAX_INPUT_BYTES) {
    return 'حجم الصورة يجب ألا يتجاوز 5 ميجابايت.';
  }
  return null;
}

export function isSafeAvatarDataUrl(val: unknown): val is string {
  if (typeof val !== 'string') return false;
  if (val.length < 32 || val.length > AVATAR_MAX_DATA_URL_LENGTH) return false;
  return /^data:image\/(jpeg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(val);
}

export function compressAvatarImageFile(file: File, targetSize = 256): Promise<string> {
  return new Promise((resolve, reject) => {
    const validationErr = validateAvatarFile(file);
    if (validationErr) {
      reject(new Error(validationErr));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('تعذّر قراءة ملف الصورة.'));
    reader.onload = () => {
      const rawDataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!rawDataUrl) {
        reject(new Error('تعذّر قراءة ملف الصورة.'));
        return;
      }

      const img = new Image();
      img.onerror = () => reject(new Error('الملف المختار ليس صورة صالحة.'));
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = targetSize;
          canvas.height = targetSize;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            if (isSafeAvatarDataUrl(rawDataUrl)) {
              resolve(rawDataUrl);
              return;
            }
            reject(new Error('تعذّر معالجة الصورة في المتصفح.'));
            return;
          }

          // Center-crop to square
          const side = Math.min(img.naturalWidth || img.width, img.naturalHeight || img.height);
          const sx = Math.max(0, Math.floor(((img.naturalWidth || img.width) - side) / 2));
          const sy = Math.max(0, Math.floor(((img.naturalHeight || img.height) - side) / 2));
          ctx.drawImage(img, sx, sy, side, side, 0, 0, targetSize, targetSize);

          const jpegUrl = canvas.toDataURL('image/jpeg', 0.86);
          if (isSafeAvatarDataUrl(jpegUrl)) {
            resolve(jpegUrl);
            return;
          }
          const pngUrl = canvas.toDataURL('image/png');
          if (isSafeAvatarDataUrl(pngUrl)) {
            resolve(pngUrl);
            return;
          }
          reject(new Error('حجم الصورة المعالجة كبير جداً. يرجى اختيار صورة أصغر.'));
        } catch {
          reject(new Error('تعذّر معالجة الصورة.'));
        }
      };
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
  });
}

export interface ProfileXpInputs {
  examScoresPercent: number[];
  completedNotesCount: number;
  progressSnapshot: PlatformProgressSnapshot | null;
}

export interface ProfileXpSummary {
  xp: number;
  level: number;
  xpInCurrentLevel: number;
  xpPerLevel: number;
  nextLevelXp: number;
}

export interface ResolvedPerformanceTitle extends PerformanceTitleDefinition {
  unlocked: boolean;
  equipped: boolean;
  remainingXp: number;
}

export const XP_PER_LEVEL = 250;

export function sanitizeUsername(raw: string, fallbackEmail?: string): string {
  const candidate = raw.trim().replace(/^@+/, '').toLowerCase();
  const cleaned = candidate.replace(/[^a-z0-9_.-]/g, '_').replace(/_+/g, '_').replace(/^[_.-]+|[_.-]+$/g, '');
  if (cleaned.length >= 2) {
    return cleaned.slice(0, 28);
  }
  if (fallbackEmail) {
    const emailLocal = fallbackEmail
      .split('@')[0]
      .toLowerCase()
      .replace(/[^a-z0-9_.-]/g, '_')
      .replace(/_+/g, '_')
      .replace(/^[_.-]+|[_.-]+$/g, '');
    if (emailLocal.length >= 2) {
      return emailLocal.slice(0, 28);
    }
  }
  return 'stem_student';
}

export function getAvatarGradientById(id: string | undefined): AvatarGradientOption {
  return AVATAR_GRADIENTS.find((g) => g.id === id) ?? AVATAR_GRADIENTS[0];
}

export function calculateProfileXpAndLevel(inputs: ProfileXpInputs): ProfileXpSummary {
  const examXp = inputs.examScoresPercent.reduce((acc, rawScore) => {
    const clamped = Math.max(0, Math.min(100, Number.isFinite(rawScore) ? rawScore : 0));
    return acc + 30 + Math.round(clamped * 1.5);
  }, 0);

  const completedLOs = inputs.progressSnapshot?.completedLOs?.length ?? 0;
  const practicedLOs = inputs.progressSnapshot?.practicedLOs?.length ?? 0;
  const writtenViewed = inputs.progressSnapshot?.writtenSubjectsViewed?.length ?? 0;
  const videosViewed = inputs.progressSnapshot?.videoSubjectsViewed?.length ?? 0;
  const completedNotes = Math.max(0, Math.floor(inputs.completedNotesCount || 0));

  const xp = Math.max(
    0,
    examXp +
      completedLOs * 40 +
      practicedLOs * 15 +
      (writtenViewed + videosViewed) * 20 +
      completedNotes * 25,
  );

  const level = Math.floor(xp / XP_PER_LEVEL) + 1;
  const xpInCurrentLevel = xp % XP_PER_LEVEL;
  const nextLevelXp = level * XP_PER_LEVEL;

  return {
    xp,
    level,
    xpInCurrentLevel,
    xpPerLevel: XP_PER_LEVEL,
    nextLevelXp,
  };
}

export function resolvePerformanceTitles(
  xp: number,
  preferredTitleId: PerformanceTitleId,
): ResolvedPerformanceTitle[] {
  const safeXp = Math.max(0, Number.isFinite(xp) ? Math.floor(xp) : 0);
  const preferredDef = PERFORMANCE_TITLES.find((t) => t.id === preferredTitleId);
  const effectiveEquippedId: PerformanceTitleId =
    preferredDef && safeXp >= preferredDef.requiredXp ? preferredDef.id : 'stem_explorer';

  return PERFORMANCE_TITLES.map((def) => {
    const unlocked = safeXp >= def.requiredXp;
    return {
      ...def,
      unlocked,
      equipped: def.id === effectiveEquippedId,
      remainingXp: unlocked ? 0 : def.requiredXp - safeXp,
    };
  });
}

function getPrefsStorageKey(userKey: string): string {
  return `stem_g10_profile_prefs_v1_${userKey}`;
}

export function loadProfilePreferences(userKey: string, fallbackEmail?: string): ProfilePreferences {
  const defaultPrefs: ProfilePreferences = {
    username: sanitizeUsername('', fallbackEmail),
    avatarGradientId: 'violet',
    equippedTitleId: 'stem_explorer',
    avatarImageDataUrl: null,
  };

  if (typeof window === 'undefined' || !userKey) {
    return defaultPrefs;
  }

  try {
    const raw = window.localStorage.getItem(getPrefsStorageKey(userKey));
    if (!raw) return defaultPrefs;
    const parsed = JSON.parse(raw) as Partial<ProfilePreferences>;
    const validGradient = AVATAR_GRADIENTS.some((g) => g.id === parsed.avatarGradientId)
      ? (parsed.avatarGradientId as AvatarGradientId)
      : defaultPrefs.avatarGradientId;
    const validTitle = PERFORMANCE_TITLES.some((t) => t.id === parsed.equippedTitleId)
      ? (parsed.equippedTitleId as PerformanceTitleId)
      : defaultPrefs.equippedTitleId;
    const safeImage = isSafeAvatarDataUrl(parsed.avatarImageDataUrl)
      ? parsed.avatarImageDataUrl
      : null;

    return {
      username: sanitizeUsername(typeof parsed.username === 'string' ? parsed.username : '', fallbackEmail),
      avatarGradientId: validGradient,
      equippedTitleId: validTitle,
      avatarImageDataUrl: safeImage,
    };
  } catch {
    return defaultPrefs;
  }
}

export function saveProfilePreferences(userKey: string, prefs: ProfilePreferences): void {
  if (typeof window === 'undefined' || !userKey) return;
  try {
    const safePrefs: ProfilePreferences = {
      ...prefs,
      avatarImageDataUrl: isSafeAvatarDataUrl(prefs.avatarImageDataUrl) ? prefs.avatarImageDataUrl : null,
    };
    window.localStorage.setItem(getPrefsStorageKey(userKey), JSON.stringify(safePrefs));
  } catch {
    // Ignore storage quota errors
  }
}
