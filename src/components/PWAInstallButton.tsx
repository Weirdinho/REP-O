import React, { useEffect, useState } from 'react';
import { Download, WifiOff } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export const PWAInstallButton: React.FC<{ className?: string }> = ({ className = '' }) => {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  useEffect(() => {
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(standalone);
    setIsIOS(/iphone|ipad|ipod/i.test(window.navigator.userAgent));

    const onPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  if (isInstalled) return null;

  if (deferredPrompt) {
    return (
      <button
        type="button"
        onClick={async () => {
          await deferredPrompt.prompt();
          const choice = await deferredPrompt.userChoice;
          if (choice.outcome === 'accepted') {
            setIsInstalled(true);
            setDeferredPrompt(null);
          }
        }}
        className={`inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-black/15 px-3.5 py-2 text-xs font-semibold text-[#111412] transition hover:bg-black/5 dark:border-white/15 dark:text-[#F4F6F2] dark:hover:bg-white/5 whitespace-nowrap shrink-0 ${className}`}
      >
        <Download className="h-4 w-4 text-[#B7F36B]" />
        <span>Install App</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={`inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-black/15 px-3.5 py-2 text-xs font-semibold text-[#111412] transition hover:bg-black/5 dark:border-white/15 dark:text-[#F4F6F2] dark:hover:bg-white/5 whitespace-nowrap shrink-0 ${className}`}
        >
          <Download className="h-4 w-4 text-[#B7F36B]" />
          <span>Install on iOS</span>
        </button>
        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
            <div className="w-full max-w-sm rounded-2xl border border-white/10 bg-[#151917] p-6 text-[#F4F6F2]">
              <h3 className="font-display text-lg font-bold">Install REPWISE on iOS</h3>
              <p className="mt-2 text-sm text-[#929B94]">
                Tap Share in Safari, then choose Add to Home Screen to launch REPWISE like a native app.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full rounded-xl bg-[#B7F36B] py-2.5 text-sm font-semibold text-[#0B0D0C]"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};

export const OfflineIndicator: React.FC = () => {
  const [online, setOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true);

  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);

  if (online) return null;

  return (
    <div className="pointer-events-none fixed left-1/2 top-[calc(var(--app-header)+1.25rem)] z-50 flex -translate-x-1/2 items-center gap-2 rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-semibold text-black shadow-lg lg:top-[calc(1rem+var(--sat))]" role="status">
      <WifiOff className="h-4 w-4" />
      <span>You are offline</span>
    </div>
  );
};
