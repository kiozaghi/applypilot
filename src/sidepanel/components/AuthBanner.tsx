import React, { useState } from 'react';
import { Cloud, CloudOff, LogIn, Mail } from 'lucide-react';
import {
  isWebAuthFlowSupported,
  signInWithEmail,
  signInWithGoogle,
  signUpWithEmail,
} from '../../lib/auth';
import { isFirebaseConfigured } from '../../lib/firebase';
import type { User } from 'firebase/auth/web-extension';

interface AuthBannerProps {
  user: User | null;
}

export const AuthBanner: React.FC<AuthBannerProps> = ({ user }) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showEmailForm, setShowEmailForm] = useState(false);
  const [isSignUp, setIsSignUp] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  if (user) {
    return (
      <div className="flex items-center justify-between px-3 py-1.5 bg-emerald-950/40 border-b border-emerald-800/40 text-xs text-emerald-300">
        <span className="flex items-center gap-1.5 truncate">
          <Cloud className="w-3.5 h-3.5 shrink-0" />
          Synced: {user.email}
        </span>
      </div>
    );
  }

  const fbConfigured = isFirebaseConfigured();
  const googleSupported = isWebAuthFlowSupported();

  const handleGoogleSignIn = async () => {
    setLoading(true);
    setError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed');
    } finally {
      setLoading(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      if (isSignUp) {
        await signUpWithEmail(email, password);
      } else {
        await signInWithEmail(email, password);
      }
      setShowEmailForm(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Email authentication failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="px-3 py-2 bg-slate-900 border-b border-slate-800 text-xs space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-slate-400">
          <CloudOff className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          Local Mode {fbConfigured ? '(Sign in to sync)' : '(Offline)'}
        </span>
        {fbConfigured && (
          <div className="flex items-center gap-1">
            {googleSupported && (
              <button
                onClick={handleGoogleSignIn}
                disabled={loading}
                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-indigo-600 hover:bg-indigo-500 text-white font-medium disabled:opacity-50"
              >
                <LogIn className="w-3 h-3" />
                {loading ? '...' : 'Google'}
              </button>
            )}
            <button
              onClick={() => setShowEmailForm((s) => !s)}
              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 font-medium"
            >
              <Mail className="w-3 h-3" />
              {showEmailForm ? 'Hide' : 'Email'}
            </button>
          </div>
        )}
      </div>

      {showEmailForm && fbConfigured && (
        <form onSubmit={handleEmailSubmit} className="space-y-1.5 pt-1 border-t border-slate-800">
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Email address"
            className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-xs text-slate-100"
          />
          <input
            type="password"
            required
            minLength={6}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Password (min 6 chars)"
            className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-xs text-slate-100"
          />
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setIsSignUp((s) => !s)}
              className="text-[11px] text-indigo-400 hover:underline"
            >
              {isSignUp ? 'Have an account? Sign in' : 'New user? Create account'}
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-2.5 py-1 rounded bg-indigo-600 hover:bg-indigo-500 text-white font-medium disabled:opacity-50"
            >
              {loading ? '...' : isSignUp ? 'Create Account' : 'Sign In'}
            </button>
          </div>
        </form>
      )}

      {error && <p className="text-rose-400 text-[11px]">{error}</p>}
    </div>
  );
};
