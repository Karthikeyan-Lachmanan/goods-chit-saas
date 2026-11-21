'use client';

import { ArrowLeftOutlined, InfoCircleOutlined } from '@ant-design/icons';
import { Alert, App, Skeleton } from 'antd';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef } from 'react';
import { PageHeader } from '@/components/common/PageHeader';
import { PlanBuilder } from '@/features/plans/PlanBuilder';
import { useCreateDraft, usePlan } from '@/features/plans/plans-api';
import { useI18n } from '@/i18n';
import { errorMessage } from '@/services/api/client';

/** Edits always happen on a draft version; one is created (copied from the latest) if needed. */
export default function EditPlanPage() {
  const { id } = useParams<{ id: string }>();
  const { t } = useI18n();
  const x = t.planDetail;
  const router = useRouter();
  const { message } = App.useApp();
  const plan = usePlan(id);
  const createDraft = useCreateDraft(id);
  const requested = useRef(false);

  useEffect(() => {
    if (!plan.data || plan.data.draft || requested.current) return;
    requested.current = true;
    createDraft.mutate(undefined, {
      onSuccess: () => plan.refetch(),
      onError: (e) => {
        message.error(errorMessage(e));
        router.replace(`/console/plans/${id}`);
      },
    });
  }, [plan.data, createDraft, id, message, plan, router]);

  const basics = useMemo(
    () => (plan.data ? { planName: plan.data.planName, category: plan.data.category ?? '', description: plan.data.description ?? '' } : null),
    [plan.data],
  );

  const draft = plan.data?.draft;
  return (
    <>
      <Link href={`/console/plans/${id}`} className="dim" style={{ display: 'inline-flex', gap: 8, alignItems: 'center', marginBottom: 18, fontSize: 13 }}>
        <ArrowLeftOutlined /> {x.backToPlan}
      </Link>
      <PageHeader title={plan.data ? x.editNamed(plan.data.planName) : x.editTitle} subtitle={draft ? x.workingOn(draft.versionNumber) : undefined} />
      {plan.data?.published && (
        <Alert
          type="info"
          showIcon
          icon={<InfoCircleOutlined />}
          title={x.staysInEffect(plan.data.published.versionNumber)}
          style={{ marginBottom: 18 }}
        />
      )}
      {!draft || !basics ? (
        <Skeleton active paragraph={{ rows: 12 }} />
      ) : (
        <PlanBuilder key={draft.id} mode="edit" planId={id} draftVersionId={draft.id} initialBasics={basics} initialConfig={draft.config} />
      )}
    </>
  );
}
