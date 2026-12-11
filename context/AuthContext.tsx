import React, { createContext, useContext, useEffect, useState } from 'react';
import { useAuth as useWorkOSAuth } from '@workos-inc/authkit-react';
import { Session, User } from '@supabase/supabase-js';
import { insertPendingTenant, getTenantByEmail } from '../lib/cloudTenants';
import { acceptInvitationWithSession } from '../lib/invitations';
import { apiRequest, setAccessTokenGetter } from '../lib/api';
import { clearSavedTables } from '../lib/tableCache';

/** caretaker = view-only staff login; the server decides who gets it. */
export type UserRole = 'owner' | 'tenant' | 'caretaker';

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

const bootstrapDevDemo = (): void => {
  if (
    typeof window === 'undefined' ||
    !import.meta.env.DEV ||
    !['localhost', '127.0.0.1'].includes(window.location.hostname)
  ) {
    return;
  }
  const params = new URLSearchParams(window.location.search);
  const demoParam = params.get('demo');
  if (demoParam === 'owner' || demoParam === 'tenant') {
    localStorage.setItem('pg_demo_mode', 'true');
    localStorage.setItem('pg_user_role', demoParam);
    localStorage.setItem(
      'pg_user_email',
      demoParam === 'owner' ? 'demo.owner@ashirwadpg.com' : 'demo.tenant@ashirwadpg.com'
    );
    if (demoParam === 'tenant') {
      localStorage.setItem('pg_tenant_name', 'Demo Tenant');
    }
  } else if (demoParam === 'off') {
    localStorage.removeItem('pg_demo_mode');
    localStorage.removeItem('pg_user_role');
    localStorage.removeItem('pg_user_email');
    localStorage.removeItem('pg_tenant_name');
  }
};

bootstrapDevDemo();

