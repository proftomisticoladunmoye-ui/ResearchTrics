'use client';

import { useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const DISMISS_KEY = 'rt-install-dismissed-at';
const DISMISS_DAYS = 30;

/** True when the app is already running as an installed PWA (any platform). */
function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    window.matchMedia?.('(display-mode: window-controls-overlay)').matches ||
    // iOS Safari
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

function recentlyDismissed(): boolean {
  try {
    const at = Number(localStorage.getItem(DISMISS_KEY) ?? '0');
    return at > 0 && Date.now() - at < DISMISS_DAYS * 24 * 60 * 60 * 1000;
  } catch {
    return false;
  }
}

function isIos(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /iphone|ipad|ipod/i.test(navigator.userAgent) && !/crios|fxios/i.test(navigator.userAgent);
}

/**
 * Install-as-app prompt. Shows a small banner only when the app is actually
 * installable and NOT already installed — so an installed user never sees it
 * again. Dismissal is remembered for 30 days. On iOS (no beforeinstallprompt),
 * shows the manual "Add to Home Screen" hint instead.
 */
export function InstallPrompt() {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [show, setShow] = useState(false);
  const [iosHint, setIosHint] = useState(false);

  useEffect(() => {
    if (isStandalone() || recentlyDismissed()) return;

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferred(e as BeforeInstallPromptEvent);
      setShow(true);
    };
    const onInstalled = () => {
      setShow(false);
      setDeferred(null);
      try {
        localStorage.setItem(DISMISS_KEY, String(Date.now()));
      } catch {
        /* ignore */
      }
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);

    // iOS gives no beforeinstallprompt — offer the manual hint after a short delay.
    let iosTimer: ReturnType<typeof setTimeout> | undefined;
    if (isIos()) iosTimer = setTimeout(() => setIosHint(true), 2500);

    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
      if (iosTimer) clearTimeout(iosTimer);
    };
  }, []);

  function dismiss() {
    setShow(false);
    setIosHint(false);
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      /* ignore */
    }
  }

  async function install() {
    if (!deferred) return;
    await deferred.prompt();
    await deferred.userChoice.catch(() => undefined);
    setShow(false);
    setDeferred(null);
  }

  if (!show && !iosHint) return null;

  return (
    <div
      role="dialog"
      aria-label="Install ResearchTrics"
      className="fixed inset-x-3 bottom-20 z-50 mx-auto max-w-md rounded-xl border border-rt-border bg-rt-white p-4 shadow-xl md:bottom-6 md:left-auto md:right-6 md:mx-0"
    >
      <div className="flex items-start gap-3">
        <img src="/icon-192.png" alt="" width={40} height={40} className="h-10 w-10 rounded-lg" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-rt-text">Install ResearchTrics</p>
          {iosHint ? (
            <p className="mt-1 text-xs text-rt-muted">
              Tap the Share button, then <strong>“Add to Home Screen”</strong> to keep ResearchTrics one tap away.
            </p>
          ) : (
            <p className="mt-1 text-xs text-rt-muted">
              Add the app to your device for one-tap access to your metrics, bulletins and alerts — works offline-ready and feels native.
            </p>
          )}
          <div className="mt-3 flex items-center gap-2">
            {!iosHint ? (
              <button
                onClick={install}
                className="rounded-md bg-rt-blue px-3 py-1.5 text-xs font-semibold text-rt-white hover:bg-rt-blue-dark"
              >
                Install
              </button>
            ) : null}
            <button onClick={dismiss} className="rounded-md px-3 py-1.5 text-xs font-medium text-rt-muted hover:text-rt-text">
              Not now
            </button>
          </div>
        </div>
        <button onClick={dismiss} aria-label="Dismiss" className="-mr-1 -mt-1 shrink-0 p-1 text-rt-muted hover:text-rt-text">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
            <path d="M18 6 6 18M6 6l12 12" />
          </svg>
        </button>
      </div>
    </div>
  );
}
