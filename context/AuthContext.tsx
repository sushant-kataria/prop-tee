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
  startAdminSignIn: () => Promise<void>;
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

const ADMIN_EMAILS = new Set([
  'admin@ashirwadpg.com',
  'sushantkat@gmail.com',
]);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const workos = useWorkOSAuth();
  const [role, setRole] = useState<UserRole>('owner');
  const [isDemo, setIsDemo] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    localStorage.removeItem('pg_local_auth');
  }, []);

  const session = workos.user
    ? asSession(workos.user.id, workos.user.email)
    : isDemo ? null : null;
  const user = workos.user ? asUser(workos.user.id, workos.user.email) : null;

  useEffect(() => {
    let cancelled = false;

    const sync = async () => {
      if (workos.isLoading) {
        window.setTimeout(() => {
          if (!cancelled) setReady(true);
        }, 4000);
        return;
      }

      if (isDemoMode() && !workos.user) {
        const demoRole = (localStorage.getItem('pg_user_role') as UserRole) || 'owner';
        if (!cancelled) {
          setIsDemo(true);
          setRole(demoRole);
          setReady(true);
        }
        return;
      }

      if (!workos.user) {
        if (!cancelled) {
          setIsDemo(false);
          setRole('owner');
          setReady(true);
        }
        return;
      }

      try {
        const email = workos.user.email.toLowerCase();
        localStorage.setItem('pg_user_email', email);
        const intent = sessionStorage.getItem('pg_auth_intent');
        const pending = typeof sessionStorage !== 'undefined' && sessionStorage.getItem('pg_pending_application');

        if (intent !== 'admin' && !ADMIN_EMAILS.has(email)) {
          await insertPendingTenant({ id: workos.user.id, email });
        }

        const tenant = await Promise.race([
          getTenantByEmail(email),
          new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 2500)),
        ]);

        let nextRole: UserRole = 'tenant';
        if (tenant) {
          nextRole = 'tenant';
        } else if (intent === 'admin' || ADMIN_EMAILS.has(email)) {
          nextRole = 'owner';
        } else {
          nextRole = 'tenant';
        }

        sessionStorage.removeItem('pg_auth_intent');
        localStorage.setItem('pg_user_role', nextRole);
        if (tenant?.name) localStorage.setItem('pg_tenant_name', tenant.name);
        else if (nextRole === 'owner') localStorage.removeItem('pg_tenant_name');
        if (!cancelled) setRole(nextRole);
      } catch (err) {
        console.error('WorkOS session sync failed:', err);
        if (!cancelled) setRole(sessionStorage.getItem('pg_auth_intent') === 'admin' ? 'owner' : 'tenant');
      } finally {
        if (!cancelled) {
          setIsDemo(false);
          setReady(true);
        }
      }
    };

    sync();
    return () => {
      cancelled = true;
    };
  }, [workos.isLoading, workos.user?.id, workos.user?.email]);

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

  const startAdminSignIn = async () => {
    sessionStorage.setItem('pg_auth_intent', 'admin');
    if (workos.isLoading) {
      throw new Error('WorkOS is still starting. Wait one second and click again.');
    }
    const url = await workos.getSignInUrl({
      state: { intent: 'admin' },
      loginHint: 'sushantkat@gmail.com',
    });
    if (!url) {
      throw new Error('WorkOS did not return a login URL. Refresh the page and try again.');
    }
    window.location.assign(url);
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
      await workos.signOut({ returnTo: `${window.location.origin}/#/login` });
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
