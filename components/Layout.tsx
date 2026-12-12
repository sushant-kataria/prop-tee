import React, { useState, useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import Sidebar from './Sidebar';
import Header from './Header';
import AiAssistant from './AiAssistant';
import MobileTabBar from './MobileTabBar';
import { setTag } from '../lib/analytics';

interface LayoutProps {
  children: React.ReactNode;
}

const Layout: React.FC<LayoutProps> = ({ children }) => {
  const [isAiOpen, setIsAiOpen] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const location = useLocation();

  useEffect(() => {
    setTag('page', location.pathname);
  }, [location.pathname]);

  return (
    <div className="owner min-h-screen bg-background flex text-foreground">
      <Sidebar 
        isOpen={isMobileMenuOpen} 
        onClose={() => setIsMobileMenuOpen(false)} 
      />
      
      {/* Overlay for mobile sidebar */}
      {isMobileMenuOpen && (
        <div 
          className="fixed inset-0 bg-background/80 backdrop-blur-sm z-30 md:hidden"
          onClick={() => setIsMobileMenuOpen(false)}
        />
      )}

      <div className="flex-1 md:ml-64 flex flex-col min-w-0 transition-all duration-300">
        <Header 
          onOpenAi={() => setIsAiOpen(true)} 
          onToggleMenu={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
        />
        <main className="flex-1 px-4 pt-3 pb-28 md:p-6 md:pb-10 overflow-x-clip">
          <div key={location.pathname} className="workspace-page max-w-7xl mx-auto space-y-5">
             {children}
          </div>
        </main>
      </div>
      <MobileTabBar />
      <AiAssistant isOpen={isAiOpen} onClose={() => setIsAiOpen(false)} />
    </div>
  );
};

export default Layout;