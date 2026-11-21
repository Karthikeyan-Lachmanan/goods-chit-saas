'use client';

import { Col, Form, Input, Modal, Row } from 'antd';
import { useState } from 'react';
import { useI18n } from '@/i18n';

const MOBILE = /^\+?[0-9][0-9 -]{6,18}[0-9]$/;

/** Customer profile fields (add and edit). Mobile is the key; email is optional. */
export function CustomerForm({ withEmail = true }: { withEmail?: boolean }) {
  const { t } = useI18n();
  const f = t.customers.form;
  return (
    <>
      <Form.Item name="name" label={f.name} rules={[{ required: true, whitespace: true, max: 200 }]}><Input /></Form.Item>
      <Form.Item name="mobileNumber" label={f.mobile} rules={[{ required: true }, { pattern: MOBILE, message: f.mobileInvalid }]} extra={f.mobileHint}><Input inputMode="tel" /></Form.Item>
      {withEmail && <Form.Item name="email" label={<span>{f.email} <span className="dim">({t.common.optional})</span></span>} rules={[{ type: 'email' }]} extra={f.emailHint}><Input /></Form.Item>}
      <Form.Item name="address" label={f.address} rules={[{ max: 500 }]}><Input.TextArea rows={2} /></Form.Item>
      <Row gutter={12}>
        <Col span={8}><Form.Item name="city" label={f.city} rules={[{ max: 100 }]}><Input /></Form.Item></Col>
        <Col span={8}><Form.Item name="state" label={f.state} rules={[{ max: 100 }]}><Input /></Form.Item></Col>
        <Col span={8}><Form.Item name="postalCode" label={f.pin} rules={[{ max: 20 }]}><Input /></Form.Item></Col>
      </Row>
    </>
  );
}

export interface ReasonRequest {
  title: string;
  body?: string;
  okText: string;
  danger?: boolean;
  /** Resolve to close; throw to keep the dialog open (the caller shows the error). */
  submit: (reason: string) => Promise<unknown>;
}

/** A confirmation that needs a reason (recorded in the audit log). */
export function ReasonModal({ request, onClose }: { request: ReasonRequest | null; onClose: () => void }) {
  const { t } = useI18n();
  const [form] = Form.useForm<{ reason: string }>();
  const [busy, setBusy] = useState(false);
  const ok = async () => {
    const { reason } = await form.validateFields();
    setBusy(true);
    try {
      await request!.submit(reason.trim());
      form.resetFields();
      onClose();
    } catch {
      /* the caller already showed the error; keep the dialog open */
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open={!!request} title={request?.title} okText={request?.okText} okButtonProps={{ danger: request?.danger ?? true, loading: busy }} onOk={ok} onCancel={onClose} destroyOnHidden>
      {request?.body && <p className="dim">{request.body}</p>}
      <Form form={form} layout="vertical">
        <Form.Item name="reason" label={t.payments.reason} rules={[{ required: true, whitespace: true, min: 3, max: 500 }]}>
          <Input.TextArea rows={3} autoFocus />
        </Form.Item>
      </Form>
    </Modal>
  );
}
