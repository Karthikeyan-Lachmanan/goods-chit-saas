import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { SslStatus } from '@prisma/client';
import { randomBytes } from 'node:crypto';
import { promises as dns } from 'node:dns';
import { isWithinDomain, normalizeHostname, verificationRecordName } from '../../common/utils/hostname';
import { APP_CONFIG, AppConfig } from '../../config/configuration';
import { PrismaService, Tx } from '../../database/prisma.service';

export const DNS_TXT_RESOLVER = Symbol('DNS_TXT_RESOLVER');
export type TxtResolver = (name: string) => Promise<string[][]>;
export const systemTxtResolver: TxtResolver = (name) => dns.resolveTxt(name);

const DOMAIN_SELECT = {
  id: true, domain: true, domainType: true, isPrimary: true, verificationStatus: true,
  verificationToken: true, verifiedAt: true, sslStatus: true, isActive: true, createdAt: true,
} as const;

/** All methods operate inside the tenant's RLS context. */
@Injectable()
export class DomainService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(DNS_TXT_RESOLVER) private readonly resolveTxt: TxtResolver,
  ) {}

  list(tenantId: string) {
    return this.prisma.withTenant(tenantId, (tx) =>
      tx.tenantDomain.findMany({ orderBy: { createdAt: 'asc' }, select: DOMAIN_SELECT }).then((rows) => rows.map(present)),
    );
  }

  /** Registers a custom domain in PENDING state. It cannot serve traffic until verified and activated. */
  async addCustomDomain(tx: Tx, tenantId: string, rawDomain: string) {
    const domain = normalizeHostname(rawDomain);
    if (!domain || domain === 'localhost' || !domain.includes('.')) throw new BadRequestException('Invalid domain name');
    if (domain === this.config.platformHost || isWithinDomain(domain, this.config.platformRootDomain)) {
      throw new BadRequestException('Platform domains cannot be added as custom domains');
    }
    const [{ taken }] = await tx.$queryRaw<{ taken: boolean }[]>`SELECT domain_is_taken(${domain}) AS taken`;
    if (taken) throw new ConflictException('This domain is already registered');
    const created = await tx.tenantDomain.create({
      data: {
        tenantId,
        domain,
        domainType: 'CUSTOM_DOMAIN',
        verificationStatus: 'PENDING',
        verificationToken: `goodschit-verify=${randomBytes(24).toString('base64url')}`,
        isActive: false,
      },
      select: DOMAIN_SELECT,
    });
    return present(created);
  }

  /** Checks the DNS TXT record proving ownership of a custom domain. */
  async verify(tenantId: string, domainId: string) {
    const d = await this.prisma.withTenant(tenantId, (tx) =>
      tx.tenantDomain.findUnique({ where: { id: domainId }, select: DOMAIN_SELECT }),
    );
    if (!d) throw new NotFoundException('Domain not found');
    if (d.domainType !== 'CUSTOM_DOMAIN') throw new BadRequestException('Only custom domains need verification');
    if (d.verificationStatus === 'VERIFIED') return present(d);

    let records: string[] = [];
    try {
      records = (await this.resolveTxt(verificationRecordName(d.domain))).map((chunks) => chunks.join(''));
    } catch {
      records = [];
    }
    const ok = !!d.verificationToken && records.includes(d.verificationToken);
    const updated = await this.prisma.withTenant(tenantId, (tx) =>
      tx.tenantDomain.update({
        where: { id: domainId },
        data: ok ? { verificationStatus: 'VERIFIED', verifiedAt: new Date() } : { verificationStatus: 'FAILED' },
        select: DOMAIN_SELECT,
      }),
    );
    return present(updated);
  }

  async update(tx: Tx, domainId: string, patch: { isActive?: boolean; isPrimary?: boolean }) {
    const d = await tx.tenantDomain.findUnique({ where: { id: domainId }, select: DOMAIN_SELECT });
    if (!d) throw new NotFoundException('Domain not found');
    const isActive = patch.isActive ?? d.isActive;
    const isPrimary = patch.isPrimary ?? d.isPrimary;
    if (isActive && d.verificationStatus !== 'VERIFIED') {
      throw new BadRequestException('Domain ownership must be verified before the domain can be enabled');
    }
    if (isPrimary && !isActive) throw new BadRequestException('Only an active domain can be primary');
    if (d.isPrimary && (!isPrimary || !isActive)) {
      throw new BadRequestException('Make another domain primary first');
    }
    if (isPrimary && !d.isPrimary) {
      await tx.tenantDomain.updateMany({ where: { isPrimary: true }, data: { isPrimary: false } });
    }
    const updated = await tx.tenantDomain.update({
      where: { id: domainId },
      data: { isActive, isPrimary },
      select: DOMAIN_SELECT,
    });
    return { before: present(d), after: present(updated) };
  }

  async setSslStatus(tx: Tx, domainId: string, sslStatus: SslStatus) {
    const d = await tx.tenantDomain.findUnique({ where: { id: domainId }, select: { id: true, sslStatus: true } });
    if (!d) throw new NotFoundException('Domain not found');
    const updated = await tx.tenantDomain.update({ where: { id: domainId }, data: { sslStatus }, select: DOMAIN_SELECT });
    return { before: d.sslStatus, after: present(updated) };
  }
}

type DomainRow = { domain: string; domainType: string; verificationStatus: string; verificationToken: string | null };

/** Adds DNS instructions while a custom domain awaits verification; hides the token afterwards. */
function present<T extends DomainRow>(d: T) {
  const { verificationToken, ...rest } = d;
  const pending = d.domainType === 'CUSTOM_DOMAIN' && d.verificationStatus !== 'VERIFIED';
  return {
    ...rest,
    verificationInstructions: pending
      ? { recordType: 'TXT', recordName: verificationRecordName(d.domain), recordValue: verificationToken }
      : null,
  };
}
