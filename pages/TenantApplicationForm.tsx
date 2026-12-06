import React, { useEffect, useState } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import {
  CheckCircle2,
  Loader2,
  Search,
  Upload,
  FileCheck2,
  Building2,
  Phone,
  Mail,
  UserCheck,
} from 'lucide-react';
import ThemeToggle from '../components/ThemeToggle';
import BrandWordmark from '../components/BrandWordmark';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent } from '@/components/ui/card';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { apiRequest } from '../lib/api';
import { compressFileWithStats, formatFileSize, isPdfDataUrl } from '../lib/files';
import { POI_OPTIONS, POR_OPTIONS } from '../lib/cloudTenants';

interface PrefillTenant {
  id: number;
  name: string;
  roomNumber?: string | null;
  phone?: string | null;
  email?: string | null;
  father_name?: string | null;
  home_address?: string | null;
  address?: string | null;
  office_name?: string | null;
  office_address?: string | null;
  emergency_name?: string | null;
  emergency_phone?: string | null;
  photo?: string | null;
  id_type_1?: string | null;
  id_file_1?: string | null;
  id_type_2?: string | null;
  id_file_2?: string | null;
  application_token?: string | null;
  application_submitted_at?: string | null;
  on_file?: Record<string, boolean>;
}

const ON_FILE_TEXT = 'Already on file';

