import { useState } from 'react';
import { NavLink } from 'react-router-dom';
import { Home, CreditCard, MessageSquare, UserRound, LayoutGrid } from 'lucide-react';
import BrandMark from './BrandMark';
import AccountActions from './AccountActions';
import { feedback } from '../lib/feedback';
import { BottomSheet, BottomSheetBody, BottomSheetContent, BottomSheetHeader } from './ui/bottom-sheet';

const TABS = [
  { path: '/my-dashboard', icon: Home, label: 'Home' },
  { path: '/my-payments', icon: CreditCard, label: 'Pay' },
  { path: '/my-complaints', icon: MessageSquare, label: 'Issues' },
  { path: '/my-profile', icon: UserRound, label: 'Profile' },
];

export const TenantTopBar = () => (
  <header className="sticky top-0 z-20 bg-background/90 backdrop-blur-md pt-[env(safe-area-inset-top)]">
    <div className="flex items-center gap-2 px-5 h-14 max-w-xl mx-auto">
      <BrandMark className="size-9" />
      <span className="font-semibold tracking-tight">Ashirwad PG</span>
      <span className="ml-auto workspace-tag">Resident</span>
    </div>
  </header>
);

export default function TenantTabBar() {
  const [open, setOpen] = useState(false);
  const tab = 'flex flex-col items-center justify-center gap-0.5 py-2 rounded-[22px] text-[11px] font-medium text-muted-foreground hover:text-foreground active:scale-95';
  return (
    <>
      <nav aria-label="Tenant navigation" className="fixed bottom-[max(0.75rem,env(safe-area-inset-bottom))] inset-x-3 z-30 pointer-events-none">
        <div className="workspace-tabs pointer-events-auto max-w-md mx-auto rounded-[28px] p-1.5 grid grid-cols-5 gap-1">
          {TABS.map(({ path, icon: Icon, label }) => (
            <NavLink key={path} to={path} onClick={() => feedback()} className={tab}>
              <Icon className="size-[18px]" />
              {label}
            </NavLink>
          ))}
          <button type="button" className={tab} aria-haspopup="dialog" aria-expanded={open} onClick={() => { feedback(); setOpen(true); }}>
            <LayoutGrid className="size-[18px]" />
            More
          </button>
        </div>
      </nav>
      <BottomSheet open={open} onOpenChange={setOpen}>
        <BottomSheetContent className="workspace-sheet">
          <BottomSheetHeader title="More" />
          <BottomSheetBody><AccountActions /></BottomSheetBody>
        </BottomSheetContent>
      </BottomSheet>
    </>
  );
}
