import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/usePWAInstall';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-4 left-4 z-50 flex items-center gap-2 border border-[var(--accent)] bg-[var(--surface)] text-[var(--ink)] px-3.5 py-2 text-xs font-semibold"
    >
      <WifiOff className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" strokeWidth={1.7} aria-hidden="true" />
      <span>أنت غير متصل بالإنترنت — يتم استخدام البيانات المحفوظة</span>
    </div>
  );
};
