import React, { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Loader2, Mail } from 'lucide-react';
import ThemeToggle from '../components/ThemeToggle';
import BrandWordmark from '../components/BrandWordmark';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { apiRequest } from '../lib/api';
import { useAuth } from '../context/AuthContext';

const TenantAuth: React.FC = () => {
  const { signIn, workosReady } = useAuth();
  const { state } = useLocation();
  const [email, setEmail] = useState<string>(() => typeof state?.kycEmail === 'string' ? state.kycEmail : '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handleLogin = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy || !workosReady) return;
    const address = email.trim().toLowerCase();
    setBusy(true);
    setError('');
    try {
      // Existing KYC records may predate automatic WorkOS account creation.
      // An unavailable provisioning service must not block an existing login.
      await apiRequest('/resident-login', {
        method: 'POST', skipAuth: true, body: JSON.stringify({ email: address }),
        signal: AbortSignal.timeout?.(6500),
      }).catch(() => undefined);
      const result = await signIn(address);
      if (result.error) throw result.error;
    } catch {
      setError('Could not open sign-in. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="tenant-portal min-h-dvh bg-background text-foreground px-5 py-8">
      <div className="max-w-md mx-auto">
        <div className="flex items-center justify-between gap-3">
          <BrandWordmark />
          <ThemeToggle />
        </div>
        <div className="mt-12 mb-6">
          <p className="workspace-tag">Resident login</p>
          <h1 className="mt-3 text-3xl font-bold tracking-tight">See your rent and payments</h1>
          <p className="mt-3 text-muted-foreground">Use the email address you entered on your KYC form.</p>
        </div>
        <form onSubmit={handleLogin} className="paper space-y-4">
          <div className="space-y-2">
            <Label htmlFor="login-email">KYC email address</Label>
            <Input id="login-email" name="email" type="email" autoComplete="email"
              autoCapitalize="none" spellCheck={false} required placeholder="you@example.com"
              className="h-12 text-base" value={email}
              onChange={event => { setEmail(event.target.value); setError(''); }} />
          </div>
          <Button type="submit" className="w-full h-12 text-base" disabled={busy || !workosReady}>
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Mail className="size-4" />}
            Continue with email
          </Button>
          <p className="text-sm text-muted-foreground">
            On the next screen, choose the email code option if prompted. Enter the six-digit code sent to your inbox.
          </p>
          {error && <Alert role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
        </form>
        <p className="mt-6 text-center text-sm">
          Haven’t submitted KYC yet?{' '}
          <Link to="/apply" className="font-semibold underline underline-offset-4">Fill out the form</Link>
        </p>
      </div>
    </main>
  );
};

export default TenantAuth;
