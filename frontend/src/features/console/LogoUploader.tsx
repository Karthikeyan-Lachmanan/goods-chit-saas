'use client';

import { DeleteOutlined, UploadOutlined } from '@ant-design/icons';
import { App, Button, Popconfirm } from 'antd';
import { useRef } from 'react';
import { LogoImage } from '@/components/common/BrandMark';
import { useI18n } from '@/i18n';
import { errorMessage } from '@/services/api/client';
import { useRemoveLogo, useUploadLogo } from './console-api';

const ACCEPT = ['image/png', 'image/jpeg', 'image/webp'];
const MAX_INPUT_BYTES = 10 * 1024 * 1024;
/** Must stay under the server limit (64 KB decoded). */
const MAX_OUTPUT_BYTES = 60 * 1024;

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

function toDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

/**
 * Shrinks the picked image in the browser (fits inside 256px, WebP, transparency kept)
 * so only a few KB are stored in the database. Steps down size/quality until it fits.
 */
async function shrink(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  try {
    for (const side of [256, 192, 128]) {
      const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const ctx = canvas.getContext('2d')!;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      for (const q of [0.9, 0.75, 0.6]) {
        // Browsers that cannot encode WebP fall back to PNG, which the server also accepts.
        const blob = await toBlob(canvas, 'image/webp', q);
        if (blob && blob.size <= MAX_OUTPUT_BYTES) return toDataUrl(blob);
      }
    }
  } finally {
    bitmap.close();
  }
  throw new Error('too-large');
}

/** Logo picker for Settings → Branding: saves immediately, separate from the settings form. */
export function LogoUploader({ logoUrl, disabled }: { logoUrl: string | null; disabled: boolean }) {
  const { t } = useI18n();
  const x = t.settings;
  const { message } = App.useApp();
  const input = useRef<HTMLInputElement>(null);
  const upload = useUploadLogo();
  const remove = useRemoveLogo();

  const onPick = async (file: File | undefined) => {
    if (input.current) input.current.value = '';
    if (!file) return;
    if (!ACCEPT.includes(file.type)) return void message.error(x.logoInvalid);
    if (file.size > MAX_INPUT_BYTES) return void message.error(x.logoTooLarge);
    try {
      const data = await shrink(file);
      await upload.mutateAsync(data);
      message.success(x.logoSaved);
    } catch (e) {
      message.error(e instanceof Error && e.message === 'too-large' ? x.logoTooLarge : errorMessage(e));
    }
  };

  const onRemove = async () => {
    try {
      await remove.mutateAsync();
      message.success(x.logoRemoved);
    } catch (e) {
      message.error(errorMessage(e));
    }
  };

  return (
    <div style={{ display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap', padding: 14, marginBottom: 18, borderRadius: 16, background: 'var(--surface-1)', border: '1px solid var(--line)' }}>
      <span style={{ display: 'grid', placeItems: 'center', width: 76, height: 76, borderRadius: 18, background: 'var(--surface-2)', border: '1px dashed var(--line-strong)' }}>
        <LogoImage src={logoUrl} size={60} alt={x.logo} />
      </span>
      <div style={{ flex: '1 1 200px', minWidth: 0 }}>
        <div style={{ fontWeight: 600 }}>{x.logo}</div>
        <div className="dim" style={{ fontSize: 12.5, margin: '2px 0 10px' }}>{x.logoHint}</div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <Button icon={<UploadOutlined />} loading={upload.isPending} disabled={disabled || remove.isPending} onClick={() => input.current?.click()}>
            {logoUrl ? x.changeLogo : x.uploadLogo}
          </Button>
          {logoUrl && (
            <Popconfirm title={x.removeLogo} onConfirm={onRemove} disabled={disabled}>
              <Button danger type="text" icon={<DeleteOutlined />} loading={remove.isPending} disabled={disabled || upload.isPending}>{x.removeLogo}</Button>
            </Popconfirm>
          )}
        </div>
      </div>
      <input ref={input} type="file" accept={ACCEPT.join(',')} hidden onChange={(e) => onPick(e.target.files?.[0])} />
    </div>
  );
}
