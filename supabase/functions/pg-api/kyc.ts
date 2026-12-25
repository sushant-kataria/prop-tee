/**
 * Who still has to fill the KYC form. The owner's Applications page and the
 * caretaker's list both use this file, so the two can't disagree.
 * Keep it free of imports: it runs in the browser and in this edge function.
 */

export interface KycRow {
  status?: string | null;
  application_status?: string | null;
  application_submitted_at?: string | null;
  photo?: string | null;
  id_file_1?: string | null;
  id_file_2?: string | null;
  has_photo?: boolean;
  has_id_file_1?: boolean;
  has_id_file_2?: boolean;
  father_name?: string | null;
  home_address?: string | null;
}

/** True once the form was sent, or the details only the form asks for are saved. */
export function hasSubmittedKyc(t: KycRow): boolean {
  return Boolean(
    t.application_submitted_at ||
      t.photo ||
      t.has_photo ||
      t.id_file_1 ||
      t.id_file_2 ||
      t.has_id_file_1 ||
      t.has_id_file_2 ||
      t.father_name ||
      t.home_address
  );
}

/** Living in the PG with a room, form not filled. New, denied and past tenants don't count. */
export function isKycPending(t: KycRow): boolean {
  return t.application_status === "approved" && t.status !== "Left" && !hasSubmittedKyc(t);
}

// Accept national numbers, including a trunk zero, and Indian international format.
// Never truncate arbitrary numbers into another resident's mobile.
export function mobileKey(value: unknown): string {
  const raw = String(value ?? '').replace(/[\s().-]/g, '');
  return /^(?:\+?91|0)?(\d{10})$/.exec(raw)?.[1] ?? '';
}

export function phoneMatches<T extends { phone?: string | null; status?: string | null }>(
  rows: T[], phone: string
): T[] {
  const key = mobileKey(phone);
  return key ? rows.filter(r => r.status !== 'Left' && mobileKey(r.phone) === key) : [];
}
