'use client';

import { TranslationOutlined } from '@ant-design/icons';
import { Segmented, Tooltip } from 'antd';
import { useI18n, type Locale } from '@/i18n';

/** EN / தமிழ் toggle. The choice is remembered on this device. */
export function LanguageSwitch({ size = 'middle' }: { size?: 'small' | 'middle' }) {
  const { locale, setLocale, t } = useI18n();
  return (
    <Tooltip title={t.common.language}>
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
        <TranslationOutlined className="dim" aria-hidden />
        <Segmented<Locale>
          size={size}
          value={locale}
          onChange={setLocale}
          aria-label={t.common.language}
          options={[{ value: 'en', label: 'EN' }, { value: 'ta', label: 'தமிழ்' }]}
        />
      </span>
    </Tooltip>
  );
}