const TenantApplicationForm: React.FC = () => {
  const [searchParams] = useSearchParams();
  const tokenParam = searchParams.get('token')?.trim() || '';

  const [activeToken, setActiveToken] = useState(tokenParam);
  const [prefilling, setPrefilling] = useState(Boolean(tokenParam));
  const [lookupRoom, setLookupRoom] = useState('');
  const [lookupPhone, setLookupPhone] = useState('');
  const [lookupBusy, setLookupBusy] = useState(false);
  const [prefillBanner, setPrefillBanner] = useState<string>('');
  // Set when the record was found by room + mobile only. Details already on file stay hidden
  // and can only be changed through the personal link the PG office shares.
  const [onFile, setOnFile] = useState<Record<string, boolean> | null>(null);
  const locked = (field: string) => Boolean(onFile?.[field]);

  const [name, setName] = useState('');
  const [fatherName, setFatherName] = useState('');
  const [roomNumber, setRoomNumber] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [homeAddress, setHomeAddress] = useState('');
  const [officeName, setOfficeName] = useState('');
  const [officeAddress, setOfficeAddress] = useState('');
  const [guardianName, setGuardianName] = useState('');
  const [guardianPhone, setGuardianPhone] = useState('');

  const [idType1, setIdType1] = useState<string>(POI_OPTIONS[0]);
  const [idType2, setIdType2] = useState<string>(POR_OPTIONS[0]);
  const [photo, setPhoto] = useState('');
  const [idFile1, setIdFile1] = useState('');
  const [idFile2, setIdFile2] = useState('');

  const [photoInfo, setPhotoInfo] = useState('');
  const [id1Info, setId1Info] = useState('');
  const [id2Info, setId2Info] = useState('');
  const [compressingField, setCompressingField] = useState<'photo' | 'id1' | 'id2' | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [submittedResult, setSubmittedResult] = useState<{
    name: string;
    roomNumber?: string | null;
    mode: 'updated' | 'created';
  } | null>(null);

  const applyTenantPrefill = (t: PrefillTenant) => {
    setName((t.name || '').toUpperCase());
    setFatherName((t.father_name || '').toUpperCase());
    setGuardianName((t.emergency_name || t.father_name || '').toUpperCase());
    setRoomNumber(t.roomNumber ? String(t.roomNumber) : '');
    setPhone((t.phone || '').replace(/\D/g, '').slice(-10));
    setEmail(t.email || '');
    setHomeAddress(t.home_address || t.address || '');
    setOfficeName(t.office_name || '');
    setOfficeAddress(t.office_address || '');
    setGuardianPhone((t.emergency_phone || '').replace(/\D/g, '').slice(-10));
    if (t.id_type_1) setIdType1(t.id_type_1);
    if (t.id_type_2) setIdType2(t.id_type_2);
    if (t.photo) setPhoto(t.photo);
    if (t.id_file_1) setIdFile1(t.id_file_1);
    if (t.id_file_2) setIdFile2(t.id_file_2);
    if (t.application_token) setActiveToken(t.application_token);

    const roomText = t.roomNumber ? ` (Room ${t.roomNumber})` : '';
    setPrefillBanner(`Prefilled your registered details for ${t.name}${roomText}. Please complete any missing fields and upload compressed documents.`);
  };

  const applyLimitedPrefill = (t: PrefillTenant) => {
    setName((t.name || '').toUpperCase());
    setRoomNumber(t.roomNumber ? String(t.roomNumber) : '');
    setPhone((t.phone || '').replace(/\D/g, '').slice(-10));
    setFatherName('');
    setGuardianName('');
    setGuardianPhone('');
    setHomeAddress('');
    setEmail('');
    setOfficeName('');
    setOfficeAddress('');
    setPhoto('');
    setIdFile1('');
    setIdFile2('');
    if (t.id_type_1) setIdType1(t.id_type_1);
    if (t.id_type_2) setIdType2(t.id_type_2);
    setActiveToken('');
    setOnFile(t.on_file || {});
    const roomText = t.roomNumber ? ` (Room ${t.roomNumber})` : '';
    setPrefillBanner(
      `Found your record, ${t.name}${roomText}. For your privacy, details already on file are not shown. Fill in only what's missing below. To change anything already on file, ask the PG office for your personal form link.`
    );
  };

  useEffect(() => {
    if (!tokenParam) return;
    let mounted = true;
    setPrefilling(true);
    setError('');
    apiRequest<{ found: boolean; tenant?: PrefillTenant }>(
      `/application-form?token=${encodeURIComponent(tokenParam)}`,
      { skipAuth: true }
    )
      .then((res) => {
        if (!mounted) return;
        if (res?.found && res.tenant) {
          applyTenantPrefill(res.tenant);
        } else {
          setError('This prefilled link did not match a tenant record. You can look up your record using Room No. & Mobile or fill the form below.');
        }
      })
      .catch((err: any) => {
        if (!mounted) return;
        setError(err?.message || 'Could not load prefilled tenant details.');
      })
      .finally(() => {
        if (mounted) setPrefilling(false);
      });

    return () => {
      mounted = false;
    };
  }, [tokenParam]);

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPhone = lookupPhone.replace(/\D/g, '').slice(-10);
    if (!lookupRoom.trim() || cleanPhone.length !== 10) {
      setError('Enter both your Room No. and 10-digit registered Mobile No. to prefill.');
      return;
    }
    setLookupBusy(true);
    setError('');
    try {
      const res = await apiRequest<{ found: boolean; tenant?: PrefillTenant }>(
        `/application-form?room=${encodeURIComponent(lookupRoom.trim())}&phone=${encodeURIComponent(cleanPhone)}`,
        { skipAuth: true }
      );
      if (res?.found && res.tenant) {
        if (res.tenant.on_file) applyLimitedPrefill(res.tenant);
        else applyTenantPrefill(res.tenant);
      } else {
        setError('No matching resident found for that Room No. & Mobile. You can still submit the form directly below.');
      }
    } catch (err: any) {
      setError(err?.message || 'Could not look up resident record.');
    } finally {
      setLookupBusy(false);
    }
  };

  const handleFilePick = async (
    file: File | undefined,
    field: 'photo' | 'id1' | 'id2'
  ) => {
    if (!file) return;
    setError('');
    setCompressingField(field);
    try {
      const res = await compressFileWithStats(file, {
        maxEdge: field === 'photo' ? 650 : 1100,
        targetBytes: field === 'photo' ? 150 * 1024 : 230 * 1024,
      });
      const statText =
        res.mimeType === 'application/pdf'
          ? `PDF attached (${formatFileSize(res.compressedBytes)})`
          : `Auto-compressed: ${formatFileSize(res.originalBytes)} → ${formatFileSize(res.compressedBytes)}`;

      if (field === 'photo') {
        setPhoto(res.dataUrl);
        setPhotoInfo(statText);
      } else if (field === 'id1') {
        setIdFile1(res.dataUrl);
        setId1Info(statText);
      } else {
        setIdFile2(res.dataUrl);
        setId2Info(statText);
      }
    } catch (err: any) {
      setError(err?.message || 'Could not process the selected file. Please try another image.');
    } finally {
      setCompressingField(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const cleanPhone = phone.replace(/\D/g, '').slice(-10);
    if (!/^\d{10}$/.test(cleanPhone)) {
      setError('Mobile number must be exactly 10 digits.');
      return;
    }
    const cleanGuardianName = guardianName.trim();
    const cleanGuardianPhone = guardianPhone.replace(/\D/g, '').slice(-10);
    if (!cleanGuardianName && !locked('emergency_name')) {
      setError("Please enter your parent's or guardian's name.");
      return;
    }
    if (!locked('emergency_phone')) {
      if (!/^\d{10}$/.test(cleanGuardianPhone)) {
        setError("Parent / guardian mobile number must be exactly 10 digits.");
        return;
      }
      if (cleanGuardianPhone === cleanPhone) {
        setError("Parent / guardian mobile must be different from your own mobile number.");
        return;
      }
    }
    if (!photo && !locked('photo')) {
      setError('Please upload your profile photo.');
      return;
    }
    if (!idFile1 && !idFile2 && !locked('id_file_1') && !locked('id_file_2')) {
      setError('Please upload at least one ID document: POI (ID 1) or POR (ID 2).');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiRequest<{
        ok: boolean;
        mode: 'updated' | 'created';
        tenant: { name: string; roomNumber?: string | null };
      }>('/application-form', {
        method: 'POST',
        skipAuth: true,
        body: JSON.stringify({
          token: activeToken || undefined,
          name: name.toUpperCase(),
          fatherName: fatherName.toUpperCase(),
          roomNumber: roomNumber.trim() || undefined,
          phone: cleanPhone,
          email: email.trim(),
          homeAddress: homeAddress.trim(),
          officeName: officeName.trim(),
          officeAddress: officeAddress.trim(),
          emergencyName: cleanGuardianName.toUpperCase(),
          emergencyPhone: cleanGuardianPhone,
          photo,
          idType1,
          idFile1,
          idType2,
          idFile2,
        }),
      });
      setSubmittedResult({
        name: res?.tenant?.name || name.toUpperCase(),
        roomNumber: res?.tenant?.roomNumber || roomNumber,
        mode: res?.mode || 'updated',
      });
    } catch (err: any) {
      setError(err?.message || 'Failed to submit application form.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-background text-foreground px-4 py-8 relative">
      <div className="absolute top-4 right-4">
        <ThemeToggle />
      </div>

      <div className="max-w-xl mx-auto pt-6 space-y-5">
        <div className="flex flex-col items-center text-center">
          <BrandWordmark />
          <h1 className="mt-3 text-xl font-bold tracking-tight">
            Resident Verification & Application Form
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-muted-foreground">
            Ashirwad PG — Official PVR & Resident KYC Form. Uploaded images are compressed automatically.
          </p>
        </div>

        {prefilling ? (
          <Card>
            <CardContent className="py-12 flex flex-col items-center gap-3">
              <Loader2 className="size-7 animate-spin text-primary" />
              <p className="text-sm text-muted-foreground">Loading your prefilled PG details...</p>
            </CardContent>
          </Card>
        ) : submittedResult ? (
          <Card className="border-emerald-500/30">
            <CardContent className="pt-8 pb-7 text-center space-y-4">
              <div className="size-12 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto">
                <CheckCircle2 className="size-7" />
              </div>
              <div className="space-y-1">
                <h2 className="text-lg font-bold">Form Submitted Successfully!</h2>
                <p className="text-sm text-muted-foreground">
                  Thank you, <strong className="text-foreground">{submittedResult.name}</strong>
                  {submittedResult.roomNumber ? ` (Room ${submittedResult.roomNumber})` : ''}.{' '}
                  {submittedResult.mode === 'updated'
                    ? 'Your PG profile and Applications record have been updated with your documents.'
                    : 'Your application has been submitted to Ashirwad PG admin for room review.'}
                </p>
              </div>
              <div className="flex justify-center gap-2 pt-2">
                <Button variant="outline" asChild>
                  <Link to="/">Back to Home</Link>
                </Button>
                <Button asChild>
                  <Link to="/login">Tenant Login</Link>
                </Button>
              </div>
            </CardContent>
          </Card>
        ) : (
          <>
            {!tokenParam && !prefillBanner && (
              <Card className="border-primary/20 bg-primary/5">
                <CardContent className="pt-4 pb-4 space-y-2.5">
                  <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                    <UserCheck className="size-4 text-primary" />
                    Already staying at Ashirwad PG? Find & prefill your details:
                  </div>
                  <form onSubmit={handleLookup} className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <Input
                      placeholder="Room No. (e.g. 104)"
                      value={lookupRoom}
                      onChange={(e) => setLookupRoom(e.target.value)}
                      className="h-9 text-xs bg-background"
                    />
                    <Input
                      placeholder="10-digit Mobile"
                      inputMode="numeric"
                      maxLength={10}
                      value={lookupPhone}
                      onChange={(e) => setLookupPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                      className="h-9 text-xs bg-background"
                    />
                    <Button type="submit" size="sm" variant="secondary" disabled={lookupBusy} className="h-9 text-xs gap-1.5">
                      {lookupBusy ? <Loader2 className="size-3.5 animate-spin" /> : <Search className="size-3.5" />}
                      Prefill Details
                    </Button>
                  </form>
                </CardContent>
              </Card>
            )}

            {prefillBanner && (
              <Alert className="border-emerald-500/30 bg-emerald-500/10">
                <CheckCircle2 className="size-4 text-emerald-600" />
                <AlertDescription className="text-xs text-foreground">
                  {prefillBanner}
                </AlertDescription>
              </Alert>
            )}

            <Card>
              <CardContent className="pt-6">
                <form onSubmit={handleSubmit} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="sm:col-span-2 space-y-1.5">
                      <Label>1. Name of Applicant (Block Letters) *</Label>
                      <Input
                        required
                        className="uppercase"
                        value={name}
                        readOnly={Boolean(onFile)}
                        onChange={(e) => setName(e.target.value.toUpperCase())}
                        placeholder="FULL NAME"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Room No.</Label>
                      <Input
                        value={roomNumber}
                        onChange={(e) => setRoomNumber(e.target.value)}
                        readOnly={Boolean((activeToken || onFile) && roomNumber)}
                        placeholder="e.g. 101"
                        className={activeToken && roomNumber ? 'bg-secondary/50 font-mono font-semibold' : 'font-mono'}
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label>2. Father's Name (Block Letters) *</Label>
                    <Input
                      required={!locked('father_name')}
                      disabled={locked('father_name')}
                      className="uppercase"
                      value={fatherName}
                      onChange={(e) => setFatherName(e.target.value.toUpperCase())}
                      placeholder={locked('father_name') ? ON_FILE_TEXT : "FATHER'S FULL NAME"}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label>3. Permanent Address *</Label>
                    <Textarea
                      required={!locked('home_address')}
                      disabled={locked('home_address')}
                      rows={3}
                      value={homeAddress}
                      onChange={(e) => setHomeAddress(e.target.value)}
                      placeholder={locked('home_address') ? ON_FILE_TEXT : 'House No., Village / Street, City, State, PIN Code'}
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label className="flex items-center gap-1.5">
                        <Phone className="size-3.5 text-muted-foreground" />
                        4. Mobile No. (10 digits) *
                      </Label>
                      <Input
                        required
                        inputMode="numeric"
                        pattern="[0-9]{10}"
                        maxLength={10}
                        value={phone}
                        readOnly={Boolean(onFile)}
                        onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                        placeholder="98XXXXXXXX"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="flex items-center gap-1.5">
                        <Mail className="size-3.5 text-muted-foreground" />
                        5. Email Address
                      </Label>
                      <Input
                        type="email"
                        disabled={locked('email')}
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder={locked('email') ? ON_FILE_TEXT : 'you@example.com'}
                      />
                    </div>
                  </div>

                  <div className="p-3.5 rounded-xl border border-border bg-secondary/20 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-medium flex items-center gap-1.5">
                        <UserCheck className="size-3.5 text-primary" />
                        Parent / Guardian Details *
                      </p>
                      {fatherName && guardianName !== fatherName && !locked('emergency_name') && (
                        <button
                          type="button"
                          onClick={() => setGuardianName(fatherName)}
                          className="text-[11px] text-primary underline underline-offset-2"
                        >
                          Same as father's name
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <Label>6. Parent / Guardian Name *</Label>
                        <Input
                          required={!locked('emergency_name')}
                          disabled={locked('emergency_name')}
                          className="uppercase"
                          value={guardianName}
                          onChange={(e) => setGuardianName(e.target.value.toUpperCase())}
                          placeholder={locked('emergency_name') ? ON_FILE_TEXT : 'PARENT OR GUARDIAN NAME'}
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label className="flex items-center gap-1.5">
                          <Phone className="size-3.5 text-muted-foreground" />
                          7. Parent / Guardian Mobile *
                        </Label>
                        <Input
                          required={!locked('emergency_phone')}
                          disabled={locked('emergency_phone')}
                          inputMode="numeric"
                          pattern={locked('emergency_phone') ? undefined : '[0-9]{10}'}
                          maxLength={10}
                          value={guardianPhone}
                          onChange={(e) => setGuardianPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                          placeholder={locked('emergency_phone') ? ON_FILE_TEXT : '98XXXXXXXX'}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="flex items-center gap-1.5">
                      <Building2 className="size-3.5 text-muted-foreground" />
                      Office / College Name
                    </Label>
                    <Input
                      disabled={locked('office_name')}
                      value={officeName}
                      onChange={(e) => setOfficeName(e.target.value)}
                      placeholder={locked('office_name') ? ON_FILE_TEXT : 'Company or University (optional)'}
                    />
                  </div>

                  {officeName && (
                    <div className="space-y-1.5">
                      <Label>Office / College Address</Label>
                      <Input
                        value={officeAddress}
                        onChange={(e) => setOfficeAddress(e.target.value)}
                        placeholder="Work / Campus address (optional)"
                      />
                    </div>
                  )}

                  {/* Profile Photo */}
                  <div className="p-3.5 rounded-xl border border-border bg-secondary/20 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <Label className="flex items-center gap-1.5">
                        <Upload className="size-3.5 text-primary" />
                        8. Passport / Profile Photo *
                      </Label>
                      <Badge variant="outline" className="text-[10px]">
                        JPG / PNG / HEIC / WebP
                      </Badge>
                    </div>
                    {locked('photo') ? (
                      <p className="text-xs text-muted-foreground">{ON_FILE_TEXT}</p>
                    ) : (
                      <Input
                        type="file"
                        accept="image/*,.heic,.heif,.avif,.webp"
                        onChange={(e) => handleFilePick(e.target.files?.[0], 'photo')}
                      />
                    )}
                    {compressingField === 'photo' && (
                      <p className="text-xs text-primary flex items-center gap-1.5">
                        <Loader2 className="size-3.5 animate-spin" /> Compressing image...
                      </p>
                    )}
                    {photoInfo && (
                      <p className="text-[11px] text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                        <FileCheck2 className="size-3.5" /> {photoInfo}
                      </p>
                    )}
                    {photo && (
                      <img
                        src={photo}
                        alt="Profile preview"
                        className="mt-1 size-20 rounded-full object-cover border border-border"
                      />
                    )}
                  </div>

                  {/* ID Documents */}
                  <div className="space-y-3 pt-1">
                    <div>
                      <p className="text-sm font-medium">9. Identity & Residence Documents *</p>
                      <p className="text-xs text-muted-foreground">
                        Upload at least one document. Any image format is auto-compressed before upload.
                      </p>
                    </div>

                    <div className="p-3.5 rounded-xl border border-border space-y-2">
                      <Label>ID 1 — Proof of Identity (POI)</Label>
                      <select
                        className="w-full min-h-9 rounded-md border border-input bg-background px-3 py-2 text-sm"
                        value={idType1}
                        disabled={locked('id_file_1')}
                        onChange={(e) => setIdType1(e.target.value)}
                      >
                        {POI_OPTIONS.map((opt) => (
                          <option key={opt} value={opt}>{opt}</option>
                        ))}
                      </select>
                      {locked('id_file_1') ? (
                        <p className="text-xs text-muted-foreground">{ON_FILE_TEXT}</p>
                      ) : (
                        <Input
                          type="file"
                          accept="image/*,.heic,.heif,.avif,.webp,application/pdf,.pdf"
                          onChange={(e) => handleFilePick(e.target.files?.[0], 'id1')}
                        />
                      )}
                      {compressingField === 'id1' && (
                        <p className="text-xs text-primary flex items-center gap-1.5">
                          <Loader2 className="size-3.5 animate-spin" /> Compressing image...
                        </p>
                      )}
                      {id1Info && (
                        <p className="text-[11px] text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                          <FileCheck2 className="size-3.5" /> {id1Info}
                        </p>
                      )}
                      {idFile1 && (
                        isPdfDataUrl(idFile1) ? (
                          <a href={idFile1} target="_blank" rel="noreferrer" className="text-xs underline">
                            PDF uploaded — preview
                          </a>
                        ) : (
                          <img src={idFile1} alt="ID 1" className="mt-1 h-20 rounded border border-border object-cover" />
                        )
                      )}
                    </div>

                    <div className="p-3.5 rounded-xl border border-border space-y-2">
                      <Label>
                        ID 2 — Proof of Residence (POR){' '}
                        <span className="text-muted-foreground font-normal">(optional if ID 1 uploaded)</span>
                      </Label>
                      <select
                        className="w-full min-h-9 rounded-md border border-input bg-background px-3 py-2 text-sm"
                        value={idType2}
                        disabled={locked('id_file_2')}
                        onChange={(e) => setIdType2(e.target.value)}
                      >
                        {POR_OPTIONS.map((opt) => (
                          <option key={opt} value={opt}>{opt}</option>
                        ))}
                      </select>
                      {locked('id_file_2') ? (
                        <p className="text-xs text-muted-foreground">{ON_FILE_TEXT}</p>
                      ) : (
                        <Input
                          type="file"
                          accept="image/*,.heic,.heif,.avif,.webp,application/pdf,.pdf"
                          onChange={(e) => handleFilePick(e.target.files?.[0], 'id2')}
                        />
                      )}
                      {compressingField === 'id2' && (
                        <p className="text-xs text-primary flex items-center gap-1.5">
                          <Loader2 className="size-3.5 animate-spin" /> Compressing image...
                        </p>
                      )}
                      {id2Info && (
                        <p className="text-[11px] text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                          <FileCheck2 className="size-3.5" /> {id2Info}
                        </p>
                      )}
                      {idFile2 && (
                        isPdfDataUrl(idFile2) ? (
                          <a href={idFile2} target="_blank" rel="noreferrer" className="text-xs underline">
                            PDF uploaded — preview
                          </a>
                        ) : (
                          <img src={idFile2} alt="ID 2" className="mt-1 h-20 rounded border border-border object-cover" />
                        )
                      )}
                    </div>
                  </div>

                  {error && (
                    <Alert variant="destructive">
                      <AlertDescription className="text-xs">{error}</AlertDescription>
                    </Alert>
                  )}

                  <Button type="submit" className="w-full h-10" disabled={submitting || compressingField !== null}>
                    {submitting && <Loader2 className="size-4 animate-spin" />}
                    Submit Application & Update Profile
                  </Button>
                </form>
              </CardContent>
            </Card>
          </>
        )}
      </div>
    </div>
  );
};

export default TenantApplicationForm;
