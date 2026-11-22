'use client';

import { FileProtectOutlined } from '@ant-design/icons';
import { Alert, App, Form, Modal, Skeleton, Tabs } from 'antd';
import { useEffect } from 'react';
import { useI18n } from '@/i18n';
import { errorMessage } from '@/services/api/client';
import { useAuth } from '@/services/auth/AuthProvider';
import { useMasterTerms, useSaveMasterTerms } from './plans-api';
import { termLines, TermsLines } from './TermsLines';

interface Values {
  termsTa: string[];
  termsEn: string[];
}

/** Edit the business's master terms & conditions: written once, used by every plan. */
export function MasterTermsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useI18n();
  const b = t.builder;
  const { can } = useAuth();
  const canEdit = can('plan.update');
  const { message } = App.useApp();
  const [form] = Form.useForm<Values>();
  const master = useMasterTerms(open);
  const save = useSaveMasterTerms();
  const ta = Form.useWatch('termsTa', form);
  const en = Form.useWatch('termsEn', form);

  useEffect(() => {
    if (open && master.data) form.setFieldsValue({ termsTa: master.data.ta, termsEn: master.data.en });
  }, [open, master.data, form]);

  const ok = async () => {
    const v = await form.validateFields();
    try {
      await save.mutateAsync({ ta: termLines(v.termsTa), en: termLines(v.termsEn) });
      message.success(b.masterSaved);
      onClose();
    } catch (e) {
      message.error(errorMessage(e));
    }
  };

  return (
    <Modal
      open={open}
      title={<span><FileProtectOutlined style={{ color: 'var(--c-violet)', marginRight: 8 }} />{b.masterTitle}</span>}
      okText={b.masterSave}
      okButtonProps={{ loading: save.isPending, disabled: !canEdit || !master.data }}
      onOk={ok}
      onCancel={onClose}
      width={680}
      destroyOnHidden
    >
      <div className="dim" style={{ fontSize: 13, marginBottom: 12 }}>{b.masterHint}</div>
      {master.isLoading ? (
        <Skeleton active />
      ) : master.isError ? (
        <Alert type="error" showIcon title={errorMessage(master.error)} />
      ) : (
        <Form form={form} layout="vertical" requiredMark={false} disabled={!canEdit} initialValues={{ termsTa: [], termsEn: [] }}>
          <Tabs
            size="small"
            items={[
              { key: 'ta', label: `தமிழ் (${termLines(ta).length})`, children: <TermsLines name="termsTa" lang="ta" />, forceRender: true },
              { key: 'en', label: `English (${termLines(en).length})`, children: <TermsLines name="termsEn" lang="en" />, forceRender: true },
            ]}
          />
        </Form>
      )}
      <Alert type="info" showIcon style={{ marginTop: 14 }} title={b.masterNote} />
    </Modal>
  );
}
