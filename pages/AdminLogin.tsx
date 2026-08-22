import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Loader2, ShieldCheck } from 'lucide-react';
import ThemeToggle from '../components/ThemeToggle';
import BrandWordmark from '../components/BrandWordmark';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { useAuth, ADMIN_EMAILS } from '../context/AuthContext';

const AdminLogin: React.FC = () => {
  const navigate = useNavigate();
  const { startAdminSignIn, session, user, role, loading, workosReady, signOut, isDemo } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async () => {
    console.log('[ADMIN_LOGIN_CLICK] Continue with WorkOS button clicked');
    setBusy(true);
    setError('');
    try {
      const clientId = import.meta.env.VITE_WORKOS_CLIENT_ID;
      console.log('[ADMIN_LOGIN_CLICK] VITE_WORKOS_CLIENT_ID:', clientId);
      if (!clientId) {
        throw new Error('Add VITE_WORKOS_CLIENT_ID to .env.local, then restart the dev server.');
      }
      await startAdminSignIn();
    } catch (err) {
      console.error('[ADMIN_LOGIN_CLICK] Error initiating sign in:', err);
      setError(err instanceof Error ? err.message : 'Admin login failed');
      setBusy(false);
    }
  };

  const isOwner = role === 'owner' || (user?.email && ADMIN_EMAILS.has(user.email.toLowerCase()));

  console.log('[ADMIN_PORTAL] Render state:', {
    userEmail: user?.email,
    role,
    isOwner,
    session: Boolean(session),
    loading,
    workosReady,
    isDemo,
  });

  React.useEffect(() => {
    if (!loading && (session || isDemo) && isOwner) {
      console.log('[ADMIN_PORTAL] Auto-forwarding authenticated owner to /dashboard');
      navigate('/dashboard', { replace: true });
    }
  }, [loading, session, isDemo, isOwner, navigate]);

  if (!loading && (session || isDemo) && isOwner) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-4 relative">
        <div className="absolute top-4 right-4">
          <ThemeToggle />
        </div>
        <div className="w-full max-w-md space-y-6 text-center">
          <BrandWordmark />
          <Card>
            <CardContent className="pt-6 space-y-4">
              <Loader2 className="size-6 animate-spin text-primary mx-auto" />
              <p className="text-sm font-medium">
                Signed in as <span className="font-semibold text-foreground">{user?.email || 'Admin'}</span>
              </p>
              <p className="text-xs text-muted-foreground">Entering Owner Dashboard…</p>
              <Button className="w-full" onClick={() => navigate('/dashboard', { replace: true })}>
                Enter Dashboard Now
              </Button>
              <Button variant="ghost" size="sm" className="w-full text-xs text-muted-foreground" onClick={signOut}>
                Sign Out / Switch Account
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4 relative">
      <div className="absolute top-4 right-4">
        <ThemeToggle />
      </div>
      <div className="w-full max-w-md space-y-6">
        <div className="flex flex-col items-center text-center">
          <BrandWordmark />
          <p className="mt-3 text-sm text-muted-foreground flex items-center gap-1.5">
            <ShieldCheck className="size-4 text-primary" /> Admin Portal
          </p>
        </div>
        <Card>
          <CardContent className="pt-6 space-y-4">
            <p className="text-sm text-muted-foreground text-center">
              Sign in with your authorized admin account to access the property dashboard.
            </p>
            <Button className="w-full" onClick={handleSubmit} disabled={busy || !workosReady}>
              {(busy || !workosReady) && <Loader2 className="size-4 animate-spin" />}
              {workosReady ? 'Continue with WorkOS' : 'Starting WorkOS…'}
            </Button>
            {error && (
              <Alert>
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}
          </CardContent>
        </Card>
        <Button variant="ghost" className="w-full" onClick={() => navigate('/login')}>
          <ArrowLeft className="size-4" />
          Back to tenant login
        </Button>
      </div>
    </div>
  );
};

export default AdminLogin;
