import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import ThemeToggle from '../components/ThemeToggle';
import BrandWordmark from '../components/BrandWordmark';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent } from '@/components/ui/card';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { fileToDataUrl, isPdfDataUrl } from '../lib/files';
import {
  POR_OPTIONS,
  POI_OPTIONS,
  savePendingApplication,
} from '../lib/cloudTenants';
import { useAuth } from '../context/AuthContext';

const TenantAuth: React.FC = () => {
  const navigate = useNavigate();
  const { signIn, startTenantSignUp } = useAuth();
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [submittedName, setSubmittedName] = useState('');

  const [email, setEmail] = useState('');

  const [name, setName] = useState('');
  const [fatherName, setFatherName] = useState('');
  const [phone, setPhone] = useState('');
  const [homeAddress, setHomeAddress] = useState('');
  const [idType1, setIdType1] = useState<string>(POI_OPTIONS[0]);
  const [idType2, setIdType2] = useState<string>(POR_OPTIONS[0]);
  const [photo, setPhoto] = useState('');
  const [idFile1, setIdFile1] = useState('');
  const [idFile2, setIdFile2] = useState('');

  const onPick = async (
    file: File | undefined,
    setter: (v: string) => void
  ) => {
    if (!file) return;
    setter(await fileToDataUrl(file));
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await signIn(email);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setBusy(false);
    }
  };

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      if (['admin@ashirwadpg.com', 'sushantkat@gmail.com'].includes(email.toLowerCase().trim())) {
        throw new Error('This email is reserved for admin. Use a different email to apply as a tenant.');
      }
      if (!/^\d{10}$/.test(phone)) {
        throw new Error('Mobile number must be exactly 10 digits.');
      }
      if (!photo) {
        throw new Error('Add a profile photo.');
      }
      if (!idFile1 && !idFile2) {
        throw new Error('Upload at least one document: POI (ID 1) or POR (ID 2).');
      }
      savePendingApplication({
        name: name.toUpperCase(),
        email,
        phone,
        photo,
        idType1,
        idFile1,
        idType2,
        idFile2,
        homeAddress,
        fatherName,
      });
      await startTenantSignUp(email);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create account');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-background text-foreground px-4 py-8 relative">
      <div className="absolute top-4 right-4">
        <ThemeToggle />
      </div>

      <div className="max-w-xl mx-auto pt-10 space-y-6">
        <div className="flex flex-col items-center text-center">
          <BrandWordmark />
          <p className="mt-3 text-sm text-muted-foreground">
            Apply for a room. Admin reviews your details, then assigns a room.
          </p>
        </div>

        {submittedName ? (
          <Card>
            <CardContent className="pt-6 text-center space-y-3">
              <p className="text-lg font-semibold">Application sent</p>
              <p className="text-sm text-muted-foreground">
                Thank you, {submittedName}. The office has your request. You can log in after a room is assigned.
              </p>
              <Button variant="outline" onClick={() => { setSubmittedName(''); setMode('login'); }}>
                Back to log in
              </Button>
            </CardContent>
          </Card>
        ) : (
        <Card>
          <CardContent className="pt-6 space-y-4">
            <Tabs value={mode} onValueChange={(v) => { setMode(v as 'login' | 'signup'); setError(''); }}>
              <TabsList className="grid w-full grid-cols-2 mb-6">
                <TabsTrigger value="login">Log in</TabsTrigger>
                <TabsTrigger value="signup">Sign up</TabsTrigger>
              </TabsList>
            </Tabs>

            {mode === 'login' ? (
              <form onSubmit={handleLogin} className="space-y-4">
                <div className="space-y-2">
                  <Label>Email</Label>
                  <Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
                </div>
                <Button type="submit" className="w-full" disabled={busy}>
                  {busy && <Loader2 className="size-4 animate-spin" />}
                  Continue with WorkOS
                </Button>
              </form>
            ) : (
              <form onSubmit={handleSignup} className="space-y-5">
                <div className="space-y-2">
                  <Label>1. Name of Applicant (Block Letters)</Label>
                  <Input
                    required
                    className="uppercase"
                    value={name}
                    onChange={(e) => setName(e.target.value.toUpperCase())}
                  />
                </div>
                <div className="space-y-2">
                  <Label>2. Father's Name</Label>
                  <Input
                    required
                    className="uppercase"
                    value={fatherName}
                    onChange={(e) => setFatherName(e.target.value.toUpperCase())}
                  />
                </div>
                <div className="space-y-2">
                  <Label>5. Permanent Address</Label>
                  <Textarea required rows={3} value={homeAddress} onChange={(e) => setHomeAddress(e.target.value)} />
                </div>
                <div className="space-y-2">
                  <Label>6. Mobile No.</Label>
                  <Input
                    required
                    inputMode="numeric"
                    pattern="[0-9]{10}"
                    maxLength={10}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                  />
                </div>
                <div className="space-y-2">
                  <Label>Email</Label>
                  <Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
                </div>

                <div className="space-y-2">
                  <Label>Profile photo</Label>
                  <Input type="file" accept="image/*" required onChange={(e) => onPick(e.target.files?.[0], setPhoto)} />
                  {photo && <img src={photo} alt="Profile preview" className="mt-2 size-20 rounded-full object-cover" />}
                </div>

                <div className="space-y-2">
                  <p className="text-sm font-medium">ID documents</p>
                  <p className="text-xs text-muted-foreground">
                    Upload at least one. Both together are optional.
                  </p>
                </div>
                <div className="grid sm:grid-cols-1 gap-4">
                  <div className="space-y-2">
                    <Label>ID 1 — (POI) Proof of identity</Label>
                    <select
                      className="w-full min-h-9 rounded-md border border-input bg-background px-3 py-2 text-sm"
                      value={idType1}
                      onChange={(e) => setIdType1(e.target.value)}
                    >
                      {POI_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>{opt}</option>
                      ))}
                    </select>
                    <Input
                      type="file"
                      accept="image/*,application/pdf,.pdf"
                      onChange={(e) => onPick(e.target.files?.[0], setIdFile1)}
                    />
                    {idFile1 && (
                      isPdfDataUrl(idFile1) ? (
                        <a href={idFile1} target="_blank" rel="noreferrer" className="text-xs underline">
                          PDF uploaded — preview
                        </a>
                      ) : (
                        <img src={idFile1} alt="ID 1" className="mt-1 h-16 rounded object-cover" />
                      )
                    )}
                  </div>
                  <div className="space-y-2">
                    <Label>ID 2 — (POR) Proof of residence <span className="text-muted-foreground font-normal">(optional if ID 1 is uploaded)</span></Label>
                    <select
                      className="w-full min-h-9 rounded-md border border-input bg-background px-3 py-2 text-sm"
                      value={idType2}
                      onChange={(e) => setIdType2(e.target.value)}
                    >
                      {POR_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>{opt}</option>
                      ))}
                    </select>
                    <Input
                      type="file"
                      accept="image/*,application/pdf,.pdf"
                      onChange={(e) => onPick(e.target.files?.[0], setIdFile2)}
                    />
                    {idFile2 && (
                      isPdfDataUrl(idFile2) ? (
                        <a href={idFile2} target="_blank" rel="noreferrer" className="text-xs underline">
                          PDF uploaded — preview
                        </a>
                      ) : (
                        <img src={idFile2} alt="ID 2" className="mt-1 h-16 rounded object-cover" />
                      )
                    )}
                  </div>
                </div>

                <Button type="submit" className="w-full" disabled={busy}>
                  {busy && <Loader2 className="size-4 animate-spin" />}
                  Continue to WorkOS signup
                </Button>
              </form>
            )}

            {error && (
              <Alert className="mt-4">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}
          </CardContent>
        </Card>
        )}
      </div>
    </div>
  );
};

export default TenantAuth;
