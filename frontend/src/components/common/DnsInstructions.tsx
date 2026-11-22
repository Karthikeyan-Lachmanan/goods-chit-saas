'use client';

import { InfoCircleOutlined } from '@ant-design/icons';
import { Typography } from 'antd';
import type { Domain } from '@/types/api';
import { useI18n } from '@/i18n';

/** The TXT record a tenant must publish to prove domain ownership, with copy buttons. */
export function DnsInstructions({ domain }: { domain: Domain }) {
  const { t } = useI18n();
  const x = t.admin.dns;
  const i = domain.verificationInstructions;
  if (!i) return null;
  const rows: [string, string, boolean][] = [
    [x.type, i.recordType, false],
    [x.name, i.recordName, true],
    [x.value, i.recordValue, true],
  ];
  return (
    <div style={{ borderRadius: 16, padding: 18, background: 'rgb(var(--violet-rgb) / 0.07)', border: '1px solid rgb(var(--violet-rgb) / 0.25)' }}>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', fontWeight: 700, marginBottom: 12 }}>
        <InfoCircleOutlined style={{ color: 'var(--c-violet)' }} /> {x.title}
      </div>
      <div style={{ display: 'grid', gap: 8 }}>
        {rows.map(([k, v, copy]) => (
          <div key={k} style={{ display: 'grid', gridTemplateColumns: '110px 1fr', gap: 12, alignItems: 'center' }}>
            <span className="dim" style={{ fontSize: 12.5 }}>{k}</span>
            <Typography.Text copyable={copy ? { text: v } : false} className="mono" style={{ fontSize: 12.5, wordBreak: 'break-all', background: 'var(--surface-2)', padding: '6px 10px', borderRadius: 8 }}>
              {v}
            </Typography.Text>
          </div>
        ))}
      </div>
      <div className="dim" style={{ fontSize: 12.5, marginTop: 12 }}>{x.hint}</div>
    </div>
  );
}
