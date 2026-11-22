'use client';

import { GlobalOutlined, LinkOutlined, PlusOutlined, ReloadOutlined, StarFilled } from '@ant-design/icons';
import { App, Button, Empty, Form, Input, Modal, Select, Switch, Tag, Tooltip } from 'antd';
import { AnimatePresence, motion } from 'framer-motion';
import { useState } from 'react';
import { DnsInstructions } from '@/components/common/DnsInstructions';
import { GlassCard } from '@/components/common/Glass';
import { StatusPill } from '@/components/common/StatusPill';
import { errorMessage } from '@/services/api/client';
import type { Domain, SslStatus } from '@/types/api';
import { formatDate } from '@/utils/format';
import { useAddTenantDomain, useSetDomainSsl, useUpdateTenantDomain, useVerifyTenantDomain } from './platform-api';
import { useI18n } from '@/i18n';

function DomainRow({ tenantId, d, index }: { tenantId: string; d: Domain; index: number }) {
  const { message } = App.useApp();
  const { t } = useI18n();
  const x = t.admin.domains;
  const verify = useVerifyTenantDomain(tenantId);
  const update = useUpdateTenantDomain(tenantId);
  const setSsl = useSetDomainSsl(tenantId);
  const [showDns, setShowDns] = useState(d.verificationStatus !== 'VERIFIED');
  const pending = d.verificationStatus !== 'VERIFIED';
  const isCustom = d.domainType === 'CUSTOM_DOMAIN';

  const onVerify = () =>
    verify.mutate(d.id, {
      onSuccess: (r) =>
        r.verificationStatus === 'VERIFIED'
          ? message.success(x.verified(d.domain))
          : message.warning(x.notFoundYet),
      onError: (e) => message.error(errorMessage(e)),
    });

  const patch = (v: { isActive?: boolean; isPrimary?: boolean }, ok: string) =>
    update.mutate({ domainId: d.id, ...v }, { onSuccess: () => message.success(ok), onError: (e) => message.error(errorMessage(e)) });

  const port = typeof window !== 'undefined' && window.location.port ? `:${window.location.port}` : '';

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * 0.05 }}
      style={{ padding: 18, borderRadius: 16, background: 'var(--surface-1)', border: '1px solid var(--line)' }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
        <span className="icon-orb" style={{ width: 40, height: 40, fontSize: 17, background: d.isActive ? 'linear-gradient(135deg,#059669,#34d399)' : 'linear-gradient(135deg,#334155,#64748b)', color: d.isActive ? 'var(--c-green)' : '#64748b' }}>
          <span style={{ color: '#fff', display: 'inline-flex' }}><GlobalOutlined /></span>
        </span>
        <div style={{ flex: 1, minWidth: 220 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <a className="mono" href={`${typeof window !== 'undefined' ? window.location.protocol : 'https:'}//${d.domain}${port}`} target="_blank" rel="noreferrer" style={{ fontWeight: 700, color: 'var(--text-strong)' }}>
              {d.domain} <LinkOutlined style={{ fontSize: 11, opacity: 0.6 }} />
            </a>
            {d.isPrimary && <Tag color="purple" icon={<StarFilled />}>{x.primary}</Tag>}
            <Tag>{isCustom ? x.custom : x.subdomain}</Tag>
          </div>
          <div className="dim" style={{ fontSize: 12.5, marginTop: 4 }}>
            {x.added(formatDate(d.createdAt))}{d.verifiedAt ? x.verifiedOn(formatDate(d.verifiedAt)) : ''}
          </div>
        </div>
        <StatusPill status={d.verificationStatus} pulse={pending} label={d.verificationStatus === 'VERIFIED' ? x.statusVerified : d.verificationStatus === 'FAILED' ? x.statusFailed : x.statusPending} />
        <StatusPill status={d.isActive ? 'ACTIVE' : 'INACTIVE'} label={d.isActive ? x.live : x.offline} />
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 18, flexWrap: 'wrap', marginTop: 14, paddingTop: 14, borderTop: '1px solid var(--line)' }}>
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
          <span className="dim">{x.certificate}</span>
          <Select<SslStatus>
            size="small"
            value={d.sslStatus}
            style={{ width: 110 }}
            aria-label={x.certificateFor(d.domain)}
            loading={setSsl.isPending}
            onChange={(sslStatus) => setSsl.mutate({ domainId: d.id, sslStatus }, { onSuccess: () => message.success(x.certRecorded), onError: (e) => message.error(errorMessage(e)) })}
            options={(['PENDING', 'ACTIVE', 'FAILED'] as const).map((k) => ({ value: k, label: x.ssl[k] }))}
          />
        </label>
        {isCustom && !pending && (
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
            <Tooltip title={d.isPrimary ? x.makeOtherPrimary : undefined}>
              <Switch size="small" checked={d.isActive} disabled={d.isPrimary} loading={update.isPending} onChange={(on) => patch({ isActive: on }, on ? x.isLive(d.domain) : x.takenOffline(d.domain))} />
            </Tooltip>
            {x.serving}
          </label>
        )}
        {d.isActive && !d.isPrimary && (
          <Button size="small" icon={<StarFilled />} onClick={() => patch({ isPrimary: true }, x.nowPrimary(d.domain))}>{x.makePrimary}</Button>
        )}
        <span style={{ flex: 1 }} />
        {pending && (
          <>
            <Button size="small" type="text" onClick={() => setShowDns((s) => !s)}>{showDns ? x.hideDns : x.showDns}</Button>
            <Button size="small" type="primary" icon={<ReloadOutlined />} loading={verify.isPending} onClick={onVerify}>{x.verify}</Button>
          </>
        )}
      </div>

      <AnimatePresence initial={false}>
        {pending && showDns && (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} style={{ overflow: 'hidden' }}>
            <div style={{ paddingTop: 14 }}><DnsInstructions domain={d} /></div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

/** Super Admin domain management for one tenant: the full custom-domain lifecycle. */
export function TenantDomainsPanel({ tenantId, tenantName, domains }: { tenantId: string; tenantName: string; domains: Domain[] }) {
  const add = useAddTenantDomain(tenantId);
  const { message } = App.useApp();
  const { t } = useI18n();
  const x = t.admin.domains;
  const [open, setOpen] = useState(false);
  const [form] = Form.useForm<{ domain: string }>();

  const submit = async () => {
    const { domain } = await form.validateFields();
    try {
      await add.mutateAsync(domain.trim());
      message.success(x.addedToast);
      setOpen(false);
      form.resetFields();
    } catch (e) {
      message.error(errorMessage(e));
    }
  };

  return (
    <GlassCard
      title={x.title}
      extra={<Button size="small" type="primary" icon={<PlusOutlined />} onClick={() => setOpen(true)}>{x.addCustom}</Button>}
    >
      {domains.length === 0 ? (
        <Empty description={x.none} image={Empty.PRESENTED_IMAGE_SIMPLE} />
      ) : (
        <div style={{ display: 'grid', gap: 12 }}>
          {domains.map((d, i) => <DomainRow key={d.id} tenantId={tenantId} d={d} index={i} />)}
        </div>
      )}

      <Modal open={open} title={x.connect(tenantName)} okText={x.add} onOk={submit} okButtonProps={{ loading: add.isPending }} onCancel={() => setOpen(false)} destroyOnHidden>
        <ol style={{ listStyle: 'none', padding: 0, margin: '4px 0 18px', display: 'grid', gap: 10 }}>
          {x.flow.map((s, i) => (
            <li key={s} style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
              <span style={{ width: 26, height: 26, borderRadius: 9, display: 'grid', placeItems: 'center', fontSize: 12.5, fontWeight: 700, background: 'rgb(var(--violet-rgb) / 0.18)', color: 'var(--c-violet-soft)' }}>{i + 1}</span>
              <span>{s}</span>
            </li>
          ))}
        </ol>
        <Form form={form} layout="vertical">
          <Form.Item name="domain" label={x.domain} rules={[{ required: true, max: 253 }]} extra={x.domainHint}>
            <Input className="mono" placeholder="chit.business.com" autoFocus />
          </Form.Item>
        </Form>
      </Modal>
    </GlassCard>
  );
}
