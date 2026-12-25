'use client';

import { useAccountOwner } from './AccountScope';
import { accountKey } from '@/lib/account-storage';
import { useEffect } from 'react';
import { trackEvent } from '@/lib/analytics/client';

const SESSION_KEY = 'osbornalpha:first-login-milestone-sent';

export function FirstLoginTracker() {
  const ownerId = useAccountOwner();
  useEffect(() => {
    if (!ownerId) return;
    const key = accountKey(SESSION_KEY, ownerId);
    try {
      if (window.sessionStorage.getItem(key)) return;
      window.sessionStorage.setItem(key, '1');
    } catch {
      // The database uniqueness constraint remains the source of truth.
    }
    trackEvent('first_login_succeeded', { source: 'authenticated_shell' });
  }, [ownerId]);
  return null;
}
