/**
 * Seeds the 2026-27 cracker chit plans (Glow, Spark, Shine, Blaster, Grand Blaster)
 * for one tenant, then publishes them. Goes through GoodsPlansService, so the same
 * validation, audit log and master-terms rules as the admin UI apply.
 *
 * Scheme: 9 monthly EMIs due on the 8th (Dec 2026 - Aug 2027), 1 EMI free as bonus,
 * crackers delivered in the last week of August 2027.
 *
 * Idempotent: a plan whose name already exists (not archived) is skipped.
 *
 * Usage (PowerShell, from backend/):
 *   $env:DATABASE_URL = "<neon connection string>"
 *   $env:TENANT_SLUG = "<vstar tenant slug>"   # required; run once without it to list tenants
 *   $env:WHATSAPP_NUMBER = "<shop whatsapp>"   # optional; default: tenant contact phone, else VStar's 70102 84789
 *   $env:DRY_RUN = "1"                         # optional; validate only, write nothing
 *   npm run seed:vstar-plans
 *   Remove-Item Env:DATABASE_URL, Env:TENANT_SLUG, Env:WHATSAPP_NUMBER, Env:DRY_RUN -ErrorAction SilentlyContinue
 */
import '../src/load-env';
import { PrismaService } from '../src/database/prisma.service';
import { AuditService } from '../src/modules/audit-logs/audit.service';
import { GoodsPlansService } from '../src/modules/goods-plans/goods-plans.service';
import { evaluatePlan, PlanConfig, PlanTerms } from '../src/modules/goods-plans/plan-engine';
import type { AuthContext } from '../src/common/types/request-context';

const TIERS = [
  { name: 'Glow', emi: 300 },
  { name: 'Spark', emi: 500 },
  { name: 'Shine', emi: 1000 },
  { name: 'Blaster', emi: 1500 },
  { name: 'Grand Blaster', emi: 2000 },
];
const MONTHS = 9;
const FIRST_DUE = '2026-12-08';
const CATEGORY = 'Crackers Chit 2026-27';

const inr = (n: number) => `₹${n.toLocaleString('en-IN')}`;

function terms(whatsapp: string | null): PlanTerms {
  const waEn = whatsapp ? `our WhatsApp number ${whatsapp}` : 'our WhatsApp number';
  const waTa = whatsapp ? `${whatsapp} என்ற வாட்ஸ்-அப் எண்ணிற்கு` : 'எங்கள் வாட்ஸ்-அப் எண்ணிற்கு';
  return {
    en: [
      'The installment must be paid before the 8th of every month.',
      'If you order crackers worth more than your chit amount, the extra amount must be paid.',
      'Crackers will definitely be delivered within the last week of August 2027.',
      `After paying, send the payment screenshot to ${waEn}.`,
      'Free delivery is provided only to members of this scheme.',
      'This scheme starts in December 2026 and ends in August 2027.',
      'Customers can choose the crackers they want themselves.',
      'If you stop paying midway, crackers are given only for the amount paid, and free delivery will not be provided.',
    ],
    ta: [
      'ஒவ்வொரு மாதமும் 8ம் தேதிக்குள் பணம் செலுத்த வேண்டும்.',
      'பண்டு பணம் போக கூடுதலாக ஆர்டர் செய்தால் அதற்கு உண்டான பணத்தை செலுத்த வேண்டும்.',
      'ஆகஸ்ட் மாத இறுதி வாரத்திற்குள் கண்டிப்பாக பட்டாசு டெலிவரி செய்யப்படும்.',
      `பணம் அனுப்பிய ஸ்கிரீன் ஷாட்டை ${waTa} அனுப்பி வைக்கவும்.`,
      'திட்டத்தில் உள்ளவர்களுக்கு மட்டுமே Free Delivery வழங்கப்படும்.',
      'இத்திட்டம் டிசம்பர் 2026 ல் தொடங்கி ஆகஸ்ட் 2027 ல் முடிவடைகிறது.',
      'வாடிக்கையாளர்கள் தங்களுக்கு தேவையான பட்டாசுகளை தாங்களே தேர்வு செய்து கொள்ளலாம்.',
      'இடையில் நிறுத்தினால் செலுத்திய பணத்திற்கு மட்டுமே பட்டாசு வழங்கப்படும். Free Delivery செய்யப்படமாட்டாது.',
    ],
  };
}

