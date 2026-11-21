'use client';

import { useParams, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Splash } from '@/components/layouts/Splash';
import { RegisterView } from '@/features/customers/RegisterView';
import { centralTenant, currentHostKind } from '@/services/tenant/host-context';

/**
 * Central hosted portal: app.<platform>/register/<business-id> (spec 3.1).
 * The business ID only *selects* the tenant; the backend resolves and validates it.
 */
export default function CentralRegisterPage() {
  const { slug } = useParams<{ slug: string }>();
  const router = useRouter();
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (currentHostKind() === 'tenant') {
      router.replace('/register'); // already on the business's own domain
      return;
    }
    centralTenant.set(slug.toLowerCase());
    setReady(true);
  }, [slug, router]);

  return ready ? <RegisterView /> : <Splash />;
}
