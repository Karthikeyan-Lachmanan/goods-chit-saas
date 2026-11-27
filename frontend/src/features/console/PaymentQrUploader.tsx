'use client';

import { DeleteOutlined, QrcodeOutlined, UploadOutlined } from '@ant-design/icons';
import { App, Button, Popconfirm } from 'antd';
import { useRef } from 'react';
import { useI18n } from '@/i18n';
import { errorMessage } from '@/services/api/client';
import { useRemovePaymentQr, useUploadPaymentQr } from './console-api';

const ACCEPT = ['image/png', 'image/jpeg', 'image/webp'];
const MAX_INPUT_BYTES = 10 * 1024 * 1024;
/** Must stay under the server limit (72 KB decoded). */
const MAX_OUTPUT_BYTES = 70 * 1024;

function toBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob | null> {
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
 * Resizes the QR in the browser. Lossless PNG first (keeps the code's edges sharp so it
 * scans reliably), then high-quality WebP for photos of QR standees, stepping down in size.
 */
async function shrink(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  try {
    for (const side of [720, 560, 420]) {
      const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const ctx = canvas.getContext('2d')!;
      // White behind transparent QR images, so dark modules stay readable on any page theme.
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const png = await toBlob(canvas, 'image/png');
      if (png && png.size <= MAX_OUTPUT_BYTES) return toDataUrl(png);
      for (const q of [0.92, 0.82]) {
        const blob = await toBlob(canvas, 'image/webp', q);
        if (blob && blob.size <= MAX_OUTPUT_BYTES) return toDataUrl(blob);
      }
    }
  } finally {
    bitmap.close();
  }
  throw new Error('too-large');
}

/** Payment QR picker for Settings → Customer payments: saves immediately, separate from the settings form. */
export function PaymentQrUploader({ qrUrl, disabled }: { qrUrl: string | null; disabled: boolean }) {
  const { t } = useI18n();
  const x = t.settings;
  const { message } = App.useApp();
  const input = useRef<HTMLInputElement>(null);
  const upload = useUploadPaymentQr();
  const remove = useRemovePaymentQr();

  const onPick = async (file: File | undefined) => {
    if (input.current) input.current.value = '';
    if (!file) return;
    if (!ACCEPT.includes(file.type)) return void message.error(x.logoInvalid);
    if (file.size > MAX_INPUT_BYTES) return void message.error(x.logoTooLarge);
    try {
      await upload.mutateAsync(await shrink(file));
      message.success(x.qrSaved);
    } catch (e) {
      message.error(e instanceof Error && e.message === 'too-large' ? x.logoTooLarge : errorMessage(e));
    }
  };

  const onRemove = async () => {
    try {
      await remove.mutateAsync();
      message.success(x.qrRemoved);
    } catch (e) {
      message.error(errorMessage(e));
    }
  };

  return (
    <div style={{ display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap', padding: 14, marginBottom: 18, borderRadius: 16, background: 'var(--surface-1)', border: '1px solid var(--line)' }}>
      <span style={{ display: 'grid', placeItems: 'center', width: 96, height: 96, borderRadius: 14, background: '#fff', border: '1px dashed var(--line-strong)', overflow: 'hidden', flexShrink: 0 }}>
        {qrUrl
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={qrUrl} alt={x.paymentQr} style={{ width: 88, height: 88, objectFit: 'contain' }} />
          : <QrcodeOutlined style={{ fontSize: 36, color: '#94a3b8' }} />}
      </span>
      <div style={{ flex: '1 1 200px', minWidth: 0 }}>
        <div style={{ fontWeight: 600 }}>{x.paymentQr}</div>
        <div className="dim" style={{ fontSize: 12.5, margin: '2px 0 10px' }}>{x.paymentQrHint}</div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <Button icon={<UploadOutlined />} loading={upload.isPending} disabled={disabled || remove.isPending} onClick={() => input.current?.click()}>
            {qrUrl ? x.changeQr : x.uploadQr}
          </Button>
          {qrUrl && (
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
