'use client';

import {
  ArrowLeftOutlined, CheckCircleOutlined, DeleteOutlined, DownOutlined, EditOutlined, RocketOutlined, TeamOutlined, UserAddOutlined,
} from '@ant-design/icons';
import { App, Button, Col, Result, Row, Skeleton, Tag, Timeline } from 'antd';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';
import { NewSubscriptionModal } from '@/features/subscriptions/NewSubscriptionModal';
import { SignupLinkButton } from '@/features/customers/SignupLink';
import { GlassCard, Stagger } from '@/components/common/Glass';
import { PageHeader } from '@/components/common/PageHeader';
import { StatusPill } from '@/components/common/StatusPill';
import { GoodsList, IssuesList, PlanHeadline, PlanTerms, ScheduleList } from '@/features/plans/PlanPresentation';
import { MemberStats, PlanActionsMenu } from '@/features/plans/PlanActions';
import { useDiscardDraft, usePlan, usePublishPlan } from '@/features/plans/plans-api';
import { ApiError, errorMessage } from '@/services/api/client';
import { useAuth } from '@/services/auth/AuthProvider';
import { TermsCard } from '@/features/plans/TermsCard';
import { useI18n } from '@/i18n';
import { formatDate, formatDateTime } from '@/utils/format';
import { durationText, formatMoney } from '@/utils/money';

