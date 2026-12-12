import { LogOut } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import ThemeToggle from './ThemeToggle';

export default function AccountActions() {
  const { signOut } = useAuth();
  return (
    <div className="mt-4 divide-y divide-border rounded-2xl border border-border bg-card px-4 text-sm font-medium">
      <div className="flex min-h-14 items-center justify-between">
        Appearance
        <ThemeToggle />
      </div>
      <button type="button" onClick={() => void signOut()} className="flex min-h-14 w-full items-center justify-between text-destructive">
        Sign out <LogOut className="size-5" />
      </button>
    </div>
  );
}
