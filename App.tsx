import React, { Suspense, lazy, useEffect, useState } from 'react';
import { HashRouter as Router, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import Layout from './components/Layout';
import ErrorBoundary from './components/ErrorBoundary';
import { ThemeProvider, useTheme } from './context/ThemeContext';
import { AuthKitProvider, useAuth as useWorkOSAuth } from '@workos-inc/authkit-react';
import { AuthProvider, useAuth, ADMIN_EMAILS } from './context/AuthContext';
import { useAppHandlers } from './hooks/useAppHandlers';
import { hideSplash, isNativeApp } from './lib/nativeApp';
import { Loader2 } from 'lucide-react';
import TenantLayout from './components/TenantLayout';
import Toaster from './components/ui/toaster';

// Each screen loads only when it is opened, so the app starts with a much smaller file.
const Dashboard = lazy(() => import('./pages/Dashboard'));
const Tenants = lazy(() => import('./pages/Tenants'));
const Rooms = lazy(() => import('./pages/Rooms'));
const Payments = lazy(() => import('./pages/Payments'));
const Expenses = lazy(() => import('./pages/Expenses'));
const Complaints = lazy(() => import('./pages/Complaints'));
const Settings = lazy(() => import('./pages/Settings'));
const Login = lazy(() => import('./pages/Login'));
const TenantAuth = lazy(() => import('./pages/TenantAuth'));
const AdminLogin = lazy(() => import('./pages/AdminLogin'));
const TenantDashboard = lazy(() => import('./pages/TenantDashboard'));
const AcceptInvite = lazy(() => import('./pages/AcceptInvite'));
const AboutUs = lazy(() => import('./pages/Aboutus'));
const Applications = lazy(() => import('./pages/Applications'));
const MonthRegister = lazy(() => import('./pages/MonthRegister'));
const TenantApplicationForm = lazy(() => import('./pages/TenantApplicationForm'));
const CaretakerHome = lazy(() => import('./pages/CaretakerHome'));
const TenantPayments = lazy(() => new URLSearchParams(location.search).get('look') === 'old' ? import('./pages/TenantPaymentsOld') : import('./pages/TenantPayments'));
const TenantComplaints = lazy(() => import('./pages/TenantComplaints'));

const ScreenLoading: React.FC = () => (
  <div className="min-h-screen flex items-center justify-center bg-background">
    <Loader2 className="w-8 h-8 animate-spin text-primary" />
  </div>
);

/**
 * Protected Route — requires a real Supabase session or demo mode.
 * No localStorage timestamp bypasses.
 */
const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { session, loading, isDemo } = useAuth();
  console.log('[ROUTE_GUARD] ProtectedRoute evaluation:', {
    currentHash: window.location.hash,
    session: Boolean(session),
    loading,
    isDemo,
  });

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-4">
          <Loader2 className="w-8 h-8 animate-spin text-primary" />
          <p className="text-sm text-muted-foreground">Loading...</p>
        </div>
      </div>
    );
  }

  if (!session && !isDemo) {
    console.warn('[ROUTE_GUARD] ProtectedRoute blocking access (no session/demo). Redirecting to /login');
    return <Navigate to="/login" replace />;
  }

  return <>{children}</>;
};

/**
 * Role-Based Route — renders children only when the user's role matches.
 * For demo mode the role comes from localStorage; for real users from AuthContext.
 */
const RoleRoute: React.FC<{
  children: React.ReactNode;
  allowed: 'owner' | 'tenant' | 'caretaker';
}> = ({ children, allowed }) => {
  const { role, loading, isDemo } = useAuth();
  console.log('[ROUTE_GUARD] RoleRoute evaluation:', {
    currentHash: window.location.hash,
    allowed,
    currentRole: role,
    loading,
    isDemo,
  });

  if (loading && !isDemo) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  if (role !== allowed) {
    console.warn(`[ROUTE_GUARD] RoleRoute mismatch! User role is '${role}' but '${allowed}' is required.`);
    if (role === 'tenant') return <Navigate to="/my-dashboard" replace />;
    if (role === 'owner') return <Navigate to="/dashboard" replace />;
    if (role === 'caretaker') return <Navigate to="/caretaker" replace />;
    return <Navigate to="/login" replace />;
  }

  return <>{children}</>;
};

