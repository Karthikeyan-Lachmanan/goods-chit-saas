'use client';

import { ArrowLeftOutlined } from '@ant-design/icons';
import Link from 'next/link';
import { useMemo } from 'react';
import { PageHeader } from '@/components/common/PageHeader';
import { defaultPlanConfig, PlanBuilder } from '@/features/plans/PlanBuilder';
import { useI18n } from '@/i18n';

export default function NewPlanPage() {
  const { t } = useI18n();
  const config = useMemo(() => defaultPlanConfig(), []);
  const basics = useMemo(() => ({ planName: '', category: '', description: '' }), []);
  return (
    <>
      <Link href="/console/plans" className="dim" style={{ display: 'inline-flex', gap: 8, alignItems: 'center', marginBottom: 18, fontSize: 13 }}>
        <ArrowLeftOutlined /> {t.plans.allPlans}
      </Link>
      <PageHeader title={t.plans.createTitle} subtitle={t.plans.createSubtitle} />
      <PlanBuilder mode="create" initialBasics={basics} initialConfig={config} />
    </>
  );
}
