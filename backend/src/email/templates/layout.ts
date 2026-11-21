/**
 * The single common email template used for every tenant and domain (spec 4.4).
 * Only the dynamic content changes: platform name, tenant name, brand colour,
 * the body block and the support contact. All dynamic values are HTML-escaped.
 */
export interface LayoutData {
  platformName: string;
  tenantName: string;
  /** Tenant brand colour (#rrggbb); falls back to the platform colour. */
  brandColor?: string | null;
  preheader: string;
  supportEmail?: string | null;
  supportPhone?: string | null;
}

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

const HEX = /^#[0-9a-fA-F]{6}$/;

export function escapeHtml(v: string): string {
  return v.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

export function renderLayout(d: LayoutData, bodyHtml: string, bodyText: string): { html: string; text: string } {
  const brand = d.brandColor && HEX.test(d.brandColor) ? d.brandColor : '#7c5cff';
  const support = [d.supportEmail, d.supportPhone].filter(Boolean) as string[];
  const supportHtml = support.length
    ? `<p style="margin:24px 0 0;font-size:13px;color:#64748b">Need help? Contact ${escapeHtml(d.tenantName)} at ${support.map(escapeHtml).join(' · ')}.</p>`
    : '';
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(d.tenantName)}</title></head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#0f172a">
<span style="display:none;max-height:0;overflow:hidden;opacity:0">${escapeHtml(d.preheader)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9;padding:32px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 10px 30px rgba(15,23,42,0.08)">
<tr><td style="background:${brand};padding:22px 28px;color:#ffffff;font-size:18px;font-weight:700">${escapeHtml(d.tenantName)}</td></tr>
<tr><td style="padding:28px">${bodyHtml}${supportHtml}</td></tr>
<tr><td style="padding:16px 28px;background:#f8fafc;font-size:12px;color:#94a3b8">Sent by ${escapeHtml(d.platformName)} on behalf of ${escapeHtml(d.tenantName)}.</td></tr>
</table></td></tr></table></body></html>`;
  const text = `${d.tenantName}\n\n${bodyText}${support.length ? `\n\nNeed help? Contact ${d.tenantName} at ${support.join(' / ')}.` : ''}\n\n-- \nSent by ${d.platformName} on behalf of ${d.tenantName}.`;
  return { html, text };
}
