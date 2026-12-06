import React, { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import TenantSidebar from './TenantSidebar';
import TenantTabBar, { TenantTopBar } from './TenantTabBar';
import { setTag } from '../lib/analytics';

interface TenantLayoutProps {
  children: React.ReactNode;
}

const TenantLayout: React.FC<TenantLayoutProps> = ({ children }) => {
  const location = useLocation();

  useEffect(() => {
    setTag('page', location.pathname);
  }, [location.pathname]);

  return (
    <div className="flex h-dvh bg-background overflow-hidden">
      <TenantSidebar />
      <main className="flex-1 overflow-y-auto overflow-x-hidden">
        <TenantTopBar />
        <div className="pb-28 lg:pb-0">
          {children}
        </div>
      </main>
      <TenantTabBar />
    </div>
  );
};

export default TenantLayout;
