import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { useNavigate } from 'react-router-dom';
import {
  Loader2,
  Mail,
  Info,
  KeyRound,
  ArrowLeft,
  AlertTriangle,
  RefreshCw,
  CheckCircle
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { hasAcceptedInvitation } from '../lib/invitations';
import { trackEvent, identifyUser, setTag } from '../lib/analytics';
import ThemeToggle from '../components/ThemeToggle';
import BrandMark from '../components/BrandMark';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent } from '@/components/ui/card';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Alert, AlertDescription } from '@/components/ui/alert';

const Login: React.FC = () => {
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [showOtpInput, setShowOtpInput] = useState(false);
  const [isTenant, setIsTenant] = useState(false);
  
  const { signIn, verifyOtp, loading, session, role } = useAuth();
  const navigate = useNavigate();
  
  const [isLoading, setIsLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  // Redirect if already logged in
  useEffect(() => {
    if (!loading && session) {
      const currentRole = localStorage.getItem('pg_user_role') || role;
      console.log('🔄 Already logged in, redirecting...', { currentRole, role, session: !!session });
      
      if (currentRole === 'tenant') {
        navigate('/my-dashboard', { replace: true });
      } else {
        navigate('/dashboard', { replace: true });
      }
    }
  }, [session, loading, role, navigate]);

  /**
   * Send OTP to email
   */
  const handleSendCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setMessage('');
    setError('');

    try {
      const cleanEmail = email.toLowerCase().trim();
      const targetRole = isTenant ? 'tenant' : 'owner';
      
      console.log('📧 Starting login process:', { email: cleanEmail, role: targetRole });

      // CRITICAL: Clear ALL storage first
      localStorage.clear();
      sessionStorage.clear();
      
      // Set intended role and email IMMEDIATELY
      localStorage.setItem('pg_user_role', targetRole);
      localStorage.setItem('pg_user_email', cleanEmail);
      localStorage.setItem('pg_auth_timestamp', String(Date.now()));

      console.log('✅ Role and email stored:', { 
        role: localStorage.getItem('pg_user_role'),
        email: localStorage.getItem('pg_user_email')
      });

      // For tenants: verify they exist and have accepted invitation
      if (isTenant) {
        console.log('🔍 Verifying tenant account...');
        
        // Check if tenant exists
        const { data: tenantData, error: tenantError } = await supabase
          .from('tenants')
          .select('email, name, id, auth_user_id')
          .eq('email', cleanEmail)
          .maybeSingle();

        console.log('🔍 Tenant lookup result:', { tenantData, tenantError });

        if (tenantError) {
          console.error('❌ Error checking tenant:', tenantError);
          
          if (tenantError.code === 'PGRST116') {
            throw new Error(
              'No tenant account found with this email.\n\n' +
              'Please ensure:\n' +
              '• Your property owner has added you as a tenant\n' +
              '• You are using the correct email address\n\n' +
              'Contact your property owner for assistance.'
            );
          }
          
          throw new Error('Error verifying tenant account. Please try again.');
        }

        if (!tenantData) {
          throw new Error(
            'No tenant account found with this email.\n\n' +
            'Next steps:\n' +
            '1. Contact your property owner\n' +
            '2. Ask them to add you as a tenant\n' +
            '3. Accept the invitation link they send\n\n' +
            `Your email: ${cleanEmail}`
          );
        }

        console.log('✅ Tenant record found:', tenantData.name);

        // Check if invitation has been accepted
        const invitationAccepted = await hasAcceptedInvitation(cleanEmail);
        
        console.log('🔍 Invitation status:', invitationAccepted);

        if (!invitationAccepted) {
          throw new Error(
            'Please accept your invitation first.\n\n' +
            'Check your email for the invitation link from your property owner.'
          );
        }

        // Store tenant name for later use
        localStorage.setItem('pg_tenant_name', tenantData.name);
        console.log('✅ Tenant verified and invitation accepted');
      }

      // Send OTP — tenants must already have an account from AcceptInvite
      console.log('📧 Sending OTP...');
      const { error: signInError } = await signIn(cleanEmail, !isTenant);
      
      if (signInError) {
        console.error('❌ Sign in error:', signInError);
        throw new Error(`Failed to send login code: ${signInError.message}`);
      }
      
      console.log('✅ OTP sent successfully');
      trackEvent('otp_sent');
      setTag('login_role', targetRole);
      setMessage(`✓ Login code sent to ${cleanEmail}`);
      setShowOtpInput(true);
      
    } catch (err: any) {
      console.error('❌ Login error:', err);
      trackEvent('login_failed');
      setError(err.message || 'Error sending login code. Please try again.');
      
      // Clear stored data on error
      localStorage.removeItem('pg_user_role');
      localStorage.removeItem('pg_user_email');
      localStorage.removeItem('pg_auth_timestamp');
    } finally {
      setIsLoading(false);
    }
  };

  /**
   * Verify OTP and login
   */
  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError('');
    setMessage('');
    
    try {
      // Validate OTP format
      if (!otp || otp.trim().length < 6) {
        throw new Error('Please enter a valid verification code');
      }

      const cleanEmail = email.toLowerCase().trim();
      const storedRole = localStorage.getItem('pg_user_role');
      const storedEmail = localStorage.getItem('pg_user_email');

      console.log('🔐 Verifying OTP...', { 
        email: cleanEmail, 
        storedRole, 
        storedEmail 
      });

      // Verify OTP
      await verifyOtp(cleanEmail, otp.trim());
      
      console.log('✅ OTP verified successfully');

      // CRITICAL: Re-verify and set role after OTP verification
      const finalRole = localStorage.getItem('pg_user_role');
      const finalEmail = localStorage.getItem('pg_user_email');

      console.log('🔍 Final check:', { finalRole, finalEmail });

      // If tenant, update tenant record with auth_user_id
      if (finalRole === 'tenant' || storedRole === 'tenant') {
        console.log('🔄 Tenant login - updating tenant record...');
        
        const { data: { user } } = await supabase.auth.getUser();
        
        if (user) {
          console.log('🔄 Linking tenant to auth user:', user.id);
          
          await supabase
            .from('tenants')
            .update({ 
              auth_user_id: user.id 
            })
            .eq('email', cleanEmail);
          
          console.log('✅ Tenant record updated with auth_user_id');
        }

        // FORCE tenant role
        localStorage.setItem('pg_user_role', 'tenant');
        localStorage.setItem('pg_user_email', cleanEmail);
        localStorage.setItem('pg_auth_timestamp', String(Date.now()));
        
        trackEvent('login_success');
        identifyUser(user?.id || cleanEmail, 'tenant', cleanEmail);
        setMessage('✓ Login successful! Redirecting to tenant dashboard...');
        
        // Force redirect to tenant dashboard
        setTimeout(() => {
          console.log('🔄 Forcing redirect to tenant dashboard');
          window.location.href = window.location.origin + '/#/my-dashboard';
        }, 500);
        
      } else {
        // Owner login
        localStorage.setItem('pg_user_role', 'owner');
        localStorage.setItem('pg_user_email', cleanEmail);
        
        trackEvent('login_success');
        identifyUser(cleanEmail, 'owner', cleanEmail);
        setMessage('✓ Login successful! Redirecting...');
        
        setTimeout(() => {
          console.log('🔄 Redirecting to owner dashboard');
          navigate('/dashboard');
        }, 500);
      }
      
    } catch (err: any) {
      console.error('❌ OTP verification error:', err);
      trackEvent('otp_verification_failed');
      
      let errorMessage = err.message || 'Invalid verification code';
      
      // Handle common errors
      if (errorMessage.includes('Token has expired') || errorMessage.includes('expired')) {
        errorMessage = 'Verification code has expired. Please request a new one.';
      } else if (errorMessage.includes('Invalid') || errorMessage.includes('invalid')) {
        errorMessage = 'Invalid verification code. Please check and try again.';
      }
      
      setError(errorMessage);
    } finally {
      setIsLoading(false);
    }
  };



  /**
   * Request new OTP
   */
  const handleRequestNewCode = async () => {
    setIsLoading(true);
    setError('');
    setOtp('');
    
    try {
      console.log('🔄 Requesting new OTP...');
      
      const { error: signInError } = await signIn(email.toLowerCase().trim());
      if (signInError) throw signInError;
      
      setMessage('✓ New verification code sent!');
      
    } catch (err: any) {
      console.error('❌ Resend error:', err);
      setError('Failed to send new code. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4 relative">
      <div className="absolute top-4 right-4">
        <ThemeToggle />
      </div>
      <div className="w-full max-w-md space-y-8">
        <div className="flex flex-col items-center text-center">
          <BrandMark className="size-[7.5rem] mb-4" />
          <h1 className="font-brand text-4xl tracking-wide">
            Ashirwad PG
          </h1>
          <p className="text-muted-foreground mt-2">Manage your property with ease</p>
        </div>

        <Card>
          <CardContent className="pt-6">
          {!showOtpInput ? (
            <>
              {/* Role Toggle */}
              <Tabs
                value={isTenant ? 'tenant' : 'owner'}
                onValueChange={(value) => {
                  setIsTenant(value === 'tenant');
                  setError('');
                  setMessage('');
                }}
                className="mb-6"
              >
                <TabsList className="grid w-full grid-cols-2">
                  <TabsTrigger value="owner">Owner</TabsTrigger>
                  <TabsTrigger value="tenant">Tenant</TabsTrigger>
                </TabsList>
              </Tabs>

              <form onSubmit={handleSendCode} className="space-y-4">
                <div className="space-y-2">
                  <Label className="flex items-center gap-2">
                    <Mail className="size-4" />
                    Email address
                  </Label>
                  <Input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    disabled={isLoading}
                  />
                  {isTenant && (
                    <p className="text-xs text-muted-foreground flex items-center gap-1">
                      <Info className="size-3" />
                      Use the email from your invitation
                    </p>
                  )}
                </div>

                <Button type="submit" disabled={isLoading || !email} className="w-full">
                  {isLoading ? (
                    <>
                      <Loader2 className="size-4 animate-spin" />
                      Sending...
                    </>
                  ) : (
                    'Send Login Code'
                  )}
                </Button>
              </form>

              {/* Back to Home */}
              <div className="mt-6 text-center">
                <button
                  onClick={() => navigate('/')}
                  className="text-sm text-muted-foreground hover:text-primary transition-colors flex items-center gap-1 mx-auto"
                >
                  <ArrowLeft className="w-3 h-3" />
                  Back to Home
                </button>
              </div>
            </>
          ) : (
            /* OTP Verification Form */
            <form onSubmit={handleVerifyOtp} className="space-y-4">
              <button 
                type="button"
                onClick={() => {
                  setShowOtpInput(false);
                  setOtp('');
                  setError('');
                  setMessage('');
                }}
                className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1 mb-2 transition-colors"
              >
                <ArrowLeft className="w-3 h-3" /> Back to email
              </button>
              
              <div className="space-y-2">
                <Label className="flex items-center gap-2">
                  <KeyRound className="size-4" />
                  Enter Verification Code
                </Label>
                <Input
                  type="text"
                  required
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/\s/g, ''))}
                  className="tracking-widest font-mono text-center text-lg"
                  placeholder="000000"
                  autoFocus
                  maxLength={8}
                  disabled={isLoading}
                />
                <p className="text-xs text-muted-foreground text-center">
                  Code sent to <span className="font-medium text-foreground">{email}</span>
                </p>
              </div>

              <Button
                type="submit"
                disabled={isLoading || otp.length < 6}
                className="w-full"
              >
                {isLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Verifying...
                  </>
                ) : (
                  <>
                    <CheckCircle className="w-4 h-4" />
                    Verify & Login
                  </>
                )}
              </Button>

              <Button
                type="button"
                variant="ghost"
                onClick={handleRequestNewCode}
                disabled={isLoading}
                className="w-full"
              >
                <RefreshCw className="size-3" /> Request New Code
              </Button>
            </form>
          )}

          {message && (
            <Alert className="mt-4">
              <CheckCircle className="size-4" />
              <AlertDescription>{message}</AlertDescription>
            </Alert>
          )}

          {error && (
            <Alert className="mt-4">
              <AlertTriangle className="size-4" />
              <AlertDescription className="whitespace-pre-line">{error}</AlertDescription>
            </Alert>
          )}
          </CardContent>
        </Card>

        {/* Footer */}
        <p className="text-center text-xs text-muted-foreground">
          {isTenant ? 'New tenant? Check your email for invitation link' : 'Sign in with your registered email address'}
        </p>
      </div>
    </div>
  );
};

export default Login;
