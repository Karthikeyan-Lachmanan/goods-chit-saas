'use client';

import { ArrowLeftOutlined, ArrowRightOutlined, CheckOutlined, EnvironmentOutlined, MailOutlined, PhoneOutlined, SafetyCertificateFilled, SearchOutlined, UserOutlined } from '@ant-design/icons';
import { Alert, Button, Checkbox, Col, Collapse, Empty, Form, Grid, Input, Row, Skeleton, Steps } from 'antd';
import { AnimatePresence, motion } from 'framer-motion';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useRef, useState } from 'react';
import { GlassCard, Stagger } from '@/components/common/Glass';
import { PaymentInfo } from '@/features/customers/PaymentInfo';
import { SupportContacts } from '@/features/customers/SupportContacts';
import { MemberChitView, MemberIdBadge } from '@/features/membership/MemberChitView';
import { rememberedMemberId, useQuickJoin, type MemberView } from '@/features/membership/membership-api';
import { PublicBusinessGate, PublicHeader } from '@/features/membership/PublicBusinessGate';
import { PlanTerms, ScheduleList } from '@/features/plans/PlanPresentation';
import { PublicPlanCardView } from '@/features/plans/PublicPlanCard';
import { TermsCard, TermsToggle, termsFor } from '@/features/plans/TermsCard';
import { usePublicPlan, usePublicPlans } from '@/features/plans/plans-api';
import { useI18n } from '@/i18n';
import { ApiError, errorMessage } from '@/services/api/client';
import type { PublicBranding, PublicPlanCard } from '@/types/api';
import { formatMoney } from '@/utils/money';

type Step = 'plan' | 'details' | 'done';

const panel = { initial: { opacity: 0, x: 24 }, animate: { opacity: 1, x: 0 }, exit: { opacity: 0, x: -24 }, transition: { duration: 0.3, ease: [0.22, 1, 0.36, 1] as const } };
const MOBILE = /^\+?[0-9][0-9 -]{6,18}[0-9]$/;

interface DetailsValues {
  name: string;
  mobileNumber: string;
  email?: string;
  address?: string;
  city?: string;
  state?: string;
  postalCode?: string;
  agree: boolean;
  agreeTerms?: boolean;
}

const mustBeChecked = (message: string) => ({ validator: (_: unknown, v: boolean) => (v ? Promise.resolve() : Promise.reject(new Error(message))) });

// ---------------------------------------------------------------- step: details

