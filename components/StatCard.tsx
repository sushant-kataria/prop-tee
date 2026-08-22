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
      <CardContent className="p-4 sm:p-6 flex items-start justify-between gap-2">
        <div className="space-y-1 min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <p className="text-xs sm:text-sm font-medium text-muted-foreground truncate">{title}</p>
            {badge && (
              <span className="text-[10px] bg-primary/10 text-primary font-medium px-1.5 py-0.5 rounded-full">
                {badge}
              </span>
            )}
          </div>
          <h3 className="text-xl sm:text-2xl font-bold font-mono tracking-tight text-foreground truncate">{value}</h3>
          {trend && (
            <div className="flex items-center text-[11px] sm:text-xs font-medium text-muted-foreground truncate">
              <span>{trend}</span>
            </div>
          )}
        </div>
        <div className="flex flex-col items-end gap-2 shrink-0">
          <div className="p-2 sm:p-2.5 rounded-lg bg-secondary text-foreground group-hover:bg-primary group-hover:text-primary-foreground transition-colors">
            <Icon className="size-4 sm:size-5" />
          </div>
          {onClick && (
            <div className="text-[10px] text-muted-foreground group-hover:text-primary flex items-center gap-0.5 font-medium transition-colors">
              <span>View</span>
              <ChevronRight className="size-3 transition-transform group-hover:translate-x-0.5" />
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
};

export default StatCard;
