import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Loader2 } from 'lucide-react';
import ThemeToggle from '../components/ThemeToggle';
import BrandWordmark from '../components/BrandWordmark';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { useAuth } from '../context/AuthContext';

const AdminLogin: React.FC = () => {
  const navigate = useNavigate();
  const { startAdminSignIn, session, role, loading, workosReady } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  React.useEffect(() => {
    if (!loading && session && role === 'owner') {
      navigate('/dashboard', { replace: true });
    }
  }, [loading, session, role, navigate]);

  const handleSubmit = async () => {
    setBusy(true);
    setError('');
    try {
      if (!import.meta.env.VITE_WORKOS_CLIENT_ID) {
        throw new Error('Add VITE_WORKOS_CLIENT_ID to .env.local, then restart the dev server.');
      }
      await startAdminSignIn();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Admin login failed');
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4 relative">
      <div className="absolute top-4 right-4">
        <ThemeToggle />
      </div>
      <div className="w-full max-w-md space-y-6">
        <div className="flex flex-col items-center text-center">
          <BrandWordmark />
          <p className="mt-3 text-sm text-muted-foreground">Admin only — WorkOS</p>
        </div>
        <Card>
          <CardContent className="pt-6 space-y-4">
            <p className="text-sm text-muted-foreground text-center">
              Sign in with the owner account configured in WorkOS AuthKit.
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
            <p className="text-[11px] text-muted-foreground text-center break-all">
              Use sushantkat@gmail.com. Client: {String(import.meta.env.VITE_WORKOS_CLIENT_ID || 'missing').slice(-8)}
            </p>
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
