import React, { useEffect, useRef, useState } from 'react';
import { Download, PlusSquare, Share, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, isAndroid, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const [dismissedAuto, setDismissedAuto] = useState(false);
  const autoPromptTriggeredRef = useRef(false);

  // iPhone / iPad: Show installation instructions automatically on screen when not installed
  useEffect(() => {
    if (!isInstalled && isIOS && !dismissedAuto) {
      setShowIOSGuide(true);
    }
  }, [isInstalled, isIOS, dismissedAuto]);

  // Android: Automatically trigger the native PWA install prompt on first user tap when ready
  useEffect(() => {
    if (isInstalled || !isInstallable || !isAndroid || dismissedAuto) return;

    const triggerOnceOnGesture = () => {
      if (autoPromptTriggeredRef.current) return;
      autoPromptTriggeredRef.current = true;
      void install();
      window.removeEventListener('pointerdown', triggerOnceOnGesture);
    };

    window.addEventListener('pointerdown', triggerOnceOnGesture, { once: true });
    return () => {
      window.removeEventListener('pointerdown', triggerOnceOnGesture);
    };
  }, [isInstalled, isInstallable, isAndroid, dismissedAuto, install]);

  if (isInstalled) {
    return null;
  }

  return (
    <>
      {isInstallable && (
        <button
          type="button"
          onClick={() => void install()}
          className="h-10 px-3.5 inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"
        >
          <Download className="w-4 h-4" />
          <span>Yükle</span>
        </button>
      )}

      {!isInstallable && isIOS && (
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="h-10 px-3 inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/50 bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-200 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
        >
          <Smartphone className="w-4 h-4" />
          <span>iPhone&apos;a Yükle</span>
        </button>
      )}

      {/* Android floating instant install banner when installable */}
      {isInstallable && isAndroid && !dismissedAuto && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 w-[calc(100%-2rem)] max-w-md rounded-2xl bg-[#11192C] border border-emerald-500/40 p-4 shadow-2xl flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-sm font-bold text-white truncate">
              DX-Ball 3D Uygulamasını Yükle
            </div>
            <div className="text-xs text-slate-300 truncate">
              Ana ekrana ekleyerek tam ekran ve çevrimdışı oyna.
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void install()}
              className="px-3.5 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold whitespace-nowrap cursor-pointer"
            >
              Otomatik Yükle
            </button>
            <button
              type="button"
              onClick={() => setDismissedAuto(true)}
              aria-label="Kapat"
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* iPhone / iPad Automatic On-Screen Installation Guide */}
      {showIOSGuide && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-md rounded-2xl bg-[#11192C] border border-cyan-500/40 p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-3 mb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-cyan-500/15 border border-cyan-400/30 flex items-center justify-center shrink-0">
                  <Smartphone className="w-5 h-5 text-cyan-300" />
                </div>
                <div>
                  <h3 className="font-display text-lg font-bold text-white">
                    iPhone&apos;a Uygulama Olarak Yükle
                  </h3>
                  <p className="text-xs text-slate-400">
                    Tam ekran ve çevrimdışı oyun deneyimi için:
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowIOSGuide(false);
                  setDismissedAuto(true);
                }}
                aria-label="Talimatı Kapat"
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <ol className="space-y-3 text-sm text-slate-200 my-4">
              <li className="flex items-start gap-3">
                <span className="w-6 h-6 rounded-full bg-slate-800 border border-slate-700 font-mono text-xs font-bold flex items-center justify-center shrink-0 mt-0.5 text-cyan-300">
                  1
                </span>
                <span>
                  Safari alt çubuğundaki{' '}
                  <span className="inline-flex items-center gap-1 font-semibold text-cyan-300">
                    <Share className="w-3.5 h-3.5" /> Paylaş
                  </span>{' '}
                  simgesine dokun.
                </span>
              </li>
              <li className="flex items-start gap-3">
                <span className="w-6 h-6 rounded-full bg-slate-800 border border-slate-700 font-mono text-xs font-bold flex items-center justify-center shrink-0 mt-0.5 text-cyan-300">
                  2
                </span>
                <span>
                  Menüde aşağı kaydır ve{' '}
                  <span className="inline-flex items-center gap-1 font-semibold text-emerald-300">
                    <PlusSquare className="w-3.5 h-3.5" /> Ana Ekrana Ekle
                  </span>{' '}
                  seçeneğine dokun.
                </span>
              </li>
              <li className="flex items-start gap-3">
                <span className="w-6 h-6 rounded-full bg-slate-800 border border-slate-700 font-mono text-xs font-bold flex items-center justify-center shrink-0 mt-0.5 text-cyan-300">
                  3
                </span>
                <span>
                  Sağ üstten <strong className="text-white">Ekle</strong> butonuna
                  basarak oyunu ana ekranından başlat.
                </span>
              </li>
            </ol>

            <button
              type="button"
              onClick={() => {
                setShowIOSGuide(false);
                setDismissedAuto(true);
              }}
              className="w-full py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-display font-bold text-sm transition-colors cursor-pointer"
            >
              Anladım, Oyuna Dön
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="fixed bottom-4 left-4 z-40 inline-flex items-center gap-2 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white shadow-lg">
      <WifiOff className="w-3.5 h-3.5" />
      <span>Çevrimdışı Mod · Önbellekten çalışıyor</span>
    </div>
  );
};