/**
 * Redirects to the appropriate dashboard based on the user's role.
 */
const RoleBasedRedirect: React.FC = () => {
  const { role, session, isDemo } = useAuth();
  console.log('[ROUTE_GUARD] RoleBasedRedirect fallback:', { role, session: Boolean(session), isDemo });

  if (!session && !isDemo) {
    return <Navigate to="/" replace />;
  }

  if (role === 'tenant') return <Navigate to="/my-dashboard" replace />;
  if (role === 'owner') return <Navigate to="/dashboard" replace />;
  if (role === 'caretaker') return <Navigate to="/caretaker" replace />;

  return <Navigate to="/" replace />;
};

const PostLoginRedirect: React.FC = () => {
  const { session, role, loading, isDemo, user } = useAuth();
  const location = useLocation();

  console.log('[POST_LOGIN_REDIRECT] Evaluation:', {
    pathname: location.pathname,
    hash: window.location.hash,
    session: Boolean(session),
    userEmail: user?.email,
    role,
    loading,
    isDemo,
  });

  if (loading) return null;

  const isOwner = role === 'owner' || (user?.email && ADMIN_EMAILS.has(user.email.toLowerCase()));
  if ((session || isDemo) && isOwner) {
    // Keep the public homepage (/) reachable while logged in as owner/admin.
    // Only bounce away from auth/login portals and tenant-only pages.
    const authPages = new Set(['/login', '/auth', '/login/owner', '/admin', '/my-dashboard', '/my-payments', '/my-complaints', '/my-profile']);
    if (authPages.has(location.pathname)) {
      console.log(`[POST_LOGIN_REDIRECT] Authenticated owner on '${location.pathname}' -> forwarding to /dashboard`);
      return <Navigate to="/dashboard" replace />;
    }
  }

  // The caretaker login only has its own view-only page.
  if (session && role === 'caretaker' && location.pathname !== '/caretaker') {
    const publicPages = new Set(['/', '/apply', '/accept-invite']);
    if (!publicPages.has(location.pathname)) {
      return <Navigate to="/caretaker" replace />;
    }
  }

  if (session && role === 'tenant') {
    const tenantBypassPages = new Set(['/dashboard', '/register', '/tenants', '/applications', '/rooms', '/payments', '/expenses', '/complaints', '/settings', '/', '/login', '/auth', '/login/owner', '/admin']);
    if (tenantBypassPages.has(location.pathname) || location.pathname.startsWith('/tenants/')) {
      console.log(`[POST_LOGIN_REDIRECT] Authenticated tenant on '${location.pathname}' -> forwarding to /my-dashboard`);
      return <Navigate to="/my-dashboard" replace />;
    }
  }

  return null;
};

/**
 * "/" is the public website. In the Android app it sends the person straight
 * to their own screen (or to sign in) instead of loading the website first.
 */
const HomeRoute: React.FC = () => {
  const { session, loading, isDemo, role } = useAuth();
  if (!isNativeApp) return <AboutUs />;
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }
  if (session || isDemo) {
    if (role === 'owner') return <Navigate to="/dashboard" replace />;
    if (role === 'caretaker') return <Navigate to="/caretaker" replace />;
    if (role === 'tenant') return <Navigate to="/my-dashboard" replace />;
  }
  return <Navigate to="/login" replace />;
};

/**
 * Main Application Routes
 */
