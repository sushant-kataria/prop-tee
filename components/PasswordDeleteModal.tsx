import React, { useState, useEffect } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ShieldAlert, Lock, AlertCircle, Loader2 } from 'lucide-react';

const REQUIRED_DELETE_PASSWORD = '091060';

interface PasswordDeleteModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title?: string;
  description?: string;
  itemDetails?: React.ReactNode;
  onConfirm: () => Promise<void> | void;
  loading?: boolean;
}

export const PasswordDeleteModal: React.FC<PasswordDeleteModalProps> = ({
  open,
  onOpenChange,
  title = 'Confirm Deletion',
  description = 'This action is irreversible. Enter the admin security code to confirm deletion.',
  itemDetails,
  onConfirm,
  loading = false,
}) => {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (open) {
      setPassword('');
      setError('');
      setIsSubmitting(false);
    }
  }, [open]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password !== REQUIRED_DELETE_PASSWORD) {
      setError('Incorrect security password. Deletion unauthorized.');
      return;
    }

    setError('');
    setIsSubmitting(true);
    try {
      await onConfirm();
      onOpenChange(false);
    } catch (err: any) {
      setError(err?.message || 'Failed to complete deletion.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md p-5 sm:p-6">
        <DialogHeader className="space-y-2">
          <div className="size-11 rounded-full bg-destructive/10 text-destructive flex items-center justify-center mx-auto sm:mx-0">
            <ShieldAlert className="size-6" />
          </div>
          <DialogTitle className="text-lg font-bold text-foreground">{title}</DialogTitle>
          <DialogDescription className="text-xs sm:text-sm text-muted-foreground">
            {description}
          </DialogDescription>
        </DialogHeader>

        {itemDetails && (
          <div className="p-3 bg-secondary/50 rounded-lg border border-border text-xs text-foreground font-medium">
            {itemDetails}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4 pt-1">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
              <Lock className="size-3.5 text-muted-foreground" />
              Admin Security Code
            </label>
            <Input
              type="password"
              autoFocus
              placeholder="Enter security code"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (error) setError('');
              }}
              className="h-10 text-sm font-mono tracking-widest"
            />
            {error && (
              <p className="text-xs text-destructive font-medium flex items-center gap-1 mt-1">
                <AlertCircle className="size-3.5 shrink-0" />
                {error}
              </p>
            )}
          </div>

          <DialogFooter className="flex-col sm:flex-row gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={isSubmitting || loading}
              className="w-full sm:w-auto h-9 text-xs"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="destructive"
              disabled={isSubmitting || loading || !password}
              className="w-full sm:w-auto h-9 text-xs font-semibold"
            >
              {isSubmitting || loading ? (
                <>
                  <Loader2 className="size-3.5 animate-spin mr-1.5" />
                  Deleting...
                </>
              ) : (
                'Confirm & Delete'
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
export default PasswordDeleteModal;
