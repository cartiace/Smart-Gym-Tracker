import React, { useState } from 'react';
import { Zap, ShieldCheck, Cloud, ArrowRight } from 'lucide-react';
import { Card, Button, Input, Label, Badge } from '../components/ui/primitives';
import { useAuthStore } from '../store/useAuthStore';
import { signInSchema, signUpSchema } from '../lib/validation';

export const AuthPage: React.FC = () => {
  const {
    continueAsGuest,
    signInLocal,
    signUpLocal,
    signInSupabase,
    signUpSupabase,
    supabaseEnabled,
    loading,
    error,
    clearError,
  } = useAuthStore();

  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [provider, setProvider] = useState<'local' | 'supabase'>('local');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setValidationError(null);
    clearError();

    if (mode === 'signup') {
      const parsed = signUpSchema.safeParse({ displayName, email, password });
      if (!parsed.success) {
        setValidationError(parsed.error.issues[0]?.message ?? 'Invalid details');
        return;
      }
      if (provider === 'supabase' && supabaseEnabled) {
        await signUpSupabase(parsed.data.displayName, parsed.data.email, parsed.data.password).catch(() => undefined);
      } else {
        await signUpLocal(parsed.data.displayName, parsed.data.email, parsed.data.password).catch(() => undefined);
      }
    } else {
      const parsed = signInSchema.safeParse({ email, password });
      if (!parsed.success) {
        setValidationError(parsed.error.issues[0]?.message ?? 'Invalid credentials');
        return;
      }
      if (provider === 'supabase' && supabaseEnabled) {
        await signInSupabase(parsed.data.email, parsed.data.password).catch(() => undefined);
      } else {
        await signInLocal(parsed.data.email, parsed.data.password).catch(() => undefined);
      }
    }
  };

  return (
    <div className="min-h-screen bg-[var(--bg)] flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md space-y-6 animate-fade-up">
        <div className="text-center space-y-3">
          <div className="h-14 w-14 rounded-2xl bg-[var(--accent)] text-[var(--accent-text)] flex items-center justify-center mx-auto shadow-[0_0_32px_rgba(200,241,53,0.28)]">
            <Zap className="h-7 w-7 fill-current" />
          </div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-[var(--text)]">SMART GYM</h1>
          <p className="text-sm text-[var(--text-muted)]">
            Your intelligent training companion. Tracks every set, adapts your cycle, and calculates exact progressive overload.
          </p>
        </div>

        <Card className="p-6 space-y-5">
          {supabaseEnabled && (
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[var(--surface-2)] border border-[var(--border)]">
              <button
                type="button"
                onClick={() => setProvider('local')}
                className={`h-9 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
                  provider === 'local' ? 'bg-[var(--accent)] text-[var(--accent-text)]' : 'text-[var(--text-muted)]'
                }`}
              >
                <ShieldCheck className="h-3.5 w-3.5" /> Local Profile
              </button>
              <button
                type="button"
                onClick={() => setProvider('supabase')}
                className={`h-9 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
                  provider === 'supabase' ? 'bg-[var(--accent)] text-[var(--accent-text)]' : 'text-[var(--text-muted)]'
                }`}
              >
                <Cloud className="h-3.5 w-3.5" /> Cloud Sync
              </button>
            </div>
          )}

          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-bold text-[var(--text)]">
              {mode === 'signin' ? 'Sign In' : 'Create Account'}
            </h2>
            <Badge variant="muted">{provider === 'supabase' && supabaseEnabled ? 'Supabase' : 'Offline-first'}</Badge>
          </div>

          {(validationError || error) && (
            <div className="rounded-xl bg-[rgba(239,68,68,0.12)] border border-[rgba(239,68,68,0.28)] px-3.5 py-2.5 text-xs text-[#f87171]">
              {validationError || error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5">
            {mode === 'signup' && (
              <div>
                <Label>Name</Label>
                <Input
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Alex Rivera"
                  autoComplete="name"
                />
              </div>
            )}
            <div>
              <Label>Email</Label>
              <Input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                autoComplete="email"
              />
            </div>
            <div>
              <Label>Password</Label>
              <Input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 6 characters"
                autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
              />
            </div>
            <Button type="submit" className="w-full" size="lg" disabled={loading}>
              {mode === 'signin' ? 'Sign In' : 'Create Account'} <ArrowRight className="h-4 w-4" />
            </Button>
          </form>

          <div className="text-center text-xs text-[var(--text-muted)]">
            {mode === 'signin' ? (
              <>
                New here?{' '}
                <button
                  type="button"
                  onClick={() => { setMode('signup'); setValidationError(null); clearError(); }}
                  className="text-[var(--accent)] font-semibold hover:underline cursor-pointer"
                >
                  Create an isolated account
                </button>
              </>
            ) : (
              <>
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => { setMode('signin'); setValidationError(null); clearError(); }}
                  className="text-[var(--accent)] font-semibold hover:underline cursor-pointer"
                >
                  Sign in
                </button>
              </>
            )}
          </div>

          <div className="relative flex items-center py-1">
            <div className="flex-1 border-t border-[var(--border)]" />
            <span className="px-3 text-[10px] font-bold uppercase tracking-wider text-[var(--text-dim)]">or</span>
            <div className="flex-1 border-t border-[var(--border)]" />
          </div>

          <Button variant="secondary" className="w-full" onClick={() => continueAsGuest()} disabled={loading}>
            Continue with Device Profile
          </Button>
        </Card>
      </div>
    </div>
  );
};