function DetailsStep({ planId, onBack, onJoined }: { planId: string; onBack: () => void; onJoined: (v: MemberView) => void }) {
  const { t, locale } = useI18n();
  const d = t.join.details;
  const plan = usePublicPlan(planId);
  const join = useQuickJoin();
  const [form] = Form.useForm<DetailsValues>();
  const [error, setError] = useState<ApiError | null>(null);
  // One key per attempt at this form: a retry after a network error never signs up twice.
  const key = useRef(crypto.randomUUID());

  if (plan.isLoading) return <Skeleton active paragraph={{ rows: 10 }} />;
  if (!plan.data) return <Alert type="warning" showIcon title={t.join.unavailable} action={<Button onClick={onBack}>{t.join.chooseAnother}</Button>} />;
  const p = plan.data;
  const c = p.config;
  const hasTerms = termsFor(c.termsAndConditions, locale).lines.length > 0;

  const submit = async (v: DetailsValues) => {
    setError(null);
    const s = (x?: string) => (x && x.trim() ? x.trim() : undefined);
    try {
      const res = await join.mutateAsync({
        name: v.name.trim(), mobileNumber: v.mobileNumber.trim(), email: s(v.email), address: s(v.address), city: s(v.city), state: s(v.state), postalCode: s(v.postalCode),
        planId, acceptTerms: true, idempotencyKey: key.current,
      });
      rememberedMemberId.set(res.member.memberId);
      onJoined(res);
    } catch (e) {
      setError(e as ApiError);
    }
  };

  return (
    <Form form={form} layout="vertical" requiredMark={false} size="large" onFinish={submit} disabled={join.isPending} scrollToFirstError>
      <Row gutter={[20, 20]}>
        {hasTerms && (
          <Col span={24}>
            <TermsCard
              terms={c.termsAndConditions}
              footer={
                <Form.Item name="agreeTerms" valuePropName="checked" style={{ marginBottom: 0 }} rules={[mustBeChecked(t.tc.mustAgree)]}>
                  <Checkbox style={{ fontWeight: 600 }}>{t.tc.agree}</Checkbox>
                </Form.Item>
              }
            />
          </Col>
        )}
        <Col xs={24} lg={14}>
          <GlassCard padding={28}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginBottom: 6 }}>
              <h3 style={{ margin: 0, fontSize: 19 }}>{d.title}</h3>
              <Button type="link" icon={<ArrowLeftOutlined />} onClick={onBack} style={{ paddingRight: 0 }}>{d.changePlan}</Button>
            </div>
            <p className="dim" style={{ marginTop: 0 }}>{d.lead}</p>
            {error && (
              <Alert
                type={error.code === 'mobile_registered' ? 'info' : 'error'}
                showIcon
                style={{ marginBottom: 16 }}
                title={errorMessage(error)}
                action={error.code === 'mobile_registered' ? <Link href="/my-chit"><Button size="small">{d.checkMyChit}</Button></Link> : undefined}
              />
            )}
            <Form.Item name="name" label={d.name} rules={[{ required: true, whitespace: true, message: d.nameRequired }, { max: 200 }]}>
              <Input prefix={<UserOutlined className="dim" />} autoComplete="name" autoFocus />
            </Form.Item>
            <Row gutter={12}>
              <Col xs={24} md={12}>
                <Form.Item name="mobileNumber" label={d.mobile} rules={[{ required: true, message: d.mobileRequired }, { pattern: MOBILE, message: d.mobileInvalid }]} extra={d.mobileHelp}>
                  <Input prefix={<PhoneOutlined className="dim" />} inputMode="tel" autoComplete="tel" placeholder={d.mobilePlaceholder} />
                </Form.Item>
              </Col>
              <Col xs={24} md={12}>
                <Form.Item name="email" label={<span>{d.email} <span className="dim">({t.common.optional})</span></span>} rules={[{ type: 'email', message: d.emailInvalid }]}>
                  <Input prefix={<MailOutlined className="dim" />} inputMode="email" autoComplete="email" />
                </Form.Item>
              </Col>
            </Row>
            <Form.Item name="address" label={<span>{d.address} <span className="dim">({t.common.optional})</span></span>} rules={[{ max: 500 }]}>
              <Input prefix={<EnvironmentOutlined className="dim" />} autoComplete="street-address" />
            </Form.Item>
            <Row gutter={12}>
              <Col xs={12} md={9}><Form.Item name="city" label={d.city} rules={[{ max: 100 }]}><Input autoComplete="address-level2" /></Form.Item></Col>
              <Col xs={12} md={9}><Form.Item name="state" label={d.state} rules={[{ max: 100 }]}><Input autoComplete="address-level1" /></Form.Item></Col>
              <Col xs={24} md={6}><Form.Item name="postalCode" label={d.pin} rules={[{ max: 20 }]}><Input inputMode="numeric" autoComplete="postal-code" /></Form.Item></Col>
            </Row>
            <div style={{ padding: 14, borderRadius: 14, background: 'rgb(var(--violet-rgb) / 0.08)', border: '1px solid rgb(var(--violet-rgb) / 0.25)', marginBottom: 18 }}>
              <Form.Item name="agree" valuePropName="checked" style={{ marginBottom: 0 }} rules={[mustBeChecked(t.common.errors.terms_not_accepted!)]}>
                <Checkbox>{d.agreeToPay(formatMoney(c.defaultInstallmentAmount), c.installmentCount, formatMoney(c.totalValue))}</Checkbox>
              </Form.Item>
            </div>
            <Button type="primary" htmlType="submit" block loading={join.isPending} disabled={!p.enrollmentOpen} icon={<CheckOutlined />} style={{ height: 52 }}>
              {d.joinPlan(p.planName)}
            </Button>
            {!p.enrollmentOpen && <Alert type="warning" showIcon style={{ marginTop: 12 }} title={d.enrollmentClosed} />}
          </GlassCard>
        </Col>
        <Col xs={24} lg={10}>
          <GlassCard padding={24} title={p.planName}>
            {p.maturityValue && (
              <div style={{ padding: 14, borderRadius: 14, marginBottom: 14, background: 'linear-gradient(135deg, rgba(52,211,153,0.14), rgba(34,211,238,0.06))', border: '1px solid rgba(52,211,153,0.28)' }}>
                <div className="dim" style={{ fontSize: 12.5 }}>{d.receiveAtMaturity}</div>
                <div style={{ fontSize: 28, fontWeight: 800 }}>{formatMoney(p.maturityValue)}</div>
                {p.bonusAmount && Number(p.bonusAmount) > 0 && <div className="dim" style={{ fontSize: 13 }}>{d.payPlusBonus(formatMoney(c.totalValue), formatMoney(p.bonusAmount))}</div>}
              </div>
            )}
            <PlanTerms config={c} maturityDate={p.maturityDate} goodsValue={p.goodsValue} />
            <Collapse ghost style={{ margin: '8px -16px 0' }} items={[{ key: 's', label: <strong>{d.scheduleCount(p.schedule.length)}</strong>, children: <ScheduleList rows={p.schedule} maxHeight={320} compact /> }]} />
          </GlassCard>
        </Col>
      </Row>
    </Form>
  );
}

