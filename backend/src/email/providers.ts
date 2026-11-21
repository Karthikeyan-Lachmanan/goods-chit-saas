import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import nodemailer from 'nodemailer';

export interface OutgoingEmail {
  to: string;
  subject: string;
  html: string;
  text: string;
  /** Stable id for logging / provider idempotency; never contains secrets. */
  reference: string;
}

export interface EmailProvider {
  readonly name: string;
  send(msg: OutgoingEmail, from: { name: string; address: string }): Promise<{ messageId: string }>;
}

/** Development: writes each email to disk so it can be opened in a browser. Never sends. */
export class OutboxEmailProvider implements EmailProvider {
  readonly name = 'outbox';
  constructor(private readonly dir: string) {}

  async send(msg: OutgoingEmail, from: { name: string; address: string }) {
    await mkdir(this.dir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const safeTo = msg.to.replace(/[^a-z0-9@._-]/gi, '_');
    const base = path.join(this.dir, `${stamp}_${safeTo}`);
    await writeFile(`${base}.html`, msg.html, 'utf8');
    await writeFile(`${base}.txt`, `From: ${from.name} <${from.address}>\nTo: ${msg.to}\nSubject: ${msg.subject}\n\n${msg.text}`, 'utf8');
    return { messageId: path.basename(base) };
  }
}

/** Production: any SMTP relay (SES, SendGrid, Postmark, Mailgun... all expose SMTP). */
export class SmtpEmailProvider implements EmailProvider {
  readonly name = 'smtp';
  private readonly transport: nodemailer.Transporter;
  constructor(url: string) {
    this.transport = nodemailer.createTransport(url);
  }

  async send(msg: OutgoingEmail, from: { name: string; address: string }) {
    const info = await this.transport.sendMail({
      from: { name: from.name, address: from.address },
      to: msg.to,
      subject: msg.subject,
      html: msg.html,
      text: msg.text,
      headers: { 'X-Entity-Ref-ID': msg.reference },
    });
    return { messageId: String(info.messageId) };
  }
}

/** Tests: keeps messages in memory and can simulate provider outages. */
export class MemoryEmailProvider implements EmailProvider {
  readonly name = 'memory';
  readonly sent: (OutgoingEmail & { at: Date })[] = [];
  /** Number of upcoming sends that should fail. */
  failNext = 0;

  async send(msg: OutgoingEmail) {
    if (this.failNext > 0) {
      this.failNext -= 1;
      throw new Error('Simulated provider outage');
    }
    this.sent.push({ ...msg, at: new Date() });
    return { messageId: `mem-${this.sent.length}` };
  }

  lastTo(to: string) {
    return [...this.sent].reverse().find((m) => m.to === to.toLowerCase());
  }
}

export const EMAIL_PROVIDER = Symbol('EMAIL_PROVIDER');