function config(emi: number, t: PlanTerms): PlanConfig {
  const total = emi * MONTHS;
  const receive = total + emi;
  return {
    totalValue: total.toFixed(2),
    durationValue: MONTHS,
    durationUnit: 'MONTHS',
    installmentFrequency: 'MONTHLY',
    installmentCount: MONTHS,
    defaultInstallmentAmount: emi.toFixed(2),
    scheduleType: 'FIXED_DATES',
    startDate: FIRST_DUE,
    installments: [],
    enrollmentStartDate: null,
    enrollmentDeadline: null,
    gracePeriodDays: 0,
    lateFeeType: 'NONE',
    lateFeeValue: null,
    lateFeeFrequency: null,
    lateFeeMaxAmount: null,
    allowPartialPayment: false,
    allowAdvancePayment: true,
    maturityBenefitType: 'FIXED_GOODS_VALUE',
    maturityBenefitDescription: `Crackers of your choice worth ${inr(receive)} (${inr(total)} paid + ${inr(emi)} bonus), a special gift and free delivery in the last week of August 2027.`,
    maturityBenefitValue: receive.toFixed(2),
    items: [],
    bonusType: 'EMI_COUNT',
    bonusValue: '1',
    termsAndConditions: t,
  };
}

async function main() {
  const dryRun = process.env.DRY_RUN === '1';
  const prisma = new PrismaService();
  const plans = new GoodsPlansService(prisma, new AuditService(prisma));
  try {
    const slug = process.env.TENANT_SLUG?.trim();
    const tenant = slug ? await prisma.tenant.findUnique({ where: { tenantSlug: slug } }) : null;
    if (!tenant) {
      const all = await prisma.tenant.findMany({ select: { tenantSlug: true, tenantName: true } });
      throw new Error(`${slug ? `No tenant "${slug}"` : 'TENANT_SLUG is required'}. Tenants: ${JSON.stringify(all)}`);
    }
    // Guard against seeding another business by mistake.
    if (!/v\s*-?\s*star/i.test(`${tenant.tenantName} ${tenant.tenantSlug}`) && process.env.ALLOW_ANY_TENANT !== '1') {
      throw new Error(`"${tenant.tenantName}" is not the VStar tenant. Set ALLOW_ANY_TENANT=1 only if this is intended.`);
    }
    console.log(`Tenant: ${tenant.tenantName} (${tenant.tenantSlug})`);

    // Act as the tenant's earliest active member (normally the owner) so audit logs have an actor.
    const member = await prisma.withTenant(tenant.id, (tx) =>
      tx.tenantUser.findFirst({ where: { tenantId: tenant.id, status: 'ACTIVE' }, orderBy: { createdAt: 'asc' }, select: { userId: true, id: true, roleId: true } }),
    );
    if (!member) throw new Error('Tenant has no active staff member to record as the plan creator');
    const auth: AuthContext = {
      userId: member.userId, sessionId: 'seed', scope: 'tenant', tenantId: tenant.id,
      membershipId: member.id, roleId: member.roleId, permissions: new Set(), isSuperAdmin: false,
    };

    const whatsapp = process.env.WHATSAPP_NUMBER?.trim() || tenant.contactPhone || '70102 84789';
    console.log(`WhatsApp number in terms: ${whatsapp ?? '(none - generic wording)'}`);
    const t = terms(whatsapp);

    const existing = await prisma.withTenant(tenant.id, (tx) =>
      // tenantId filter is explicit: some logins (Neon owner) bypass RLS.
      tx.goodsPlan.findMany({ where: { tenantId: tenant.id, status: { not: 'ARCHIVED' } }, select: { planName: true } }),
    );
    const taken = new Set(existing.map((p) => p.planName.trim().toLowerCase()));

    for (const tier of TIERS) {
      const cfg = config(tier.emi, t);
      const ev = evaluatePlan(cfg, FIRST_DUE);
      if (!ev.valid) throw new Error(`${tier.name}: ${JSON.stringify(ev.issues)}`);
      const line = `${tier.name.padEnd(14)} ${inr(tier.emi)} x ${MONTHS} = ${inr(+ev.totalValue)} + bonus ${inr(+ev.bonusAmount!)} -> ${inr(+ev.maturityValue!)} | ${ev.firstDueDate} .. ${ev.lastDueDate}`;
      if (taken.has(tier.name.toLowerCase())) {
        console.log(`SKIP (exists) ${line}`);
        continue;
      }
      if (dryRun) {
        console.log(`DRY RUN       ${line}`);
        continue;
      }
      const created = await plans.create(
        auth,
        {
          planName: tier.name,
          description: `Pay ${inr(tier.emi)} for 9 months, get 1 month free! Receive ${inr(tier.emi * (MONTHS + 1))} worth of crackers + special gift + free delivery.`,
          category: CATEGORY,
          config: cfg,
        } as Parameters<GoodsPlansService['create']>[1],
        null,
      );
      await plans.publish(auth, created.id, null);
      console.log(`PUBLISHED     ${line}`);
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
