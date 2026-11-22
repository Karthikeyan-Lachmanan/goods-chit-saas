'use client';

import { CheckOutlined, CopyOutlined } from '@ant-design/icons';
import { App, Button, Col, Descriptions, Form, Input, Modal, Row, Steps, Typography } from 'antd';
import { AnimatePresence, motion } from 'framer-motion';
import { useState } from 'react';
import { errorMessage } from '@/services/api/client';
import { toSlug } from '@/utils/format';
import { useCreateTenant, type CreateTenantInput } from './platform-api';
import { useI18n } from '@/i18n';

const ROOT_DOMAIN = process.env.NEXT_PUBLIC_PLATFORM_ROOT_DOMAIN ?? 'localhost';
const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/;

type Values = {
  tenantName: string;
  tenantSlug: string;
  contactEmail?: string;
  contactPhone?: string;
  adminName: string;
  adminEmail: string;
  adminPassword?: string;
};

const STEP_FIELDS: (keyof Values)[][] = [
  ['tenantName', 'tenantSlug', 'contactEmail', 'contactPhone'],
  ['adminName', 'adminEmail', 'adminPassword'],
  [],
];

/** Three-step onboarding: business → first admin → review. */
export function CreateTenantModal({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated?: (id: string) => void }) {
  const [form] = Form.useForm<Values>();
  const { t } = useI18n();
  const x = t.admin.create;
  const [step, setStep] = useState(0);
  const [slugTouched, setSlugTouched] = useState(false);
  const [created, setCreated] = useState<{ id: string; domain: string; name: string } | null>(null);
  const create = useCreateTenant();
  const { message } = App.useApp();
  const slug = Form.useWatch('tenantSlug', form);

  const reset = () => {
    form.resetFields();
    setStep(0);
    setSlugTouched(false);
    setCreated(null);
    create.reset();
  };
  const close = () => {
    onClose();
    setTimeout(reset, 300);
  };

  const next = async () => {
    await form.validateFields(STEP_FIELDS[step]);
    setStep((s) => s + 1);
  };

  const submit = async () => {
    const v = form.getFieldsValue(true) as Values;
    const input: CreateTenantInput = {
      tenantName: v.tenantName.trim(),
      tenantSlug: v.tenantSlug,
      contactEmail: v.contactEmail || undefined,
      contactPhone: v.contactPhone || undefined,
      admin: { name: v.adminName.trim(), email: v.adminEmail.trim(), password: v.adminPassword || undefined },
    };
    try {
      const t = await create.mutateAsync(input);
      setCreated({ id: t.id, domain: t.primaryDomain, name: t.tenantName });
      onCreated?.(t.id);
    } catch (e) {
      message.error(errorMessage(e));
    }
  };

  const values = form.getFieldsValue(true) as Partial<Values>;

  return (
    <Modal open={open} onCancel={close} footer={null} width={640} destroyOnHidden title={created ? null : x.title}>
      <AnimatePresence mode="wait">
        {created ? (
          <motion.div key="done" initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} style={{ textAlign: 'center', padding: '28px 8px 8px' }}>
            <motion.div
              initial={{ scale: 0, rotate: -40 }}
              animate={{ scale: 1, rotate: 0 }}
              transition={{ type: 'spring', stiffness: 260, damping: 16 }}
              style={{ width: 76, height: 76, margin: '0 auto 22px', borderRadius: 24, display: 'grid', placeItems: 'center', fontSize: 34, background: 'linear-gradient(135deg,#059669,#34d399)', boxShadow: '0 18px 50px -12px #34d399' }}
            >
              <CheckOutlined />
            </motion.div>
            <h3 style={{ fontSize: 22, fontWeight: 800, margin: '0 0 8px' }}>{x.live(created.name)}</h3>
            <p className="dim" style={{ margin: '0 0 22px' }}>{x.liveBody}</p>
            <div className="glass" style={{ padding: '14px 18px', borderRadius: 14, display: 'inline-flex', alignItems: 'center', gap: 12 }}>
              <span className="mono">{created.domain}</span>
              <Typography.Text copyable={{ text: created.domain, icon: <CopyOutlined /> }} />
            </div>
            <div style={{ marginTop: 28, display: 'flex', gap: 10, justifyContent: 'center' }}>
              <Button onClick={reset}>{x.another}</Button>
              <Button type="primary" onClick={close}>{x.done}</Button>
            </div>
          </motion.div>
        ) : (
          <motion.div key="form" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
            <Steps current={step} size="small" style={{ margin: '12px 0 28px' }} items={[{ title: x.steps.business }, { title: x.steps.admin }, { title: x.steps.review }]} />
            <Form form={form} layout="vertical" requiredMark="optional" preserve>
              <motion.div key={step} initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.3 }}>
                <div style={{ display: step === 0 ? 'block' : 'none' }}>
                  <Form.Item name="tenantName" label={x.businessName} rules={[{ required: true, min: 2, max: 200 }]}>
                    <Input
                      placeholder={x.businessPlaceholder}
                      onChange={(e) => { if (!slugTouched) form.setFieldValue('tenantSlug', toSlug(e.target.value)); }}
                    />
                  </Form.Item>
                  <Form.Item
                    name="tenantSlug"
                    label={x.workspaceId}
                    extra={<span>{x.portalAddress}<span className="mono" style={{ color: 'var(--c-violet-soft)' }}>{slug || x.yourId}.{ROOT_DOMAIN}</span></span>}
                    rules={[{ required: true }, { pattern: SLUG_RE, message: x.slugRule }]}
                  >
                    <Input placeholder="business-a" onChange={() => setSlugTouched(true)} />
                  </Form.Item>
                  <Row gutter={14}>
                    <Col xs={24} sm={12}><Form.Item name="contactEmail" label={x.contactEmail} tooltip={x.contactEmailTip} rules={[{ type: 'email' }]}><Input /></Form.Item></Col>
                    <Col xs={24} sm={12}><Form.Item name="contactPhone" label={x.contactPhone} rules={[{ max: 32 }]}><Input /></Form.Item></Col>
                  </Row>
                </div>
                <div style={{ display: step === 1 ? 'block' : 'none' }}>
                  <p className="dim" style={{ marginTop: 0 }}>{x.adminLead}</p>
                  <Form.Item name="adminName" label={x.fullName} rules={[{ required: true, max: 200 }]}><Input /></Form.Item>
                  <Form.Item name="adminEmail" label={x.adminEmail} extra={x.adminEmailHint} rules={[{ required: true, type: 'email' }]}><Input /></Form.Item>
                  <Form.Item
                    name="adminPassword"
                    label={x.password}
                    extra={x.passwordHint}
                    rules={[{ min: 10, message: x.passwordMin }, { max: 200 }]}
                  >
                    <Input.Password autoComplete="new-password" />
                  </Form.Item>
                </div>
                {step === 2 && (
                  <Descriptions
                    column={1}
                    bordered
                    size="small"
                    items={[
                      { key: 'n', label: x.review.business, children: values.tenantName },
                      { key: 's', label: x.review.portal, children: <span className="mono">{values.tenantSlug}.{ROOT_DOMAIN}</span> },
                      { key: 'c', label: x.review.contact, children: [values.contactEmail, values.contactPhone].filter(Boolean).join(' · ') || '—' },
                      { key: 'a', label: x.review.admin, children: `${values.adminName ?? ''} <${values.adminEmail ?? ''}>` },
                      { key: 'e', label: x.review.verification, children: x.review.enabled },
                    ]}
                  />
                )}
              </motion.div>
            </Form>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 26 }}>
              <Button onClick={step === 0 ? close : () => setStep((s) => s - 1)}>{step === 0 ? x.cancel : x.back}</Button>
              {step < 2 ? (
                <Button type="primary" onClick={next}>{x.continue}</Button>
              ) : (
                <Button type="primary" loading={create.isPending} onClick={submit}>{x.submit}</Button>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </Modal>
  );
}
