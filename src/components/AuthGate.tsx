import { useEffect, useState } from 'react';
import { getRedirectResult, signInWithPopup, signInWithRedirect } from 'firebase/auth';
import { Film, MessageCircle, ShoppingBag, Users } from 'lucide-react';
import { auth, getFriendlyError, googleProvider } from '../lib/firebase';
import { PWAInstallButton } from './PWAInstallButton';

export function AuthGate() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    void getRedirectResult(auth).catch((err) => {
      setError(getFriendlyError(err, 'Could not finish sign-in. Please try again.'));
    });
  }, []);

  const handleGoogleSignIn = async () => {
    setBusy(true);
    setError('');
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code =
        err && typeof err === 'object' && 'code' in err
          ? String((err as { code?: unknown }).code || '')
          : '';
      const isTopLevel =
        typeof window !== 'undefined' && window.self === window.top;
      if (
        isTopLevel &&
        (code === 'auth/popup-blocked' ||
          code === 'auth/operation-not-supported-in-this-environment')
      ) {
        try {
          await signInWithRedirect(auth, googleProvider);
          return;
        } catch (redirectErr) {
          setError(
            getFriendlyError(redirectErr, 'Could not sign in right now. Please try again.')
          );
        }
      } else {
        setError(getFriendlyError(err, 'Could not sign in right now. Please try again.'));
      }
    } finally {
      setBusy(false);
    }
  };

  const isTopLevel =
    typeof window !== 'undefined' && window.self === window.top;

  const handleRedirectSignIn = async () => {
    setBusy(true);
    setError('');
    try {
      await signInWithRedirect(auth, googleProvider);
    } catch (redirectErr) {
      setError(
        getFriendlyError(redirectErr, 'Could not start redirect sign-in. Please try again.')
      );
      setBusy(false);
    }
  };

  return (
    <div className="min-h-dvh bg-[#141516] text-[#e8e9eb] flex flex-col items-center justify-center px-5 py-10">
      <div className="w-full max-w-md space-y-8">
        <div className="text-center space-y-3">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-[#1c7c0f] flex items-center justify-center shadow-lg">
            <img src="/icon.svg" alt="Conect" className="w-16 h-16 rounded-2xl" />
          </div>
          <h1 className="text-3xl font-extrabold tracking-tight text-[#9fe08f]">Conect</h1>
          <p className="text-sm text-[#b0b3b8] max-w-xs mx-auto leading-relaxed">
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
              className="bg-[#202124] border border-[#34373c]/80 rounded-2xl p-3.5 flex items-center gap-2.5"
            >
              <span className="w-9 h-9 rounded-xl bg-[#1f3a1a] text-[#9fe08f] flex items-center justify-center shrink-0">
                <Icon className="w-4 h-4" />
              </span>
              <span className="text-xs font-semibold text-[#e8e9eb]">{label}</span>
            </div>
          ))}
        </div>

        <div className="space-y-3">
          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={busy}
            className="w-full h-12 rounded-xl bg-[#1c7c0f] hover:bg-[#229613] disabled:opacity-60 text-white text-sm font-bold transition-colors flex items-center justify-center gap-2.5 cursor-pointer"
          >
            <span>{busy ? 'Signing in...' : 'Continue with Google'}</span>
          </button>

          {error && (
            <p className="text-xs text-[#ffe9a0] bg-[#4a3f10] rounded-xl px-3.5 py-2.5 text-center leading-relaxed">
              {error}
            </p>
          )}

          {error && isTopLevel && (
            <button
              type="button"
              onClick={handleRedirectSignIn}
              disabled={busy}
              className="w-full h-10 rounded-xl bg-[#202124] hover:bg-[#2c2f34] border border-[#34373c] disabled:opacity-60 text-[#e8e9eb] text-xs font-semibold transition-colors cursor-pointer"
            >
              Sign in with redirect instead
            </button>
          )}

          <div className="flex justify-center pt-1">
            <PWAInstallButton variant="header" />
          </div>
        </div>
      </div>
    </div>
  );
}
