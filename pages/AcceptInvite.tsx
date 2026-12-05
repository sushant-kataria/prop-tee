import React, { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Loader2,
  CheckCircle,
  AlertTriangle,
  ArrowRight,
  Shield,
  User,
} from 'lucide-react';
import {
  getInvitationPreview,
  acceptInvitationWithSession,
  type InvitePreview,
} from '../lib/invitations';
import { trackEvent } from '../lib/analytics';
import BrandMark from '../components/BrandMark';
import { useAuth } from '../context/AuthContext';

const AcceptInvite: React.FC = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const token = searchParams.get('token');
  const { user, signIn, loading: authLoading } = useAuth();

  const [loading, setLoading] = useState(true);
  const [preview, setPreview] = useState<InvitePreview | null>(null);
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!token) {
      setError('No invitation token provided in the URL');
      setLoading(false);
      return;
    }

    loadInvitation(token);
  }, [token]);

  const loadInvitation = async (inviteToken: string) => {
    try {
      setLoading(true);
      setError('');
      const data = await getInvitationPreview(inviteToken);
      if (!data.found) {
        setError('Invalid invitation link');
        return;
      }
      if (data.is_accepted) {
        setError('This invitation has already been accepted.');
        return;
      }
      if (data.expired) {
        setError('This invitation link has expired.');
        return;
      }
      setPreview(data);
    } catch (err: any) {
      setError(err?.message || 'Invalid or expired invitation');
    } finally {
      setLoading(false);
    }
  };

  const handleActivate = async () => {
    if (!token) return;
    setIsSubmitting(true);
    setError('');
    try {
      if (!user) {
        sessionStorage.setItem('pg_pending_invite_token', token);
        await signIn();
        return;
      }

      const res = await acceptInvitationWithSession(token);
      sessionStorage.removeItem('pg_pending_invite_token');
      trackEvent('invite_accepted');
      if (res?.tenant?.name) {
        localStorage.setItem('pg_tenant_name', res.tenant.name);
      }
      localStorage.setItem('pg_user_role', 'tenant');
      navigate('/my-dashboard', { replace: true });
    } catch (err: any) {
      setError(err?.message || 'Failed to accept invitation');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (loading || authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-4">
          <Loader2 className="w-8 h-8 animate-spin text-primary" />
          <p className="text-sm text-muted-foreground">Loading invitation...</p>
        </div>
      </div>
    );
  }

  if (error && !preview) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background p-4">
        <div className="w-full max-w-md bg-card p-8 rounded-2xl shadow-xl border border-border text-center">
          <div className="w-16 h-16 bg-destructive/10 rounded-full flex items-center justify-center mx-auto mb-4">
            <AlertTriangle className="w-8 h-8 text-destructive" />
          </div>
          <h2 className="text-xl font-bold mb-2 text-foreground">Invalid Invitation</h2>
          <p className="text-muted-foreground mb-6">{error}</p>
          <div className="flex gap-3">
            <button
              onClick={() => navigate('/login')}
              className="flex-1 bg-primary text-primary-foreground px-6 py-2.5 rounded-lg hover:bg-primary/90 font-medium transition-colors"
            >
              Go to Login
            </button>
            <button
              onClick={() => window.location.reload()}
              className="flex-1 bg-secondary text-secondary-foreground px-6 py-2.5 rounded-lg hover:bg-secondary/90 font-medium transition-colors"
            >
              Try Again
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4">
      <div className="w-full max-w-md bg-card p-8 rounded-2xl shadow-xl border border-border space-y-6">
        <div className="text-center space-y-2">
          <div className="flex justify-center mb-3">
            <BrandMark />
          </div>
          <h1 className="text-2xl font-bold text-foreground">Welcome to AshirwadPG</h1>
          <p className="text-sm text-muted-foreground">
            Accept your tenant invitation to activate your resident portal.
          </p>
        </div>

        {preview && (
          <div className="p-4 rounded-xl bg-secondary/50 border border-border space-y-2 text-sm">
            <div className="flex items-center gap-2 font-semibold text-foreground">
              <User className="w-4 h-4 text-primary" />
              <span>{preview.tenant_name}</span>
            </div>
            {preview.tenant_email_masked && (
              <p className="text-xs text-muted-foreground">
                Invited email: <span className="font-mono">{preview.tenant_email_masked}</span>
              </p>
            )}
          </div>
        )}

        {error && (
          <div className="p-3 rounded-lg bg-destructive/10 border border-destructive/20 text-xs text-destructive">
            {error}
          </div>
        )}

        <button
          onClick={handleActivate}
          disabled={isSubmitting}
          className="w-full bg-primary text-primary-foreground py-3 rounded-lg font-medium hover:bg-primary/90 transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
        >
          {isSubmitting ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              Activating...
            </>
          ) : user ? (
            <>
              <CheckCircle className="w-4 h-4" />
              Activate My Tenant Account
            </>
          ) : (
            <>
              <Shield className="w-4 h-4" />
              Continue with WorkOS to Activate
              <ArrowRight className="w-4 h-4" />
            </>
          )}
        </button>
      </div>
    </div>
  );
};

export default AcceptInvite;
