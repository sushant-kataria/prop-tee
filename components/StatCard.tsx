import React from 'react';
import { LucideIcon } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';

interface StatCardProps {
  title: string;
  value: string | number;
  trend?: string;
  trendUp?: boolean;
  icon: LucideIcon;
  colorClass?: string;
}

const StatCard: React.FC<StatCardProps> = ({ title, value, trend, icon: Icon }) => {
  return (
    <Card>
      <CardContent className="p-6 flex items-start justify-between">
        <div className="space-y-1">
          <p className="text-sm font-medium text-muted-foreground">{title}</p>
          <h3 className="text-2xl font-bold font-mono tracking-tight">{value}</h3>
          {trend && (
            <div className="flex items-center text-xs font-medium text-muted-foreground">
              <span>{trend}</span>
            </div>
          )}
        </div>
        <div className="p-2.5 rounded-lg bg-secondary text-foreground">
          <Icon className="size-5" />
        </div>
      </CardContent>
    </Card>
  );
};

export default StatCard;
