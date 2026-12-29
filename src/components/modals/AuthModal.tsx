import React, { useEffect, useState } from 'react';
import {
  createAccountWithEmail,
  formatAuthError,
  getPendingLegacyToken,
  linkGuestWithEmail,
  linkGuestWithGoogle,
  signInAsGuest,
  signInWithEmail,
  signInWithGoogle
} from '../../lib/auth';
import type { AuthModalMode } from '../../lib/types';
import { useCollector } from '../app/CollectorContext';

export default function AuthModal() {
  const { authModalOpen, authModalMode, closeAuthModal, isFirebaseReady } = useCollector();
  const [mode, setMode] = useState<AuthModalMode>(authModalMode);
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (authModalOpen) {
      setMode(authModalMode);
      setErrorMsg('');
    }
  }, [authModalOpen, authModalMode]);

  useEffect(() => {
    if (!authModalOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeAuthModal();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [authModalOpen, closeAuthModal]);

  if (!authModalOpen) return null;

  const isSignup = mode === 'signup' || mode === 'upgrade';
  const hasLegacy = Boolean(getPendingLegacyToken());

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!email.trim() || password.length < 6) {
      setErrorMsg('Enter a valid email and a password of at least 6 characters.');
      return;
    }

    setBusy(true);
    try {
      if (mode === 'upgrade') {
        await linkGuestWithEmail(email, password);
      } else if (mode === 'signup') {
        await createAccountWithEmail(email, password, displayName);
      } else {
        await signInWithEmail(email, password);
      }
      closeAuthModal();
    } catch (err) {
      setErrorMsg(formatAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleGoogle = async () => {
    setErrorMsg('');
    setBusy(true);
    try {
      if (mode === 'upgrade') {
        await linkGuestWithGoogle();
      } else {
        await signInWithGoogle();
      }
      closeAuthModal();
    } catch (err) {
      setErrorMsg(formatAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleGuest = async () => {
    setErrorMsg('');
    setBusy(true);
    try {
      await signInAsGuest();
      closeAuthModal();
    } catch (err) {
      setErrorMsg(formatAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) closeAuthModal();
      }}
      className="animate-modal-backdrop fixed inset-0 z-[100] flex items-center justify-center bg-[#0b0a1a]/80 p-5 backdrop-blur-sm"
    >
      <div className="animate-modal-card w-full max-w-[420px] rounded-[1.25rem] border border-line-strong bg-surface p-6 shadow-[0_25px_50px_rgba(0,0,0,0.55)]">
        <div className="mb-3 flex items-center justify-between">
          <h3 id="auth-modal-title" className="text-lg font-bold">
            {mode === 'upgrade'
              ? 'Save Your Guest Account'
              : mode === 'signup'
                ? 'Create Account'
                : 'Sign In to Collect'}
          </h3>
          <button
            type="button"
            aria-label="Close authentication modal"
            onClick={closeAuthModal}
            className="cursor-pointer border-0 bg-transparent text-2xl leading-none text-sub hover:text-main"
          >
            &times;
          </button>
        </div>

        {hasLegacy && (
          <div className="mt-3 rounded-[0.65rem] border border-line-strong bg-accent-purple/15 px-3.5 py-2.5 text-[0.84rem] leading-snug">
            Sign in or create an account to save your existing collection.
          </div>
        )}

        {!isFirebaseReady && (
          <div className="mt-3 rounded-[0.65rem] border border-line-strong bg-amber-500/12 px-3.5 py-2.5 text-[0.84rem] leading-snug">
            Firebase placeholders are not filled in yet (<code>src/lib/auth.ts</code>). You can still preview or use a <code>?u=</code> link.
          </div>
        )}

        <div className="mt-4 flex gap-2" role="tablist" aria-label="Authentication mode">
          {mode !== 'upgrade' && (
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'signin'}
              onClick={() => {
                setMode('signin');
                setErrorMsg('');
              }}
              className={[
                'cursor-pointer rounded-full border px-3.5 py-1.5 text-[0.8rem] font-semibold transition-all duration-150',
                mode === 'signin'
                  ? 'border-accent-indigo bg-accent-indigo text-white'
                  : 'border-line bg-surface text-muted'
              ].join(' ')}
            >
              Sign In
            </button>
          )}
          <button
            type="button"
            role="tab"
            aria-selected={isSignup}
            onClick={() => {
              setMode(mode === 'upgrade' ? 'upgrade' : 'signup');
              setErrorMsg('');
            }}
            className={[
              'cursor-pointer rounded-full border px-3.5 py-1.5 text-[0.8rem] font-semibold transition-all duration-150',
              isSignup
                ? 'border-accent-indigo bg-accent-indigo text-white'
                : 'border-line bg-surface text-muted'
            ].join(' ')}
          >
            Create Account
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} noValidate className="mt-4 flex flex-col gap-3.5">
          {mode === 'signup' && (
            <div className="flex flex-col gap-1.5">
              <label htmlFor="auth-name-input" className="text-[0.8rem] font-semibold text-muted">
                Display Name
              </label>
              <input
                id="auth-name-input"
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Starlight Collector"
                maxLength={40}
                autoComplete="name"
                className="w-full rounded-[0.65rem] border border-line-strong bg-surface-elevated px-3 py-2.5 text-[0.95rem] text-main outline-none focus:border-accent-purple"
              />
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <label htmlFor="auth-email-input" className="text-[0.8rem] font-semibold text-muted">
              Email
            </label>
            <input
              id="auth-email-input"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              autoComplete="email"
              required
              className="w-full rounded-[0.65rem] border border-line-strong bg-surface-elevated px-3 py-2.5 text-[0.95rem] text-main outline-none focus:border-accent-purple"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="auth-password-input" className="text-[0.8rem] font-semibold text-muted">
              Password
            </label>
            <input
              id="auth-password-input"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              autoComplete={isSignup ? 'new-password' : 'current-password'}
              minLength={6}
              required
              className="w-full rounded-[0.65rem] border border-line-strong bg-surface-elevated px-3 py-2.5 text-[0.95rem] text-main outline-none focus:border-accent-purple"
            />
          </div>

          {errorMsg && (
            <div role="alert" className="min-h-5 text-[0.85rem] text-accent-red">
              {errorMsg}
            </div>
          )}

          <button type="submit" disabled={busy} className="btn-primary mt-1 w-full">
            {mode === 'upgrade'
              ? 'Link Account'
              : mode === 'signup'
                ? 'Create Account'
                : 'Sign In'}
          </button>
        </form>

        <div className="my-4 flex items-center gap-3 text-[0.8rem] text-muted">
          <span className="h-px flex-1 bg-line-strong" />
          <span>or</span>
          <span className="h-px flex-1 bg-line-strong" />
        </div>

        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleGoogle()}
            className="btn-secondary w-full"
          >
            Continue with Google
          </button>
          {mode !== 'upgrade' && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleGuest()}
              className="btn-secondary w-full"
            >
              Continue as Guest
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
