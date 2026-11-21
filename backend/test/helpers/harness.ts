import { INestApplication } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/bootstrap';
import { DNS_TXT_RESOLVER } from '../../src/modules/domains/domain.service';
import { EMAIL_PROVIDER, MemoryEmailProvider } from '../../src/email/providers';
import { TEST_OWNER_DB_URL } from '../setup/env';

export const PLATFORM_HOST = 'app.platform.test';
export const tenantHost = (slug: string) => `${slug}.platform.test`;
export const API = '/api/v1';

/** Fake DNS: tests publish TXT records here. */
export const fakeDns = new Map<string, string[]>();

export interface Harness {
  app: INestApplication;
  http: () => ReturnType<typeof request>;
  /** Owner connection (bypasses RLS) - for test setup/assertions only. */
  owner: PrismaClient;
  close: () => Promise<void>;
}

export async function createHarness(): Promise<Harness> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(DNS_TXT_RESOLVER)
    .useValue(async (name: string) => {
      const v = fakeDns.get(name);
      if (!v) throw Object.assign(new Error('ENOTFOUND'), { code: 'ENOTFOUND' });
      return v.map((s) => [s]);
    })
    .compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>({ bufferLogs: true });
  configureApp(app);
  await app.init();
  const owner = new PrismaClient({ datasources: { db: { url: TEST_OWNER_DB_URL } } });
  return {
    app,
    http: () => request(app.getHttpServer()),
    owner,
    close: async () => {
      await owner.$disconnect();
      await app.close();
    },
  };
}

export const uniq = (prefix: string) => `${prefix}-${randomBytes(4).toString('hex')}`;

export async function createSuperAdmin(owner: PrismaClient) {
  const email = `${uniq('sa')}@platform.test`;
  const password = 'SuperAdmin!2345';
  await owner.platformUser.create({
    data: {
      name: 'Super Admin',
      email,
      passwordHash: await argon2.hash(password, { type: argon2.argon2id }),
      platformRole: 'SUPER_ADMIN',
    },
  });
  return { email, password };
}

export async function login(h: Harness, host: string, email: string, password: string, extraHeaders: Record<string, string> = {}) {
  const res = await h.http().post(`${API}/auth/login`).set('Host', host).set(extraHeaders).send({ email, password });
  return {
    status: res.status,
    accessToken: res.body.accessToken as string,
    refreshCookie: extractCookie(res.headers['set-cookie']),
    body: res.body,
  };
}

export function extractCookie(setCookie: string | string[] | undefined): string | undefined {
  const list = Array.isArray(setCookie) ? setCookie : setCookie ? [setCookie] : [];
  const c = list.find((s) => s.startsWith('gc_rt='));
  return c?.split(';')[0];
}

export async function platformToken(h: Harness) {
  const sa = await createSuperAdmin(h.owner);
  const r = await login(h, PLATFORM_HOST, sa.email, sa.password);
  if (r.status !== 200) throw new Error(`super admin login failed: ${JSON.stringify(r.body)}`);
  return r.accessToken;
}

export interface TestTenant {
  id: string;
  slug: string;
  host: string;
  adminEmail: string;
  adminPassword: string;
  adminToken: string;
}

export async function provisionTenant(h: Harness, saToken: string, slug = uniq('t')): Promise<TestTenant> {
  const adminEmail = `admin@${slug}.test`;
  const adminPassword = 'TenantAdmin!2345';
  const res = await h
    .http()
    .post(`${API}/platform/tenants`)
    .set('Host', PLATFORM_HOST)
    .auth(saToken, { type: 'bearer' })
    .send({ tenantName: `Business ${slug}`, tenantSlug: slug, admin: { name: 'Admin', email: adminEmail, password: adminPassword } });
  if (res.status !== 201) throw new Error(`provision failed: ${res.status} ${JSON.stringify(res.body)}`);
  const host = tenantHost(slug);
  const l = await login(h, host, adminEmail, adminPassword);
  return { id: res.body.id, slug, host, adminEmail, adminPassword, adminToken: l.accessToken };
}

/** Adds a staff member with the named role and returns their token on the tenant host. */
export async function addStaff(h: Harness, t: TestTenant, roleName: string) {
  const roles = await h.http().get(`${API}/tenant/roles`).set('Host', t.host).auth(t.adminToken, { type: 'bearer' });
  const role = (roles.body as { id: string; roleName: string }[]).find((r) => r.roleName === roleName);
  if (!role) throw new Error(`role ${roleName} not found`);
  const email = `${uniq('staff')}@${t.slug}.test`;
  const password = 'StaffMember!2345';
  const res = await h
    .http()
    .post(`${API}/tenant/staff`)
    .set('Host', t.host)
    .auth(t.adminToken, { type: 'bearer' })
    .send({ name: 'Staff', email, password, roleId: role.id });
  if (res.status !== 201) throw new Error(`addStaff failed: ${JSON.stringify(res.body)}`);
  const l = await login(h, t.host, email, password);
  return { membershipId: res.body.id as string, email, password, token: l.accessToken, roleId: role.id };
}

// ---------------------------------------------------------------- phase 2 helpers

export function mailbox(h: Harness): MemoryEmailProvider {
  return h.app.get(EMAIL_PROVIDER) as MemoryEmailProvider;
}

/** Extracts the 6-digit code from the most recent OTP email to `email`. */
export function lastOtp(h: Harness, email: string): string {
  const msg = [...mailbox(h).sent].reverse().find((m) => m.to === email.toLowerCase() && m.subject === 'Verify your email address');
  if (!msg) throw new Error(`no OTP email for ${email}`);
  const m = msg.text.match(/verification code is: ([\d ]+)/);
  return m![1]!.replace(/\s/g, '');
}

export function lastResetToken(h: Harness, email: string): string {
  const msg = [...mailbox(h).sent].reverse().find((m) => m.to === email.toLowerCase() && m.subject === 'Reset your password');
  if (!msg) throw new Error(`no reset email for ${email}`);
  return new URL(msg.text.match(/Choose a new password: (\S+)/)![1]!).searchParams.get('token')!;
}

export async function setTenantSettings(h: Harness, t: TestTenant, patch: Record<string, unknown>) {
  const r = await h.http().patch(`${API}/tenant/settings`).set('Host', t.host).auth(t.adminToken, { type: 'bearer' }).send(patch);
  if (r.status !== 200) throw new Error(`settings failed: ${JSON.stringify(r.body)}`);
}

export const CUSTOMER_PASSWORD = 'Customer!2345';

/** A fresh Indian-style mobile number: mobile numbers are unique per business. */
export function uniqueMobile() {
  return `+91 9${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`;
}

export function registerCustomer(h: Harness, host: string, overrides: Record<string, unknown> = {}, headers: Record<string, string> = {}) {
  return h
    .http()
    .post(`${API}/auth/register`)
    .set('Host', host)
    .set(headers)
    .send({ name: 'Priya Raman', email: `${uniq('cust')}@mail.test`, mobileNumber: uniqueMobile(), password: CUSTOMER_PASSWORD, city: 'Sivakasi', ...overrides });
}

export function customerLogin(h: Harness, host: string, email: string, password = CUSTOMER_PASSWORD, headers: Record<string, string> = {}) {
  return h.http().post(`${API}/auth/login`).set('Host', host).set(headers).send({ email, password, accountType: 'customer' });
}
