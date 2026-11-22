'use client';

import { ink } from '@/components/common/StatusPill';
import {
  CalendarOutlined, CheckOutlined, CloudUploadOutlined, DownOutlined, EditOutlined, FileProtectOutlined, GiftOutlined, RocketOutlined, SaveOutlined,
  SettingOutlined, ThunderboltOutlined, TrophyOutlined, WalletOutlined,
} from '@ant-design/icons';
import { Alert, App, Button, Col, Collapse, DatePicker, Divider, Dropdown, Form, Input, InputNumber, Row, Segmented, Select, Skeleton, Space, Switch, Tabs, Tag } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { AnimatePresence, motion } from 'framer-motion';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { AnimatedNumber } from '@/components/common/AnimatedNumber';
import { GlassCard } from '@/components/common/Glass';
import { useI18n } from '@/i18n';
import { api, ApiError, errorMessage } from '@/services/api/client';
import type { LateFeeFrequency, LateFeeType, PlanConfig, PlanEvaluation } from '@/types/api';
import { formatMoney, fromPaise, toPaise } from '@/utils/money';
import { bonusText, IssuesList, ScheduleList } from './PlanPresentation';
import { goodsWordFor, standardTerms } from './terms-template';
import { MasterTermsModal } from './MasterTermsModal';
import { TermsCard } from './TermsCard';
import { termLines as lines, TermsLines } from './TermsLines';
import { useCreatePlan, useMasterTerms, usePreviewSchedule, useSaveDraft, useSaveMasterTerms, useUpdatePlanBasics } from './plans-api';
import { useAuth } from '@/services/auth/AuthProvider';
import { alpha } from '@/utils/color';

export interface PlanBasics {
  planName: string;
  category?: string | null;
  description?: string | null;
}

type ChitBonusType = 'EMI_COUNT' | 'PERCENTAGE';

/** The chit builder's own fields. Everything else in PlanConfig is derived from these. */
interface FormValues {
  planName: string;
  description?: string | null;
  category?: string | null;
  emiAmount: string;
  /** 'YYYY-MM' */
  fromMonth: string | null;
  toMonth: string | null;
  bonusType: ChitBonusType;
  bonusValue: number | null;
  maturityBenefitDescription: string;
  /** Terms & conditions, one line per point. */
  termsTa: string[];
  termsEn: string[];
  // more options
  dueDay: number;
  enrollmentDeadline?: string | null;
  gracePeriodDays: number;
  lateFeeType: LateFeeType;
  lateFeeValue?: string | null;
  lateFeeFrequency?: LateFeeFrequency | null;
  lateFeeMaxAmount?: string | null;
  allowPartialPayment: boolean;
  allowAdvancePayment: boolean;
}

const MONEY = /^\d{1,10}(\.\d{1,2})?$/;
const BONUS_MAX: Record<ChitBonusType, number> = { EMI_COUNT: 120, PERCENTAGE: 100 };

/** DatePicker <-> 'YYYY-MM-DD' string fields. */
const dateField = {
  getValueProps: (v?: string | null) => ({ value: v ? dayjs(v) : null }),
  normalize: (d?: Dayjs | null) => (d ? d.format('YYYY-MM-DD') : null),
};
/** Month picker <-> 'YYYY-MM'. */
const monthField = {
  getValueProps: (v?: string | null) => ({ value: v ? dayjs(`${v}-01`) : null }),
  normalize: (d?: Dayjs | null) => (d ? d.format('YYYY-MM') : null),
};

/** Inclusive number of months from `from` to `to` ('YYYY-MM'); 0 when the range is incomplete or reversed. */
export function monthsBetween(from?: string | null, to?: string | null): number {
  if (!from || !to) return 0;
  const [fy, fm] = from.split('-').map(Number);
  const [ty, tm] = to.split('-').map(Number);
  const n = (ty! - fy!) * 12 + (tm! - fm!) + 1;
  return n > 0 ? n : 0;
}

/** Positive integer division rounded half-up (BigInt, so large paise amounts stay exact). */
const divRound = (a: bigint, b: bigint) => (a * 2n + b) / (2n * b);

/**
 * Same arithmetic as the server engine: paid = EMI x months; bonus = EMI x bonus EMIs,
 * or paid x bonus% - each rounded half-up to the paisa. Returns paise, or null if incomplete.
 */
