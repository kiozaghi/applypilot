import React, { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, CheckCircle2, Cloud, Key, Sparkles } from 'lucide-react';
import {
  isWebAuthFlowSupported,
  signInWithEmail,
  signInWithGoogle,
  signUpWithEmail,
  subscribeAuthState,
} from '../lib/auth';
import { isFirebaseConfigured } from '../lib/firebase';
import { testGeminiConnection } from '../lib/gemini-client';
import { subscribeKnowledgeBases, updateKnowledgeBase } from '../lib/kb-service';
import { getGeminiApiKey, setGeminiApiKey } from '../lib/storage-cache';
import type { KnowledgeBase } from '../types/models';
import type { User } from 'firebase/auth/web-extension';

export default function OnboardingApp() {
  const [step, setStep] = useState(1);
  const [user, setUser] = useState<User | null>(null);
  const [authMsg, setAuthMsg] = useState<string | null>(null);
  const [apiKey, setApiKey] = useState('');
  const [keyStatus, setKeyStatus] = useState<{ ok: boolean; message: string } | null>(null);
  const [firstKb, setFirstKb] = useState<KnowledgeBase | null>(null);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [cvText, setCvText] = useState('');
  const [savedDone, setSavedDone] = useState(false);
  const [authEmail, setAuthEmail] = useState('');
  const [authPass, setAuthPass] = useState('');
  const [isSignUp, setIsSignUp] = useState(false);

  useEffect(() => {
    const unsub = subscribeAuthState((u) => {
      setUser(u);
      if (u?.email) setEmail((prev) => prev || u.email || '');
      if (u?.displayName) setFullName((prev) => prev || u.displayName || '');
    });
    getGeminiApiKey().then(setApiKey);
    return () => unsub();
  }, []);

  useEffect(() => {
    const unsubKbs = subscribeKnowledgeBases(user?.uid || null, (kbs) => {
      if (kbs[0]) {
        setFirstKb(kbs[0]);
        setFullName((prev) => prev || kbs[0].structuredFields.fullName || '');
        setEmail((prev) => prev || kbs[0].structuredFields.email || '');
        setCvText((prev) => prev || kbs[0].snippets[0]?.content || '');
      }
    });
    return () => unsubKbs();
  }, [user?.uid]);

  const handleGoogleSignIn = async () => {
    setAuthMsg(null);
    try {
      await signInWithGoogle();
      setStep(2);
    } catch (err) {
      setAuthMsg(err instanceof Error ? err.message : 'Sign in failed.');
    }
  };

  const handleVerifyKey = async () => {
    await setGeminiApiKey(apiKey);
    const res = await testGeminiConnection(apiKey);
    setKeyStatus(res);
    if (res.ok) {
      setTimeout(() => setStep(3), 700);
    }
  };

  const handleFinish = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (firstKb) {
        const nextSnippets = [...(firstKb.snippets || [])];
        if (nextSnippets[0]) {
          nextSnippets[0] = { ...nextSnippets[0], content: cvText, updatedAt: Date.now() };
        } else if (cvText.trim()) {
          nextSnippets.push({
            id: `snip_${Date.now()}`,
            title: 'Primary CV / Pitch',
            category: 'cv',
            content: cvText,
            updatedAt: Date.now(),
          });
        }

        await updateKnowledgeBase(firstKb.id, {
          structuredFields: {
            ...firstKb.structuredFields,
            fullName: fullName.trim(),
            email: email.trim(),
          },
          snippets: nextSnippets,
        });
      }
      setSavedDone(true);
    } catch (err) {
      setAuthMsg(err instanceof Error ? err.message : 'Failed to save Knowledge Base.');
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-6">
      <div className="max-w-xl w-full bg-slate-900 border border-slate-800 rounded-2xl p-8 shadow-2xl space-y-6">
        <div className="text-center space-y-2">
          <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 flex items-center justify-center mx-auto shadow-lg">
            <Sparkles className="w-6 h-6 text-white" />
          </div>
          <h1 className="text-2xl font-bold text-white">Welcome to ApplyPilot</h1>
          <p className="text-sm text-slate-400">
            AI Universal Form Filler, Application CRM & Opportunity Discovery
          </p>
        </div>

        {/* Progress */}
        <div className="flex justify-center gap-2">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className={`h-1.5 w-12 rounded-full ${
                step === n ? 'bg-indigo-500' : step > n ? 'bg-emerald-500' : 'bg-slate-800'
              }`}
            />
          ))}
        </div>

        {step === 1 && (
          <div className="space-y-4">
            <h2 className="text-lg font-semibold text-white flex items-center gap-2">
              <Cloud className="w-5 h-5 text-indigo-400" />
              Step 1: Sync Across Devices (Optional)
            </h2>
            <p className="text-sm text-slate-300">
              Sign in with Google to sync your Knowledge Bases, Application CRM, and shared team
              profiles across Chrome profiles. You can also continue in offline-only local mode.
            </p>

            {user ? (
              <div className="p-3 rounded-lg bg-emerald-950/40 border border-emerald-800/50 text-sm text-emerald-300">
                Signed in as {user.email}
              </div>
            ) : (
              isFirebaseConfigured() && (
                <div className="space-y-3">
                  {isWebAuthFlowSupported() && (
                    <button
                      onClick={handleGoogleSignIn}
                      className="w-full py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-sm"
                    >
                      Sign in with Google
                    </button>
                  )}
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      setAuthMsg(null);
                      try {
                        if (isSignUp) {
                          await signUpWithEmail(authEmail, authPass);
                        } else {
                          await signInWithEmail(authEmail, authPass);
                        }
                        setStep(2);
                      } catch (err) {
                        setAuthMsg(err instanceof Error ? err.message : 'Email sign-in failed.');
                      }
                    }}
                    className="space-y-2 bg-slate-950 border border-slate-800 rounded-lg p-3"
                  >
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="email"
                        required
                        value={authEmail}
                        onChange={(e) => setAuthEmail(e.target.value)}
                        placeholder="Email address"
                        className="bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-xs"
                      />
                      <input
                        type="password"
                        required
                        minLength={6}
                        value={authPass}
                        onChange={(e) => setAuthPass(e.target.value)}
                        placeholder="Password (min 6 chars)"
                        className="bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-xs"
                      />
                    </div>
                    <div className="flex items-center justify-between">
                      <button
                        type="button"
                        onClick={() => setIsSignUp((s) => !s)}
                        className="text-xs text-indigo-400 hover:underline"
                      >
                        {isSignUp ? 'Already have an account? Sign in' : 'New user? Create account'}
                      </button>
                      <button
                        type="submit"
                        className="px-3 py-1.5 rounded bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white"
                      >
                        {isSignUp ? 'Create Account' : 'Sign In with Email'}
                      </button>
                    </div>
                  </form>
                </div>
              )
            )}

            {authMsg && <p className="text-xs text-rose-400">{authMsg}</p>}

            <div className="flex justify-end pt-2">
              <button
                onClick={() => setStep(2)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-sm font-medium text-white"
              >
                {user ? 'Continue' : 'Continue in Local Mode'}
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4">
            <h2 className="text-lg font-semibold text-white flex items-center gap-2">
              <Key className="w-5 h-5 text-indigo-400" />
              Step 2: Connect Your Gemini API Key
            </h2>
            <p className="text-sm text-slate-300">
              Your key is stored locally in <code className="text-indigo-300">chrome.storage.local</code>{' '}
              and never shared. Get one at{' '}
              <a
                href="https://aistudio.google.com/app/apikey"
                target="_blank"
                rel="noreferrer"
                className="text-indigo-400 hover:underline"
              >
                Google AI Studio
              </a>
              .
            </p>
            <input
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder="AIzaSy..."
              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2.5 text-sm text-slate-100"
            />
            {keyStatus && (
              <div
                className={`p-2.5 rounded-lg text-xs ${
                  keyStatus.ok
                    ? 'bg-emerald-950/40 border border-emerald-800/50 text-emerald-300'
                    : 'bg-rose-950/40 border border-rose-800/50 text-rose-300'
                }`}
              >
                {keyStatus.message}
              </div>
            )}

            <div className="flex justify-between pt-2">
              <button
                onClick={() => setStep(1)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-sm text-slate-200"
              >
                <ArrowLeft className="w-4 h-4" /> Back
              </button>
              <div className="flex gap-2">
                <button
                  onClick={() => setStep(3)}
                  className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-sm text-slate-300"
                >
                  Skip for now
                </button>
                <button
                  onClick={handleVerifyKey}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-sm font-semibold text-white"
                >
                  Verify & Continue <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        )}

        {step === 3 && !savedDone && (
          <form onSubmit={handleFinish} className="space-y-4">
            <h2 className="text-lg font-semibold text-white">
              Step 3: Create Your First Knowledge Base
            </h2>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Full Name</label>
                <input
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Jane Doe"
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Email</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="jane@example.com"
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">
                Paste CV, Bio, or Pitch Deck Text
              </label>
              <textarea
                rows={6}
                value={cvText}
                onChange={(e) => setCvText(e.target.value)}
                placeholder="Paste your resume, company overview, or past essays..."
                className="w-full bg-slate-950 border border-slate-700 rounded-lg p-3 text-xs font-mono"
              />
            </div>

            <div className="flex justify-between pt-2">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-sm text-slate-200"
              >
                <ArrowLeft className="w-4 h-4" /> Back
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-sm font-semibold text-white"
              >
                Finish Setup
              </button>
            </div>
          </form>
        )}

        {step === 3 && savedDone && (
          <div className="text-center space-y-4 py-4">
            <CheckCircle2 className="w-12 h-12 text-emerald-400 mx-auto" />
            <h2 className="text-xl font-bold text-white">You're All Set!</h2>
            <p className="text-sm text-slate-300">
              Pin the ApplyPilot icon in Chrome and click it on any form to open the Side Panel.
            </p>
            <button
              onClick={() => window.close()}
              className="px-6 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-sm"
            >
              Close & Start Applying
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
