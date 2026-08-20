import React from 'react';
import { cn } from '@/lib/utils';
import BrandMark from './BrandMark';

interface BrandWordmarkProps {
  className?: string;
  markClassName?: string;
  textClassName?: string;
  inverted?: boolean;
}

const BrandWordmark: React.FC<BrandWordmarkProps> = ({
  className,
  markClassName,
  textClassName,
  inverted,
}) => {
  return (
    <span className={cn('inline-flex items-center gap-1.5 bg-transparent', className)}>
      <BrandMark inverted={inverted} className={cn('size-[3.75rem]', markClassName)} />
      <span
        className={cn(
          'font-brand text-[1.65rem] leading-none tracking-wide',
          inverted && 'text-white',
          textClassName
        )}
      >
        Ashirwad PG
      </span>
    </span>
  );
};

export default BrandWordmark;