// ---------------------------------------------------------------- done

function Done({ view, b, onAnother }: { view: MemberView; b: PublicBranding; onAnother: () => void }) {
  const { t } = useI18n();
  const d = t.join.done;
  const pending = view.plan?.status === 'PENDING_APPROVAL';
  return (
    <div style={{ display: 'grid', gap: 18 }}>
      <GlassCard padding={36} style={{ textAlign: 'center' }}>
        <motion.div initial={{ scale: 0, rotate: -30 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: 'spring', stiffness: 240, damping: 14 }} style={{ fontSize: 60, color: 'var(--c-green)' }}>
          <SafetyCertificateFilled />
        </motion.div>
        <h2 style={{ fontSize: 26, fontWeight: 800, margin: '8px 0 4px' }}>{pending ? d.signedUp : d.youAreIn}</h2>
        <p className="dim" style={{ fontSize: 15, margin: '0 0 18px' }}>
          {pending ? d.willConfirm(b.displayName) : d.nowMember(view.plan?.planName ?? '')} {d.yourId}
        </p>
        <MemberIdBadge id={view.member.memberId} />
        <p style={{ margin: '16px auto 0', maxWidth: 460, fontSize: 13.5 }} className="dim">
          <strong style={{ color: 'var(--text-strong)' }}>{d.saveIt}</strong> {d.saveHint}
        </p>
        <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap', marginTop: 20 }}>
          <Link href={`/my-chit?id=${encodeURIComponent(view.member.memberId)}`}><Button type="primary" size="large" icon={<SearchOutlined />}>{d.openMyChit}</Button></Link>
          <Button size="large" onClick={onAnother}>{d.signUpAnother}</Button>
        </div>
      </GlassCard>
      <PaymentInfo b={b} />
      <MemberChitView view={view} businessName={b.displayName} />
      <SupportContacts b={b} style={{ marginTop: 6 }} />
    </div>
  );
}

// ---------------------------------------------------------------- step: plan (phones)

/**
 * Compact plan list for small screens. When every plan carries the same terms they
 * are shown once, collapsed, above the list; otherwise each plan gets its own toggle.
 */
function MobilePlanList({ plans, planId, onSelect }: { plans: PublicPlanCard[]; planId: string | null; onSelect: (id: string) => void }) {
  const { t } = useI18n();
  const key = (p: PublicPlanCard) => JSON.stringify(p.termsAndConditions ?? null);
  const shared = plans.length > 1 && plans.every((p) => key(p) === key(plans[0]!));
  return (
    <div style={{ display: 'grid', gap: 16 }}>
      {shared && <TermsToggle terms={plans[0]!.termsAndConditions} shared />}
      <Stagger>
        <Row gutter={[16, 16]}>
          {plans.map((p, i) => (
            <Col key={p.id} xs={24} sm={12}>
              <div style={{ display: 'grid', gap: 10 }}>
                <PublicPlanCardView plan={p} index={i} selected={p.id === planId} onSelect={() => onSelect(p.id)} actionLabel={t.plan.chooseThisPlan} />
                {!shared && <TermsToggle terms={p.termsAndConditions} />}
              </div>
            </Col>
          ))}
        </Row>
      </Stagger>
    </div>
  );
}

// ---------------------------------------------------------------- wizard

