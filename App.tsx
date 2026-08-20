import React, { useEffect, useState } from 'react';
import { HashRouter as Router, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import Layout from './components/Layout';
import Dashboard from './pages/Dashboard';
import Tenants from './pages/Tenants';
import Rooms from './pages/Rooms';
import Payments from './pages/Payments';
import Expenses from './pages/Expenses';
import Complaints from './pages/Complaints';
import Settings from './pages/Settings';
import Login from './pages/Login';
import TenantAuth from './pages/TenantAuth';
import AdminLogin from './pages/AdminLogin';
import TenantDashboard from './pages/TenantDashboard';
import AcceptInvite from './pages/AcceptInvite';
import AboutUs from './pages/Aboutus';
import Applications from './pages/Applications';
import ErrorBoundary from './components/ErrorBoundary';
import { ThemeProvider, useTheme } from './context/ThemeContext';
import { AuthKitProvider, useAuth as useWorkOSAuth } from '@workos-inc/authkit-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { useAppHandlers } from './hooks/useAppHandlers';
import { Loader2 } from 'lucide-react';
import TenantLayout from './components/TenantLayout';
import TenantPayments from './pages/TenantPayments';
import TenantComplaints from './pages/TenantComplaints';

/**
 * Protected Route — requires a real Supabase session or demo mode.
 * No localStorage timestamp bypasses.
 */
const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { session, loading, isDemo } = useAuth();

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
  allowed: 'owner' | 'tenant';
}> = ({ children, allowed }) => {
  const { role, loading, isDemo } = useAuth();

  if (loading && !isDemo) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  if (role !== allowed) {
    if (role === 'tenant') return <Navigate to="/my-dashboard" replace />;
    if (role === 'owner') return <Navigate to="/dashboard" replace />;
    return <Navigate to="/login" replace />;
  }

  return <>{children}</>;
};

/**
 * Redirects to the appropriate dashboard based on the user's role.
 */
const RoleBasedRedirect: React.FC = () => {
  const { role, session, isDemo } = useAuth();

  if (!session && !isDemo) {
    return <Navigate to="/" replace />;
  }

  if (role === 'tenant') return <Navigate to="/my-dashboard" replace />;
  if (role === 'owner') return <Navigate to="/dashboard" replace />;

  return <Navigate to="/" replace />;
};

const PostLoginRedirect: React.FC = () => {
  const { session, role, loading, isDemo } = useAuth();
  const location = useLocation();

  if (loading) return null;

  const intent = sessionStorage.getItem('pg_auth_intent');
  if (!session && !isDemo && intent === 'admin' && location.pathname === '/login') {
    return <Navigate to="/admin" replace />;
  }

  if (!session && !isDemo) return null;

  if (role === 'owner' && (location.pathname === '/my-dashboard' || location.pathname === '/my-payments' || location.pathname === '/my-complaints')) {
    return <Navigate to="/dashboard" replace />;
  }
  if (role === 'tenant' && (location.pathname === '/dashboard' || location.pathname.startsWith('/tenants') || location.pathname === '/applications' || location.pathname === '/rooms')) {
    return <Navigate to="/my-dashboard" replace />;
  }

  const authPages = new Set(['/', '/login', '/auth', '/login/owner']);
  if (!authPages.has(location.pathname)) return null;

  return <Navigate to={role === 'tenant' ? '/my-dashboard' : '/dashboard'} replace />;
};

/**
 * Main Application Routes
 */
const AppRoutes: React.FC = () => {
  return (
    <ErrorBoundary>
      <PostLoginRedirect />
      <Routes>
        {/* Public Routes */}
        <Route path="/" element={<AboutUs />} />
        <Route path="/login" element={<TenantAuth />} />
        <Route path="/auth" element={<TenantAuth />} />
        <Route path="/admin" element={<AdminLogin />} />
        <Route path="/login/owner" element={<Login />} />
        <Route path="/accept-invite" element={<AcceptInvite />} />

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
    </ErrorBoundary>
  );
};

/**
 * App Content — handles Supabase auth hash processing on redirect
 */
const AppContent: React.FC = () => {
  const { loading, session, isDemo } = useAuth();
  const workos = useWorkOSAuth();
  const { theme } = useTheme();
  useAppHandlers(theme === 'dark');

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('error')) {
      console.error('WorkOS callback error:', params.get('error'), params.get('error_description'));
    }
    if (params.get('code') && !workos.isLoading && !workos.user) {
      console.error('WorkOS returned a code but no session was created. Start login from #/admin in this same tab.');
    }
  }, [workos.isLoading, workos.user]);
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
      redirectUri={typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000'}
      onRedirectCallback={({ state }) => {
        const intent =
          (typeof state === 'object' && state && 'intent' in state
            ? String((state as { intent?: string }).intent)
            : '') || sessionStorage.getItem('pg_auth_intent') || '';
        if (intent === 'admin') {
          window.location.hash = '#/dashboard';
        } else if (intent === 'tenant') {
          window.location.hash = '#/my-dashboard';
        } else {
          window.location.hash = '#/dashboard';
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
