import { useEffect, useState } from 'react';
import { getRedirectResult, signInWithPopup, signInWithRedirect } from 'firebase/auth';
import { Film, MessageCircle, ShoppingBag, Users } from 'lucide-react';
import { auth, getFriendlyError, googleProvider } from '../lib/firebase';
import { PWAInstallButton } from './PWAInstallButton';

const REDIRECT_FLAG = 'conect_auth_redirect_pending';

function isStandalonePWA(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (window.navigator as { standalone?: boolean }).standalone === true
  );
}

export function AuthGate() {
  const [busy, setBusy] = useState(false);
  const [checkingRedirect, setCheckingRedirect] = useState(true);
  const [error, setError] = useState('');

  const isTopLevel =
    typeof window !== 'undefined' && window.self === window.top;

  useEffect(() => {
    let active = true;
    void getRedirectResult(auth)
      .then((result) => {
        if (!active) return;
        const wasPending = sessionStorage.getItem(REDIRECT_FLAG) === '1';
        sessionStorage.removeItem(REDIRECT_FLAG);
        if (wasPending && !result && !auth.currentUser) {
          setError(
            'Sign-in did not complete after returning to the app. Please make sure the latest update is live and "https://conect-phi.vercel.app/__/auth/handler" is added to Authorized redirect URIs in Google Cloud.'
          );
        }
      })
      .catch((err) => {
        if (!active) return;
        sessionStorage.removeItem(REDIRECT_FLAG);
        setError(getFriendlyError(err, 'Could not finish sign-in. Please try again.'));
      })
      .finally(() => {
        if (active) setCheckingRedirect(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const startRedirect = async () => {
    sessionStorage.setItem(REDIRECT_FLAG, '1');
    try {
      await signInWithRedirect(auth, googleProvider);
    } catch (redirectErr) {
      sessionStorage.removeItem(REDIRECT_FLAG);
      setError(
        getFriendlyError(redirectErr, 'Could not start redirect sign-in. Please try again.')
      );
      setBusy(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setBusy(true);
    setError('');

    // Installed standalone PWAs on mobile handle same-origin redirects much more reliably than pop-ups
    if (isTopLevel && isStandalonePWA() && window.location.hostname === 'conect-phi.vercel.app') {
      await startRedirect();
      return;
    }

    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code =
        err && typeof err === 'object' && 'code' in err
          ? String((err as { code?: unknown }).code || '')
          : '';
      if (
        isTopLevel &&
        (code === 'auth/popup-blocked' ||
          code === 'auth/operation-not-supported-in-this-environment')
      ) {
        await startRedirect();
        return;
      }
      setError(getFriendlyError(err, 'Could not sign in right now. Please try again.'));
    } finally {
      setBusy(false);
    }
  };

  const handleRedirectSignIn = async () => {
    setBusy(true);
    setError('');
    await startRedirect();
  };

  return (
    <div className="min-h-dvh bg-[var(--c-canvas)] text-[var(--c-text)] flex flex-col items-center justify-center px-5 py-10">
      <div className="w-full max-w-md space-y-8">
        <div className="text-center space-y-3">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-[#1c7c0f] flex items-center justify-center shadow-lg">
            <img src="/icon.svg" alt="Conect" className="w-16 h-16 rounded-2xl" />
          </div>
          <h1 className="text-3xl font-extrabold tracking-tight text-[var(--c-accent-text)]">Conect</h1>
          <p className="text-sm text-[var(--c-text-muted)] max-w-xs mx-auto leading-relaxed">
            Share feeds and reels, find friends, message and call live, and buy or sell with real people across devices.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          {[
            { icon: Users, label: 'Real friends' },
            { icon: Film, label: 'Shared reels' },
            { icon: MessageCircle, label: 'Live chat & calls' },
            { icon: ShoppingBag, label: 'Marketplace' },
          ].map(({ icon: Icon, label }) => (
            <div
              key={label}
              className="bg-[var(--c-surface)] border border-[var(--c-line)]/80 rounded-2xl p-3.5 flex items-center gap-2.5"
            >
              <span className="w-9 h-9 rounded-xl bg-[var(--c-accent-soft)] text-[var(--c-accent-text)] flex items-center justify-center shrink-0">
                <Icon className="w-4 h-4" />
              </span>
              <span className="text-xs font-semibold text-[var(--c-text)]">{label}</span>
            </div>
          ))}
        </div>

        <div className="space-y-3">
          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={busy || (checkingRedirect && typeof window !== 'undefined' && sessionStorage.getItem(REDIRECT_FLAG) === '1')}
            className="w-full h-12 rounded-xl bg-[#1c7c0f] hover:bg-[#229613] disabled:opacity-60 text-white text-sm font-bold transition-colors flex items-center justify-center gap-2.5 cursor-pointer"
          >
            <span>
              {busy
                ? 'Signing in...'
                : checkingRedirect && typeof window !== 'undefined' && sessionStorage.getItem(REDIRECT_FLAG) === '1'
                ? 'Finishing sign-in...'
                : 'Continue with Google'}
            </span>
          </button>

          {error && (
            <p className="text-xs text-[var(--c-warn-text)] bg-[var(--c-warn-bg)] rounded-xl px-3.5 py-2.5 text-center leading-relaxed">
              {error}
            </p>
          )}

          {error && isTopLevel && (
            <button
              type="button"
              onClick={handleRedirectSignIn}
              disabled={busy}
              className="w-full h-10 rounded-xl bg-[var(--c-surface)] hover:bg-[#2c2f34] border border-[var(--c-line)] disabled:opacity-60 text-[var(--c-text)] text-xs font-semibold transition-colors cursor-pointer"
            >
              Sign in with redirect instead
            </button>
          )}

          <div className="flex justify-center pt-1">
            <PWAInstallButton variant="header" />
          </div>

          <div className="flex items-center justify-center gap-3 pt-1 text-xs text-[var(--c-text-dim)]">
            <a href="/privacy" className="hover:text-[var(--c-accent-text)] transition-colors">
              Privacy Policy
            </a>
            <span aria-hidden="true">·</span>
            <a href="/terms" className="hover:text-[var(--c-accent-text)] transition-colors">
              Terms of Service
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
