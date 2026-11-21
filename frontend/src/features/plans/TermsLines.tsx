'use client';

import { ArrowUpOutlined, DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import { Button, Form, Input, Tooltip } from 'antd';
import { useI18n } from '@/i18n';

export const MAX_TERMS = 30;

/** Trimmed, non-empty lines. */
export const termLines = (xs: (string | undefined | null)[] | undefined) => (xs ?? []).map((l) => (l ?? '').trim()).filter(Boolean);

/** One language's numbered terms inside a Form: editable lines, add / remove / move up. */
export function TermsLines({ name, lang }: { name: 'termsTa' | 'termsEn'; lang: 'ta' | 'en' }) {
  const { t } = useI18n();
  const b = t.builder;
  return (
    <Form.List name={name}>
      {(fields, { add, remove, move }) => (
        <div style={{ display: 'grid', gap: 8 }} lang={lang}>
          {!fields.length && <div className="dim" style={{ fontSize: 13 }}>{b.noLines}</div>}
          {fields.map((f, i) => (
            <div key={f.key} style={{ display: 'grid', gridTemplateColumns: '28px 1fr auto', gap: 8, alignItems: 'start' }}>
              <span style={{ width: 26, height: 26, marginTop: 4, borderRadius: '50%', display: 'grid', placeItems: 'center', fontSize: 12.5, fontWeight: 800, background: 'radial-gradient(circle at 35% 30%, #fef3c7, #f59e0b 70%)', color: '#7c2d12' }}>{i + 1}</span>
              <Form.Item name={f.name} style={{ marginBottom: 0 }} rules={[{ max: 500 }]}>
                <Input.TextArea autoSize={{ minRows: 1, maxRows: 4 }} placeholder={b.linePlaceholder(i + 1)} aria-label={b.linePlaceholder(i + 1)} />
              </Form.Item>
              <span style={{ display: 'inline-flex' }}>
                <Tooltip title={b.moveUp}><Button type="text" size="small" icon={<ArrowUpOutlined />} disabled={i === 0} onClick={() => move(i, i - 1)} aria-label={b.moveUp} /></Tooltip>
                <Button type="text" size="small" danger icon={<DeleteOutlined />} onClick={() => remove(f.name)} aria-label={b.removeLine(i + 1)} />
              </span>
            </div>
          ))}
          <Button icon={<PlusOutlined />} onClick={() => add('')} disabled={fields.length >= MAX_TERMS} style={{ justifySelf: 'start' }}>{b.addLine}</Button>
        </div>
      )}
    </Form.List>
  );
}
