import React, { useEffect, useState } from 'react';

export function useOnlineStatus() {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  return isOnline;
}

export const OfflineIndicator: React.FC<{ lang: 'uk' | 'ru' }> = ({ lang }) => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-16 left-4 z-[650] flex items-center gap-2 rounded-lg bg-amber-600/95 border border-amber-400/50 px-3 py-1.5 text-xs font-medium text-white shadow-xl backdrop-blur-md"
    >
      <span className="h-2 w-2 rounded-full bg-white animate-pulse" />
      <span>
        {lang === 'uk'
          ? 'Офлайн-режим — використовуються кешовані дані мапи'
          : 'Офлайн-режим — используются кешированные данные карты'}
      </span>
    </div>
  );
};
