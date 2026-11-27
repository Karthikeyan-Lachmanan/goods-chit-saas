'use client';

import { IdcardOutlined, LogoutOutlined, PhoneOutlined, PlusOutlined, SearchOutlined } from '@ant-design/icons';
import { Alert, Button, Form, Input } from 'antd';
import { AnimatePresence, motion } from 'framer-motion';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { GlassCard } from '@/components/common/Glass';
import { PaymentInfo } from '@/features/customers/PaymentInfo';
import { SupportContacts } from '@/features/customers/SupportContacts';
import { MemberChitView } from '@/features/membership/MemberChitView';
import { rememberedMemberId, useMemberLookup, type MemberView } from '@/features/membership/membership-api';
import { PublicBusinessGate, PublicHeader } from '@/features/membership/PublicBusinessGate';
import { useI18n } from '@/i18n';
import { ApiError, errorMessage } from '@/services/api/client';
import type { PublicBranding } from '@/types/api';

const MOBILE = /^\+?[0-9][0-9 -]{6,18}[0-9]$/;

function MyChit({ b }: { b: PublicBranding }) {
  const { t } = useI18n();
  const m = t.member;
  const params = useSearchParams();
  const [form] = Form.useForm<{ memberId: string; mobileNumber: string }>();
  const lookup = useMemberLookup();
  const [view, setView] = useState<MemberView | null>(null);
  const [error, setError] = useState<ApiError | null>(null);

  useEffect(() => {
    const id = params.get('id') ?? rememberedMemberId.get();
    if (id) form.setFieldValue('memberId', id);
  }, [params, form]);

  const submit = async (v: { memberId: string; mobileNumber: string }) => {
    setError(null);
    try {
      const res = await lookup.mutateAsync({ memberId: v.memberId.trim(), mobileNumber: v.mobileNumber.trim() });
      rememberedMemberId.set(res.member.memberId);
      setView(res);
    } catch (e) {
      setError(e as ApiError);
    }
  };

  const close = () => {
    setView(null);
    form.setFieldValue('mobileNumber', '');
  };

  return (
    <div style={{ maxWidth: 1000, margin: '0 auto', padding: '0 16px 80px' }}>
      <PublicHeader
        b={b}
        right={view ? <Button icon={<LogoutOutlined />} onClick={close}>{m.close}</Button> : <Link href="/join"><Button icon={<PlusOutlined />}>{m.joinPlan}</Button></Link>}
      />
      <AnimatePresence mode="wait">
        {!view ? (
          <motion.div key="form" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -12 }}>
            <div style={{ textAlign: 'center', margin: '8px 0 24px' }}>
              <h1 style={{ fontSize: 'clamp(28px, 4vw, 40px)', fontWeight: 800, letterSpacing: '-0.025em', margin: 0 }}>{m.titleA}<span className="text-gradient">{m.titleB}</span></h1>
              <p className="dim" style={{ margin: '8px 0 0' }}>{m.lead(b.displayName)}</p>
            </div>
            <GlassCard padding={30} style={{ maxWidth: 460, margin: '0 auto' }}>
              {error && <Alert type={error.status === 404 ? 'warning' : 'error'} showIcon style={{ marginBottom: 16 }} title={errorMessage(error)} />}
              <Form form={form} layout="vertical" requiredMark={false} size="large" onFinish={submit} disabled={lookup.isPending}>
                <Form.Item name="memberId" label={m.memberId} rules={[{ required: true, message: m.memberIdRequired }, { pattern: /^[A-Za-z]{2,6}[- ]?\d{1,10}$/, message: m.memberIdPattern }]} extra={m.memberIdHelp}>
                  <Input prefix={<IdcardOutlined className="dim" />} placeholder="CUS-000123" autoCapitalize="characters" autoComplete="off" />
                </Form.Item>
                <Form.Item name="mobileNumber" label={m.mobile} rules={[{ required: true, message: m.mobileRequired }, { pattern: MOBILE, message: m.mobileInvalid }]}>
                  <Input prefix={<PhoneOutlined className="dim" />} inputMode="tel" autoComplete="tel" placeholder={m.mobilePlaceholder} />
                </Form.Item>
                <Button type="primary" htmlType="submit" block loading={lookup.isPending} icon={<SearchOutlined />} style={{ height: 50 }}>{m.show}</Button>
              </Form>
              <p className="dim" style={{ fontSize: 12.5, textAlign: 'center', margin: '16px 0 0' }}>
                {m.lostId(b.displayName, null)}
              </p>
            </GlassCard>
            <SupportContacts b={b} style={{ marginTop: 22 }} />
          </motion.div>
        ) : (
          <motion.div key="view" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
            <PaymentInfo b={b} style={{ marginBottom: 18 }} />
            <MemberChitView view={view} businessName={b.displayName} />
            <SupportContacts b={b} style={{ marginTop: 24 }} />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default function MyChitPage() {
  return <MyChitGate />;
}

function MyChitGate() {
  const { t } = useI18n();
  return (
    <PublicBusinessGate title={t.site.gate.chitTitle} subtitle={t.site.gate.chitSubtitle}>
      {(b) => <MyChit b={b} />}
    </PublicBusinessGate>
  );
}
