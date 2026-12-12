import ThemeToggle from '../components/ThemeToggle';
import React, { useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import { SettingsData } from '../types';
import { trackEvent } from '../lib/analytics';
import { apiRequest, invalidateTables } from '../lib/api';
import { loadRentRates, ratesFromSettings } from '../lib/rent';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent } from '@/components/ui/card';
import { toast, confirmDialog } from '../lib/toast';

const Settings: React.FC = () => {
  const [settings, setSettings] = useState<SettingsData | null>(null);
  const [rentChanges, setRentChanges] = useState<Array<{ id: number; name: string; from: number; to: number }> | null>(null);
  const [rentBusy, setRentBusy] = useState(false);
  const [rentMessage, setRentMessage] = useState('');

  const previewRentUpdate = async () => {
    setRentBusy(true);
    setRentMessage('');
    try {
      const res = await apiRequest<{ changed: Array<{ id: number; name: string; from: number; to: number }> }>(
        '/admin/rent/recalculate?preview=1',
        { method: 'POST', body: '{}' }
      );
      setRentChanges(res?.changed || []);
    } catch (err: any) {
      setRentMessage(err?.message || 'Could not check rents.');
    } finally {
      setRentBusy(false);
    }
  };

  const applyRentUpdate = async () => {
    if (!rentChanges || rentChanges.length === 0) return;
    if (!(await confirmDialog(`Change the rent for ${rentChanges.length} tenant(s) from next month?`, { confirmLabel: 'Change rent' }))) return;
    setRentBusy(true);
    try {
      const res = await apiRequest<{ changed: unknown[] }>('/admin/rent/recalculate', { method: 'POST', body: '{}' });
      setRentMessage(`Updated ${res?.changed?.length ?? 0} tenant(s). The new rents start next month.`);
      setRentChanges(null);
      invalidateTables('tenants');
    } catch (err: any) {
      setRentMessage(err?.message || 'Could not update rents.');
    } finally {
      setRentBusy(false);
    }
  };

  useEffect(() => {
    const fetchSettings = async () => {
      try {
        const res = await apiRequest<{ data: SettingsData | null }>('/admin/table?name=settings');
        if (res?.data) {
          setSettings(res.data);
          return;
        }
      } catch (err) {
        console.error('Error fetching settings:', err);
      }
      setSettings({
        pgName: '',
        address: '',
        defaultRentDay: 1,
        managerName: '',
        managerPhone: '',
      });
    };
    fetchSettings();
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (settings) {
      try {
        const res = await apiRequest<{ settings: SettingsData }>('/admin/settings', {
          method: 'PUT',
          body: JSON.stringify({ ...settings, id: settings.id || 1 }),
        });
        if (res?.settings) setSettings(res.settings);
        loadRentRates(true);
        setRentChanges(null);
        trackEvent('settings_saved');
        toast.success('Settings saved');
      } catch (err: any) {
        toast(err?.message || 'Error saving settings');
      }
    }
  };

  if (!settings) return <div className="p-10 text-center text-muted-foreground">Loading settings...</div>;

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div className="figure sage">
        <span className="kicker">Property and account</span>
        <h1>Settings</h1>
        <small>{settings.pgName || 'Ashirwad PG'}</small>
      </div>
      <div className="paper flex items-center justify-between"><b>Appearance</b><ThemeToggle size={28}/></div>
        <form onSubmit={handleSave} className="space-y-3">
          <details className="paper space-y-4"><summary className="text-base font-semibold cursor-pointer">Property details</summary>
          <div className="space-y-2">
            <Label>PG Name</Label>
            <Input
              type="text"
              value={settings.pgName}
              onChange={e => setSettings({...settings, pgName: e.target.value})}
            />
          </div>

          <div className="space-y-2">
            <Label>Address</Label>
            <Textarea
              value={settings.address}
              onChange={e => setSettings({...settings, address: e.target.value})}
              rows={3}
            />
          </div>

          </details>
          <details className="paper space-y-4"><summary className="text-base font-semibold cursor-pointer">Manager contact</summary>
          <div className="grid sm:grid-cols-2 gap-4">
            <div className="space-y-2">
                <Label>Manager Name</Label>
                <Input
                type="text"
                value={settings.managerName}
                onChange={e => setSettings({...settings, managerName: e.target.value})}
                />
            </div>
            <div className="space-y-2">
                <Label>Manager Phone</Label>
                <Input
                type="text"
                value={settings.managerPhone}
                onChange={e => setSettings({...settings, managerPhone: e.target.value})}
                />
            </div>
          </div>

          </details>
          <details className="paper space-y-4"><summary className="text-base font-semibold cursor-pointer">Billing and rent rates</summary>
          <div className="space-y-2">
            <Label>Default Rent Payment Day</Label>
            <Input
              type="number"
              value={settings.defaultRentDay}
              onChange={e => setSettings({...settings, defaultRentDay: Number(e.target.value)})}
              min={1}
              max={31}
            />
            <p className="text-xs text-muted-foreground">Day of the month when rent is expected.</p>
          </div>

          <div className="space-y-3 pt-2">
            <div>
              <Label>Rent rates (₹ per month)</Label>
              <p className="text-xs text-muted-foreground">
                Each tenant's rent is worked out from these, unless they have a custom rent.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              {([
                ['rate_single', 'Single room'],
                ['rate_double_bed', 'Double room, per bed'],
                ['rate_double_whole', 'Double room, taken whole'],
                ['rate_triple_bed', 'Triple room, per bed'],
                ['geyser_charge', 'Geyser, per tenant'],
              ] as const).map(([key, label]) => {
                const rates = ratesFromSettings(settings);
                const fallback =
                  key === 'rate_single' ? rates.single
                  : key === 'rate_double_bed' ? rates.doubleBed
                  : key === 'rate_double_whole' ? rates.doubleWhole
                  : key === 'rate_triple_bed' ? rates.tripleBed
                  : rates.geyser;
                return (
                  <div key={key} className="space-y-1">
                    <Label className="text-xs font-normal">{label}</Label>
                    <Input
                      type="number"
                      min={0}
                      step={100}
                      value={settings[key] ?? fallback}
                      onChange={e => setSettings({ ...settings, [key]: Number(e.target.value) })}
                    />
                  </div>
                );
              })}
            </div>
          </div>

          </details>
          <div>
             <Button className="h-12 rounded-2xl w-full" type="submit">
                <Save className="size-4" />
                Save Changes
             </Button>
          </div>
        </form>

      <details className="paper space-y-4"><summary className="font-semibold cursor-pointer">Apply rates to tenants</summary>
          <div>

            <p className="text-xs text-muted-foreground">
              After you change the rates, check which tenants' rent would change. Tenants with a custom rent are left alone.
              This month's dues stay as they are, and the new rents start next month.
            </p>
          </div>
          {rentMessage && <p className="text-xs text-muted-foreground">{rentMessage}</p>}
          {rentChanges && (
            rentChanges.length === 0 ? (
              <p className="text-xs text-muted-foreground">Everyone's rent already matches the rates.</p>
            ) : (
              <ul className="text-xs space-y-1 max-h-48 overflow-y-auto">
                {rentChanges.map((c) => (
                  <li key={c.id}>
                    {c.name}: ₹{c.from.toLocaleString('en-IN')} to ₹{c.to.toLocaleString('en-IN')}
                  </li>
                ))}
              </ul>
            )
          )}
          <div className="flex gap-2">
            <Button type="button" variant="outline" onClick={previewRentUpdate} disabled={rentBusy}>
              Check rents
            </Button>
            {rentChanges && rentChanges.length > 0 && (
              <Button type="button" onClick={applyRentUpdate} disabled={rentBusy}>
                Update {rentChanges.length} rent(s) from next month
              </Button>
            )}
          </div>
      </details>
    </div>
  );
};

export default Settings;
