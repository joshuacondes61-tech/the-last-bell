import { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs text-stone-100 hover:text-white border border-red-500/45 bg-red-950/60 hover:bg-red-900/70 transition-colors"
      >
        <Download className="w-3.5 h-3.5 text-red-400" />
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
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs text-stone-200 hover:text-white border border-white/15 bg-black/40 hover:bg-white/10 transition-colors"
        >
          <Download className="w-3.5 h-3.5 text-red-400" />
          <span>Install App</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
            <div className="w-full max-w-sm bg-[#111318] border border-white/15 p-6 shadow-2xl space-y-4">
              <div className="flex items-start justify-between gap-3">
                <h3 className="font-display text-lg font-bold text-stone-100">
                  Install on iPhone / iPad
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Close install instructions"
                  className="text-stone-400 hover:text-white p-1"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <ol className="text-sm text-stone-300 space-y-2.5 leading-relaxed">
                <li className="flex items-start gap-2.5">
                  <span className="font-mono-tabular text-red-400 font-semibold">1.</span>
                  <span>
                    Tap the <strong className="text-stone-100 inline-flex items-center gap-1">Share <Share className="w-3.5 h-3.5" /></strong> button in Safari&apos;s toolbar.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="font-mono-tabular text-red-400 font-semibold">2.</span>
                  <span>
                    Scroll down and select <strong className="text-stone-100">Add to Home Screen</strong>.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="font-mono-tabular text-red-400 font-semibold">3.</span>
                  <span>
                    Tap <strong className="text-stone-100">Add</strong> to launch THE LAST BELL fullscreen like an app.
                  </span>
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full py-2.5 text-sm bg-red-800 hover:bg-red-700 text-stone-50 font-medium transition-colors"
              >
                Got It
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}
