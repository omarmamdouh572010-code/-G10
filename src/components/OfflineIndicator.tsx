import React from 'react';
import { WifiOff } from 'lucide-react';
import { useAppLanguage } from '../hooks/useAppLanguage';
import { useOnlineStatus } from '../hooks/usePWAInstall';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  const { t } = useAppLanguage();

  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-4 left-4 right-4 sm:right-auto max-w-[calc(100vw-2rem)] z-50 flex items-center gap-2 border border-[var(--accent)] bg-[var(--surface)] text-[var(--ink)] px-3.5 py-2 rounded-xl text-xs font-semibold shadow-md"
    >
      <WifiOff className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" strokeWidth={1.7} aria-hidden="true" />
      <span className="leading-snug">
        {t(
          "You're offline — saved data is still available",
          'أنت غير متصل — بياناتك المحفوظة لا تزال متاحة',
        )}
      </span>
    </div>
  );
};
