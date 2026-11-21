'use client';

import { EnvironmentOutlined, LockOutlined, MailOutlined, PhoneOutlined, UserOutlined } from '@ant-design/icons';
import { Col, Collapse, Form, Input, Row } from 'antd';
import { useI18n } from '@/i18n';

/** Customer registration fields, shared by /register and the /join wizard. */
export function RegisterFields({ autoFocus = true }: { autoFocus?: boolean }) {
  const { t } = useI18n();
  const f = t.auth.fields;
  return (
    <>
      <Form.Item name="name" label={f.name} rules={[{ required: true, whitespace: true, max: 200 }]}>
        <Input prefix={<UserOutlined className="dim" />} autoComplete="name" autoFocus={autoFocus} />
      </Form.Item>
      <Row gutter={14}>
        <Col xs={24} sm={12}>
          <Form.Item name="email" label={t.auth.email} rules={[{ required: true, type: 'email', message: t.auth.emailInvalid }]}>
            <Input prefix={<MailOutlined className="dim" />} autoComplete="email" inputMode="email" />
          </Form.Item>
        </Col>
        <Col xs={24} sm={12}>
          <Form.Item name="mobileNumber" label={f.mobile} rules={[{ required: true, message: f.mobileRequired }, { pattern: /^\+?[0-9][0-9 -]{6,18}[0-9]$/, message: f.mobileInvalid }]}>
            <Input prefix={<PhoneOutlined className="dim" />} autoComplete="tel" inputMode="tel" placeholder="+91 98765 43210" />
          </Form.Item>
        </Col>
        <Col xs={24} sm={12}>
          <Form.Item name="password" label={t.auth.password} rules={[{ required: true, message: f.choosePassword }, { min: 10, message: f.atLeast10 }, { max: 200 }]} hasFeedback>
            <Input.Password prefix={<LockOutlined className="dim" />} autoComplete="new-password" />
          </Form.Item>
        </Col>
        <Col xs={24} sm={12}>
          <Form.Item
            name="confirm"
            label={f.confirm}
            dependencies={['password']}
            hasFeedback
            rules={[
              { required: true, message: f.confirmRequired },
              ({ getFieldValue }) => ({ validator: (_, v) => (!v || getFieldValue('password') === v ? Promise.resolve() : Promise.reject(new Error(f.mismatch))) }),
            ]}
          >
            <Input.Password prefix={<LockOutlined className="dim" />} autoComplete="new-password" />
          </Form.Item>
        </Col>
      </Row>
      <Collapse
        ghost
        style={{ margin: '-6px -16px 14px' }}
        items={[
          {
            key: 'address',
            label: <span className="dim"><EnvironmentOutlined /> {f.address}</span>,
            children: (
              <Row gutter={14}>
                <Col span={24}><Form.Item name="address" label={f.addressLine} rules={[{ max: 500 }]}><Input.TextArea rows={2} autoComplete="street-address" /></Form.Item></Col>
                <Col xs={24} sm={8}><Form.Item name="city" label={f.city} rules={[{ max: 100 }]}><Input autoComplete="address-level2" /></Form.Item></Col>
                <Col xs={24} sm={8}><Form.Item name="state" label={f.state} rules={[{ max: 100 }]}><Input autoComplete="address-level1" /></Form.Item></Col>
                <Col xs={24} sm={8}><Form.Item name="postalCode" label={f.pin} rules={[{ max: 20 }]}><Input autoComplete="postal-code" inputMode="numeric" /></Form.Item></Col>
              </Row>
            ),
          },
        ]}
      />
    </>
  );
}
