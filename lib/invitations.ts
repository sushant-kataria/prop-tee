import { apiRequest } from './api';

export interface Invitation {
  id?: number;
  token: string;
  tenant_id: number;
  tenant_email: string;
  tenant_name: string;
  is_accepted: boolean;
  created_at?: string;
  expires_at?: string;
  accepted_at?: string;
}

export interface InvitePreview {
  found: boolean;
  is_accepted?: boolean;
  expired?: boolean;
  tenant_name?: string;
  tenant_email_masked?: string;
  expires_at?: string;
}

export const createInvitation = async (
  tenantId: string | number,
  tenantEmail: string,
  tenantName: string
): Promise<Invitation> => {
  const tenantIdNum =
    typeof tenantId === 'string' ? parseInt(tenantId, 10) : tenantId;

  if (isNaN(tenantIdNum) || !tenantIdNum || !tenantEmail || !tenantName) {
    throw new Error('Missing required fields: tenantId, tenantEmail, or tenantName');
  }

  const res = await apiRequest<{ invitation: Invitation }>('/admin/invitations', {
    method: 'POST',
    body: JSON.stringify({
      tenantId: tenantIdNum,
      tenantEmail: tenantEmail.toLowerCase().trim(),
      tenantName: tenantName.trim(),
    }),
  });

  if (!res?.invitation) {
    throw new Error('No data returned from invitation creation');
  }

  return res.invitation;
};

export const generateInvitationLink = (token: string): string => {
  const baseUrl = window.location.origin;
  return `${baseUrl}/#/accept-invite?token=${encodeURIComponent(token)}`;
};

export const getInvitationPreview = async (token: string): Promise<InvitePreview> => {
  return apiRequest<InvitePreview>(
    `/invite-preview?token=${encodeURIComponent(token)}`,
    { skipAuth: true }
  );
};

export const acceptInvitationWithSession = async (token: string) => {
  return apiRequest<{ ok: boolean; tenant: any }>('/accept-invite', {
    method: 'POST',
    body: JSON.stringify({ token }),
  });
};

export const validateInvitation = (invitation: Invitation): {
  isValid: boolean;
  error?: string;
} => {
  if (!invitation) {
    return { isValid: false, error: 'Invitation not found' };
  }
  if (invitation.is_accepted) {
    return { isValid: false, error: 'This invitation has already been accepted.' };
  }
  if (invitation.expires_at && new Date(invitation.expires_at) < new Date()) {
    return { isValid: false, error: 'This invitation link has expired.' };
  }
  return { isValid: true };
};