const isDemoMode = (): boolean => {
  bootstrapDevDemo();
  const demoFlag = localStorage.getItem('pg_demo_mode');
  const demoEmail = localStorage.getItem('pg_user_email');
  return (
    demoFlag === 'true' ||
    demoEmail === 'demo.owner@ashirwadpg.com' ||
    demoEmail === 'demo.tenant@ashirwadpg.com'
  );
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

const envAdminEmails = (
  typeof import.meta !== 'undefined' && import.meta.env?.VITE_ADMIN_EMAILS
    ? String(import.meta.env.VITE_ADMIN_EMAILS).split(',')
    : []
)
  .map((e: string) => e.trim().toLowerCase())
  .filter(Boolean);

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
      if (stored === 'owner' || stored === 'tenant' || stored === 'caretaker') return stored;
    }
    return 'tenant';
  });
  const [isDemo, setIsDemo] = useState(() => isDemoMode());
  const [ready, setReady] = useState(false);

  useEffect(() => {
    localStorage.removeItem('pg_local_auth');
  }, []);

  useEffect(() => {
    setAccessTokenGetter(async () => {
      if (!workos.user) return null;
      return await workos.getAccessToken();
    });
    return () => setAccessTokenGetter(null);
  }, [workos]);

  const storedEmail =
    typeof window !== 'undefined' ? localStorage.getItem('pg_user_email') : null;
  const activeEmail =
    workos.user?.email || (isDemo ? storedEmail || 'demo.owner@ashirwadpg.com' : null);
  const activeId = workos.user?.id || (isDemo ? 'demo' : null);

  const session = activeEmail && activeId ? asSession(activeId, activeEmail) : null;
  const user = activeEmail && activeId ? asUser(activeId, activeEmail) : null;

  useEffect(() => {
    let cancelled = false;

    const sync = async () => {
      if (workos.isLoading) {
        window.setTimeout(() => {
          if (!cancelled) {
            setReady(true);
          }
        }, 1500);
        return;
      }

      if (isDemoMode() && !workos.user) {
        const demoRole =
          (localStorage.getItem('pg_user_role') as UserRole) || 'owner';
        if (!cancelled) {
          setIsDemo(true);
          setRole(demoRole);
          setReady(true);
        }
        return;
      }

      const currentUserEmail = workos.user?.email?.toLowerCase();

      if (!workos.user || !currentUserEmail) {
        clearSavedTables();
        localStorage.removeItem('pg_user_email');
        localStorage.removeItem('pg_user_role');
        localStorage.removeItem('pg_tenant_name');
        if (!cancelled) {
          setIsDemo(false);
          setRole('tenant');
          setReady(true);
        }
        return;
      }

      try {
        const email = currentUserEmail;
        const previousEmail = (localStorage.getItem('pg_user_email') || '').toLowerCase();
        const knownRole = localStorage.getItem('pg_user_role');
        localStorage.setItem('pg_user_email', email);

        // Same owner or caretaker as last time: open straight away with the saved
        // role (and the data saved on the phone) and check with the server in the
        // background. The server still checks every request, so this only skips a wait.
        if (previousEmail === email && (knownRole === 'owner' || knownRole === 'caretaker') && !cancelled) {
          setRole(knownRole);
          setIsDemo(false);
          setReady(true);
        }

        const pendingInviteToken = sessionStorage.getItem('pg_pending_invite_token');
        if (pendingInviteToken) {
          try {
            await acceptInvitationWithSession(pendingInviteToken);
          } catch (invErr) {
            console.warn('[AUTH_SYNC] Pending invite activation failed:', invErr);
          } finally {
            sessionStorage.removeItem('pg_pending_invite_token');
          }
        }

        let nextRole: UserRole = ADMIN_EMAILS.has(email) ? 'owner' : 'tenant';
        let serverTenant: any = null;

        try {
          const me = await apiRequest<{
            role: UserRole;
            tenant: any;
          }>('/me');
          if (me?.role === 'owner' || me?.role === 'tenant' || me?.role === 'caretaker') {
            nextRole = me.role;
          }
          serverTenant = me?.tenant || null;
        } catch (meErr) {
          console.warn('[AUTH_SYNC] /me check fallback:', meErr);
        }

        // Only a tenant login gets a pending tenant record; never owner or caretaker.
        if (nextRole === 'tenant' && workos.user?.id && !serverTenant) {
          await insertPendingTenant({ id: workos.user.id, email });
          serverTenant = await Promise.race([
            getTenantByEmail(email),
            new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 2000)),
          ]);
        }

        sessionStorage.removeItem('pg_auth_intent');
        localStorage.setItem('pg_user_role', nextRole);
        if (serverTenant?.name) {
          localStorage.setItem('pg_tenant_name', serverTenant.name);
        } else if (nextRole !== 'tenant') {
          localStorage.removeItem('pg_tenant_name');
        }
        if (!cancelled) setRole(nextRole);
      } catch (err) {
        console.error('[AUTH_SYNC] WorkOS session sync failed:', err);
        const storedRole = localStorage.getItem('pg_user_role');
        const fallbackRole: UserRole = ADMIN_EMAILS.has(currentUserEmail)
          ? 'owner'
          : storedRole === 'caretaker'
            ? 'caretaker'
            : 'tenant';
        if (!cancelled) setRole(fallbackRole);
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

  const startAdminSignIn = async (hintEmail?: string) => {
    sessionStorage.setItem('pg_auth_intent', 'admin');
    try {
      const url = await workos.getSignInUrl({
        state: { intent: 'admin' },
        ...(hintEmail ? { loginHint: hintEmail.trim() } : {}),
      });
      if (url && url.length > 5) {
        window.location.assign(url);
        return;
      }
    } catch (urlErr) {
      console.warn('[AUTH_SIGN_IN] getSignInUrl failed, trying workos.signIn:', urlErr);
    }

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
    clearSavedTables();
    localStorage.removeItem('pg_user_email');
    localStorage.removeItem('pg_user_role');
    localStorage.removeItem('pg_tenant_name');
    localStorage.removeItem('pg_demo_mode');
    localStorage.removeItem('pg_local_auth');
    localStorage.removeItem('pg_application_status');
    sessionStorage.removeItem('pg_auth_intent');
    setIsDemo(false);
    setRole('tenant');
    try {
      await workos.signOut({ returnTo: `${window.location.origin}/#/` });
    } catch {
      window.location.hash = '#/login';
    }
    window.setTimeout(() => {
      if (
        !window.location.hash.includes('/login') &&
        !window.location.hash.includes('/admin')
      ) {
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
    session,
    user,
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
