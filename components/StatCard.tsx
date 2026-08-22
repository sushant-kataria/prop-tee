import React from 'react';
import { LucideIcon, ChevronRight } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { cn } from '@/lib/utils';

interface StatCardProps {
  title: string;
  value: string | number;
  trend?: string;
  trendUp?: boolean;
  icon: LucideIcon;
  colorClass?: string;
  onClick?: () => void;
  badge?: string;
}

const StatCard: React.FC<StatCardProps> = ({ title, value, trend, icon: Icon, onClick, badge }) => {
  return (
    <Card 
      onClick={onClick}
      className={cn(
        'transition-all duration-200 group relative overflow-hidden',
        onClick && 'cursor-pointer hover:border-primary/50 hover:shadow-md active:scale-[0.98] border-border'
      )}
    >
      <CardContent className="p-3 sm:p-5 flex items-start justify-between gap-1.5 sm:gap-2">
        <div className="space-y-0.5 sm:space-y-1 min-w-0 flex-1">
          <div className="flex items-center gap-1">
            <p className="text-[11px] sm:text-xs font-semibold text-muted-foreground leading-tight">{title}</p>
            {badge && (
              <span className="text-[9px] sm:text-[10px] bg-destructive/10 text-destructive font-bold px-1 py-0.2 rounded-full shrink-0">
                {badge}
              </span>
            )}
          </div>
          <h3 className="text-lg sm:text-2xl font-bold font-mono tracking-tight text-foreground">{value}</h3>
          {trend && (
            <div className="flex items-center text-[10px] sm:text-xs font-medium text-muted-foreground leading-tight">
              <span className="truncate">{trend}</span>
            </div>
          )}
        </div>
        <div className="flex flex-col items-end gap-1.5 shrink-0">
          <div className="p-1.5 sm:p-2.5 rounded-lg bg-secondary text-foreground group-hover:bg-primary group-hover:text-primary-foreground transition-colors">
            <Icon className="size-3.5 sm:size-5" />
          </div>
          {onClick && (
            <div className="text-[9px] sm:text-[10px] text-muted-foreground group-hover:text-primary flex items-center gap-0.5 font-medium transition-colors">
              <span>View</span>
              <ChevronRight className="size-2.5 sm:size-3 transition-transform group-hover:translate-x-0.5" />
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
};

export default StatCard;
