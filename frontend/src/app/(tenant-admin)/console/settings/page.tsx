'use client';

import { BgColorsOutlined, DeleteOutlined, GlobalOutlined, LockOutlined, MailOutlined, PhoneOutlined, PlusOutlined, SafetyCertificateOutlined, SaveOutlined, ThunderboltOutlined, UserAddOutlined, WalletOutlined } from '@ant-design/icons';
import { Alert, App, Button, Col, ColorPicker, Form, Input, Row, Select, Skeleton, Switch } from 'antd';
import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { BrandMark } from '@/components/common/BrandMark';
import { LogoUploader } from '@/features/console/LogoUploader';
import { PaymentQrUploader } from '@/features/console/PaymentQrUploader';
import { GlassCard, Stagger } from '@/components/common/Glass';
import { PageHeader } from '@/components/common/PageHeader';
import { useSettings, useUpdateSettings, type SettingsPatch } from '@/features/console/console-api';
import { errorMessage } from '@/services/api/client';
import { useI18n } from '@/i18n';
import { useAuth } from '@/services/auth/AuthProvider';
import { formatDateTime } from '@/utils/format';
import { FESTIVE_PRIMARY } from '@/theme/theme';
import { alpha } from '@/utils/color';

interface Values {
  requireEmailVerification: boolean;
  requireCustomerApproval: boolean;
  allowCustomerRegistration: boolean;
  autoApproveApplications: boolean;
  requirePaymentVerification: boolean;
  timezone: string;
  currency: string;
  displayName?: string;
  primaryColor?: string;
  supportEmail?: string;
  supportPhones?: { label?: string | null; number?: string }[];
  paymentUpi?: string;
  defaultLocale: 'en' | 'ta';
}

const PHONE = /^\+?[0-9][0-9 ()-]{4,18}[0-9]$/;
const MAX_PHONES = 5;
const CURRENCIES = ['INR', 'USD', 'EUR', 'GBP', 'AED', 'SGD', 'LKR', 'NPR', 'BDT', 'MYR'];
/** Orange-family suggestions to match the festive theme (any colour can still be picked). */
const COLOR_PRESETS = ['#ea580c', '#f97316', '#c2410c', '#d97706', '#f59e0b', '#b45309', '#dc2626', '#9a3412'];

function ToggleRow({ name, icon, title, description, disabled }: { name: keyof Values; icon: ReactNode; title: string; description: ReactNode; disabled: boolean }) {
  return (
    <div style={{ display: 'flex', gap: 16, alignItems: 'flex-start', padding: '16px 0', borderTop: '1px solid var(--line)' }}>
      <span className="icon-orb" style={{ width: 38, height: 38, fontSize: 16, borderRadius: 12, background: 'rgb(var(--violet-rgb) / 0.16)', color: 'var(--c-violet-soft)', boxShadow: 'none', flexShrink: 0 }}>{icon}</span>
      <div style={{ flex: 1 }}>
        <div style={{ fontWeight: 700 }}>{title}</div>
        <div className="dim" style={{ fontSize: 13.5, marginTop: 4, lineHeight: 1.55 }}>{description}</div>
      </div>
      <Form.Item name={name} valuePropName="checked" noStyle>
        <Switch disabled={disabled} aria-label={title} />
      </Form.Item>
    </div>
  );
}