export function chitTotals(emiAmount: string | null | undefined, months: number, bonusType: ChitBonusType, bonusValue: number | null | undefined) {
  const emi = toPaise(emiAmount);
  if (emi == null || months < 1) return null;
  const paid = BigInt(emi) * BigInt(months);
  const hundredths = bonusValue != null && Number.isFinite(bonusValue) && bonusValue >= 0 ? BigInt(Math.round(bonusValue * 100)) : null;
  const bonus = hundredths == null ? null : bonusType === 'EMI_COUNT' ? divRound(BigInt(emi) * hundredths, 100n) : divRound(paid * hundredths, 10000n);
  return { paid: Number(paid), bonus: bonus == null ? null : Number(bonus), total: bonus == null ? null : Number(paid + bonus) };
}

const bonusString = (n: number | null | undefined) => (n == null || !Number.isFinite(n) ? null : String(Math.round(n * 100) / 100));

export function defaultPlanConfig(): PlanConfig {
  const from = dayjs().add(1, 'month').date(5);
  return {
    totalValue: '12000.00',
    durationValue: 12,
    durationUnit: 'MONTHS',
    installmentFrequency: 'MONTHLY',
    installmentCount: 12,
    defaultInstallmentAmount: '1000',
    scheduleType: 'FIXED_DATES',
    startDate: from.format('YYYY-MM-DD'),
    installments: [],
    enrollmentStartDate: null,
    enrollmentDeadline: null,
    gracePeriodDays: 5,
    lateFeeType: 'NONE',
    lateFeeValue: null,
    lateFeeFrequency: 'ONE_TIME',
    lateFeeMaxAmount: null,
    allowPartialPayment: true,
    allowAdvancePayment: false,
    maturityBenefitType: 'FIXED_GOODS_VALUE',
    maturityBenefitDescription: '',
    maturityBenefitValue: null,
    items: [],
    bonusType: 'EMI_COUNT',
    bonusValue: '1',
    termsAndConditions: { en: [], ta: [] },
  };
}

/** True when a stored config is a plain monthly chit this builder can show without losing anything. */
function isSimpleChit(c: PlanConfig) {
  const emi = toPaise(c.defaultInstallmentAmount);
  return (
    c.installmentFrequency === 'MONTHLY' &&
    c.scheduleType === 'FIXED_DATES' &&
    c.durationUnit === 'MONTHS' &&
    c.durationValue === c.installmentCount &&
    !(c.installments ?? []).length &&
    !c.items.length &&
    c.bonusType != null && c.bonusType !== 'NONE' &&
    emi != null && toPaise(c.totalValue) === emi * c.installmentCount
  );
}

function toFormValues(basics: PlanBasics, c: PlanConfig): FormValues {
  const start = c.startDate ? dayjs(c.startDate) : dayjs().add(1, 'month').date(5);
  const months = Math.max(1, c.installmentFrequency === 'MONTHLY' ? c.installmentCount : 12);
  return {
    planName: basics.planName,
    description: basics.description ?? '',
    category: basics.category ?? '',
    emiAmount: c.defaultInstallmentAmount,
    fromMonth: start.format('YYYY-MM'),
    toMonth: start.add(months - 1, 'month').format('YYYY-MM'),
    bonusType: c.bonusType === 'PERCENTAGE' ? 'PERCENTAGE' : 'EMI_COUNT',
    bonusValue: c.bonusValue != null && c.bonusValue !== '' ? Number(c.bonusValue) : c.bonusType ? null : 1,
    maturityBenefitDescription: c.maturityBenefitDescription,
    termsTa: c.termsAndConditions?.ta ?? [],
    termsEn: c.termsAndConditions?.en ?? [],
    dueDay: Math.min(28, start.date()),
    enrollmentDeadline: c.enrollmentDeadline ?? null,
    gracePeriodDays: c.gracePeriodDays,
    lateFeeType: c.lateFeeType,
    lateFeeValue: c.lateFeeValue ?? null,
    lateFeeFrequency: c.lateFeeFrequency ?? 'ONE_TIME',
    lateFeeMaxAmount: c.lateFeeMaxAmount ?? null,
    allowPartialPayment: c.allowPartialPayment,
    allowAdvancePayment: c.allowAdvancePayment,
  };
}

