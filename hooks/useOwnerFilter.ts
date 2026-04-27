import { useAuth } from '../context/AuthContext';
import { isDemoOwner, isDemoTenant } from '../lib/supabase';

export const useOwnerFilter = () => {
  const { user, role } = useAuth();
  const isDemo = isDemoOwner();
  const demoOwnerId = '00000000-0000-0000-0000-000000000001';

  /**
   * Returns the owner_id to filter queries by.
   * For demo: fixed demo UUID. For real users: their Supabase auth UID.
   */
  const getOwnerId = (): string => {
    if (isDemo) return demoOwnerId;
    return user?.id ?? '';
  };

  /**
   * True when the authenticated user is an owner (not a tenant).
   */
  const isOwnerUser = (): boolean => {
    return role === 'owner';
  };

  return {
    ownerId: getOwnerId(),
    isOwner: isOwnerUser(),
    isDemo,
    isDemoTenant: isDemoTenant(),
  };
};
