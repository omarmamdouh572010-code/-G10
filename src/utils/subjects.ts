export interface SubjectBrand {
  id: string;
  code: string;
  nameAr: string;
  nameEn: string;
  lightColor: string;
  darkColor: string;
  lightBg: string;
  darkBg: string;
  lightBorder: string;
  darkBorder: string;
  svgInner: string;
}

/**
 * الهوية البصرية والشعار الخاص بكل مادة من مواد الصف الأول الثانوي (13 مادة)
 * Bespoke color palette and hand-crafted multi-tone vector SVG emblem for each of the 13 STEM G10 subjects.
 */
export const SUBJECT_BRANDS: readonly SubjectBrand[] = [
  {
    id: 'biology',
    code: 'BI',
    nameAr: 'الأحياء',
    nameEn: 'Biology',
    lightColor: '#22C55E',
    darkColor: '#4ADE80',
    lightBg: 'rgba(34, 197, 94, 0.11)',
    darkBg: 'rgba(74, 222, 128, 0.16)',
    lightBorder: 'rgba(34, 197, 94, 0.34)',
    darkBorder: 'rgba(74, 222, 128, 0.42)',
    // DNA Double Helix + Living Leaf
    svgInner:
      '<path d="M8 3c0 4.2 8 4.8 8 9s-8 4.8-8 9" stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none"/>' +
      '<path d="M16 3c0 4.2-8 4.8-8 9s8 4.8 8 9" stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none" opacity="0.65"/>' +
      '<line x1="9" y1="6.5" x2="15" y2="6.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>' +
      '<line x1="9.5" y1="12" x2="14.5" y2="12" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>' +
      '<line x1="9" y1="17.5" x2="15" y2="17.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>' +
      '<circle cx="19" cy="6" r="2.2" fill="currentColor" opacity="0.28"/><path d="M18 7c1.6-2.2 3.5-2.5 3.5-2.5S21.2 7 19 8.2" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" fill="none"/>',
  },
  {
    id: 'chemistry',
    code: 'CH',
    nameAr: 'الكيمياء',
    nameEn: 'Chemistry',
    lightColor: '#10B981',
    darkColor: '#34D399',
    lightBg: 'rgba(16, 185, 129, 0.11)',
    darkBg: 'rgba(52, 211, 153, 0.16)',
    lightBorder: 'rgba(16, 185, 129, 0.34)',
    darkBorder: 'rgba(52, 211, 153, 0.42)',
    // Erlenmeyer Lab Flask with Bubbling Liquid
    svgInner:
      '<path d="M9 3h6M10 3v5.4L5.2 17.6A2.2 2.2 0 007.1 21h9.8a2.2 2.2 0 001.9-3.4L14 8.4V3" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" fill="none"/>' +
      '<path d="M7.3 15h9.4l1.5 2.8a1.4 1.4 0 01-1.2 2.2H7a1.4 1.4 0 01-1.2-2.2L7.3 15z" fill="currentColor" opacity="0.24"/>' +
      '<circle cx="10.5" cy="17.5" r="1.1" fill="currentColor"/><circle cx="14.2" cy="16.2" r="0.9" fill="currentColor"/><circle cx="12.5" cy="12.5" r="0.9" fill="currentColor" opacity="0.75"/>',
  },
  {
    id: 'geology',
    code: 'GE',
    nameAr: 'الجيولوجيا',
    nameEn: 'Geology',
    lightColor: '#F59E0B',
    darkColor: '#FBBF24',
    lightBg: 'rgba(245, 158, 11, 0.11)',
    darkBg: 'rgba(251, 191, 36, 0.16)',
    lightBorder: 'rgba(245, 158, 11, 0.34)',
    darkBorder: 'rgba(251, 191, 36, 0.42)',
    // Mountain Peaks + Stratified Rock Layers + Mineral Gem
    svgInner:
      '<path d="M3 18.5L9.5 7l4.5 7 2.8-3.8L21 18.5H3z" fill="currentColor" opacity="0.18"/>' +
      '<path d="M3 18.5L9.5 7l4.5 7 2.8-3.8L21 18.5H3z" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" fill="none"/>' +
      '<path d="M6.5 14.5c2.5 1 4.5-1 7 0s3.8 1 5.5 0" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" fill="none" opacity="0.8"/>' +
      '<path d="M16 4l2 2-2 2-2-2 2-2z" fill="currentColor" opacity="0.85"/>',
  },
  {
    id: 'math',
    code: 'MA',
    nameAr: 'الرياضيات',
    nameEn: 'Mathematics',
    lightColor: '#8B5CF6',
    darkColor: '#A78BFA',
    lightBg: 'rgba(139, 92, 246, 0.11)',
    darkBg: 'rgba(167, 139, 250, 0.16)',
    lightBorder: 'rgba(139, 92, 246, 0.34)',
    darkBorder: 'rgba(167, 139, 250, 0.42)',
    // Pi Symbol + Coordinate Axes & Geometric Curve
    svgInner:
      '<rect x="3.5" y="3.5" width="17" height="17" rx="3" fill="currentColor" opacity="0.12" stroke="currentColor" stroke-width="1.6"/>' +
      '<path d="M7.5 9.5h9M10 9.5v6.5c0 .9-.4 1.5-1.2 1.8M14.5 9.5v5.6c0 1.2.6 1.7 1.6 1.7" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" fill="none"/>' +
      '<circle cx="17" cy="6.8" r="1" fill="currentColor"/>',
  },
  {
    id: 'mechanics',
    code: 'ME',
    nameAr: 'الميكانيكا',
    nameEn: 'Mechanics',
    lightColor: '#7C3AED',
    darkColor: '#C4B5FD',
    lightBg: 'rgba(124, 58, 237, 0.11)',
    darkBg: 'rgba(196, 181, 253, 0.16)',
    lightBorder: 'rgba(124, 58, 237, 0.34)',
    darkBorder: 'rgba(196, 181, 253, 0.42)',
    // Precision Gear + Force Vector Arrow
    svgInner:
      '<circle cx="10.5" cy="13.5" r="3.2" fill="currentColor" opacity="0.22" stroke="currentColor" stroke-width="1.8"/>' +
      '<path d="M10.5 7.5v1.6m0 8.8v1.6M4.5 13.5h1.6m8.8 0h1.6M6.3 9.3l1.1 1.1m6.2 6.2l1.1 1.1m0-8.4l-1.1 1.1m-6.2 6.2l-1.1 1.1" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>' +
      '<path d="M15 4.5h5v5m0-5l-5.5 5.5" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" fill="none"/>',
  },
  {
    id: 'physics',
    code: 'PH',
    nameAr: 'الفيزياء',
    nameEn: 'Physics',
    lightColor: '#06B6D4',
    darkColor: '#22D3EE',
    lightBg: 'rgba(6, 182, 212, 0.11)',
    darkBg: 'rgba(34, 211, 238, 0.16)',
    lightBorder: 'rgba(6, 182, 212, 0.34)',
    darkBorder: 'rgba(34, 211, 238, 0.42)',
    // Quantum Orbital Atom
    svgInner:
      '<ellipse cx="12" cy="12" rx="9" ry="3.8" transform="rotate(30 12 12)" stroke="currentColor" stroke-width="1.7" fill="none"/>' +
      '<ellipse cx="12" cy="12" rx="9" ry="3.8" transform="rotate(-30 12 12)" stroke="currentColor" stroke-width="1.7" fill="none"/>' +
      '<ellipse cx="12" cy="12" rx="9" ry="3.8" transform="rotate(90 12 12)" stroke="currentColor" stroke-width="1.5" fill="none" opacity="0.65"/>' +
      '<circle cx="12" cy="12" r="2.3" fill="currentColor"/>',
  },
  {
    id: 'english',
    code: 'EN',
    nameAr: 'اللغة الإنجليزية',
    nameEn: 'English',
    lightColor: '#DB2777',
    darkColor: '#F472B6',
    lightBg: 'rgba(219, 39, 119, 0.11)',
    darkBg: 'rgba(244, 114, 182, 0.16)',
    lightBorder: 'rgba(219, 39, 119, 0.34)',
    darkBorder: 'rgba(244, 114, 182, 0.42)',
    // Fountain Pen Nib + Open Literature Book
    svgInner:
      '<path d="M12 3l4.5 7.5-2.5 4.5h-4l-2.5-4.5L12 3z" fill="currentColor" opacity="0.2" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>' +
      '<line x1="12" y1="3" x2="12" y2="10.5" stroke="currentColor" stroke-width="1.6"/>' +
      '<circle cx="12" cy="11.2" r="1.2" fill="currentColor"/>' +
      '<path d="M5 19.5c2.2-1.2 4.6-1.2 7 0 2.4-1.2 4.8-1.2 7 0" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" fill="none"/>',
  },
  {
    id: 'french',
    code: 'FR',
    nameAr: 'اللغة الفرنسية',
    nameEn: 'Français (A1)',
    lightColor: '#0284C7',
    darkColor: '#38BDF8',
    lightBg: 'rgba(2, 132, 199, 0.11)',
    darkBg: 'rgba(56, 189, 248, 0.16)',
    lightBorder: 'rgba(2, 132, 199, 0.34)',
    darkBorder: 'rgba(56, 189, 248, 0.42)',
    // Eiffel Tower Silhouette Emblem
    svgInner:
      '<path d="M12 3v3m-1.5 0h3l1.3 6.5L18.5 20H15a3 3 0 00-6 0H5.5l3.7-7.5L10.5 6z" fill="currentColor" opacity="0.18" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>' +
      '<line x1="8.2" y1="12.5" x2="15.8" y2="12.5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>' +
      '<line x1="6.8" y1="16.2" x2="17.2" y2="16.2" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
  },
  {
    id: 'german',
    code: 'DE',
    nameAr: 'اللغة الألمانية',
    nameEn: 'Deutsch (A1)',
    lightColor: '#CA8A04',
    darkColor: '#FACC15',
    lightBg: 'rgba(202, 138, 4, 0.12)',
    darkBg: 'rgba(250, 204, 21, 0.16)',
    lightBorder: 'rgba(202, 138, 4, 0.36)',
    darkBorder: 'rgba(250, 204, 21, 0.42)',
    // Brandenburg Gate Classical Columns
    svgInner:
      '<path d="M4 9h16M5.5 6.5h13M9.5 4h5v2.5h-5V4z" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" fill="currentColor" opacity="0.22"/>' +
      '<path d="M6 9v10.5M10 9v10.5M14 9v10.5M18 9v10.5M3.5 19.5h17" stroke="currentColor" stroke-width="1.85" stroke-linecap="round"/>',
  },
  {
    id: 'cs',
    code: 'CS',
    nameAr: 'الكمبيوتر وتكنولوجيا المعلومات',
    nameEn: 'Computer Science',
    lightColor: '#4F46E5',
    darkColor: '#818CF8',
    lightBg: 'rgba(79, 70, 229, 0.11)',
    darkBg: 'rgba(129, 140, 248, 0.16)',
    lightBorder: 'rgba(79, 70, 229, 0.34)',
    darkBorder: 'rgba(129, 140, 248, 0.42)',
    // Microchip Processor + Code Brackets
    svgInner:
      '<rect x="6" y="6" width="12" height="12" rx="2.2" fill="currentColor" opacity="0.18" stroke="currentColor" stroke-width="1.8"/>' +
      '<path d="M9.5 10L7.8 12l1.7 2M14.5 10l1.7 2-1.7 2M12.6 9.5l-1.2 5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" fill="none"/>' +
      '<path d="M9 3v3M15 3v3M9 18v3M15 18v3M3 9h3M3 15h3M18 9h3M18 15h3" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
  },
  {
    id: 'social',
    code: 'SS',
    nameAr: 'الدراسات الاجتماعية',
    nameEn: 'Social Studies',
    lightColor: '#DC2626',
    darkColor: '#F87171',
    lightBg: 'rgba(220, 38, 38, 0.11)',
    darkBg: 'rgba(248, 113, 113, 0.16)',
    lightBorder: 'rgba(220, 38, 38, 0.34)',
    darkBorder: 'rgba(248, 113, 113, 0.42)',
    // Meridian Globe + Atlas Parallels
    svgInner:
      '<circle cx="12" cy="12" r="8.5" fill="currentColor" opacity="0.14" stroke="currentColor" stroke-width="1.85"/>' +
      '<ellipse cx="12" cy="12" rx="3.8" ry="8.5" stroke="currentColor" stroke-width="1.6" fill="none"/>' +
      '<path d="M4.2 9h15.6M4.2 15h15.6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>',
  },
  {
    id: 'arabic',
    code: 'AR',
    nameAr: 'اللغة العربية',
    nameEn: 'Arabic',
    lightColor: '#C026D3',
    darkColor: '#E879F9',
    lightBg: 'rgba(192, 38, 211, 0.11)',
    darkBg: 'rgba(232, 121, 249, 0.16)',
    lightBorder: 'rgba(192, 38, 211, 0.34)',
    darkBorder: 'rgba(232, 121, 249, 0.42)',
    // Calligraphy Reed Qalam + Flourish Ink Wave
    svgInner:
      '<path d="M19.5 4.5c-4.5 1-8.5 4.2-11.2 9.2l-1.8 4.8 4.8-1.8c5-2.7 8.2-6.7 9.2-11.2z" fill="currentColor" opacity="0.2" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>' +
      '<path d="M13 11l-6.5 7.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>' +
      '<path d="M4 20.5c3.2-1.4 6.8-.5 10.5-.2 2.2.2 4.1-.4 5.5-1.3" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" fill="none"/>',
  },
  {
    id: 'islamic',
    code: 'IS',
    nameAr: 'التربية الدينية الإسلامية',
    nameEn: 'Islamic Studies',
    lightColor: '#0D9488',
    darkColor: '#2DD4BF',
    lightBg: 'rgba(13, 148, 136, 0.11)',
    darkBg: 'rgba(45, 212, 191, 0.16)',
    lightBorder: 'rgba(13, 148, 136, 0.34)',
    darkBorder: 'rgba(45, 212, 191, 0.42)',
    // Geometric 8-Point Rub el Hizb Star + Crescent
    svgInner:
      '<rect x="6.5" y="6.5" width="11" height="11" fill="currentColor" opacity="0.16" stroke="currentColor" stroke-width="1.65"/>' +
      '<rect x="6.5" y="6.5" width="11" height="11" transform="rotate(45 12 12)" fill="currentColor" opacity="0.14" stroke="currentColor" stroke-width="1.65"/>' +
      '<path d="M13.6 9.6a3 3 0 100 4.8 2.4 2.4 0 110-4.8z" fill="currentColor"/>',
  },
  {
    id: 'capstone',
    code: 'CAP',
    nameAr: 'مشروع الكابستون (EDP)',
    nameEn: 'Capstone & EDP',
    lightColor: '#F43F5E',
    darkColor: '#FB7185',
    lightBg: 'rgba(244, 63, 94, 0.11)',
    darkBg: 'rgba(251, 113, 133, 0.16)',
    lightBorder: 'rgba(244, 63, 94, 0.34)',
    darkBorder: 'rgba(251, 113, 133, 0.42)',
    // Engineering Design Compass + Blueprint Triangle
    svgInner:
      '<circle cx="12" cy="5.5" r="2.1" fill="currentColor" opacity="0.28" stroke="currentColor" stroke-width="1.8"/>' +
      '<path d="M11 7.4L6.2 20M13 7.4L17.8 20M6.8 14.5h10.4" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>' +
      '<path d="M4.5 11.5a8.5 8.5 0 0015 0" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" fill="none" opacity="0.7"/>',
  },
] as const;

const SUBJECT_LOOKUP = new Map<string, SubjectBrand>();
for (const brand of SUBJECT_BRANDS) {
  SUBJECT_LOOKUP.set(brand.id, brand);
  SUBJECT_LOOKUP.set(brand.nameEn.toLowerCase(), brand);
  SUBJECT_LOOKUP.set(brand.nameAr.toLowerCase(), brand);
}
SUBJECT_LOOKUP.set('earth', SUBJECT_BRANDS[2]);
SUBJECT_LOOKUP.set('english c1', SUBJECT_BRANDS[6]);
SUBJECT_LOOKUP.set('islamic studies (البكالوريا)', SUBJECT_BRANDS[12]);
SUBJECT_LOOKUP.set('capstone', SUBJECT_BRANDS[13]);

export function getSubjectBrand(key: string): SubjectBrand {
  const normalized = String(key || '').trim().toLowerCase();
  return SUBJECT_LOOKUP.get(normalized) ?? SUBJECT_BRANDS[3];
}