function JoinWizard({ b }: { b: PublicBranding }) {
  const { t, locale } = useI18n();
  const screens = Grid.useBreakpoint();
  const params = useSearchParams();
  const router = useRouter();
  const plans = usePublicPlans(true);
  const [planId, setPlanId] = useState<string | null>(params.get('plan'));
  const [step, setStep] = useState<Step>(params.get('plan') ? 'details' : 'plan');
  const [result, setResult] = useState<MemberView | null>(null);

  const setPlanParam = (id: string | null) => {
    const q = new URLSearchParams(params.toString());
    if (id) q.set('plan', id);
    else q.delete('plan');
    router.replace(`/join${q.toString() ? `?${q}` : ''}`, { scroll: false });
  };
  const selectPlan = (id: string) => {
    setPlanId(id);
    setPlanParam(id);
    setStep('details');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const restart = () => {
    setResult(null);
    setPlanId(null);
    setPlanParam(null);
    setStep('plan');
  };

  const current = step === 'plan' ? 0 : step === 'details' ? 1 : 2;

  return (
    <div style={{ maxWidth: 1080, margin: '0 auto', padding: '0 16px 80px' }}>
      <PublicHeader b={b} right={<Link href="/my-chit"><Button icon={<SearchOutlined />}>{t.join.myChit}</Button></Link>} />

      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} style={{ textAlign: 'center', margin: '8px 0 28px' }}>
        <h1 style={{ fontSize: 'clamp(28px, 4vw, 42px)', fontWeight: 800, letterSpacing: '-0.025em', margin: 0 }}>
          {t.join.titleBefore}<span className="text-gradient">{b.displayName}</span>{t.join.titleAfter}
        </h1>
        <p className="dim" style={{ margin: '8px 0 0' }}>{t.join.lead}</p>
      </motion.div>

      {!b.registration.open ? (
        <GlassCard padding={32}>
          <Empty description={t.join.closed(b.displayName)}>
            <Link href="/my-chit"><Button icon={<SearchOutlined />}>{t.join.alreadyMember}</Button></Link>
          </Empty>
        </GlassCard>
      ) : (
        <>
          {step !== 'done' && (
            <GlassCard initial="hidden" animate="show" padding="18px 24px" style={{ marginBottom: 20 }}>
              <Steps current={current} size="small" responsive items={[{ title: t.join.steps.plan }, { title: t.join.steps.details }, { title: t.join.steps.id }]} />
            </GlassCard>
          )}
          <AnimatePresence mode="wait">
            {step === 'plan' && (
              <motion.div key="plan" {...panel}>
                {plans.isLoading ? (
                  <Skeleton active />
                ) : !plans.data?.length ? (
                  <GlassCard padding={48}><Empty description={t.join.noPlans} /></GlassCard>
                ) : screens.lg === false ? (
                  // Phones & tablets: plans first, terms collapsed so every plan is easy to scan.
                  // Customers still read and accept the full terms on the next step before joining.
                  <MobilePlanList plans={plans.data} planId={planId} onSelect={selectPlan} />
                ) : (
                  <div style={{ display: 'grid', gap: 22 }}>
                    {plans.data.map((p, i) => (
                      // Each plan with its own terms beside it, so customers read them before choosing.
                      <Stagger key={p.id}>
                        <Row gutter={[20, 20]} align="stretch">
                          <Col xs={24} lg={9}>
                            <PublicPlanCardView plan={p} index={i} selected={p.id === planId} onSelect={() => selectPlan(p.id)} actionLabel={t.plan.chooseThisPlan} />
                          </Col>
                          {termsFor(p.termsAndConditions, locale).lines.length > 0 && (
                            <Col xs={24} lg={15}>
                              <TermsCard terms={p.termsAndConditions} />
                            </Col>
                          )}
                        </Row>
                      </Stagger>
                    ))}
                  </div>
                )}
              </motion.div>
            )}
            {step === 'details' && planId && (
              <motion.div key="details" {...panel}>
                <DetailsStep planId={planId} onBack={() => setStep('plan')} onJoined={(v) => { setResult(v); setStep('done'); window.scrollTo({ top: 0 }); }} />
              </motion.div>
            )}
            {step === 'done' && result && (
              <motion.div key="done" initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }}>
                <Done view={result} b={b} onAnother={restart} />
              </motion.div>
            )}
          </AnimatePresence>
          {step === 'plan' && <PaymentInfo b={b} style={{ marginTop: 26 }} />}
          {step === 'plan' && (
            <div style={{ textAlign: 'center', marginTop: 26 }}>
              <Link href="/my-chit" className="dim"><SearchOutlined /> {t.join.alreadyMember} <ArrowRightOutlined /></Link>
            </div>
          )}
        </>
      )}
      {step !== 'done' && <SupportContacts b={b} style={{ marginTop: 30 }} />}
    </div>
  );
}

function JoinGate() {
  const { t } = useI18n();
  return (
    <PublicBusinessGate title={t.site.gate.joinTitle} subtitle={t.site.gate.joinSubtitle}>
      {(b) => <JoinWizard b={b} />}
    </PublicBusinessGate>
  );
}

export default function JoinPage() {
  return <JoinGate />;
}
