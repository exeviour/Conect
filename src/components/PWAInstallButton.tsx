import { useState } from 'react';
import { Download, PlusSquare, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'header' | 'sidebar';
}

export function PWAInstallButton({ variant = 'header' }: PWAInstallButtonProps) {
  const { canInstall, isInstalled, isIOS, install } = usePWAInstall();
  const [showIosGuide, setShowIosGuide] = useState(false);

  if (isInstalled || (!canInstall && !isIOS)) {
    return null;
  }

  const handleClick = () => {
    if (canInstall) {
      void install();
    } else if (isIOS) {
      setShowIosGuide(true);
    }
  };

  return (
    <>
      {variant === 'sidebar' ? (
        <button
          type="button"
          onClick={handleClick}
          className="mt-3 w-full h-11 px-3.5 rounded-xl bg-[#1f3a1a] hover:bg-[#1c7c0f] text-[#9fe08f] hover:text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
        >
          <Download className="w-4 h-4 shrink-0" />
          <span>Install app</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={handleClick}
          className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-[#1c7c0f] hover:bg-[#229613] text-white text-xs font-semibold transition-colors cursor-pointer shrink-0"
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          <span>Install</span>
        </button>
      )}

      {showIosGuide && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-end sm:items-center justify-center p-4"
          onClick={() => setShowIosGuide(false)}
        >
          <div
            className="w-full max-w-sm bg-[#202124] border border-[#34373c] rounded-2xl p-5 text-[#e8e9eb] space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-white">Install Conect</h2>
              <button
                type="button"
                onClick={() => setShowIosGuide(false)}
                aria-label="Close"
                className="w-8 h-8 rounded-full flex items-center justify-center text-[#b0b3b8] hover:bg-[#2a2c30] hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-sm text-[#c8ccd0]">
              <p className="flex items-center gap-2.5">
                <span className="w-7 h-7 rounded-lg bg-[#2a2c30] flex items-center justify-center shrink-0 text-[#9fe08f]">
                  <Share className="w-4 h-4" />
                </span>
                <span>
                  Tap <strong className="text-white">Share</strong> in Safari.
                </span>
              </p>
              <p className="flex items-center gap-2.5">
                <span className="w-7 h-7 rounded-lg bg-[#2a2c30] flex items-center justify-center shrink-0 text-[#9fe08f]">
                  <PlusSquare className="w-4 h-4" />
                </span>
                <span>
                  Choose <strong className="text-white">Add to Home Screen</strong>.
                </span>
              </p>
            </div>

            <button
              type="button"
              onClick={() => setShowIosGuide(false)}
              className="w-full h-10 rounded-xl bg-[#1c7c0f] hover:bg-[#229613] text-white text-sm font-semibold cursor-pointer"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
}
