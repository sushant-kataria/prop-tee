import React from 'react';
import { cn } from '@/lib/utils';

interface BrandMarkProps {
  className?: string;
  inverted?: boolean;
}

const BrandMark: React.FC<BrandMarkProps> = ({ className, inverted }) => {
  return (
    <img
      src="/images/logo-mark.png?v=4"
      alt=""
      className={cn(
        'block size-[3.75rem] shrink-0 object-contain pointer-events-none bg-transparent',
        inverted ? 'invert' : 'dark:invert',
        className
      )}
    />
  );
};

export default BrandMark;
