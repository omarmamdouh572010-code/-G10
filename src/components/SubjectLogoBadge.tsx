import React from 'react';
import { getSubjectBrand } from '../utils/subjects';

interface SubjectLogoBadgeProps {
  subjectKey: string;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_CLASSES: Record<'xs' | 'sm' | 'md' | 'lg', { box: string; icon: string }> = {
  xs: { box: 'w-5 h-5 rounded-md', icon: 'w-3.5 h-3.5' },
  sm: { box: 'w-8 h-8 rounded-lg', icon: 'w-4 h-4' },
  md: { box: 'w-10 h-10 rounded-xl', icon: 'w-5 h-5' },
  lg: { box: 'w-12 h-12 rounded-xl', icon: 'w-6 h-6' },
};

function renderSubjectSvgGlyph(id: string, className: string): React.ReactNode {
  switch (id) {
    case 'biology':
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M8 3c0 4.2 8 4.8 8 9s-8 4.8-8 9" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          <path d="M16 3c0 4.2-8 4.8-8 9s8 4.8 8 9" stroke="currentColor" strokeWidth="2" strokeLinecap="round" opacity="0.65" />
          <line x1="9" y1="6.5" x2="15" y2="6.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          <line x1="9.5" y1="12" x2="14.5" y2="12" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          <line x1="9" y1="17.5" x2="15" y2="17.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          <circle cx="19" cy="6" r="2.2" fill="currentColor" opacity="0.28" />
          <path d="M18 7c1.6-2.2 3.5-2.5 3.5-2.5S21.2 7 19 8.2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'chemistry':
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M9 3h6M10 3v5.4L5.2 17.6A2.2 2.2 0 007.1 21h9.8a2.2 2.2 0 001.9-3.4L14 8.4V3" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M7.3 15h9.4l1.5 2.8a1.4 1.4 0 01-1.2 2.2H7a1.4 1.4 0 01-1.2-2.2L7.3 15z" fill="currentColor" opacity="0.24" />
          <circle cx="10.5" cy="17.5" r="1.1" fill="currentColor" />
          <circle cx="14.2" cy="16.2" r="0.9" fill="currentColor" />
          <circle cx="12.5" cy="12.5" r="0.9" fill="currentColor" opacity="0.75" />
        </svg>
      );
    case 'geology':
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M3 18.5L9.5 7l4.5 7 2.8-3.8L21 18.5H3z" fill="currentColor" opacity="0.18" stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round" />
          <path d="M6.5 14.5c2.5 1 4.5-1 7 0s3.8 1 5.5 0" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" opacity="0.8" />
          <path d="M16 4l2 2-2 2-2-2 2-2z" fill="currentColor" opacity="0.85" />
        </svg>
      );
    case 'mechanics':
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <circle cx="10.5" cy="13.5" r="3.2" fill="currentColor" opacity="0.22" stroke="currentColor" strokeWidth="1.8" />
          <path d="M10.5 7.5v1.6m0 8.8v1.6M4.5 13.5h1.6m8.8 0h1.6M6.3 9.3l1.1 1.1m6.2 6.2l1.1 1.1m0-8.4l-1.1 1.1m-6.2 6.2l-1.1 1.1" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
          <path d="M15 4.5h5v5m0-5l-5.5 5.5" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'physics':
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <ellipse cx="12" cy="12" rx="9" ry="3.8" transform="rotate(30 12 12)" stroke="currentColor" strokeWidth="1.7" />
          <ellipse cx="12" cy="12" rx="9" ry="3.8" transform="rotate(-30 12 12)" stroke="currentColor" strokeWidth="1.7" />
          <ellipse cx="12" cy="12" rx="9" ry="3.8" transform="rotate(90 12 12)" stroke="currentColor" strokeWidth="1.5" opacity="0.65" />
          <circle cx="12" cy="12" r="2.3" fill="currentColor" />
        </svg>
      );
    case 'english':
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M12 3l4.5 7.5-2.5 4.5h-4l-2.5-4.5L12 3z" fill="currentColor" opacity="0.2" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
          <line x1="12" y1="3" x2="12" y2="10.5" stroke="currentColor" strokeWidth="1.6" />
          <circle cx="12" cy="11.2" r="1.2" fill="currentColor" />
          <path d="M5 19.5c2.2-1.2 4.6-1.2 7 0 2.4-1.2 4.8-1.2 7 0" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
        </svg>
      );
    case 'french':
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M12 3v3m-1.5 0h3l1.3 6.5L18.5 20H15a3 3 0 00-6 0H5.5l3.7-7.5L10.5 6z" fill="currentColor" opacity="0.18" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
          <line x1="8.2" y1="12.5" x2="15.8" y2="12.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
          <line x1="6.8" y1="16.2" x2="17.2" y2="16.2" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      );
    case 'german':
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M4 9h16M5.5 6.5h13M9.5 4h5v2.5h-5V4z" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="currentColor" opacity="0.22" />
          <path d="M6 9v10.5M10 9v10.5M14 9v10.5M18 9v10.5M3.5 19.5h17" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" />
        </svg>
      );
    case 'cs':
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <rect x="6" y="6" width="12" height="12" rx="2.2" fill="currentColor" opacity="0.18" stroke="currentColor" strokeWidth="1.8" />
          <path d="M9.5 10L7.8 12l1.7 2M14.5 10l1.7 2-1.7 2M12.6 9.5l-1.2 5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M9 3v3M15 3v3M9 18v3M15 18v3M3 9h3M3 15h3M18 9h3M18 15h3" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
        </svg>
      );
    case 'social':
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <circle cx="12" cy="12" r="8.5" fill="currentColor" opacity="0.14" stroke="currentColor" strokeWidth="1.85" />
          <ellipse cx="12" cy="12" rx="3.8" ry="8.5" stroke="currentColor" strokeWidth="1.6" />
          <path d="M4.2 9h15.6M4.2 15h15.6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );
    case 'arabic':
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M19.5 4.5c-4.5 1-8.5 4.2-11.2 9.2l-1.8 4.8 4.8-1.8c5-2.7 8.2-6.7 9.2-11.2z" fill="currentColor" opacity="0.2" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
          <path d="M13 11l-6.5 7.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          <path d="M4 20.5c3.2-1.4 6.8-.5 10.5-.2 2.2.2 4.1-.4 5.5-1.3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );
    case 'islamic':
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <rect x="6.5" y="6.5" width="11" height="11" fill="currentColor" opacity="0.16" stroke="currentColor" strokeWidth="1.65" />
          <rect x="6.5" y="6.5" width="11" height="11" transform="rotate(45 12 12)" fill="currentColor" opacity="0.14" stroke="currentColor" strokeWidth="1.65" />
          <path d="M13.6 9.6a3 3 0 100 4.8 2.4 2.4 0 110-4.8z" fill="currentColor" />
        </svg>
      );
    case 'math':
    default:
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <rect x="3.5" y="3.5" width="17" height="17" rx="3" fill="currentColor" opacity="0.12" stroke="currentColor" strokeWidth="1.6" />
          <path d="M7.5 9.5h9M10 9.5v6.5c0 .9-.4 1.5-1.2 1.8M14.5 9.5v5.6c0 1.2.6 1.7 1.6 1.7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="17" cy="6.8" r="1" fill="currentColor" />
        </svg>
      );
  }
}

export const SubjectLogoBadge: React.FC<SubjectLogoBadgeProps> = ({
  subjectKey,
  size = 'md',
  className = '',
}) => {
  const brand = getSubjectBrand(subjectKey);
  const dims = SIZE_CLASSES[size];

  return (
    <span
      title={brand.nameAr}
      className={`subject-badge-themed inline-flex items-center justify-center shrink-0 border transition-transform duration-150 ${dims.box} ${className}`}
      style={
        {
          '--s-light': brand.lightColor,
          '--s-dark': brand.darkColor,
          '--s-bg-light': brand.lightBg,
          '--s-bg-dark': brand.darkBg,
          '--s-bd-light': brand.lightBorder,
          '--s-bd-dark': brand.darkBorder,
        } as React.CSSProperties
      }
    >
      {renderSubjectSvgGlyph(brand.id, dims.icon)}
    </span>
  );
};
