import React from 'react';
import type { ChessPieceKind } from '../utils/chessRanking';

interface ChessPieceIconProps {
  piece: ChessPieceKind;
  className?: string;
  color?: string;
}

/**
 * Custom crisp geometric SVG chess emblems for the 7 Chess × STEM tiers.
 */
export const ChessPieceIcon: React.FC<ChessPieceIconProps> = ({
  piece,
  className = 'w-5 h-5',
  color = 'currentColor',
}) => {
  switch (piece) {
    case 'pawn':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <circle cx="12" cy="7" r="3.2" fill={color} />
          <path
            d="M9.5 11.2h5l1.2 5.3H8.3l1.2-5.3Z"
            fill={color}
            fillOpacity="0.88"
          />
          <rect x="6.5" y="17.5" width="11" height="2.4" rx="1.2" fill={color} />
        </svg>
      );

    case 'knight':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path
            d="M8.5 17.5V14c0-1.1.7-2 1.7-2.4l1.1-.4-1.8-.9c-.8-.4-1.2-1.3-.9-2.2l.8-2.3c.3-.8 1-1.3 1.9-1.3h1.6l1.3-1.4c.5-.5 1.3-.2 1.4.5l.3 2c1.4 1.2 2.1 2.9 2.1 4.9v7H8.5Z"
            fill={color}
          />
          <circle cx="13.2" cy="7.5" r="0.9" fill="#FFFFFF" />
          <rect x="6" y="18.2" width="12" height="2.4" rx="1.2" fill={color} />
        </svg>
      );

    case 'bishop':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <circle cx="12" cy="4.2" r="1.5" fill={color} />
          <path
            d="M12 6.5c-2.6 1.6-4.1 4.1-3.5 6.8l.8 3.7h5.4l.8-3.7c.6-2.7-.9-5.2-3.5-6.8Z"
            fill={color}
          />
          <path d="M10.4 9.7l3.2 2.3" stroke="#FFFFFF" strokeWidth="1.4" strokeLinecap="round" />
          <rect x="6.2" y="18" width="11.6" height="2.4" rx="1.2" fill={color} />
        </svg>
      );

    case 'rook':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path
            d="M6.8 5h2.2v2.2h2V5h2v2.2h2V5h2.2v4.6l-1.3 1.2v6.2H8.1v-6.2L6.8 9.6V5Z"
            fill={color}
          />
          <rect x="5.8" y="18" width="12.4" height="2.4" rx="1.2" fill={color} />
        </svg>
      );

    case 'queen':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <circle cx="5.2" cy="7" r="1.2" fill={color} />
          <circle cx="9.2" cy="5.2" r="1.3" fill={color} />
          <circle cx="14.8" cy="5.2" r="1.3" fill={color} />
          <circle cx="18.8" cy="7" r="1.2" fill={color} />
          <path
            d="M5.6 9.2l2.9 3.6 1.1-5.2L12 12l2.4-4.4 1.1 5.2 2.9-3.6-1.4 8H7l-1.4-8Z"
            fill={color}
          />
          <rect x="6" y="18" width="12" height="2.4" rx="1.2" fill={color} />
        </svg>
      );

    case 'king':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path d="M12 3v4M10.2 5h3.6" stroke={color} strokeWidth="1.9" strokeLinecap="round" />
          <path
            d="M7.2 17.2l-1.4-6.3c-.2-1 .5-1.9 1.5-1.9h9.4c1 0 1.7.9 1.5 1.9l-1.4 6.3H7.2Z"
            fill={color}
          />
          <rect x="5.8" y="18.2" width="12.4" height="2.4" rx="1.2" fill={color} />
        </svg>
      );

    case 'grandmaster':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id="gm-crown-grad" x1="3" y1="4" x2="21" y2="20" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#4F46E5" />
              <stop offset="55%" stopColor="#818CF8" />
              <stop offset="100%" stopColor="#F59E0B" />
            </linearGradient>
          </defs>
          <path
            d="M3.8 8.6l4.1 3.7L12 5.4l4.1 6.9 4.1-3.7-1.7 8.8H5.5L3.8 8.6Z"
            fill="url(#gm-crown-grad)"
          />
          <circle cx="12" cy="4.2" r="1.4" fill="#F59E0B" />
          <circle cx="3.8" cy="7.5" r="1.1" fill="#4F46E5" />
          <circle cx="20.2" cy="7.5" r="1.1" fill="#F59E0B" />
          <rect x="5.5" y="18.2" width="13" height="2.4" rx="1.2" fill="url(#gm-crown-grad)" />
        </svg>
      );
  }
};