/** Form values -> API config: a monthly, fixed-date schedule with the bonus as the final value. */
function toConfig(v: FormValues): PlanConfig {
  const s = (x: unknown) => (typeof x === 'string' && x.trim() !== '' ? x.trim() : null);
  const months = monthsBetween(v.fromMonth, v.toMonth);
  const count = Math.max(1, months);
  const emi = s(v.emiAmount) ?? '0';
  const emiPaise = toPaise(emi);
  const dueDay = Math.min(28, Math.max(1, Number(v.dueDay) || 1));
  return {
    totalValue: emiPaise != null ? fromPaise(emiPaise * count) : '0',
    durationValue: count,
    durationUnit: 'MONTHS',
    installmentFrequency: 'MONTHLY',
    installmentCount: count,
    defaultInstallmentAmount: emi,
    scheduleType: 'FIXED_DATES',
    startDate: v.fromMonth ? `${v.fromMonth}-${String(dueDay).padStart(2, '0')}` : null,
    installments: [],
    enrollmentStartDate: null,
    enrollmentDeadline: v.enrollmentDeadline ?? null,
    gracePeriodDays: Number(v.gracePeriodDays) || 0,
    lateFeeType: v.lateFeeType,
    lateFeeValue: v.lateFeeType === 'NONE' ? null : s(v.lateFeeValue),
    lateFeeFrequency: v.lateFeeType === 'NONE' ? null : (v.lateFeeFrequency ?? 'ONE_TIME'),
    lateFeeMaxAmount: v.lateFeeType === 'NONE' ? null : s(v.lateFeeMaxAmount),
    allowPartialPayment: !!v.allowPartialPayment,
    allowAdvancePayment: !!v.allowAdvancePayment,
    maturityBenefitType: 'FIXED_GOODS_VALUE',
    maturityBenefitDescription: (v.maturityBenefitDescription ?? '').trim(),
    maturityBenefitValue: null,
    items: [],
    bonusType: v.bonusType,
    bonusValue: bonusString(v.bonusValue),
    termsAndConditions: { en: lines(v.termsEn), ta: lines(v.termsTa) },
  };
}

function SectionTitle({ icon, children, hint }: { icon?: React.ReactNode; children: React.ReactNode; hint?: React.ReactNode }) {
  return (
    <div style={{ margin: '4px 0 14px' }}>
      <div style={{ fontWeight: 700, fontSize: 15, display: 'flex', alignItems: 'center', gap: 8 }}>
        {icon && <span style={{ color: 'var(--c-violet)' }}>{icon}</span>}
        {children}
      </div>
      {hint && <div className="dim" style={{ fontSize: 13, marginTop: 2 }}>{hint}</div>}
    </div>
  );
}

const inr = (paise: number) => formatMoney(fromPaise(paise));

/** "₹1,000 × 12 months  +  2 EMIs bonus  =  ₹14,000" */
function ValueEquation({ emi, months, bonusLabel, totals }: { emi: string; months: number; bonusLabel: string; totals: ReturnType<typeof chitTotals> }) {
  const { t } = useI18n();
  const chip = (label: React.ReactNode, value: React.ReactNode, accent?: string) => (
    <div style={{ padding: '10px 14px', borderRadius: 14, background: accent ? `${alpha(accent, 0.08)}` : 'var(--surface-2)', border: `1px solid ${accent ? `${alpha(accent, 0.25)}` : 'var(--line)'}`, minWidth: 0 }}>
      <div className="dim" style={{ fontSize: 11.5 }}>{label}</div>
      <div style={{ fontWeight: 800, fontSize: 17, color: accent ? ink(accent) : undefined }}>{value}</div>
    </div>
  );
  const op = (s: string) => <span className="dim" style={{ fontSize: 18, fontWeight: 700, alignSelf: 'center' }}>{s}</span>;
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'stretch' }} aria-live="polite">
      {chip(t.builder.monthsCalc(formatMoney(emi), months || 0), totals ? inr(totals.paid) : '—')}
      {op('+')}
      {chip(t.builder.bonusChip(bonusLabel), totals?.bonus != null ? inr(totals.bonus) : '—', '#fbbf24')}
      {op('=')}
      {chip(t.builder.totalChitValue, totals?.total != null ? <AnimatedNumber value={totals.total / 100} format={(n) => formatMoney(n)} /> : '—', '#34d399')}
    </div>
  );
}

