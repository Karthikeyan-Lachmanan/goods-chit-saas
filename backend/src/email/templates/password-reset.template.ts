import { escapeHtml, LayoutData, RenderedEmail, renderLayout } from './layout';

export interface PasswordResetEmailData extends LayoutData {
  recipientName: string;
  resetUrl: string;
  expiryMinutes: number;
}

export function renderPasswordResetEmail(d: PasswordResetEmailData): RenderedEmail {
  const bodyHtml = `
<p style="margin:0 0 14px;font-size:15px">Hello ${escapeHtml(d.recipientName)},</p>
<p style="margin:0 0 20px;font-size:15px;line-height:1.55">We received a request to reset your password for <strong>${escapeHtml(d.tenantName)}</strong>.</p>
<p style="margin:0 0 22px"><a href="${escapeHtml(d.resetUrl)}" style="display:inline-block;background:#0f172a;color:#ffffff;text-decoration:none;padding:12px 22px;border-radius:10px;font-weight:600">Choose a new password</a></p>
<p style="margin:0 0 6px;font-size:13px;color:#64748b">This link expires in ${d.expiryMinutes} minutes and can be used once.</p>
<p style="margin:0;font-size:13px;color:#64748b">If you didn't ask for this, you can ignore this email. Your password won't change.</p>`;
  const bodyText = `Hello ${d.recipientName},

We received a request to reset your password for ${d.tenantName}.

Choose a new password: ${d.resetUrl}

This link expires in ${d.expiryMinutes} minutes and can be used once.
If you didn't ask for this, you can ignore this email.`;
  const { html, text } = renderLayout({ ...d, preheader: 'Reset your password' }, bodyHtml, bodyText);
  return { subject: 'Reset your password', html, text };
}
