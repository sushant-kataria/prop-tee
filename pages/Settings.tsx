import React, { useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import { SettingsData } from '../types';
import { trackEvent } from '../lib/analytics';
import { apiRequest } from '../lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent } from '@/components/ui/card';

const Settings: React.FC = () => {
  const [settings, setSettings] = useState<SettingsData | null>(null);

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
        trackEvent('settings_saved');
        alert('Settings saved successfully!');
      } catch (err: any) {
        alert(err?.message || 'Error saving settings');
      }
    }
  };

  if (!settings) return <div className="p-10 text-center text-muted-foreground">Loading settings...</div>;

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div>
         <h1 className="text-2xl font-bold tracking-tight">Settings</h1>
         <p className="text-sm text-muted-foreground">Manage your PG details and preferences.</p>
      </div>

      <Card>
        <CardContent className="pt-6">
        <form onSubmit={handleSave} className="space-y-6">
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

          <div className="grid grid-cols-2 gap-4">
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

          <div className="pt-2">
             <Button type="submit">
                <Save className="size-4" />
                Save Changes
             </Button>
          </div>
        </form>
        </CardContent>
      </Card>
    </div>
  );
};

export default Settings;
