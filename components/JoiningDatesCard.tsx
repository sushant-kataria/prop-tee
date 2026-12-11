import React, { useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Tenant } from '../types';
import { useSupabase } from '../hooks/useSupabase';
import { apiRequest, invalidateTables } from '../lib/api';
import { joinDateOf, ordinal } from '../lib/billing';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { toast } from '../lib/toast';
import type { JoinDateChange } from './JoiningDateSheet';

/**
 * Every current tenant's joining date in one list, so the owner can put in real dates quickly.
 * Each tenant's rent is due on their joining day every month.
 */
const JoiningDatesCard: React.FC = () => {
  const { data: tenants, loading } = useSupabase<Tenant>('tenants');
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [open, setOpen] = useState(false);

  const rows = useMemo(
    () =>
      tenants
        .filter((t) => t.status !== 'Left' && t.application_status !== 'pending' && t.application_status !== 'rejected')
        .sort(
          (a, b) =>
            (parseInt(String(a.roomNumber || '9999'), 10) || 9999) - (parseInt(String(b.roomNumber || '9999'), 10) || 9999) ||
            String(a.name || '').localeCompare(String(b.name || ''))
        ),
    [tenants]
  );

  // The date most tenants share is likely when the app's records start, not a real joining day.
  const commonDate = useMemo(() => {
    const counts = new Map<string, number>();
    rows.forEach((t) => {
      const d = joinDateOf(t);
      if (d) counts.set(d, (counts.get(d) || 0) + 1);
    });
    let best = '';
    let n = 0;
    counts.forEach((c, d) => {
      if (c > n) {
        best = d;
        n = c;
      }
    });
    return n >= 5 ? { date: best, count: n } : null;
  }, [rows]);

  const changed = rows.filter((t) => {
    const v = edits[String(t.id)];
    return v !== undefined && /^\d{4}-\d{2}-\d{2}$/.test(v) && v !== joinDateOf(t);
  });

  const save = async () => {
    setSaving(true);
    let ok = 0;
    const failed: string[] = [];
    const keptPaid: string[] = [];
    for (const t of changed) {
      try {
        const res = await apiRequest<{ joinDateChange?: JoinDateChange | null }>(`/admin/tenants/${t.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ joinDate: edits[String(t.id)] }),
        });
        ok += 1;
        if (res?.joinDateChange?.keptPaid.length) keptPaid.push(t.name);
      } catch (err: any) {
        failed.push(`${t.name} (${err?.message || 'error'})`);
      }
    }
    invalidateTables('tenants', 'room_history');
    setEdits({});
    setSaving(false);
    const parts = [`Saved ${ok} joining date${ok === 1 ? '' : 's'}.`];
    if (keptPaid.length) parts.push(`Months already paid were kept for ${keptPaid.join(', ')}.`);
    if (failed.length) parts.push(`Not saved: ${failed.join('; ')}.`);
    toast(parts.join(' '));
  };

  return (
    <Card>
      <CardContent className="pt-6 space-y-3">
        <div>
          <h2 className="text-base font-semibold">Joining dates</h2>
          <p className="text-xs text-muted-foreground">
            Each tenant's rent is due on the day of the month they joined. Joined 15 Sept means 15 Sept to 14 Oct, then
            15 Oct to 14 Nov. Payments already recorded keep their months.
          </p>
          {commonDate && (
            <p className="text-xs text-amber-700 dark:text-amber-400 mt-1">
              {commonDate.count} tenants show {new Date(`${commonDate.date}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}. That may be when the app's records start, so check those first.
            </p>
          )}
        </div>

        {!open ? (
          <Button type="button" variant="outline" onClick={() => setOpen(true)}>
            Set joining dates
          </Button>
        ) : loading ? (
          <p className="text-xs text-muted-foreground flex items-center gap-2">
            <Loader2 className="size-3.5 animate-spin" /> Loading tenants…
          </p>
        ) : (
          <>
            <ul className="divide-y divide-border/70 rounded-2xl border border-border/70 max-h-[60vh] overflow-y-auto">
              {rows.map((t) => {
                const id = String(t.id);
                const current = joinDateOf(t);
                const value = edits[id] ?? current;
                const isCommon = commonDate && current === commonDate.date && edits[id] === undefined;
                const day = /^\d{4}-\d{2}-\d{2}$/.test(value) ? Number(value.slice(8, 10)) : 0;
                return (
                  <li key={id} className="flex items-center justify-between gap-3 px-3 py-2.5">
                    <div className="min-w-0">
                      <p className="text-sm font-medium truncate">{t.name}</p>
                      <p className={`text-xs ${isCommon ? 'text-amber-700 dark:text-amber-400' : 'text-muted-foreground'}`}>
                        Room {t.roomNumber || '—'}
                        {day ? ` · due on the ${ordinal(day)}` : ' · no date'}
                      </p>
                    </div>
                    <input
                      type="date"
                      aria-label={`Joining date for ${t.name}`}
                      value={value}
                      onChange={(e) => setEdits((prev) => ({ ...prev, [id]: e.target.value }))}
                      className="h-10 rounded-xl border border-input bg-background px-2.5 text-sm shrink-0"
                    />
                  </li>
                );
              })}
            </ul>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setEdits({});
                  setOpen(false);
                }}
                disabled={saving}
              >
                Close
              </Button>
              <Button type="button" onClick={save} disabled={saving || changed.length === 0}>
                {saving && <Loader2 className="size-4 animate-spin" />}
                {changed.length === 0 ? 'No changes' : `Save ${changed.length} date${changed.length === 1 ? '' : 's'}`}
              </Button>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
};

export default JoiningDatesCard;