const AppRoutes: React.FC = () => {
  return (
    <ErrorBoundary>
      <PostLoginRedirect />
      <Suspense fallback={<ScreenLoading />}>
      <Routes>
        {/* Public Routes */}
        <Route path="/" element={<HomeRoute />} />
        <Route path="/login" element={<TenantAuth />} />
        <Route path="/auth" element={<TenantAuth />} />
        <Route path="/admin" element={<AdminLogin />} />
        <Route path="/login/owner" element={<Login />} />
        <Route path="/accept-invite" element={<AcceptInvite />} />
        <Route path="/apply" element={<TenantApplicationForm />} />

        {/* Owner Routes */}
        <Route
          path="/dashboard"
          element={
            <ProtectedRoute>
              <RoleRoute allowed="owner">
                <Layout><Dashboard /></Layout>
              </RoleRoute>
            </ProtectedRoute>
          }
        />
        <Route
          path="/register"
          element={
            <ProtectedRoute>
              <RoleRoute allowed="owner">
                <Layout><MonthRegister /></Layout>
              </RoleRoute>
            </ProtectedRoute>
          }
        />
        <Route
          path="/applications"
          element={
            <ProtectedRoute>
              <RoleRoute allowed="owner">
                <Layout><Applications /></Layout>
              </RoleRoute>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tenants"
          element={
            <ProtectedRoute>
              <RoleRoute allowed="owner">
                <Layout><Tenants /></Layout>
              </RoleRoute>
            </ProtectedRoute>
          }
        />
        <Route
          path="/rooms"
          element={
            <ProtectedRoute>
              <RoleRoute allowed="owner">
                <Layout><Rooms /></Layout>
              </RoleRoute>
            </ProtectedRoute>
          }
        />
        <Route
          path="/payments"
          element={
            <ProtectedRoute>
              <RoleRoute allowed="owner">
                <Layout><Payments /></Layout>
              </RoleRoute>
            </ProtectedRoute>
          }
        />
        <Route
          path="/expenses"
          element={
            <ProtectedRoute>
              <RoleRoute allowed="owner">
                <Layout><Expenses /></Layout>
              </RoleRoute>
            </ProtectedRoute>
          }
        />
        <Route
          path="/complaints"
          element={
            <ProtectedRoute>
              <RoleRoute allowed="owner">
                <Layout><Complaints /></Layout>
              </RoleRoute>
            </ProtectedRoute>
          }
        />
        <Route
          path="/settings"
          element={
            <ProtectedRoute>
              <RoleRoute allowed="owner">
                <Layout><Settings /></Layout>
              </RoleRoute>
            </ProtectedRoute>
          }
        />

        {/* Caretaker (view-only) */}
        <Route
          path="/caretaker"
          element={
            <ProtectedRoute>
              <RoleRoute allowed="caretaker">
                <CaretakerHome />
              </RoleRoute>
            </ProtectedRoute>
          }
        />

        {/* Tenant Routes */}
        <Route
          path="/my-dashboard"
          element={
            <ProtectedRoute>
              <RoleRoute allowed="tenant">
                <TenantLayout><TenantDashboard /></TenantLayout>
              </RoleRoute>
            </ProtectedRoute>
          }
        />
        <Route
          path="/my-profile"
          element={
            <ProtectedRoute>
              <RoleRoute allowed="tenant">
                <TenantLayout><TenantDashboard profile /></TenantLayout>
              </RoleRoute>
            </ProtectedRoute>
          }
        />
        <Route
          path="/my-payments"
          element={
            <ProtectedRoute>
              <RoleRoute allowed="tenant">
                <TenantLayout><TenantPayments /></TenantLayout>
              </RoleRoute>
            </ProtectedRoute>
          }
        />
        <Route
          path="/my-complaints"
          element={
            <ProtectedRoute>
              <RoleRoute allowed="tenant">
                <TenantLayout><TenantComplaints /></TenantLayout>
              </RoleRoute>
            </ProtectedRoute>
          }
        />

        {/* Catch-all redirect based on role */}
        <Route path="*" element={<RoleBasedRedirect />} />
      </Routes>
      </Suspense>
    </ErrorBoundary>
  );
};

/**
 * App Content — handles Supabase auth hash processing on redirect
 */
const AppContent: React.FC = () => {
  const { loading, session, isDemo, role, user } = useAuth();
  const workos = useWorkOSAuth();
  const { theme } = useTheme();
  useAppHandlers(theme === 'dark');

  // Android: hide the launch screen once we know who is signed in.
  useEffect(() => {
    if (!loading) hideSplash();
  }, [loading]);

  useEffect(() => {
    const isOwner = role === 'owner' || (user?.email && ADMIN_EMAILS.has(user.email.toLowerCase()));
    if (!loading && (session || isDemo) && isOwner) {
      const hash = window.location.hash;
      // Allow the public site root (no hash / #/) while logged in.
      // Only bounce owners away from auth portals and tenant pages.
      if (hash === '#/login' || hash === '#/admin' || hash === '#/auth' || hash === '#/my-dashboard') {
        window.location.hash = '#/dashboard';
      }
    }
  }, [loading, session, isDemo, role, user?.email]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('error')) {
      console.error('WorkOS callback error:', params.get('error'), params.get('error_description'));
    }
    if (params.get('code') && !workos.isLoading && !workos.user) {
      console.error('WorkOS returned a code but no session was created. Start login from #/admin in this same tab.');
    }
  }, [workos.isLoading, workos.user]);

  useEffect(() => {
    if (window.location.pathname && window.location.pathname !== '/' && (!window.location.hash || window.location.hash === '#/')) {
      window.location.replace(`${window.location.origin}/#${window.location.pathname}${window.location.search}`);
    }
  }, []);
  const [isProcessingHash, setIsProcessingHash] = useState(() => {
    const hash = window.location.hash;
    return hash && (
      hash.includes('access_token') ||
      hash.includes('type=signup') ||
      hash.includes('type=magiclink') ||
      hash.includes('type=recovery') ||
      hash.includes('type=invite') ||
      hash.includes('type=email')
    );
  });

  useEffect(() => {
    if (isDemo) {
      setIsProcessingHash(false);
      return;
    }

    if (!loading) {
      if (session && isProcessingHash) {
        const currentPath = window.location.hash.split('?')[0].split('#')[0];
        if (currentPath.includes('access_token') || currentPath.includes('type=')) {
          window.location.hash = currentPath.split('?')[0] || '';
        }
        setTimeout(() => setIsProcessingHash(false), 100);
      } else {
        setIsProcessingHash(false);
      }
    }
  }, [loading, session, isProcessingHash, isDemo]);

  return (
    <Router>
      <AppRoutes />
      <Toaster />
    </Router>
  );
};

