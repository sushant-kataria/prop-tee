import React, { createContext, useContext, useState, useEffect } from 'react';
import { Session, User } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';

export type UserRole = 'owner' | 'tenant';

interface AuthContextType {
  session: Session | null;
  user: User | null;
  role: UserRole;
  loading: boolean;
  isDemo: boolean;
  signIn: (email: string, shouldCreateUser?: boolean) => Promise<{ error: any }>;
  verifyOtp: (email: string, token: string) => Promise<void>;
  signOut: () => Promise<void>;
  loginAsDemo: (demoRole: UserRole) => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const isDemoMode = (): boolean => {
  const demoFlag = localStorage.getItem('pg_demo_mode');
  const demoEmail = localStorage.getItem('pg_user_email');
  return demoFlag === 'true' ||
    demoEmail === 'demo.owner@ashirwadpg.com' ||
    demoEmail === 'demo.tenant@ashirwadpg.com';
};

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [role, setRole] = useState<UserRole>('owner');
  const [loading, setLoading] = useState(true);
  const [isDemo, setIsDemo] = useState(false);

  useEffect(() => {
    initializeAuth();

    // Auth state listener — registered once with proper cleanup
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      async (event, newSession) => {
        console.log('🔔 Auth state changed:', event);

        if (event === 'SIGNED_IN' && newSession) {
          console.log('✅ User signed in:', newSession.user.email);
          setSession(newSession);
          setUser(newSession.user);

          try {
            const newRole = await detectUserRole(newSession.user.email!, newSession.user.id);
            setRole(newRole);
          } catch (err) {
            console.error('❌ Role detection failed on sign in:', err);
            await supabase.auth.signOut();
            localStorage.clear();
          }
        } else if (event === 'SIGNED_OUT') {
          console.log('👋 User signed out');
          setSession(null);
          setUser(null);
          setRole('owner');
          setIsDemo(false);
          localStorage.clear();
        }
      }
    );

    return () => {
      subscription.unsubscribe();
    };
  }, []);

  /**
   * Initialize authentication state from existing Supabase session.
   * Does NOT set up any listeners — that is handled by the useEffect above.
   */
  const initializeAuth = async () => {
    try {
      setLoading(true);

      if (isDemoMode()) {
        const demoRole = localStorage.getItem('pg_user_role') as UserRole || 'owner';
        const demoEmail = localStorage.getItem('pg_user_email');
        console.log('✅ Demo mode detected:', { role: demoRole, email: demoEmail });
        setIsDemo(true);
        setRole(demoRole);
        setSession(null);
        setUser(null);
        setLoading(false);
        return;
      }

      const { data: { session: currentSession }, error: sessionError } = await supabase.auth.getSession();

      if (sessionError) {
        console.error('❌ Error getting session:', sessionError);
        setLoading(false);
        return;
      }

      if (!currentSession) {
        console.log('ℹ️ No active session');
        setLoading(false);
        return;
      }

      console.log('✅ Session found:', currentSession.user.email);
      setSession(currentSession);
      setUser(currentSession.user);

      try {
        const userRole = await detectUserRole(currentSession.user.email!, currentSession.user.id);
        console.log('✅ Role detected:', userRole);
        setRole(userRole);
      } catch (err) {
        console.error('❌ Role detection failed on init — signing out for safety:', err);
        await supabase.auth.signOut();
        localStorage.clear();
      }
    } catch (error) {
      console.error('❌ Error initializing auth:', error);
    } finally {
      setLoading(false);
    }
  };

  /**
   * Detect user role by querying the tenants table.
   * Throws on DB error so the caller can react (sign out) rather than silently
   * granting an incorrect role.
   */
  const detectUserRole = async (userEmail: string, userId: string): Promise<UserRole> => {
    console.log('🔍 Detecting role for:', { userEmail, userId });

    if (isDemoMode()) {
      const demoRole = localStorage.getItem('pg_user_role') as UserRole || 'owner';
      console.log('✅ Demo mode — Role:', demoRole);
      return demoRole;
    }

    // Priority 1: look up by auth_user_id (most reliable — set during AcceptInvite)
    if (userId) {
      const { data: tenantByAuthId, error: authIdError } = await supabase
        .from('tenants')
        .select('id, email, name, auth_user_id')
        .eq('auth_user_id', userId)
        .maybeSingle();

      if (authIdError) throw authIdError;

      if (tenantByAuthId) {
        console.log('✅ Tenant found by auth_user_id — Role: tenant');
        localStorage.setItem('pg_user_role', 'tenant');
        localStorage.setItem('pg_user_email', tenantByAuthId.email);
        localStorage.setItem('pg_tenant_name', tenantByAuthId.name);
        localStorage.setItem('pg_tenant_id', String(tenantByAuthId.id));
        return 'tenant';
      }
    }

    // Priority 2: look up by email
    if (userEmail) {
      const { data: tenantData, error: tenantError } = await supabase
        .from('tenants')
        .select('id, email, name, auth_user_id')
        .eq('email', userEmail.toLowerCase().trim())
        .maybeSingle();

      if (tenantError) throw tenantError;

      if (tenantData) {
        console.log('✅ Tenant found by email — Role: tenant');
        localStorage.setItem('pg_user_role', 'tenant');
        localStorage.setItem('pg_user_email', tenantData.email);
        localStorage.setItem('pg_tenant_name', tenantData.name);
        localStorage.setItem('pg_tenant_id', String(tenantData.id));

        // Back-fill auth_user_id if missing (first login after AcceptInvite)
        if (!tenantData.auth_user_id && userId) {
          await supabase
            .from('tenants')
            .update({ auth_user_id: userId })
            .eq('id', tenantData.id);
        }

        return 'tenant';
      }
    }

    // Priority 3: check accepted invitations as final fallback
    if (userEmail) {
      const { data: invitationData, error: inviteError } = await supabase
        .from('invitations')
        .select('is_accepted, tenant_email, tenant_id')
        .eq('tenant_email', userEmail.toLowerCase().trim())
        .eq('is_accepted', true)
        .maybeSingle();

      if (inviteError) throw inviteError;

      if (invitationData) {
        console.log('✅ Accepted invitation found — Role: tenant');
        localStorage.setItem('pg_user_role', 'tenant');
        localStorage.setItem('pg_user_email', userEmail.toLowerCase().trim());
        return 'tenant';
      }
    }

    // Not found in tenants → owner
    console.log('✅ User not in tenants — Role: owner');
    localStorage.setItem('pg_user_role', 'owner');
    if (userEmail) localStorage.setItem('pg_user_email', userEmail);
    return 'owner';
  };

  /**
   * Send OTP to email.
   * Pass shouldCreateUser=false for tenant logins (account was already created
   * during AcceptInvite). Pass true (default) for owner self-registration.
   */
  const signIn = async (email: string, shouldCreateUser = true): Promise<{ error: any }> => {
    try {
      console.log('📧 Sending OTP to:', email);

      const { error } = await supabase.auth.signInWithOtp({
        email: email.toLowerCase().trim(),
        options: { shouldCreateUser },
      });

      if (error) {
        console.error('❌ Error sending OTP:', error);
        return { error };
      }

      console.log('✅ OTP sent successfully');
      return { error: null };
    } catch (error) {
      console.error('❌ Sign in error:', error);
      return { error };
    }
  };

  /**
   * Verify OTP and sign in
   */
  const verifyOtp = async (email: string, token: string): Promise<void> => {
    try {
      console.log('🔐 Verifying OTP for:', email);

      const { data, error } = await supabase.auth.verifyOtp({
        email: email.toLowerCase().trim(),
        token: token.trim(),
        type: 'email',
      });

      if (error) {
        console.error('❌ OTP verification error:', error);
        throw error;
      }

      if (!data.user) {
        throw new Error('No user data returned');
      }

      console.log('✅ OTP verified successfully');

      localStorage.setItem('pg_user_email', email.toLowerCase().trim());

      const userRole = await detectUserRole(email.toLowerCase().trim(), data.user.id);
      console.log('✅ Role set:', userRole);

      setSession(data.session);
      setUser(data.user);
      setRole(userRole);
    } catch (error) {
      console.error('❌ Verify OTP error:', error);
      throw error;
    }
  };

  /**
   * Sign out
   */
  const signOut = async (): Promise<void> => {
    try {
      console.log('👋 Signing out...');

      if (!isDemoMode()) {
        await supabase.auth.signOut();
      }

      setSession(null);
      setUser(null);
      setRole('owner');
      setIsDemo(false);

      localStorage.clear();
      sessionStorage.clear();

      console.log('✅ Signed out successfully');

      window.location.href = window.location.origin + '/#/';
    } catch (error) {
      console.error('❌ Sign out error:', error);
      localStorage.clear();
      sessionStorage.clear();
      window.location.href = window.location.origin + '/#/';
    }
  };

  /**
   * Login as demo user — bypasses authentication
   */
  const loginAsDemo = async (demoRole: UserRole): Promise<void> => {
    try {
      console.log('🎭 Logging in as demo:', demoRole);

      supabase.auth.signOut().catch(() => {});

      localStorage.clear();
      sessionStorage.clear();

      if (demoRole === 'owner') {
        localStorage.setItem('pg_user_email', 'demo.owner@ashirwadpg.com');
      } else {
        localStorage.setItem('pg_user_email', 'demo.tenant@ashirwadpg.com');
        localStorage.setItem('pg_tenant_name', 'Demo Tenant');
      }

      localStorage.setItem('pg_user_role', demoRole);
      localStorage.setItem('pg_demo_mode', 'true');

      setIsDemo(true);
      setRole(demoRole);
      setSession(null);
      setUser(null);

      console.log('✅ Demo login successful:', demoRole);
    } catch (error) {
      console.error('❌ Demo login error:', error);
      throw error;
    }
  };

  const value: AuthContextType = {
    session,
    user,
    role,
    loading,
    isDemo,
    signIn,
    verifyOtp,
    signOut,
    loginAsDemo,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
