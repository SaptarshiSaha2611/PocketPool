import { useState } from 'react';
import { Download, MoreVertical, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [guideOpen, setGuideOpen] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = () => {
    if (isInstallable) {
      void install();
      return;
    }
    setGuideOpen(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-[#0D6E5C] bg-[#ECF5F3] hover:bg-[#DDF0EC] border border-[#0D6E5C]/15 rounded-lg transition-colors cursor-pointer"
      >
        {isInstallable ? (
          <Download className="w-3.5 h-3.5 shrink-0" />
        ) : (
          <Smartphone className="w-3.5 h-3.5 shrink-0" />
        )}
        <span className="truncate">
          {isInstallable ? 'Install app' : isIOS ? 'Install on iPhone' : 'Install mobile app'}
        </span>
      </button>

      {guideOpen && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/45 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="install-guide-title"
        >
          <div className="w-full max-w-sm bg-white border border-slate-200 rounded-xl shadow-lg p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3
                  id="install-guide-title"
                  className="font-display text-base font-semibold text-slate-900"
                >
                  Install PocketPool
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Add PocketPool to your home screen for full-screen mobile access.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setGuideOpen(false)}
                aria-label="Close install instructions"
                className="p-1 text-slate-400 hover:text-slate-700 rounded-md cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3 text-sm text-slate-700">
              <div
                className={`p-3 rounded-lg border ${
                  isIOS
                    ? 'border-[#0D6E5C]/30 bg-[#ECF5F3]/60'
                    : 'border-slate-200 bg-slate-50/70'
                }`}
              >
                <p className="text-xs font-semibold text-slate-900 mb-1.5">iPhone / iPad (Safari)</p>
                <ol className="text-xs text-slate-600 space-y-1.5 list-decimal list-inside">
                  <li>
                    Open this app directly in <strong>Safari</strong>.
                  </li>
                  <li>
                    Tap the{' '}
                    <span className="inline-flex items-center gap-0.5 font-medium text-slate-900">
                      Share <Share className="w-3 h-3 inline" />
                    </span>{' '}
                    button in the toolbar.
                  </li>
                  <li>
                    Scroll down and tap <strong>Add to Home Screen</strong>, then tap{' '}
                    <strong>Add</strong>.
                  </li>
                </ol>
              </div>

              <div
                className={`p-3 rounded-lg border ${
                  !isIOS
                    ? 'border-[#0D6E5C]/30 bg-[#ECF5F3]/60'
                    : 'border-slate-200 bg-slate-50/70'
                }`}
              >
                <p className="text-xs font-semibold text-slate-900 mb-1.5">Android (Chrome)</p>
                <ol className="text-xs text-slate-600 space-y-1.5 list-decimal list-inside">
                  <li>
                    Open this app directly in <strong>Chrome</strong>.
                  </li>
                  <li>
                    Tap the{' '}
                    <span className="inline-flex items-center gap-0.5 font-medium text-slate-900">
                      menu <MoreVertical className="w-3 h-3 inline" />
                    </span>{' '}
                    icon in the top-right corner.
                  </li>
                  <li>
                    Tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.
                  </li>
                </ol>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setGuideOpen(false)}
              className="mt-4 w-full py-2 text-sm font-medium text-white bg-[#0D6E5C] hover:bg-[#0A5748] rounded-lg transition-colors cursor-pointer"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
}
