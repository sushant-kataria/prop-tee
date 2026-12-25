import { mobileKey } from '../supabase/functions/pg-api/kyc';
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
}

const KEEP_TEXT = 'Leave blank to keep what we have';

const TenantApplicationForm: React.FC = () => {
  const [searchParams] = useSearchParams();
  const tokenParam = searchParams.get('token')?.trim() || '';

  const [activeToken, setActiveToken] = useState(tokenParam);
  const [prefilling, setPrefilling] = useState(Boolean(tokenParam));
  const [lookupRoom, setLookupRoom] = useState('');
  const [lookupPhone, setLookupPhone] = useState('');
  const [lookupBusy, setLookupBusy] = useState(false);
  const [prefillBanner, setPrefillBanner] = useState<string>('');
  // Set when the record was found by room + mobile only. The lookup confirms the name and nothing
  // else; anything typed only fills details that are still blank on the record.
  const [matched, setMatched] = useState(false);

  const [name, setName] = useState('');
  const [fatherName, setFatherName] = useState('');
  const [roomNumber, setRoomNumber] = useState('');
  const [registeredMobile, setRegisteredMobile] = useState(false);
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
  const [step, setStep] = useState(0);
  const [error, setError] = useState('');
  const [submittedResult, setSubmittedResult] = useState<{
    name: string;
    roomNumber?: string | null;
    mode: 'updated' | 'created';
  } | null>(null);

  const applyTenantPrefill = (t: PrefillTenant) => {
    setRegisteredMobile(Boolean(mobileKey(t.phone)));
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
    setMatched(false);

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
    setActiveToken('');
    setMatched(true);
    const roomText = t.roomNumber ? ` (Room ${t.roomNumber})` : '';
    setPrefillBanner(
      `Found your record, ${t.name}${roomText}. For your privacy, your saved details are not shown. Fill in anything you haven't given us yet. Fields you leave blank keep what we have, and to change a saved detail, ask the PG office.`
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
    const cleanPhone = mobileKey(lookupPhone);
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
        applyLimitedPrefill(res.tenant);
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

  const STEPS = ['About you', 'Family & work', 'Photo & ID'] as const;

  /** Returns the first problem on a step, or '' when the step is complete. */
  const stepError = (index: number): string => {
    const cleanPhone = mobileKey(phone);
    if (index === 0) {
      if (!name.trim()) return 'Please enter your full name.';
      if (!fatherName.trim() && !matched) return "Please enter your father's name.";
      if (!/^\d{10}$/.test(cleanPhone)) return 'Mobile number must be exactly 10 digits.';
      if (!homeAddress.trim() && !matched) return 'Please enter your permanent address.';
      if (!email.trim()) return 'Enter your email to receive sign-in codes and see your rent.';
      if (!/^\S+@\S+\.\S+$/.test(email.trim())) return 'Please check your email address.';
      return '';
    }
    if (index === 1) {
      const cleanGuardianName = guardianName.trim();
      const cleanGuardianPhone = guardianPhone.replace(/\D/g, '').slice(-10);
      if (!cleanGuardianName && !matched) return "Please enter your parent's or guardian's name.";
      if (!matched || cleanGuardianPhone) {
        if (!/^\d{10}$/.test(cleanGuardianPhone)) return 'Parent / guardian mobile number must be exactly 10 digits.';
        if (cleanGuardianPhone === cleanPhone) return 'Parent / guardian mobile must be different from your own mobile number.';
      }
      return '';
    }
    if (!photo && !matched) return 'Please upload your profile photo.';
    if (!idFile1 && !idFile2 && !matched) return 'Please upload at least one ID document: POI (ID 1) or POR (ID 2).';
    return '';
  };

  const goToStep = (index: number) => {
    setStep(index);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleNext = () => {
    const problem = stepError(step);
    if (problem) {
      setError(problem);
      return;
    }
    setError('');
    goToStep(Math.min(step + 1, STEPS.length - 1));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (step < STEPS.length - 1) {
      handleNext();
      return;
    }
    for (let k = 0; k < STEPS.length; k++) {
      const problem = stepError(k);
      if (problem) {
        setError(problem);
        if (k !== step) goToStep(k);
        return;
      }
    }
    const cleanPhone = mobileKey(phone);
    const cleanGuardianName = guardianName.trim();
    const cleanGuardianPhone = guardianPhone.replace(/\D/g, '').slice(-10);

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
          email: email.trim().toLowerCase(),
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
          <h1 className="mt-3 text-xl font-semibold tracking-tight">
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
                <h2 className="text-lg font-semibold">Form Submitted Successfully!</h2>
                <p className="text-sm text-muted-foreground">
                  Thank you, <strong className="text-foreground">{submittedResult.name}</strong>
                  {submittedResult.roomNumber ? ` (Room ${submittedResult.roomNumber})` : ''}.{' '}
                  {submittedResult.mode === 'updated'
                    ? 'Your PG profile and Applications record have been updated with your documents.'
                    : 'Your application has been submitted to Ashirwad PG admin for room review.'}
                </p>
              </div>
              <p className="text-sm text-muted-foreground">
                Sign in with your KYC email and the code sent to your inbox. Rent details appear once the office approves your application and assigns a room.
              </p>
              <div className="flex flex-wrap justify-center gap-2 pt-2">
                <Button variant="outline" asChild>
                  <Link to="/">Back to Home</Link>
                </Button>
                <Button asChild>
                  <Link to="/login" state={{ kycEmail: email.trim().toLowerCase() }}>Resident login</Link>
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
                    Already a resident? Prefill with your room and mobile, or submit below using your registered mobile and email.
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
                      type="tel"
                      inputMode="numeric"
                      maxLength={20}
                      value={lookupPhone}
                      onChange={(e) => setLookupPhone(mobileKey(e.target.value) || e.target.value.replace(/[^0-9+]/g, ""))}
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
                <form onSubmit={handleSubmit} noValidate className="space-y-4">
                  <div className="space-y-2">
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="text-base font-semibold text-foreground">{STEPS[step]}</p>
                      <p className="text-xs text-muted-foreground tabular-nums">
                        Step {step + 1} of {STEPS.length}
                      </p>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5" aria-hidden>
                      {STEPS.map((label, k) => (
                        <div
                          key={label}
                          className={`h-1.5 rounded-full transition-colors duration-300 ${k <= step ? 'bg-emerald-500' : 'bg-muted'}`}
                        />
                      ))}
                    </div>
                  </div>

                  <div className={step === 0 ? 'space-y-4 animate-in fade-in slide-in-from-right-4 duration-300' : 'hidden'}>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="sm:col-span-2 space-y-1.5">
                      <Label>1. Name of Applicant (Block Letters) *</Label>
                      <Input
                        required
                        className="uppercase"
                        value={name}
                        readOnly={matched}
                        onChange={(e) => setName(e.target.value.toUpperCase())}
                        placeholder="FULL NAME"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Room No. (optional)</Label>
                      <Input
                        value={roomNumber}
                        onChange={(e) => setRoomNumber(e.target.value)}
                        readOnly={Boolean((activeToken || matched) && roomNumber)}
                        placeholder="e.g. 101"
                        className={activeToken && roomNumber ? 'bg-secondary/50 font-mono font-semibold' : 'font-mono'}
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label>2. Father's Name (Block Letters) *</Label>
                    <Input
                      required={!matched}
                      className="uppercase"
                      value={fatherName}
                      onChange={(e) => setFatherName(e.target.value.toUpperCase())}
                      placeholder={matched ? KEEP_TEXT : "FATHER'S FULL NAME"}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label>3. Permanent Address *</Label>
                    <Textarea
                      required={!matched}
                      rows={3}
                      value={homeAddress}
                      onChange={(e) => setHomeAddress(e.target.value)}
                      placeholder={matched ? KEEP_TEXT : 'House No., Village / Street, City, State, PIN Code'}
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
                        maxLength={20}
                        value={phone}
                        readOnly={matched || registeredMobile}
                        onChange={(e) => setPhone(mobileKey(e.target.value) || e.target.value.replace(/[^0-9+]/g, ""))}
                        placeholder="98XXXXXXXX"
                        type="tel"
                        autoComplete="tel-national"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="flex items-center gap-1.5">
                        <Mail className="size-3.5 text-muted-foreground" />
                        5. Email address (required)
                      </Label>
                      <Input
                        required
                        aria-label="KYC email address"
                        type="email"
                        inputMode="email"
                        autoComplete="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@example.com"
                      />
                      <p className="text-xs text-muted-foreground">
                        Use your own email for sign-in codes and rent details. If you already have an email on file, enter that address or contact the office to change it.
                      </p>
                    </div>
                  </div>

                  </div>

                  <div className={step === 1 ? 'space-y-4 animate-in fade-in slide-in-from-right-4 duration-300' : 'hidden'}>
                  <div className="p-3.5 rounded-xl border border-border bg-secondary/20 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-medium flex items-center gap-1.5">
                        <UserCheck className="size-3.5 text-primary" />
                        Parent / Guardian Details *
                      </p>
                      {fatherName && guardianName !== fatherName && (
                        <button
                          type="button"
                          onClick={() => setGuardianName(fatherName)}
                          className="text-xs text-primary underline underline-offset-2"
                        >
                          Same as father's name
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <Label>6. Parent / Guardian Name *</Label>
                        <Input
                          required={!matched}
                          className="uppercase"
                          value={guardianName}
                          onChange={(e) => setGuardianName(e.target.value.toUpperCase())}
                          placeholder={matched ? KEEP_TEXT : 'PARENT OR GUARDIAN NAME'}
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label className="flex items-center gap-1.5">
                          <Phone className="size-3.5 text-muted-foreground" />
                          7. Parent / Guardian Mobile *
                        </Label>
                        <Input
                          required={!matched}
                          inputMode="numeric"
                          pattern="[0-9]{10}"
                          maxLength={10}
                          value={guardianPhone}
                          type="tel"
                          onChange={(e) => setGuardianPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                          placeholder={matched ? KEEP_TEXT : '98XXXXXXXX'}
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
                      value={officeName}
                      onChange={(e) => setOfficeName(e.target.value)}
                      placeholder={matched ? KEEP_TEXT : 'Company or University (optional)'}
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

                  </div>

                  <div className={step === 2 ? 'space-y-4 animate-in fade-in slide-in-from-right-4 duration-300' : 'hidden'}>
                  {/* Profile Photo */}
                  <div className="p-3.5 rounded-xl border border-border bg-secondary/20 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <Label className="flex items-center gap-1.5">
                        <Upload className="size-3.5 text-primary" />
                        8. Passport / Profile Photo *
                      </Label>
                      <Badge variant="outline" className="text-xs">
                        JPG / PNG / HEIC / WebP
                      </Badge>
                    </div>
                    <>
                      <Input
                        type="file"
                        accept="image/*,.heic,.heif,.avif,.webp"
                        onChange={(e) => handleFilePick(e.target.files?.[0], 'photo')}
                      />
                      {matched && <p className="text-xs text-muted-foreground">{KEEP_TEXT}</p>}
                    </>
                    {compressingField === 'photo' && (
                      <p className="text-xs text-primary flex items-center gap-1.5">
                        <Loader2 className="size-3.5 animate-spin" /> Compressing image...
                      </p>
                    )}
                    {photoInfo && (
                      <p className="text-xs text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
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
                        onChange={(e) => setIdType1(e.target.value)}
                      >
                        {POI_OPTIONS.map((opt) => (
                          <option key={opt} value={opt}>{opt}</option>
                        ))}
                      </select>
                      <>
                        <Input
                          type="file"
                          accept="image/*,.heic,.heif,.avif,.webp,application/pdf,.pdf"
                          onChange={(e) => handleFilePick(e.target.files?.[0], 'id1')}
                        />
                        {matched && <p className="text-xs text-muted-foreground">{KEEP_TEXT}</p>}
                      </>
                      {compressingField === 'id1' && (
                        <p className="text-xs text-primary flex items-center gap-1.5">
                          <Loader2 className="size-3.5 animate-spin" /> Compressing image...
                        </p>
                      )}
                      {id1Info && (
                        <p className="text-xs text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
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
                        onChange={(e) => setIdType2(e.target.value)}
                      >
                        {POR_OPTIONS.map((opt) => (
                          <option key={opt} value={opt}>{opt}</option>
                        ))}
                      </select>
                      <>
                        <Input
                          type="file"
                          accept="image/*,.heic,.heif,.avif,.webp,application/pdf,.pdf"
                          onChange={(e) => handleFilePick(e.target.files?.[0], 'id2')}
                        />
                        {matched && <p className="text-xs text-muted-foreground">{KEEP_TEXT}</p>}
                      </>
                      {compressingField === 'id2' && (
                        <p className="text-xs text-primary flex items-center gap-1.5">
                          <Loader2 className="size-3.5 animate-spin" /> Compressing image...
                        </p>
                      )}
                      {id2Info && (
                        <p className="text-xs text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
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

                  </div>

                  {error && (
                    <Alert variant="destructive">
                      <AlertDescription className="text-xs">{error}</AlertDescription>
                    </Alert>
                  )}

                  <div className="flex gap-2 pt-1">
                    {step > 0 && (
                      <Button
                        type="button"
                        variant="outline"
                        className="h-11 px-5"
                        onClick={() => {
                          setError('');
                          goToStep(step - 1);
                        }}
                      >
                        Back
                      </Button>
                    )}
                    {step < STEPS.length - 1 ? (
                      <Button key="next" type="button" className="flex-1 h-11" onClick={handleNext}>
                        Next: {STEPS[step + 1]}
                      </Button>
                    ) : (
                      <Button key="submit" type="submit" className="flex-1 h-11" disabled={submitting || compressingField !== null}>
                        {submitting && <Loader2 className="size-4 animate-spin" />}
                        Submit application
                      </Button>
                    )}
                  </div>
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
