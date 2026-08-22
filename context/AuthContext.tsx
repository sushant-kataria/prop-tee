import React, { createContext, useContext, useEffect, useState } from 'react';
import { useAuth as useWorkOSAuth } from '@workos-inc/authkit-react';
import { Session, User } from '@supabase/supabase-js';
import { insertPendingTenant, getTenantByEmail } from '../lib/cloudTenants';

export type UserRole = 'owner' | 'tenant';

interface AuthContextType {
  session: Session | null;
  user: User | null;
  role: UserRole;
  loading: boolean;
  isDemo: boolean;
  signIn: (email?: string) => Promise<{ error: any }>;
  signInWithPassword: (email: string, _password?: string) => Promise<void>;
  startAdminSignIn: (email?: string) => Promise<void>;
  startTenantSignUp: (email?: string) => Promise<void>;
  workosReady: boolean;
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

function asUser(id: string, email: string): User {
  return {
    id,
    email,
    app_metadata: {},
    user_metadata: {},
    aud: 'workos',
    created_at: new Date().toISOString(),
  } as User;
}

function asSession(id: string, email: string): Session {
  return {
    access_token: 'workos',
    refresh_token: '',
    expires_in: 3600,
    token_type: 'bearer',
    user: asUser(id, email),
  } as Session;
}

const envAdminEmails = (typeof import.meta !== 'undefined' && import.meta.env?.VITE_ADMIN_EMAILS
  ? String(import.meta.env.VITE_ADMIN_EMAILS).split(',')
  : []
).map((e: string) => e.trim().toLowerCase()).filter(Boolean);

export const ADMIN_EMAILS = new Set([
  'admin@ashirwadpg.com',
  'sushantkat@gmail.com',
  'sudhirkataria8765@gmail.com',
  ...envAdminEmails,
]);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const workos = useWorkOSAuth();
  const [role, setRole] = useState<UserRole>(() => {
    if (typeof window !== 'undefined') {
      const stored = localStorage.getItem('pg_user_role') as UserRole;
      if (stored) return stored;
    }
    return 'owner';
  });
  const [isDemo, setIsDemo] = useState(() => isDemoMode());
  const [ready, setReady] = useState(false);

  useEffect(() => {
    localStorage.removeItem('pg_local_auth');
  }, []);

  const storedEmail = typeof window !== 'undefined' ? localStorage.getItem('pg_user_email') : null;
  const activeEmail = workos.user?.email || storedEmail || (isDemo ? 'demo.owner@ashirwadpg.com' : null);
  const activeId = workos.user?.id || storedEmail || (isDemo ? 'demo' : null);

  const session = activeEmail && activeId ? asSession(activeId, activeEmail) : null;
  const user = activeEmail && activeId ? asUser(activeId, activeEmail) : null;

  useEffect(() => {
    let cancelled = false;

    const sync = async () => {
      console.log('[AUTH_SYNC] Starting sync:', {
        workosLoading: workos.isLoading,
        workosUser: workos.user?.email,
        storedEmail,
        isDemo: isDemoMode(),
        currentReady: ready,
      });

      if (workos.isLoading) {
        window.setTimeout(() => {
          if (!cancelled) {
            console.log('[AUTH_SYNC] Timeout reached while workos.isLoading, setting ready=true');
            setReady(true);
          }
        }, 1500);
        return;
      }

      if (isDemoMode() && !workos.user) {
        const demoRole = (localStorage.getItem('pg_user_role') as UserRole) || 'owner';
        console.log('[AUTH_SYNC] Demo mode active, role:', demoRole);
        if (!cancelled) {
          setIsDemo(true);
          setRole(demoRole);
          setReady(true);
        }
        return;
      }

      const currentUserEmail = workos.user?.email?.toLowerCase() || storedEmail?.toLowerCase();
      console.log('[AUTH_SYNC] Resolved currentUserEmail:', currentUserEmail);

      if (!currentUserEmail) {
        console.log('[AUTH_SYNC] No user email found. Marking ready with default owner state.');
        if (!cancelled) {
          setIsDemo(false);
          setRole('owner');
          setReady(true);
        }
        return;
      }

      try {
        const email = currentUserEmail;
        localStorage.setItem('pg_user_email', email);
        const intent = sessionStorage.getItem('pg_auth_intent');
        console.log('[AUTH_SYNC] Processing email:', email, 'intent:', intent, 'isAdmin:', ADMIN_EMAILS.has(email));

        if (intent !== 'admin' && !ADMIN_EMAILS.has(email) && workos.user?.id) {
          await insertPendingTenant({ id: workos.user.id, email });
        }

        const tenant = await Promise.race([
          getTenantByEmail(email),
          new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 2000)),
        ]);

        let nextRole: UserRole = 'tenant';
        if (ADMIN_EMAILS.has(email) || intent === 'admin') {
          nextRole = 'owner';
        } else if (tenant) {
          nextRole = 'tenant';
        } else {
          nextRole = 'tenant';
        }

        console.log('[AUTH_SYNC] Determined nextRole:', nextRole, 'for email:', email);
        sessionStorage.removeItem('pg_auth_intent');
        localStorage.setItem('pg_user_role', nextRole);
        if (tenant?.name) localStorage.setItem('pg_tenant_name', tenant.name);
        else if (nextRole === 'owner') localStorage.removeItem('pg_tenant_name');
        if (!cancelled) setRole(nextRole);
      } catch (err) {
        console.error('[AUTH_SYNC] WorkOS session sync failed:', err);
        if (!cancelled) setRole(sessionStorage.getItem('pg_auth_intent') === 'admin' ? 'owner' : 'tenant');
      } finally {
        if (!cancelled) {
          setIsDemo(false);
          setReady(true);
          console.log('[AUTH_SYNC] Sync complete. setReady(true)');
        }
      }
    };

