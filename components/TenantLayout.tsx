import React, { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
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
    <div className="tenant-portal text-foreground flex h-dvh bg-background overflow-hidden">
      <main key={location.pathname} className="flex-1 overflow-y-auto overflow-x-hidden">
        <TenantTopBar />
        <div className="pb-28">
          {children}
        </div>
      </main>
      <TenantTabBar />
    </div>
  );
};

export default TenantLayout;
