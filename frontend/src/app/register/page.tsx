'use client';

import { useEffect, useState } from 'react';
import { Splash } from '@/components/layouts/Splash';
import { RegisterView } from '@/features/customers/RegisterView';
import { centralTenant, currentHostKind } from '@/services/tenant/host-context';

/**
 * Customer registration on a tenant subdomain / custom domain. On the platform
 * host it starts the central "find your business" step, so any previously
 * chosen business is cleared first.
 */
export default function RegisterPage() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (currentHostKind() === 'platform') centralTenant.set(null);
    setReady(true);
  }, []);
  return ready ? <RegisterView /> : <Splash />;
}
