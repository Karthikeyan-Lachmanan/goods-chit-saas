import { escapeHtml, LayoutData, RenderedEmail, renderLayout } from './layout';

export interface OtpEmailData extends LayoutData {
  customerName: string;
  otp: string;
  expiryMinutes: number;
}

/** Email verification OTP (spec 4.4 wording). */
export function renderOtpEmail(d: OtpEmailData): RenderedEmail {
  const spaced = d.otp.split('').join(' ');
  const bodyHtml = `
<p style="margin:0 0 14px;font-size:15px">Hello ${escapeHtml(d.customerName)},</p>
<p style="margin:0 0 18px;font-size:15px;line-height:1.55">You requested to verify your email address for <strong>${escapeHtml(d.tenantName)}</strong>.</p>
<p style="margin:0 0 8px;font-size:13px;color:#64748b">Your verification code is:</p>
<p style="margin:0 0 18px;font-size:32px;font-weight:700;letter-spacing:8px;font-family:Consolas,Menlo,monospace">${escapeHtml(d.otp)}</p>
<p style="margin:0 0 6px;font-size:14px">This code expires in ${d.expiryMinutes} minutes.</p>
<p style="margin:0;font-size:14px;color:#b91c1c">Please do not share this code with anyone.</p>
<p style="margin:22px 0 0;font-size:14px">Thank you,<br>${escapeHtml(d.platformName)}</p>`;
  const bodyText = `Hello ${d.customerName},

You requested to verify your email address for ${d.tenantName}.

Your verification code is: ${spaced}

This code expires in ${d.expiryMinutes} minutes.
Please do not share this code with anyone.

Thank you,
${d.platformName}`;
  const { html, text } = renderLayout({ ...d, preheader: `Your ${d.tenantName} verification code` }, bodyHtml, bodyText);
  return { subject: 'Verify your email address', html, text };
}
