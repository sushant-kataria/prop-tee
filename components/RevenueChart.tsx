import React from 'react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts';
import { useTheme } from '../context/ThemeContext';
import { useSupabase } from '../hooks/useSupabase';
import { Payment, Expense } from '../types';
import { Card } from '@/components/ui/card';

const RevenueChart = ({ month: endMonth }: { month: string }) => {
  const { theme } = useTheme();
  const { data: payments } = useSupabase<Payment>('payments');
  const { data: expenses } = useSupabase<Expense>('expenses');

  // Process data for the last 6 months
  const processData = () => {
      const months: Record<string, { name: string, revenue: number, expenses: number }> = {};
      
      // Init last 6 months
      for (let i = 5; i >= 0; i--) {
          const d = new Date(endMonth + "-01T12:00:00");
          d.setMonth(d.getMonth() - i);
          const year = d.getFullYear();
          const month = String(d.getMonth() + 1).padStart(2, '0');
          const key = `${year}-${month}`; // YYYY-MM
          const name = d.toLocaleString('default', { month: 'short' });
          months[key] = { name, revenue: 0, expenses: 0 };
      }

      // Aggregate Revenue by billing_month (falling back to payment date month)
      payments.forEach(p => {
          const key = p.billing_month || (p.date ? p.date.substring(0, 7) : '');
          if (key && months[key]) {
              months[key].revenue += Number(p.amount) || 0;
          }
      });

      // Aggregate Expenses
      expenses.forEach(e => {
          const key = e.date.substring(0, 7);
          if (months[key]) {
              months[key].expenses += Number(e.amount);
          }
      });

      return Object.values(months);
  };

  const data = processData();
  
  // Chart Colors based on theme
  const gridColor = theme === 'dark' ? '#27272a' : '#e2e8f0';
  const textColor = theme === 'dark' ? '#a1a1aa' : '#64748b';
  const tooltipBg = theme === 'dark' ? '#09090b' : '#ffffff';
  const tooltipBorder = theme === 'dark' ? '#27272a' : '#e2e8f0';
  const barColorPrimary = theme === 'dark' ? '#fafafa' : '#215842'; // zinc-50 vs zinc-950
  const barColorSecondary = theme === 'dark' ? '#3f3f46' : '#d5b37d'; // zinc-700 vs zinc-200

  return (
    <Card className="p-4 sm:p-6 h-[340px] sm:h-[400px] flex flex-col overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <h3 className="text-base sm:text-lg font-semibold text-card-foreground">Six-month overview</h3>
        <div className="flex items-center gap-3 text-xs">
          <div className="flex items-center gap-1.5">
            <div className="w-2.5 h-2.5 rounded-sm" style={{ background: barColorPrimary }}></div>
            <span className="text-muted-foreground font-medium">Collections</span>
          </div>
          <div className="flex items-center gap-1.5">
            <div className="w-2.5 h-2.5 rounded-sm" style={{ background: barColorSecondary }}></div>
            <span className="text-muted-foreground font-medium">Expenses</span>
          </div>
        </div>
      </div>
      <div className="flex-1 w-full min-h-[220px]">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={data}
            barGap={2}
            margin={{
              top: 5,
              right: 8,
              left: -18,
              bottom: 0,
            }}
          >
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridColor} />
            <XAxis 
              dataKey="name" 
              axisLine={false} 
              tickLine={false} 
              tick={{ fill: textColor, fontSize: 11, fontFamily: 'sans-serif' }} 
              dy={6} 
            />
            <YAxis 
              axisLine={false} 
              tickLine={false} 
              tick={{ fill: textColor, fontSize: 10, fontFamily: 'monospace' }} 
              tickFormatter={(value) => value === 0 ? '0' : `₹${Math.round(value / 1000)}k`} 
            />
            <Tooltip 
              cursor={{ fill: theme === 'dark' ? '#27272a' : '#f1f5f9', opacity: 0.4 }}
              contentStyle={{ 
                backgroundColor: tooltipBg, 
                borderRadius: '8px', 
                border: `1px solid ${tooltipBorder}`, 
                boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)',
                color: theme === 'dark' ? '#fff' : '#000',
                fontSize: '12px',
              }}
              formatter={(value: any) => "₹" + Number(value || 0).toLocaleString("en-IN")}
            />
            <Bar isAnimationActive={!matchMedia("(prefers-reduced-motion: reduce)").matches} dataKey="revenue" name="Collections" fill={barColorPrimary} radius={[4, 4, 0, 0]} maxBarSize={18} />
            <Bar isAnimationActive={!matchMedia("(prefers-reduced-motion: reduce)").matches} dataKey="expenses" name="Expenses" fill={barColorSecondary} radius={[4, 4, 0, 0]} maxBarSize={18} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </Card>
  );
};

export default RevenueChart;