/**
 * Main App Component
 */
const workosClientId = import.meta.env.VITE_WORKOS_CLIENT_ID as string | undefined;

const App: React.FC = () => {
  return (
    <AuthKitProvider
      clientId={workosClientId || 'missing-workos-client-id'}
      devMode
      // On the website, WorkOS calls go through our own domain (vercel.json rewrite).
      // The Android app has no such proxy (its address is https://localhost), so it
      // talks to WorkOS directly.
      apiHostname={isNativeApp ? undefined : typeof window !== 'undefined' ? window.location.hostname : undefined}
      https={isNativeApp ? true : typeof window !== 'undefined' ? window.location.protocol === 'https:' : true}
      port={!isNativeApp && typeof window !== 'undefined' && window.location.port ? Number(window.location.port) : undefined}
      redirectUri={typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000'}
      onRedirectCallback={(response) => {
        const { user: callbackUser } = (response || {}) as { user?: { email?: string } };
        const callbackEmail = callbackUser?.email?.toLowerCase();
        const isAuthorizedAdmin = Boolean(callbackEmail && ADMIN_EMAILS.has(callbackEmail));

        if (callbackEmail) {
          localStorage.setItem('pg_user_email', callbackEmail);
          localStorage.setItem('pg_user_role', isAuthorizedAdmin ? 'owner' : 'tenant');
        }

        if (isAuthorizedAdmin) {
          window.location.hash = '#/dashboard';
        } else {
          window.location.hash = '#/my-dashboard';
        }
      }}
    >
      <ThemeProvider defaultTheme="light">
        <AuthProvider>
          <AppContent />
        </AuthProvider>
      </ThemeProvider>
    </AuthKitProvider>
  );
};

export default App;
