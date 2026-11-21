'use client';

import { ArrowRightOutlined, ShopOutlined } from '@ant-design/icons';
import { Button, Form, Input } from 'antd';
import { useRouter } from 'next/navigation';
import { useI18n } from '@/i18n';

const SLUG = /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/;

/** Central portal: pick a business by its workspace ID before registering or signing in. */
export function FindBusiness({ action }: { action: 'register' | 'login' }) {
  const router = useRouter();
  const { t } = useI18n();
  const f = t.auth.find;
  return (
    <Form
      layout="vertical"
      requiredMark={false}
      size="large"
      onFinish={(v: { slug: string }) => {
        const slug = v.slug.trim().toLowerCase();
        router.push(action === 'register' ? `/register/${slug}` : `/portal/login?workspace=${slug}`);
      }}
    >
      <Form.Item
        name="slug"
        label={f.businessId}
        extra={f.hint}
        rules={[{ required: true, message: f.required }, { pattern: SLUG, message: f.pattern }]}
      >
        <Input prefix={<ShopOutlined className="dim" />} placeholder="business-id" autoFocus autoCapitalize="none" />
      </Form.Item>
      <Button type="primary" htmlType="submit" block icon={<ArrowRightOutlined />} iconPlacement="end" style={{ height: 50 }}>
        {t.auth.continue}
      </Button>
    </Form>
  );
}