    sync();
    return () => {
      cancelled = true;
    };
  }, [workos.isLoading, workos.user?.id, workos.user?.email, storedEmail]);

  const signIn = async (email?: string) => {
    try {
      sessionStorage.setItem('pg_auth_intent', 'tenant');
      await workos.signIn({
        loginHint: email,
        state: { intent: 'tenant' },
      });
      return { error: null };
    } catch (error) {
      return { error };
    }
  };

  const signInWithPassword = async (email: string) => {
    sessionStorage.setItem('pg_auth_intent', 'tenant');
    await workos.signIn({
      loginHint: email,
      state: { intent: 'tenant' },
    });
  };

  const startAdminSignIn = async (hintEmail?: string) => {
    console.log('[AUTH_SIGN_IN] startAdminSignIn triggered with hintEmail:', hintEmail);
    sessionStorage.setItem('pg_auth_intent', 'admin');
    try {
      console.log('[AUTH_SIGN_IN] Calling workos.getSignInUrl...');
      const url = await workos.getSignInUrl({
        state: { intent: 'admin' },
        ...(hintEmail ? { loginHint: hintEmail.trim() } : {}),
      });
      console.log('[AUTH_SIGN_IN] Received URL from getSignInUrl:', url);
      if (url && url.length > 5) {
        console.log('[AUTH_SIGN_IN] Navigating browser to WorkOS AuthKit URL:', url);
        window.location.assign(url);
        return;
      }
    } catch (urlErr) {
      console.warn('[AUTH_SIGN_IN] getSignInUrl failed, trying workos.signIn:', urlErr);
    }

    console.log('[AUTH_SIGN_IN] Attempting fallback workos.signIn...');
    await workos.signIn({
      state: { intent: 'admin' },
      ...(hintEmail ? { loginHint: hintEmail.trim() } : {}),
    });
  };

  const startTenantSignUp = async (email?: string) => {
    sessionStorage.setItem('pg_auth_intent', 'tenant');
    if (email && ADMIN_EMAILS.has(email.toLowerCase().trim())) {
      throw new Error('This email is reserved for admin.');
    }
    const url = await workos.getSignUpUrl({
      loginHint: email,
      state: { intent: 'tenant' },
    });
    if (!url) {
      await workos.signUp({ loginHint: email, state: { intent: 'tenant' } });
      return;
    }
    window.location.assign(url);
  };

  const verifyOtp = async () => {
    throw new Error('OTP login was replaced by WorkOS AuthKit.');
  };

  const signOut = async () => {
    localStorage.removeItem('pg_user_email');
    localStorage.removeItem('pg_user_role');
    localStorage.removeItem('pg_tenant_name');
    localStorage.removeItem('pg_demo_mode');
    localStorage.removeItem('pg_local_auth');
    localStorage.removeItem('pg_application_status');
    sessionStorage.removeItem('pg_auth_intent');
    setIsDemo(false);
    setRole('owner');
    try {
      await workos.signOut({ returnTo: `${window.location.origin}/#/` });
    } catch {
      window.location.hash = '#/login';
    }
    window.setTimeout(() => {
      if (!window.location.hash.includes('/login') && !window.location.hash.includes('/admin')) {
        window.location.hash = '#/login';
      }
    }, 400);
  };

  const loginAsDemo = async (demoRole: UserRole) => {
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
  };

  const value: AuthContextType = {
    session: workos.user ? session : isDemo ? asSession('demo', localStorage.getItem('pg_user_email') || '') : null,
    user: workos.user ? user : isDemo ? asUser('demo', localStorage.getItem('pg_user_email') || '') : null,
    role,
    loading: !ready,
    isDemo,
    signIn,
    signInWithPassword,
    startAdminSignIn,
    startTenantSignUp,
    workosReady: !workos.isLoading,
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
