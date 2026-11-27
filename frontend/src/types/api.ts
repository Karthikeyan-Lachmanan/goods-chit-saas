export type TenantStatus = 'ACTIVE' | 'SUSPENDED' | 'DEACTIVATED';
export type DomainType = 'PLATFORM_SUBDOMAIN' | 'CUSTOM_DOMAIN';
export type VerificationStatus = 'PENDING' | 'VERIFIED' | 'FAILED';
export type SslStatus = 'PENDING' | 'ACTIVE' | 'FAILED';
export type MembershipStatus = 'ACTIVE' | 'INVITED' | 'SUSPENDED';
export type AuthScope = 'tenant' | 'platform' | 'customer';

export interface Me {
  user: { id: string; name: string; email: string; platformRole: 'NONE' | 'SUPER_ADMIN' };
  scope: AuthScope;
  tenant: { id: string; tenantName: string; tenantSlug: string; logoUrl?: string | null } | null;
  role: { id: string; roleName: string } | null;
  permissions: string[];
  /** Present for scope = customer. */
  customer: { customerNumber: string; status: CustomerStatus; emailVerified: boolean; emailVerificationRequired: boolean } | null;
}

export interface Paginated<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
}

export interface Tenant {
  id: string;
  tenantName: string;
  tenantSlug: string;
  status: TenantStatus;
  contactEmail: string | null;
  contactPhone: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Domain {
  id: string;
  domain: string;
  domainType: DomainType;
  isPrimary: boolean;
  verificationStatus: VerificationStatus;
  verifiedAt: string | null;
  sslStatus: SslStatus;
  isActive: boolean;
  createdAt: string;
  verificationInstructions: { recordType: 'TXT'; recordName: string; recordValue: string } | null;
}

export interface TenantDetail extends Tenant {
  domains: Domain[];
  usage: { activeMembers: number; totalMembers: number };
}

export interface PlatformDashboard {
  tenants: { total: number; ACTIVE: number; SUSPENDED: number; DEACTIVATED: number };
  activeTenantMembers: number;
  domains: number;
  superAdmins: number;
}

export interface SupportPhone {
  label: string | null;
  number: string;
}

/** `null` clears a field (the backend merges branding updates). */
export interface Branding {
  displayName?: string | null;
  primaryColor?: string | null;
  supportEmail?: string | null;
  supportPhone?: string | null;
  /** Replaces the whole list on save; the first number also becomes `supportPhone`. */
  supportPhones?: { label?: string | null; number: string }[];
  /** UPI ID and/or number customers pay to (free text). */
  paymentUpi?: string | null;
  /** Language customers see first on public pages. */
  defaultLocale?: 'en' | 'ta' | null;
}

export interface TenantSettings {
  requireEmailVerification: boolean;
  requireCustomerApproval: boolean;
  allowCustomerRegistration: boolean;
  autoApproveApplications: boolean;
  requirePaymentVerification: boolean;
  timezone: string;
  currency: string;
  updatedAt: string;
  branding: Branding;
  /** Read-only here: changed through the logo upload endpoint. */
  logoUrl?: string | null;
  /** Read-only here: changed through the payment QR upload endpoint. */
  paymentQrUrl?: string | null;
}

export interface Permission {
  key: string;
  description: string;
}

export interface Role {
  id: string;
  roleName: string;
  description: string | null;
  isSystem: boolean;
  memberCount: number;
  permissions: string[];
}

export interface StaffMember {
  id: string;
  status: MembershipStatus;
  createdAt: string;
  user: { id: string; name: string; email: string };
  role: { id: string; roleName: string };
}

export interface PublicTenant {
  name: string;
  slug: string;
}

// ---------------------------------------------------------------- phase 2: customers

export type CustomerStatus = 'PENDING_VERIFICATION' | 'PENDING_APPROVAL' | 'ACTIVE' | 'REJECTED' | 'SUSPENDED';
export type RegistrationSource = 'CENTRAL_PORTAL' | 'TENANT_SUBDOMAIN' | 'CUSTOM_DOMAIN' | 'STAFF';
export type AccountType = 'staff' | 'customer';

export interface PublicBranding {
  name: string;
  slug: string;
  displayName: string;
  primaryColor: string | null;
  supportEmail: string | null;
  supportPhone: string | null;
  /** Older backends omit it; fall back to `supportPhone`. */
  supportPhones?: SupportPhone[];
  logoUrl?: string | null;
  /** How customers pay: UPI ID / number and/or a QR code image. */
  paymentUpi?: string | null;
  paymentQrUrl?: string | null;
  registration: { open: boolean; requiresEmailVerification: boolean; requiresApproval: boolean; instantEnrollment?: boolean };
  /** Language customers see first (unless they picked one). */
  defaultLocale?: 'en' | 'ta';
}

export interface Customer {
  id: string;
  customerNumber: string;
  name: string;
  /** Optional: quick sign-ups and staff may leave it empty. */
  email: string | null;
  emailVerifiedAt: string | null;
  mobileNumber: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  postalCode: string | null;
  status: CustomerStatus;
  registrationSource: RegistrationSource;
  approvedAt: string | null;
  statusReason: string | null;
  createdAt: string;
  updatedAt: string;
  /** Current chit plan memberships (list endpoint, only with subscription.view). */
  plans?: CustomerPlanLink[];
}

export interface CustomerPlanLink {
  subscriptionId: string;
  subscriptionNumber: string;
  planId: string;
  planName: string;
  status: SubscriptionStatus;
}

export interface CustomerDetail extends Customer {
  verificationHistory: { id: string; eventType: string; eventStatus: string; createdAt: string }[];
}

export interface CustomerStats {
  total: number;
  byStatus: Record<CustomerStatus, number>;
  unverifiedEmail: number;
}

export interface SessionPayload {
  accessToken: string;
  tokenType: 'Bearer';
  expiresIn: number;
}

export interface RegistrationResponse {
  customerNumber: string;
  email: string;
  status: CustomerStatus;
  emailVerified: boolean;
  otpDelivery?: 'queued' | 'sent' | 'failed' | 'rate_limited';
  session?: SessionPayload;
}

// ---------------------------------------------------------------- phase 3: plans & subscriptions

export type DurationUnit = 'DAYS' | 'WEEKS' | 'MONTHS' | 'YEARS';
export type InstallmentFrequency = 'WEEKLY' | 'MONTHLY' | 'QUARTERLY' | 'CUSTOM';
export type ScheduleType = 'FIXED_DATES' | 'FROM_ENROLLMENT';
export type LateFeeType = 'NONE' | 'FIXED_AMOUNT' | 'PERCENTAGE';
export type LateFeeFrequency = 'ONE_TIME' | 'PER_DAY' | 'PER_WEEK' | 'PER_MONTH';
export type MaturityBenefitType = 'GOODS_PACKAGE' | 'FIXED_GOODS_VALUE' | 'CUSTOM_BENEFIT';
/** How the final chit value is built: extra EMIs, or a percentage of the total paid. */
export type BonusType = 'NONE' | 'EMI_COUNT' | 'PERCENTAGE';
export type PlanStatus = 'DRAFT' | 'ACTIVE' | 'PAUSED' | 'ARCHIVED';
export type PlanVersionStatus = 'DRAFT' | 'PUBLISHED' | 'RETIRED';
export type SubscriptionStatus = 'DRAFT' | 'PENDING_APPROVAL' | 'ACTIVE' | 'COMPLETED' | 'PARTIALLY_COMPLETED' | 'CANCELLED' | 'SUSPENDED' | 'DEFAULTED' | 'REJECTED';
export type InstallmentStatus = 'UPCOMING' | 'DUE' | 'PARTIALLY_PAID' | 'PAID' | 'OVERDUE' | 'WAIVED';

export interface PlanItemInput {
  name: string;
  quantity: string;
  unit: string;
  unitValue?: string | null;
  productId?: string | null;
}

export interface InstallmentInput {
  amount?: string | null;
  dueDate?: string | null;
  offsetDays?: number | null;
}

export interface PlanConfig {
  totalValue: string;
  durationValue: number;
  durationUnit: DurationUnit;
  installmentFrequency: InstallmentFrequency;
  installmentCount: number;
  defaultInstallmentAmount: string;
  scheduleType: ScheduleType;
  startDate?: string | null;
  installments?: InstallmentInput[];
  enrollmentStartDate?: string | null;
  enrollmentDeadline?: string | null;
  gracePeriodDays: number;
  lateFeeType: LateFeeType;
  lateFeeValue?: string | null;
  lateFeeFrequency?: LateFeeFrequency | null;
  lateFeeMaxAmount?: string | null;
  allowPartialPayment: boolean;
  allowAdvancePayment: boolean;
  maturityBenefitType: MaturityBenefitType;
  maturityBenefitDescription: string;
  maturityBenefitValue?: string | null;
  items: PlanItemInput[];
  bonusType?: BonusType | null;
  bonusValue?: string | null;
  /** Numbered terms & conditions the customer accepts, per language. */
  termsAndConditions?: PlanTermsText | null;
}

export interface PlanTermsText {
  en: string[];
  ta: string[];
}

export interface ScheduleRow {
  installmentNumber: number;
  dueDate: string;
  amount: string;
}

export interface PlanIssue {
  level: 'error' | 'warning';
  code: string;
  message: string;
  field?: string;
  installment?: number;
}

export interface PlanEvaluation {
  schedule: ScheduleRow[];
  scheduledTotal: string;
  totalValue: string;
  firstDueDate: string | null;
  lastDueDate: string | null;
  maturityDate: string | null;
  goodsValue: string | null;
  bonusAmount: string | null;
  maturityValue: string | null;
  issues: PlanIssue[];
  valid: boolean;
}

export interface PlanVersionView {
  id: string;
  versionNumber: number;
  status: PlanVersionStatus;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
  config: PlanConfig;
  evaluation: PlanEvaluation;
}

export interface PlanSummary {
  versionId: string;
  versionNumber: number;
  totalValue: string;
  durationValue: number;
  durationUnit: DurationUnit;
  installmentFrequency: InstallmentFrequency;
  installmentCount: number;
  defaultInstallmentAmount: string;
  scheduleType: ScheduleType;
  firstDueDate: string | null;
  maturityDate: string | null;
  enrollmentDeadline: string | null;
  enrollmentOpen: boolean;
  maturityBenefitType: MaturityBenefitType;
  maturityBenefitDescription: string;
  goodsValue: string | null;
  bonusType: BonusType;
  bonusValue: string | null;
  bonusAmount: string | null;
  maturityValue: string | null;
  items: PlanItemInput[];
  termsAndConditions?: PlanTermsText | null;
}

export interface PlanListItem {
  id: string;
  planName: string;
  description: string | null;
  category: string | null;
  status: PlanStatus;
  updatedAt: string;
  draftVersion: { id: string; versionNumber: number } | null;
  published: PlanSummary | null;
  subscriptions: PlanSubscriptionStats;
  /** True while nobody has joined the plan (it can then be deleted outright). */
  canDelete: boolean;
}

export interface PlanSubscriptionStats {
  total: number;
  active: number;
  pending: number;
  byStatus: Partial<Record<SubscriptionStatus, number>>;
}

export interface PlanDetail {
  id: string;
  planName: string;
  description: string | null;
  category: string | null;
  status: PlanStatus;
  createdAt: string;
  updatedAt: string;
  today: string;
  subscriptions: PlanSubscriptionStats;
  canDelete: boolean;
  published: PlanVersionView | null;
  draft: PlanVersionView | null;
  versions: { id: string; versionNumber: number; status: PlanVersionStatus; publishedAt: string | null; createdAt: string; totalValue: string; installmentCount: number; subscriptions: number }[];
}

export interface PublicPlanCard extends PlanSummary {
  id: string;
  planName: string;
  description: string | null;
  category: string | null;
}

export interface PublicPlanDetail {
  id: string;
  planName: string;
  description: string | null;
  category: string | null;
  today: string;
  enrollmentOpen: boolean;
  versionId: string;
  versionNumber: number;
  config: PlanConfig;
  schedule: (ScheduleRow & { rule: unknown })[];
  firstDueDate: string | null;
  maturityDate: string | null;
  goodsValue: string | null;
  bonusAmount: string | null;
  maturityValue: string | null;
}

export interface InstallmentView {
  id: string;
  installmentNumber: number;
  dueDate: string;
  amountDue: string;
  amountPaid: string;
  balance: string;
  status: InstallmentStatus;
}

export interface ScheduleSummary {
  totalDue: string;
  totalPaid: string;
  outstanding: string;
  overdueCount: number;
  overdueAmount: string;
  nextInstallment: { installmentNumber: number; dueDate: string; amount: string } | null;
  installmentsPaid: number;
  installmentCount: number;
}

export interface SubscriptionListItem {
  id: string;
  subscriptionNumber: string;
  status: SubscriptionStatus;
  source: 'CUSTOMER_PORTAL' | 'STAFF';
  applicationDate: string;
  startDate: string;
  maturityDate: string;
  activationDate: string | null;
  statusReason: string | null;
  completionDate: string | null;
  /** Goods handed over to the member (completed plans only). */
  deliveredAt: string | null;
  deliveryNote: string | null;
  customer: { id: string; customerNumber: string; name: string; email: string; mobileNumber: string | null; status: CustomerStatus };
  plan: { id: string; planName: string; versionNumber: number };
  agreedTotalValue: string | null;
  installmentFrequency: InstallmentFrequency | null;
  summary: ScheduleSummary;
}

export interface SubscriptionDetail extends SubscriptionListItem {
  today: string;
  termsAcceptedAt: string | null;
  createdAt: string;
  terms: { planName: string; versionNumber: number; config: PlanConfig; maturityDate: string; goodsValue: string | null; bonusAmount?: string | null; maturityValue?: string | null };
  items: PlanItemInput[];
  installments: InstallmentView[];
}

export interface SubscriptionStats {
  total: number;
  byStatus: Record<SubscriptionStatus, number>;
  activeContractValue: string;
  newThisMonth: number;
  installmentsPastDue: number;
}

// ---------------------------------------------------------------- phase 5: payments

export type PaymentMode = 'CASH' | 'UPI' | 'BANK_TRANSFER' | 'CHEQUE' | 'CARD' | 'OTHER';
export type PaymentStatus = 'PENDING_VERIFICATION' | 'VERIFIED' | 'REJECTED' | 'REVERSED';

export interface StaffRef {
  id: string;
  name: string | null;
}

export interface Payment {
  id: string;
  paymentNumber: string;
  status: PaymentStatus;
  amount: string;
  mode: PaymentMode;
  paidOn: string;
  reference: string | null;
  notes: string | null;
  customer: { id: string; name: string; customerNumber: string; mobileNumber: string | null };
  subscription: { id: string; subscriptionNumber: string; planId: string; planName: string };
  installment: { installmentNumber: number; dueDate: string };
  recordedBy: StaffRef | null;
  verifiedBy: StaffRef | null;
  verifiedAt: string | null;
  closedBy: StaffRef | null;
  closedAt: string | null;
  closedReason: string | null;
  createdAt: string;
}

export interface PaymentSummary {
  today: string;
  collectedToday: { amount: string; count: number };
  collectedThisMonth: { amount: string; count: number };
  pendingVerification: { amount: string; count: number };
  requiresVerification: boolean;
}

/** A member on a running plan and the one EMI that can be paid next. */
export interface CollectableMember {
  subscriptionId: string;
  subscriptionNumber: string;
  status: SubscriptionStatus;
  planName: string;
  customer: { id: string; name: string; customerNumber: string; mobileNumber: string | null };
  installmentsPaid: number;
  installmentCount: number;
  pending: { paymentNumber: string; installmentNumber: number }[];
  next: CollectableEmi | null;
  /** EMIs that can be paid now, oldest first: arrears, this month and future months. */
  payable: CollectableEmi[];
  /** The next unpaid EMI when none can be paid now (e.g. one awaits verification). */
  upcoming: CollectableEmi | null;
}

export interface CollectableEmi { installmentId: string; installmentNumber: number; dueDate: string; amount: string }

// ---------------------------------------------------------------- combined customers view

export type MemberView = 'MEMBERS' | 'PENDING' | 'VERIFY' | 'DUE' | 'DELIVER' | 'NO_PLAN' | 'SUSPENDED' | 'ALL';

/** A customer's plan for the selected period (one per row). */
export interface MemberPlan {
  subscriptionId: string;
  subscriptionNumber: string;
  status: SubscriptionStatus;
  source: 'CUSTOMER_PORTAL' | 'STAFF';
  planId: string;
  planName: string;
  versionNumber: number;
  applicationDate: string;
  startDate: string;
  maturityDate: string;
  completionDate: string | null;
  deliveredAt: string | null;
  agreedTotalValue: string | null;
  maturityValue: string | null;
  summary: ScheduleSummary;
  pendingPayments: number;
  /** EMIs that can be collected now (due by the end of next month). */
  payableCount: number;
  next: { installmentId: string; installmentNumber: number; dueDate: string; amount: string } | null;
}

export interface MemberRow extends Customer {
  planCount: number;
  plan: MemberPlan | null;
}

export interface MemberStats {
  today: string;
  period: string;
  counts: Record<MemberView, number>;
  collectedThisMonth: { amount: string; count: number };
  pendingVerification: { amount: string; count: number };
  requiresVerification: boolean;
  years: number[];
}