export default function PlanDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { can } = useAuth();
  const { t } = useI18n();
  const x = t.planDetail;
  const { message, modal } = App.useApp();
  const { data: p, isLoading, error } = usePlan(id);
  const publish = usePublishPlan(id);
  const discard = useDiscardDraft(id);
  const canEdit = can('plan.update');
  const [adding, setAdding] = useState(false);

  if (error) {
    return (
      <GlassCard initial="hidden" animate="show">
        <Result status={error instanceof ApiError && error.status === 404 ? '404' : 'error'} title={x.notFound} extra={<Link href="/console/plans"><Button>{t.plans.allPlans}</Button></Link>} />
      </GlassCard>
    );
  }
  if (isLoading || !p) return <Skeleton active paragraph={{ rows: 12 }} />;

  const view = p.published ?? p.draft;
  const doPublish = () =>
    modal.confirm({
      title: x.publishTitle(p.draft?.versionNumber ?? 0),
      content: x.publishBody,
      okText: x.publish,
      onOk: () => publish.mutateAsync().then((r) => message.success(x.live(r.versionNumber)), (e) => message.error(errorMessage(e))),
    });

  return (
    <>
      <Link href="/console/plans" className="dim" style={{ display: 'inline-flex', gap: 8, alignItems: 'center', marginBottom: 18, fontSize: 13 }}>
        <ArrowLeftOutlined /> {t.plans.allPlans}
      </Link>
      <PageHeader
        title={<span style={{ display: 'inline-flex', gap: 14, alignItems: 'center', flexWrap: 'wrap' }}>{p.planName}<StatusPill status={p.status} label={p.status === 'ACTIVE' ? x.openForEnrollment : undefined} pulse={p.status === 'ACTIVE'} /></span>}
        subtitle={p.description ?? p.category ?? undefined}
        actions={
          (canEdit || can('subscription.create')) && (
            <>
              {can('subscription.create') && p.status === 'ACTIVE' && p.published && (
                <Button type={p.draft ? 'default' : 'primary'} icon={<UserAddOutlined />} onClick={() => setAdding(true)}>{x.addMembers}</Button>
              )}
              {canEdit && p.status !== 'ARCHIVED' && <Link href={`/console/plans/${id}/edit`}><Button icon={<EditOutlined />}>{p.draft ? x.continueDraft : x.editNewVersion}</Button></Link>}
              {canEdit && p.draft && p.status !== 'ARCHIVED' && <Button type="primary" icon={<RocketOutlined />} loading={publish.isPending} onClick={doPublish}>{x.publishDraft}</Button>}
              {canEdit && <PlanActionsMenu
                plan={{ id: p.id, planName: p.planName, status: p.status, hasPublished: !!p.published, canDelete: p.canDelete, subscriptions: p.subscriptions }}
                onDeleted={() => router.replace('/console/plans')}
              >
                <Button>{x.more} <DownOutlined /></Button>
              </PlanActionsMenu>}
            </>
          )
        }
      />

      <GlassCard initial="hidden" animate="show" padding={18} style={{ marginBottom: 18 }}>
        <div style={{ display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
            <strong><TeamOutlined /> {x.members}</strong>
            <MemberStats stats={p.subscriptions} />
          </div>
          <span className="dim" style={{ fontSize: 12.5 }}>
            {p.status === 'PAUSED' ? x.paused : p.canDelete ? x.canDelete : x.cannotDelete}
          </span>
          <span style={{ display: 'inline-flex', gap: 8 }}>
            {can('subscription.create') && p.status === 'ACTIVE' && p.published && (
              <Button size="small" icon={<UserAddOutlined />} onClick={() => setAdding(true)}>{x.addMembers}</Button>
            )}
            {p.status === 'ACTIVE' && p.published && <SignupLinkButton size="small" planId={p.id} planName={p.planName} label={x.signupLink} />}
            {can('subscription.view') && p.subscriptions.total > 0 && (
              <Button size="small" onClick={() => router.push(`/console/customers?period=all&planId=${id}`)}>{x.viewMembers}</Button>
            )}
          </span>
        </div>
      </GlassCard>

      {p.draft && p.published && (
        <GlassCard initial="hidden" animate="show" padding={18} style={{ marginBottom: 18, borderColor: 'rgb(var(--violet-2-rgb) / 0.4)' }}>
          <div style={{ display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap' }}>
            <EditOutlined style={{ color: 'var(--c-violet)', fontSize: 18 }} />
            <div style={{ flex: 1, minWidth: 220 }}>
              <strong>{x.draftInProgress(p.draft.versionNumber)}</strong>{' '}
              <span className="dim">{p.draft.evaluation.valid ? x.draftReady : x.draftIssues(p.draft.evaluation.issues.filter((i) => i.level === 'error').length)}</span>
            </div>
            {canEdit && (
              <Button
                size="small"
                danger
                icon={<DeleteOutlined />}
                loading={discard.isPending}
                onClick={() => modal.confirm({ title: x.discardTitle, okText: x.discard, okButtonProps: { danger: true }, onOk: () => discard.mutateAsync(p.draft!.id).then(() => message.success(x.discarded)) })}
              >
                {x.discardDraft}
              </Button>
            )}
          </div>
        </GlassCard>
      )}

      {view && (
        <Stagger>
          <Row gutter={[18, 18]}>
            <Col xs={24} xl={14}>
              <GlassCard title={p.published ? x.liveTerms(p.published.versionNumber) : x.draftTerms(view.versionNumber)} style={{ height: '100%' }}>
                <div style={{ marginBottom: 18 }}>
                  <PlanHeadline
                    installment={view.config.defaultInstallmentAmount}
                    count={view.config.installmentCount}
                    frequency={view.config.installmentFrequency}
                    duration={durationText(view.config.durationValue, view.config.durationUnit)}
                    total={view.config.totalValue}
                    firstDue={view.evaluation.firstDueDate}
                  />
                </div>
                <PlanTerms config={view.config} maturityDate={view.evaluation.maturityDate} goodsValue={view.evaluation.goodsValue} />
                {!p.published && (
                  <div style={{ marginTop: 18 }}><IssuesList issues={view.evaluation.issues} /></div>
                )}
              </GlassCard>
            </Col>
            <Col xs={24} xl={10}>
              <GlassCard title={x.schedule} extra={view.config.scheduleType === 'FROM_ENROLLMENT' && <Tag>{x.exampleToday}</Tag>} style={{ height: '100%' }}>
                <ScheduleList rows={view.evaluation.schedule} maxHeight={430} compact />
              </GlassCard>
            </Col>
            <Col xs={24} xl={14}>
              {view.config.items.length > 0 ? (
                <GlassCard title={x.goodsPackage}><GoodsList items={view.config.items} /></GlassCard>
              ) : view.config.termsAndConditions && (view.config.termsAndConditions.ta.length || view.config.termsAndConditions.en.length) ? (
                <TermsCard terms={view.config.termsAndConditions} />
              ) : (
                <GlassCard title={t.tc.title}><span className="dim">{x.noTermsYet}</span></GlassCard>
              )}
            </Col>
            <Col xs={24} xl={10}>
              <GlassCard
                title={x.history}
                extra={can('subscription.view') && <Button size="small" icon={<TeamOutlined />} onClick={() => router.push(`/console/customers?period=all&planId=${id}`)}>{x.subscriptions}</Button>}
              >
                <Timeline
                  items={p.versions.map((v) => ({
                    color: v.status === 'PUBLISHED' ? 'green' : v.status === 'DRAFT' ? 'purple' : 'gray',
                    dot: v.status === 'PUBLISHED' ? <CheckCircleOutlined /> : undefined,
                    content: (
                      <div>
                        <strong>{x.versionN(v.versionNumber)}</strong> <StatusPill status={v.status} />
                        <div className="dim" style={{ fontSize: 12.5, marginTop: 4 }}>
                          {x.versionMeta(formatMoney(v.totalValue), v.installmentCount, v.subscriptions)}
                        </div>
                        <div className="dim" style={{ fontSize: 12 }}>{v.publishedAt ? x.publishedAt(formatDateTime(v.publishedAt)) : x.createdAt(formatDate(v.createdAt))}</div>
                      </div>
                    ),
                  }))}
                />
              </GlassCard>
            </Col>
          </Row>
        </Stagger>
      )}
      <NewSubscriptionModal open={adding} planId={id} onClose={() => setAdding(false)} />
    </>
  );
}