function MoreOptions() {
  const { t } = useI18n();
  const b = t.builder;
  const form = Form.useFormInstance<FormValues>();
  const lateFeeType = Form.useWatch('lateFeeType', form);
  const moneyRule = { pattern: MONEY, message: b.moneyRule };
  return (
    <>
      <Row gutter={14}>
        <Col xs={12} md={8}>
          <Form.Item name="dueDay" label={b.dueDay} extra={b.dueDayHint}>
            <InputNumber min={1} max={28} precision={0} style={{ width: '100%' }} />
          </Form.Item>
        </Col>
        <Col xs={12} md={8}>
          <Form.Item name="gracePeriodDays" label={b.grace} extra={b.graceHint}>
            <InputNumber min={0} max={365} precision={0} addonAfter={b.days} style={{ width: '100%' }} />
          </Form.Item>
        </Col>
        <Col xs={24} md={8}>
          <Form.Item name="enrollmentDeadline" label={b.lastDayToJoin} extra={b.lastDayHint} {...dateField}>
            <DatePicker style={{ width: '100%' }} format="DD MMM YYYY" />
          </Form.Item>
        </Col>
        <Col xs={12} md={8}><Form.Item name="allowPartialPayment" label={b.partial} valuePropName="checked"><Switch /></Form.Item></Col>
        <Col xs={12} md={8}><Form.Item name="allowAdvancePayment" label={b.advance} valuePropName="checked"><Switch /></Form.Item></Col>
        <Col xs={24} md={8}><Form.Item name="category" label={b.category} rules={[{ max: 100 }]}><Input placeholder={b.categoryPlaceholder} /></Form.Item></Col>
      </Row>
      <Form.Item name="lateFeeType" label={b.lateFee}>
        <Segmented options={[{ value: 'NONE', label: b.noLateFee }, { value: 'FIXED_AMOUNT', label: b.fixedAmount }, { value: 'PERCENTAGE', label: b.percentage }]} />
      </Form.Item>
      <AnimatePresence initial={false}>
        {lateFeeType && lateFeeType !== 'NONE' && (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} style={{ overflow: 'hidden' }}>
            <Row gutter={14}>
              <Col xs={24} md={8}>
                <Form.Item name="lateFeeValue" label={lateFeeType === 'PERCENTAGE' ? b.percentOfEmi : b.amount} rules={[{ required: true }, moneyRule]}>
                  <Input prefix={lateFeeType === 'PERCENTAGE' ? undefined : '₹'} suffix={lateFeeType === 'PERCENTAGE' ? '%' : undefined} inputMode="decimal" />
                </Form.Item>
              </Col>
              <Col xs={24} md={8}>
                <Form.Item name="lateFeeFrequency" label={b.charged}>
                  <Select options={(['ONE_TIME', 'PER_DAY', 'PER_WEEK', 'PER_MONTH'] as const).map((k) => ({ value: k, label: b.lateFreq[k] }))} />
                </Form.Item>
              </Col>
              <Col xs={24} md={8}>
                <Form.Item name="lateFeeMaxAmount" label={b.maxOptional} rules={[moneyRule]}>
                  <Input prefix="₹" inputMode="decimal" />
                </Form.Item>
              </Col>
            </Row>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

function PreviewPanel({ evaluation, totals, months, loading, shapeError, terms }: { evaluation: PlanEvaluation | null; totals: ReturnType<typeof chitTotals>; months: number; loading: boolean; shapeError: string | null; terms: PlanConfig['termsAndConditions'] }) {
  const { t } = useI18n();
  const b = t.builder;
  const errors = evaluation?.issues.filter((i) => i.level === 'error').length ?? 0;
  return (
    <div style={{ position: 'sticky', top: 100, display: 'grid', gap: 16 }}>
      <GlassCard
        padding={22}
        title={<span>{b.livePreview} {loading && <span className="pulse-dot" style={{ color: 'var(--c-violet)', marginLeft: 8 }} />}</span>}
        extra={evaluation && (errors ? <Tag color="red">{b.toFix(errors)}</Tag> : <Tag color="green" icon={<CheckOutlined />}>{b.ready}</Tag>)}
      >
        <div style={{ padding: 16, borderRadius: 16, background: 'linear-gradient(135deg, rgba(52,211,153,0.14), rgba(34,211,238,0.06))', border: '1px solid rgba(52,211,153,0.28)' }}>
          <div className="dim" style={{ fontSize: 12.5 }}><TrophyOutlined /> {b.receives}</div>
          <div style={{ fontSize: 32, fontWeight: 800, letterSpacing: '-0.02em' }}>
            {totals?.total != null ? <AnimatedNumber value={totals.total / 100} format={(n) => formatMoney(n)} /> : '—'}
          </div>
          <div className="dim" style={{ fontSize: 13 }}>
            {b.pays(totals ? inr(totals.paid) : '—', months || 0)}{totals?.bonus != null && b.bonusPart(inr(totals.bonus))}
          </div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, margin: '14px 0 16px' }}>
          <div style={{ padding: 12, borderRadius: 12, background: 'var(--surface-2)', border: '1px solid var(--line)' }}>
            <div className="dim" style={{ fontSize: 12 }}>{b.firstEmi}</div>
            <div style={{ fontWeight: 800, fontSize: 16 }}>{evaluation?.firstDueDate ? dayjs(evaluation.firstDueDate).format('DD MMM YYYY') : '—'}</div>
          </div>
          <div style={{ padding: 12, borderRadius: 12, background: 'var(--surface-2)', border: '1px solid var(--line)' }}>
            <div className="dim" style={{ fontSize: 12 }}>{b.lastEmi}</div>
            <div style={{ fontWeight: 800, fontSize: 16 }}>{evaluation?.lastDueDate ? dayjs(evaluation.lastDueDate).format('DD MMM YYYY') : '—'}</div>
          </div>
        </div>
        {shapeError ? (
          <Alert type="info" showIcon title={b.completeFields} description={shapeError} />
        ) : !evaluation ? (
          <Skeleton active />
        ) : (
          <>
            <ScheduleList rows={evaluation.schedule} maxHeight={260} compact />
            {errors > 0 && <div style={{ marginTop: 16 }}><IssuesList issues={evaluation.issues.filter((i) => i.level === 'error')} /></div>}
          </>
        )}
      </GlassCard>
      <TermsCard terms={terms} compact />
    </div>
  );
}

/**
 * Create a chit plan, or edit a plan's draft version. Published versions are never
 * edited: the edit page always works on a draft and publishing replaces the
 * version used for new subscriptions only.
 */
export function PlanBuilder({
  mode,
  planId,
  draftVersionId,
  initialBasics,
  initialConfig,
}: {
  mode: 'create' | 'edit';
  planId?: string;
  draftVersionId?: string;
  initialBasics: PlanBasics;
  initialConfig: PlanConfig;
}) {
  const { t } = useI18n();
  const b = t.builder;
  const [form] = Form.useForm<FormValues>();
  const router = useRouter();
  const { message, modal } = App.useApp();
  const [evaluation, setEvaluation] = useState<PlanEvaluation | null>(null);
  const [shapeError, setShapeError] = useState<string | null>(null);
  const preview = usePreviewSchedule();
  const create = useCreatePlan();
  const saveDraft = useSaveDraft(planId ?? '');
  const updateBasics = useUpdatePlanBasics(planId ?? '');
  const queryClient = useQueryClient();
  const [publishing, setPublishing] = useState(false);
  const values = Form.useWatch([], { form, preserve: true }) as FormValues | undefined;
  const initialValues = useMemo(() => toFormValues(initialBasics, initialConfig), [initialBasics, initialConfig]);
  const converted = mode === 'edit' && !isSimpleChit(initialConfig);
  const seq = useRef(0);
  const moneyRule = { pattern: MONEY, message: b.moneyRule };

  const v = useMemo(() => ({ ...initialValues, ...values }) as FormValues, [values, initialValues]);
  const config = useMemo(() => toConfig(v), [v]);
  const months = monthsBetween(v.fromMonth, v.toMonth);
  const totals = chitTotals(v.emiAmount, months, v.bonusType, v.bonusValue);
  const bonusLabel = bonusText({ bonusType: v.bonusType, bonusValue: bonusString(v.bonusValue) }, t) ?? '—';

  // Debounced schedule + validation from the server's own engine (terms do not affect it).
  const scheduleKey = JSON.stringify({ ...config, termsAndConditions: null });
  useEffect(() => {
    const id = ++seq.current;
    const timer = setTimeout(async () => {
      try {
        const ev = await preview.mutateAsync({ config });
        if (id === seq.current) {
          setEvaluation(ev);
          setShapeError(null);
        }
      } catch (e) {
        if (id === seq.current) setShapeError(errorMessage(e));
      }
    }, 350);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scheduleKey]);

  const fillStandardTerms = () => {
    const apply = () => {
      const generated = standardTerms({
        months: Math.max(1, months),
        dueDay: Math.min(28, Math.max(1, Number(v.dueDay) || 1)),
        emi: v.emiAmount,
        fromMonth: v.fromMonth ?? dayjs().format('YYYY-MM'),
        bonusType: v.bonusType,
        bonusValue: v.bonusValue,
        bonusPaise: totals?.bonus ?? null,
        goods: goodsWordFor(v.planName, v.category, v.description, v.maturityBenefitDescription),
      });
      form.setFieldsValue({ termsTa: generated.ta, termsEn: generated.en });
      message.success(b.filled);
    };
    if (lines(v.termsTa).length || lines(v.termsEn).length) {
      modal.confirm({ title: b.fillConfirmTitle, content: b.fillConfirmBody, okText: b.replace, onOk: apply });
    } else apply();
  };

  // ---- master terms: one set for the business, used by every plan
  const { can } = useAuth();
  const master = useMasterTerms();
  const saveMaster = useSaveMasterTerms();
  const [masterOpen, setMasterOpen] = useState(false);
  const masterLines = master.data ? master.data.ta.length + master.data.en.length : 0;

  // A new plan starts with the master terms (until the user has typed their own).
  const prefilled = useRef(false);
  useEffect(() => {
    if (mode !== 'create' || prefilled.current || !master.data || !masterLines) return;
    prefilled.current = true;
    const cur = form.getFieldsValue(['termsTa', 'termsEn']) as Pick<FormValues, 'termsTa' | 'termsEn'>;
    if (!lines(cur.termsTa).length && !lines(cur.termsEn).length) form.setFieldsValue({ termsTa: master.data.ta, termsEn: master.data.en });
  }, [mode, master.data, masterLines, form]);

  const applyMaster = () => {
    if (!master.data || !masterLines) {
      setMasterOpen(true);
      message.info(b.masterEmpty);
      return;
    }
    const apply = () => {
      form.setFieldsValue({ termsTa: master.data!.ta, termsEn: master.data!.en });
      message.success(b.masterUsed);
    };
    if (lines(v.termsTa).length || lines(v.termsEn).length) {
      modal.confirm({ title: b.masterConfirmTitle, content: b.masterConfirmBody, okText: b.replace, onOk: apply });
    } else apply();
  };

  const saveAsMaster = () => {
    const terms = { ta: lines(v.termsTa), en: lines(v.termsEn) };
    if (!terms.ta.length && !terms.en.length) return void message.warning(b.noTermsToSave);
    modal.confirm({
      title: b.saveMasterTitle,
      content: b.saveMasterBody,
      okText: b.saveAsMaster,
      onOk: async () => {
        try {
          await saveMaster.mutateAsync(terms);
          message.success(b.masterSaved);
        } catch (e) {
          message.error(errorMessage(e));
        }
      },
    });
  };

  const persist = async (): Promise<string> => {
    await form.validateFields(['planName', 'emiAmount', 'fromMonth', 'toMonth', 'bonusValue']);
    const all = { ...initialValues, ...form.getFieldsValue(true) } as FormValues;
    const basics = { planName: all.planName.trim(), category: all.category?.trim() || null, description: all.description?.trim() || null };
    if (mode === 'create') {
      const r = await create.mutateAsync({ ...basics, config: toConfig(all) });
      return r.id;
    }
    await updateBasics.mutateAsync(basics);
    await saveDraft.mutateAsync({ versionId: draftVersionId!, config: toConfig(all) });
    return planId!;
  };

  const fail = (e: unknown) => {
    if (e && typeof e === 'object' && 'errorFields' in e) message.warning(b.completeHighlighted);
    else message.error(errorMessage(e));
  };

  const onSave = async () => {
    try {
      const id = await persist();
      message.success(mode === 'create' ? b.draftSaved : b.draftSavedEdit);
      if (mode === 'create') router.replace(`/console/plans/${id}`);
    } catch (e) {
      fail(e);
    }
  };

  const onPublish = async () => {
    try {
      await form.validateFields();
    } catch (e) {
      return fail(e);
    }
    if (!evaluation?.valid) {
      message.warning(b.fixBeforePublish);
      return;
    }
    modal.confirm({
      title: b.publishTitle,
      content: b.publishBody(formatMoney(config.defaultInstallmentAmount), config.installmentCount, totals?.total != null ? inr(totals.total) : b.theTotal),
      okText: t.planDetail.publish,
      onOk: async () => {
        setPublishing(true);
        try {
          const id = await persist();
          const res = await api<{ versionNumber: number }>(`/goods-plans/${id}/publish`, { method: 'POST' });
          await queryClient.invalidateQueries({ queryKey: ['tenant'] });
          message.success(b.published(res.versionNumber));
          router.replace(`/console/plans/${id}`);
        } catch (e) {
          message.error(errorMessage(e as ApiError));
        } finally {
          setPublishing(false);
        }
      },
    });
  };

  const busy = create.isPending || saveDraft.isPending || updateBasics.isPending || publishing;
  const bonusMax = BONUS_MAX[v.bonusType];
  const termCounts = { ta: lines(v.termsTa).length, en: lines(v.termsEn).length };

  return (
    <>
    <Form form={form} layout="vertical" requiredMark={false} initialValues={initialValues} scrollToFirstError>
      <Row gutter={[22, 22]}>
        <Col xs={24} xl={15}>
          <GlassCard padding={0}>
            <div style={{ padding: '22px 24px 6px' }}>
              {converted && <Alert type="warning" showIcon style={{ marginBottom: 18 }} title={b.convertedTitle} description={b.convertedBody} />}

              <SectionTitle icon={<GiftOutlined />} hint={b.aboutHint}>{b.about}</SectionTitle>
              <Form.Item name="planName" label={b.planName} rules={[{ required: true, whitespace: true, message: b.planNameRequired }, { min: 2, max: 200 }]}>
                <Input placeholder={b.planNamePlaceholder} size="large" />
              </Form.Item>
              <Form.Item name="description" label={b.description} rules={[{ max: 2000 }]}>
                <Input.TextArea rows={3} placeholder={b.descriptionPlaceholder} />
              </Form.Item>

              <Divider style={{ margin: '6px 0 18px' }} />
              <SectionTitle icon={<WalletOutlined />} hint={b.emiHint}>{b.emiSection}</SectionTitle>
              <Row gutter={14}>
                <Col xs={24} md={8}>
                  <Form.Item name="emiAmount" label={b.emi} rules={[{ required: true, message: b.emiRequired }, moneyRule]}>
                    <Input prefix="₹" inputMode="decimal" size="large" placeholder="1000" />
                  </Form.Item>
                </Col>
                <Col xs={12} md={8}>
                  <Form.Item name="fromMonth" label={b.fromMonth} rules={[{ required: true, message: b.pickMonth }]} {...monthField}>
                    <DatePicker picker="month" format="MMM YYYY" size="large" style={{ width: '100%' }} />
                  </Form.Item>
                </Col>
                <Col xs={12} md={8}>
                  <Form.Item
                    name="toMonth"
                    label={b.toMonth}
                    dependencies={['fromMonth']}
                    rules={[
                      { required: true, message: b.pickMonth },
                      ({ getFieldValue }) => ({
                        validator: (_, to: string | null) =>
                          !to || !getFieldValue('fromMonth') || monthsBetween(getFieldValue('fromMonth'), to) > 0 ? Promise.resolve() : Promise.reject(new Error(b.toAfterFrom)),
                      }),
                    ]}
                    {...monthField}
                  >
                    <DatePicker picker="month" format="MMM YYYY" size="large" style={{ width: '100%' }} />
                  </Form.Item>
                </Col>
              </Row>
              <div className="dim" style={{ fontSize: 13, marginTop: -8, marginBottom: 14 }}>
                <CalendarOutlined /> {months > 0 ? b.tenure(months, v.dueDay) : b.chooseMonths}
              </div>

              <Divider style={{ margin: '6px 0 18px' }} />
              <SectionTitle icon={<TrophyOutlined />} hint={b.valueHint}>{b.valueSection}</SectionTitle>
              <Row gutter={14} align="bottom">
                <Col xs={24} md={12}>
                  <Form.Item name="bonusType" label={b.bonusAs}>
                    <Segmented block onChange={() => form.validateFields(['bonusValue']).catch(() => undefined)} options={[{ value: 'EMI_COUNT', label: b.extraEmis }, { value: 'PERCENTAGE', label: b.percentage }]} />
                  </Form.Item>
                </Col>
                <Col xs={24} md={12}>
                  <Form.Item
                    name="bonusValue"
                    label={v.bonusType === 'EMI_COUNT' ? b.bonusEmis : b.bonusPercent}
                    dependencies={['bonusType']}
                    rules={[{ required: true, message: b.bonusRequired }, { type: 'number', min: 0, max: bonusMax, message: b.between(bonusMax) }]}
                  >
                    <InputNumber min={0} max={bonusMax} step={v.bonusType === 'EMI_COUNT' ? 1 : 0.5} precision={2} addonAfter={v.bonusType === 'EMI_COUNT' ? b.emisSuffix : '%'} style={{ width: '100%' }} />
                  </Form.Item>
                </Col>
              </Row>
              <ValueEquation emi={v.emiAmount} months={months} bonusLabel={bonusLabel} totals={totals} />

              <Divider style={{ margin: '22px 0 18px' }} />
              <SectionTitle icon={<GiftOutlined />} hint={b.benefitHint}>{b.benefitSection}</SectionTitle>
              <Form.Item name="maturityBenefitDescription" rules={[{ required: true, whitespace: true, message: b.benefitRequired }, { max: 1000 }]}>
                <Input.TextArea rows={2} placeholder={b.benefitPlaceholder} />
              </Form.Item>

              <Divider style={{ margin: '6px 0 18px' }} />
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'flex-start', flexWrap: 'wrap' }}>
                <SectionTitle icon={<FileProtectOutlined />} hint={b.termsHint}>{b.termsSection}</SectionTitle>
                <Space.Compact>
                  <Button type="primary" ghost icon={<FileProtectOutlined />} loading={master.isLoading} onClick={applyMaster}>
                    {b.useMaster}{masterLines ? ` (${masterLines})` : ''}
                  </Button>
                  <Dropdown
                    trigger={['click']}
                    placement="bottomRight"
                    menu={{
                      items: [
                        { key: 'edit', icon: <EditOutlined />, label: b.editMaster, onClick: () => setMasterOpen(true) },
                        ...(can('plan.update') ? [{ key: 'save', icon: <CloudUploadOutlined />, label: b.saveAsMaster, onClick: saveAsMaster }] : []),
                        { type: 'divider' as const },
                        { key: 'standard', icon: <ThunderboltOutlined />, label: b.fillStandard, onClick: fillStandardTerms },
                      ],
                    }}
                  >
                    <Button type="primary" ghost icon={<DownOutlined />} aria-label={b.moreTermOptions} />
                  </Dropdown>
                </Space.Compact>
              </div>
              <Tabs
                size="small"
                items={[
                  { key: 'ta', label: `தமிழ் (${termCounts.ta})`, children: <TermsLines name="termsTa" lang="ta" />, forceRender: true },
                  { key: 'en', label: `English (${termCounts.en})`, children: <TermsLines name="termsEn" lang="en" />, forceRender: true },
                ]}
              />

              <Collapse
                ghost
                style={{ margin: '12px -16px 8px' }}
                items={[{ key: 'more', label: <span style={{ fontWeight: 600 }}><SettingOutlined /> {b.more} <span className="dim" style={{ fontWeight: 400 }}>· {b.moreHint}</span></span>, children: <MoreOptions />, forceRender: true }]}
              />
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, padding: '14px 24px 22px', borderTop: '1px solid var(--line)', flexWrap: 'wrap' }}>
              <Button icon={<SaveOutlined />} loading={busy && !publishing} onClick={onSave}>{b.saveDraft}</Button>
              <Button type="primary" icon={<RocketOutlined />} loading={busy} onClick={onPublish}>{b.publish}</Button>
            </div>
          </GlassCard>
        </Col>
        <Col xs={24} xl={9}>
          <PreviewPanel evaluation={evaluation} totals={totals} months={months} loading={preview.isPending} shapeError={shapeError} terms={config.termsAndConditions} />
        </Col>
      </Row>
    </Form>
    <MasterTermsModal open={masterOpen} onClose={() => setMasterOpen(false)} />
    </>
  );
}
