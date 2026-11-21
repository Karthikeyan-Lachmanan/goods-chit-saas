'use client';

import { App, Form, Input, Modal } from 'antd';
import { useSubscriptionAction } from '@/features/plans/plans-api';
import { useI18n } from '@/i18n';
import { errorMessage } from '@/services/api/client';

export interface DeliverRequest { subscriptionId: string; customerName: string }

/** Confirms that the goods for a completed plan were handed over (optional note). */
export function DeliverModal({ request, onClose }: { request: DeliverRequest | null; onClose: () => void }) {
  const { t } = useI18n();
  const x = t.members.delivery;
  const { message } = App.useApp();
  const act = useSubscriptionAction();
  const [form] = Form.useForm<{ note?: string }>();
  const ok = async () => {
    const { note } = await form.validateFields();
    try {
      await act.mutateAsync({ id: request!.subscriptionId, action: 'deliver', note: note?.trim() });
      message.success(x.done(request!.customerName));
      form.resetFields();
      onClose();
    } catch (e) {
      message.error(errorMessage(e));
    }
  };
  return (
    <Modal open={!!request} title={request ? x.title(request.customerName) : undefined} okText={x.ok} okButtonProps={{ loading: act.isPending }} onOk={ok} onCancel={onClose} destroyOnHidden>
      <p className="dim">{x.body}</p>
      <Form form={form} layout="vertical">
        <Form.Item name="note" label={<span>{x.note} <span className="dim">({t.common.optional})</span></span>} rules={[{ max: 500 }]}>
          <Input.TextArea rows={2} placeholder={x.notePlaceholder} autoFocus />
        </Form.Item>
      </Form>
    </Modal>
  );
}
