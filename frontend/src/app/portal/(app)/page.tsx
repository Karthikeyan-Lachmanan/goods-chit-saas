'use client';

import {
  CarOutlined, ClockCircleFilled, EditOutlined, EnvironmentOutlined, FileDoneOutlined,
  MailOutlined, PhoneOutlined, SafetyCertificateFilled, WalletOutlined, WarningFilled,
} from '@ant-design/icons';
import { App, Button, Col, Descriptions, Drawer, Form, Input, Row, Skeleton } from 'antd';
import { motion } from 'framer-motion';
import { useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { GlassCard, Stagger } from '@/components/common/Glass';
import { ink, StatusPill } from '@/components/common/StatusPill';
import { usePublicBranding, useSendOtp } from '@/features/customers/public-api';
import { PaymentInfo } from '@/features/customers/PaymentInfo';
import { supportPhonesOf } from '@/features/customers/SupportContacts';
import { useMyProfile, useUpdateMyProfile, type ProfilePatch } from '@/features/customers/portal-api';
import { MyPlans } from '@/features/subscriptions/MyPlans';
import { ApiError, errorMessage } from '@/services/api/client';
import { useAuth } from '@/services/auth/AuthProvider';
import { formatDate } from '@/utils/format';
import { useI18n } from '@/i18n';
import { alpha } from '@/utils/color';

const UPCOMING = [
  { icon: <WalletOutlined />, key: 'payments', tone: 'var(--pink-2)' },
  { icon: <FileDoneOutlined />, key: 'receipts', tone: 'var(--violet-2)' },
  { icon: <CarOutlined />, key: 'delivery', tone: '#34d399' },
] as const;

function Banner({ tone, icon, title, children, action }: { tone: string; icon: ReactNode; title: ReactNode; children: ReactNode; action?: ReactNode }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      role="status"
      style={{ display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap', padding: '16px 20px', borderRadius: 18, background: `${alpha(tone, 0.08)}`, border: `1px solid ${alpha(tone, 0.27)}`, marginBottom: 16 }}
    >
      <span style={{ fontSize: 22, color: ink(tone), display: 'inline-flex' }}>{icon}</span>
      <div style={{ flex: 1, minWidth: 220 }}>
        <div style={{ fontWeight: 700 }}>{title}</div>
        <div className="dim" style={{ fontSize: 13.5 }}>{children}</div>
      </div>
      {action}
    </motion.div>
  );
}

export default function PortalHome() {
  const { me } = useAuth();
  const { t } = useI18n();
  const x = t.portal;
  const router = useRouter();
  const { message } = App.useApp();
  const profile = useMyProfile();
  const update = useUpdateMyProfile();
  const branding = usePublicBranding();
  const sendOtp = useSendOtp();
  const [editing, setEditing] = useState(false);
  const [form] = Form.useForm<ProfilePatch>();
  const c = profile.data;
  const business = branding.data?.displayName ?? me?.tenant?.tenantName ?? x.theBusiness;

  const verifyNow = async () => {
    if (!c?.email) return;
    const email = c.email;
    try {
      await sendOtp.mutateAsync(email);
    } catch (e) {
      // A code sent moments ago is still fine to use.
      if (!(e instanceof ApiError && e.status === 429)) {
        message.error(errorMessage(e));
        return;
      }
    }
    router.push(`/verify-email?email=${encodeURIComponent(email)}&delivery=sent`);
  };

  const save = async () => {
    const v = await form.validateFields();
    try {
      await update.mutateAsync(v);
      message.success(x.profileUpdated);
      setEditing(false);
    } catch (e) {
      message.error(errorMessage(e));
    }
  };

  return (
    <>
      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }} style={{ marginBottom: 28 }}>
        <div className="eyebrow" style={{ marginBottom: 14 }}>{me?.customer?.customerNumber}</div>
        <h1 style={{ margin: 0, fontSize: 'clamp(28px, 4vw, 40px)', fontWeight: 800, letterSpacing: '-0.025em' }}>
          {x.hello}<span className="text-gradient">{me?.user.name.split(' ')[0]}</span>
        </h1>
        <p className="dim" style={{ margin: '8px 0 0', fontSize: 15.5 }}>{x.account(business)}</p>
      </motion.div>

      {me?.customer?.status === 'PENDING_APPROVAL' && (
        <Banner tone="#fbbf24" icon={<ClockCircleFilled />} title={x.awaiting}>
          {x.awaitingBody(business)}
        </Banner>
      )}
      {me?.customer?.emailVerificationRequired && (
        <Banner
          tone="var(--violet-2)"
          icon={<WarningFilled />}
          title={x.verifyTitle}
          action={<Button type="primary" loading={sendOtp.isPending} onClick={verifyNow}>{x.verifyNow}</Button>}
        >
          {x.verifyBody(business)}
        </Banner>
      )}

      <Stagger>
        <Row gutter={[18, 18]}>
          <Col xs={24}>
            <MyPlans />
          </Col>
          {branding.data && (branding.data.paymentUpi || branding.data.paymentQrUrl) && (
            <Col xs={24}>
              <PaymentInfo b={branding.data} />
            </Col>
          )}
          <Col xs={24} lg={14}>
            <GlassCard title={x.details} extra={<Button size="small" icon={<EditOutlined />} onClick={() => { form.setFieldsValue(c ?? {}); setEditing(true); }} disabled={!c}>{x.edit}</Button>} style={{ height: '100%' }}>
              {!c ? (
                <Skeleton active />
              ) : (
                <Descriptions
                  column={1}
                  size="small"
                  items={[
                    { key: 'n', label: x.name, children: c.name },
                    {
                      key: 'e',
                      label: x.email,
                      children: !c.email ? <span className="dim">{x.noEmail}</span> : (
                        <span style={{ display: 'inline-flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                          <MailOutlined className="dim" /> {c.email}
                          {c.emailVerifiedAt ? (
                            <span style={{ color: 'var(--c-green)', fontSize: 12.5, fontWeight: 600 }}><SafetyCertificateFilled /> {x.verified}</span>
                          ) : (
                            <span className="dim" style={{ fontSize: 12.5 }}>{x.notVerified}</span>
                          )}
                        </span>
                      ),
                    },
                    { key: 'm', label: x.mobile, children: c.mobileNumber ? <span><PhoneOutlined className="dim" /> {c.mobileNumber}</span> : '—' },
                    {
                      key: 'a',
                      label: x.address,
                      children: [c.address, c.city, c.state, c.postalCode].filter(Boolean).join(', ') || <span className="dim">{x.notAdded}</span>,
                    },
                    { key: 's', label: x.status, children: <StatusPill status={c.status} /> },
                    { key: 'j', label: x.memberSince, children: formatDate(c.createdAt) },
                  ]}
                />
              )}
            </GlassCard>
          </Col>
          <Col xs={24} lg={10}>
            <GlassCard title={x.about(business)} style={{ height: '100%' }}>
              <p className="dim" style={{ marginTop: 0 }}>{x.aboutBody}</p>
              <div style={{ display: 'grid', gap: 10 }}>
                {branding.data?.supportEmail && (
                  <a href={`mailto:${branding.data.supportEmail}`} style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '12px 14px', borderRadius: 14, background: 'var(--surface-2)', color: 'inherit' }}>
                    <MailOutlined /> {branding.data.supportEmail}
                  </a>
                )}
                {branding.data && supportPhonesOf(branding.data).map((p) => (
                  <a key={`${p.number}-${p.label ?? ''}`} href={`tel:${p.number.replace(/[^\d+]/g, '')}`} style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '12px 14px', borderRadius: 14, background: 'var(--surface-2)', color: 'inherit' }}>
                    <PhoneOutlined /> {p.number}{p.label && <span className="dim">· {p.label}</span>}
                  </a>
                ))}
                {!branding.data?.supportEmail && !branding.data?.supportPhone && <span className="dim">{x.noContact}</span>}
              </div>
            </GlassCard>
          </Col>
          <Col xs={24}>
            <GlassCard title={x.coming} extra={<span className="eyebrow" style={{ padding: '4px 10px', fontSize: 10.5 }}>{x.soon}</span>}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))', gap: 12 }}>
                {UPCOMING.map((m) => (
                  <div key={m.key} style={{ padding: 16, borderRadius: 16, background: 'var(--surface-1)', border: '1px dashed var(--line-strong)', display: 'flex', alignItems: 'center', gap: 12 }}>
                    <span style={{ color: m.tone, fontSize: 18, display: 'inline-flex' }}>{m.icon}</span>
                    <span style={{ fontWeight: 600 }}>{x.upcoming[m.key]}</span>
                  </div>
                ))}
              </div>
            </GlassCard>
          </Col>
        </Row>
      </Stagger>

      <Drawer open={editing} onClose={() => setEditing(false)} title={x.editTitle} size={480} extra={<Button type="primary" loading={update.isPending} onClick={save}>{x.save}</Button>}>
        <Form form={form} layout="vertical" requiredMark={false}>
          <Form.Item name="name" label={x.fullName} rules={[{ required: true, whitespace: true, max: 200 }]}><Input /></Form.Item>
          <Form.Item name="mobileNumber" label={x.mobileNumber} rules={[{ required: true }, { pattern: /^\+?[0-9][0-9 -]{6,18}[0-9]$/, message: x.mobileInvalid }]}><Input inputMode="tel" /></Form.Item>
          <Form.Item name="address" label={<span><EnvironmentOutlined /> {x.addressLine}</span>} rules={[{ max: 500 }]}><Input.TextArea rows={2} /></Form.Item>
          <Row gutter={12}>
            <Col span={12}><Form.Item name="city" label={x.city} rules={[{ max: 100 }]}><Input /></Form.Item></Col>
            <Col span={12}><Form.Item name="state" label={x.state} rules={[{ max: 100 }]}><Input /></Form.Item></Col>
            <Col span={12}><Form.Item name="postalCode" label={x.pin} rules={[{ max: 20 }]}><Input inputMode="numeric" /></Form.Item></Col>
          </Row>
          <p className="dim" style={{ fontSize: 12.5 }}>{x.emailChange(business)}</p>
        </Form>
      </Drawer>
    </>
  );
}