export default function SettingsPage() {
  const { can } = useAuth();
  const { t } = useI18n();
  const x = t.settings;
  const canEdit = can('tenant.settings.update');
  const { data, isLoading } = useSettings();
  const save = useUpdateSettings();
  const { message } = App.useApp();
  const [form] = Form.useForm<Values>();
  const [dirty, setDirty] = useState(false);
  const preview = Form.useWatch([], form) as Partial<Values> | undefined;

  const timezones = useMemo(() => {
    try {
      return (Intl as unknown as { supportedValuesOf(k: string): string[] }).supportedValuesOf('timeZone');
    } catch {
      return ['Asia/Kolkata', 'UTC'];
    }
  }, []);

  const initial = useMemo<Values | null>(
    () =>
      data
        ? {
        requireEmailVerification: data.requireEmailVerification,
        requireCustomerApproval: data.requireCustomerApproval,
        allowCustomerRegistration: data.allowCustomerRegistration,
        autoApproveApplications: data.autoApproveApplications,
        requirePaymentVerification: data.requirePaymentVerification,
        timezone: data.timezone,
        currency: data.currency,
        displayName: data.branding.displayName ?? undefined,
        primaryColor: data.branding.primaryColor ?? undefined,
        supportEmail: data.branding.supportEmail ?? undefined,
        supportPhones: data.branding.supportPhones?.length
          ? data.branding.supportPhones.map((p) => ({ label: p.label ?? undefined, number: p.number }))
          : data.branding.supportPhone ? [{ number: data.branding.supportPhone }] : [],
        paymentUpi: data.branding.paymentUpi ?? undefined,
        defaultLocale: data.branding.defaultLocale === 'ta' ? 'ta' : 'en',
      }
        : null,
    [data],
  );

  useEffect(() => {
    if (initial) {
      form.setFieldsValue(initial);
      setDirty(false);
    }
  }, [initial, form]);

  if (isLoading || !initial) return <Skeleton active paragraph={{ rows: 12 }} />;

  const onSave = async () => {
    const v = await form.validateFields();
    const patch: SettingsPatch = {
      requireEmailVerification: v.requireEmailVerification,
      requireCustomerApproval: v.requireCustomerApproval,
      allowCustomerRegistration: v.allowCustomerRegistration,
      autoApproveApplications: v.autoApproveApplications,
      requirePaymentVerification: v.requirePaymentVerification,
      timezone: v.timezone,
      currency: v.currency,
      branding: {
        displayName: v.displayName?.trim() || null,
        primaryColor: v.primaryColor || null,
        supportEmail: v.supportEmail?.trim() || null,
        supportPhones: (v.supportPhones ?? [])
          .filter((p) => p?.number?.trim())
          .map((p) => ({ label: p.label?.trim() || null, number: p.number!.trim() })),
        paymentUpi: v.paymentUpi?.trim() || null,
        defaultLocale: v.defaultLocale,
      },
    };
    try {
      await save.mutateAsync(patch);
      message.success(x.saved);
      setDirty(false);
    } catch (e) {
      message.error(errorMessage(e));
    }
  };

  const accent = preview?.primaryColor || FESTIVE_PRIMARY;

  return (
    <>
      <PageHeader
        title={x.title}
        subtitle={x.subtitle(formatDateTime(data!.updatedAt))}
      />
      {!canEdit && <Alert type="info" showIcon icon={<LockOutlined />} title={x.readOnly} style={{ marginBottom: 18 }} />}

      <Form form={form} layout="vertical" disabled={!canEdit} onValuesChange={() => setDirty(true)} requiredMark={false}>
        <Stagger>
          <Row gutter={[18, 18]}>
            <Col xs={24} xl={14}>
              <GlassCard title={x.registration} style={{ height: '100%' }}>
                <ToggleRow name="requireEmailVerification" icon={<MailOutlined />} title={x.emailVerification} disabled={!canEdit} description={x.emailVerificationBody} />
                <ToggleRow name="requireCustomerApproval" icon={<UserAddOutlined />} title={x.approveCustomers} disabled={!canEdit} description={x.approveCustomersBody} />
                <ToggleRow name="allowCustomerRegistration" icon={<GlobalOutlined />} title={x.allowRegistration} disabled={!canEdit} description={x.allowRegistrationBody} />
                <ToggleRow name="autoApproveApplications" icon={<ThunderboltOutlined />} title={x.instant} disabled={!canEdit} description={x.instantBody} />
                <div className="dim" style={{ fontSize: 12, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', margin: '14px 0 0' }}>{x.payments}</div>
                <ToggleRow name="requirePaymentVerification" icon={<SafetyCertificateOutlined />} title={x.verifyPayments} disabled={!canEdit} description={x.verifyPaymentsBody} />
              </GlassCard>
            </Col>
            <Col xs={24} xl={10}>
              <GlassCard title={x.regional} style={{ height: '100%' }}>
                <Form.Item name="defaultLocale" label={x.customerLanguage} extra={x.customerLanguageHint}>
                  <Select options={[{ value: 'ta', label: 'தமிழ் (Tamil)' }, { value: 'en', label: 'English' }]} />
                </Form.Item>
                <Form.Item name="timezone" label={x.timezone} extra={x.timezoneHint}>
                  <Select showSearch options={timezones.map((z) => ({ value: z, label: z.replace(/_/g, ' ') }))} />
                </Form.Item>
                <Form.Item name="currency" label={x.currency}>
                  <Select options={CURRENCIES.map((c) => ({ value: c, label: c }))} />
                </Form.Item>
              </GlassCard>
            </Col>

            <Col xs={24} xl={14}>
              <GlassCard title={<span><BgColorsOutlined /> {x.branding}</span>}>
                <LogoUploader logoUrl={data!.logoUrl ?? null} disabled={!canEdit} />
                <Row gutter={14}>
                  <Col xs={24} md={12}>
                    <Form.Item name="displayName" label={x.displayName} rules={[{ max: 200 }]} extra={x.displayNameHint}>
                      <Input placeholder={data!.branding.displayName ?? x.businessName} />
                    </Form.Item>
                  </Col>
                  <Col xs={24} md={12}>
                    <Form.Item name="primaryColor" label={x.brandColour} getValueFromEvent={(c) => c?.toHexString?.() ?? c} extra={x.brandColourHint}>
                      <ColorPicker
                        showText
                        disabledAlpha
                        allowClear
                        presets={[{ label: x.suggested, colors: COLOR_PRESETS }]}
                        onClear={() => { form.setFieldValue('primaryColor', undefined); setDirty(true); }}
                      />
                    </Form.Item>
                  </Col>
                  <Col xs={24} md={12}>
                    <Form.Item name="supportEmail" label={x.supportEmail} rules={[{ type: 'email' }]}><Input placeholder="help@yourbusiness.com" /></Form.Item>
                  </Col>
                  <Col xs={24}>
                    <div style={{ fontWeight: 600, marginBottom: 4 }}><PhoneOutlined /> {x.supportPhones}</div>
                    <div className="dim" style={{ fontSize: 12.5, marginBottom: 12 }}>{x.supportPhonesHint}</div>
                    <Form.List name="supportPhones">
                      {(fields, { add, remove }) => (
                        <div style={{ display: 'grid', gap: 10 }}>
                          {fields.map(({ key, name }) => (
                            <div key={key} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', flexWrap: 'wrap' }}>
                              <Form.Item name={[name, 'label']} rules={[{ max: 40 }]} style={{ marginBottom: 0, flex: '1 1 160px' }}>
                                <Input placeholder={x.phoneLabelPlaceholder} aria-label={x.phoneLabel} />
                              </Form.Item>
                              <Form.Item
                                name={[name, 'number']}
                                rules={[{ required: true, whitespace: true, message: x.phoneInvalid }, { pattern: PHONE, message: x.phoneInvalid }]}
                                style={{ marginBottom: 0, flex: '1 1 190px' }}
                              >
                                <Input prefix={<PhoneOutlined className="dim" />} inputMode="tel" placeholder="+91 98765 43210" aria-label={x.phoneNumber} />
                              </Form.Item>
                              <Button type="text" danger icon={<DeleteOutlined />} aria-label={x.removePhone} onClick={() => { remove(name); setDirty(true); }} />
                            </div>
                          ))}
                          {fields.length < MAX_PHONES && (
                            <Button type="dashed" icon={<PlusOutlined />} onClick={() => { add({ label: '', number: '' }); setDirty(true); }} style={{ justifySelf: 'start' }}>
                              {x.addPhone}
                            </Button>
                          )}
                        </div>
                      )}
                    </Form.List>
                  </Col>
                </Row>
              </GlassCard>
            </Col>
            <Col xs={24} xl={10}>
              <GlassCard title={x.preview} style={{ height: '100%' }}>
                <motion.div
                  animate={{ boxShadow: `0 30px 60px -30px ${accent}` }}
                  style={{ borderRadius: 18, overflow: 'hidden', border: '1px solid var(--line)' }}
                >
                  <motion.div animate={{ background: `linear-gradient(135deg, ${accent}, ${alpha(accent, 0.33)})` }} style={{ padding: '22px 20px' }}>
                    <BrandMark size={30} label={preview?.displayName || x.businessName} logoUrl={data!.logoUrl} />
                  </motion.div>
                  <div style={{ padding: 20, background: 'var(--surface-2)' }}>
                    <div style={{ fontWeight: 700, marginBottom: 6 }}>{x.previewTitle}</div>
                    <div className="dim" style={{ fontSize: 13 }}>{x.previewCode}</div>
                    <div className="mono" style={{ fontSize: 26, letterSpacing: '0.3em', fontWeight: 700, margin: '8px 0 14px', color: accent }}>482 913</div>
                    <motion.div animate={{ background: accent }} style={{ display: 'inline-block', padding: '8px 16px', borderRadius: 10, fontWeight: 700, fontSize: 13 }}>{x.previewOpen}</motion.div>
                    {(preview?.supportEmail || preview?.supportPhones?.[0]?.number) && (
                      <div className="dim" style={{ fontSize: 12, marginTop: 14 }}>{x.previewHelp} {[preview.supportEmail, preview.supportPhones?.[0]?.number].filter(Boolean).join(' · ')}</div>
                    )}
                  </div>
                </motion.div>
                <div className="dim" style={{ fontSize: 12, marginTop: 12 }}>{x.previewNote}</div>
              </GlassCard>
            </Col>

            <Col xs={24} xl={14}>
              <GlassCard title={<span><WalletOutlined /> {x.customerPayments}</span>}>
                <div className="dim" style={{ fontSize: 13, marginBottom: 14 }}>{x.customerPaymentsHint}</div>
                <PaymentQrUploader qrUrl={data!.paymentQrUrl ?? null} disabled={!canEdit} />
                <Form.Item name="paymentUpi" label={x.paymentUpi} extra={x.paymentUpiHint} rules={[{ max: 200 }]} style={{ marginBottom: 0 }}>
                  <Input prefix={<WalletOutlined className="dim" />} placeholder="yourbusiness@okaxis / 98765 43210" autoComplete="off" />
                </Form.Item>
              </GlassCard>
            </Col>
          </Row>
        </Stagger>
      </Form>

      <AnimatePresence>
        {dirty && canEdit && (
          <motion.div
            initial={{ y: 80, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 80, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 320, damping: 30 }}
            className="glass"
            role="region"
            aria-label={x.unsavedRegion}
            style={{ position: 'fixed', bottom: 24, left: '50%', translate: '-50% 0', zIndex: 40, display: 'flex', gap: 14, alignItems: 'center', padding: '12px 14px 12px 22px', borderRadius: 18 }}
          >
            <span style={{ fontWeight: 600 }}>{x.unsaved}</span>
            <Button onClick={() => { form.setFieldsValue(initial); setDirty(false); }}>{x.discard}</Button>
            <Button type="primary" icon={<SaveOutlined />} loading={save.isPending} onClick={onSave}>{x.save}</Button>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
