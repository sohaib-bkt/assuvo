export type UserRole = 'SUPER_ADMIN' | 'COURTIER';

export type LeadStatus = 'NEW' | 'CONTACTED' | 'QUALIFIED' | 'REJECTED' | 'HUMAN_REVIEW';

export type LeadSource =
  | 'WEBSITE'
  | 'ADVERTISING'
  | 'FORM'
  | 'WHATSAPP'
  | 'INBOUND_CALL'
  | 'CRM'
  | 'API'
  | 'FACEBOOK'
  | 'GOOGLE'
  | 'MANUAL';

export type CallStatus = 'INITIATED' | 'RINGING' | 'ANSWERED' | 'COMPLETED' | 'FAILED' | 'SKIPPED';

export type CallDirection = 'OUTBOUND' | 'INBOUND';

export type CallMessageRole = 'AGENT' | 'CUSTOMER';

export interface AuthUser {
  id: string;
  email: string;
  role: UserRole;
  organizationId: string;
  firstName?: string | null;
  lastName?: string | null;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

export interface AuthResponse {
  user: AuthUser;
  tokens: AuthTokens;
}

export interface Organization {
  id: string;
  name: string;
}

export interface OrganizationAdmin extends Organization {
  isActive: boolean;
  twilioNumber: string | null;
  vapiAssistantId: string | null;
  resendFrom: string | null;
  twilioSmsFrom: string | null;
  stripeConfigured: boolean;
  stripeSecretKeyMasked: string | null;
  stripeWebhookSecretConfigured: boolean;
  resendConfigured: boolean;
  createdAt: string;
  updatedAt: string;
  _count: {
    users: number;
    leads: number;
    clients: number;
    applications: number;
  };
  users: { id: string; email: string; role: UserRole; isActive: boolean }[];
  pricingRules: { insuranceType: string; priceCents: number; isActive: boolean }[];
}

export interface OrganizationConfig {
  id: string;
  name: string;
  twilioNumber: string | null;
  vapiAssistantId: string | null;
  vapiApiKeyMasked: string | null;
  resendFrom: string | null;
  twilioSmsFrom: string | null;
  stripeConfigured: boolean;
  stripeSecretKeyMasked: string | null;
  stripeWebhookSecretConfigured: boolean;
  resendConfigured: boolean;
  resendApiKeyMasked: string | null;
}

export interface OrganizationVoiceStatus {
  id: string;
  configured: boolean;
  vapiAssistantId: string | null;
  twilioNumber: string | null;
  vapiApiKeyMasked: string | null;
}

export interface OrganizationVoiceSettings {
  id: string;
  name: string;
  isActive: boolean;
  twilioNumber: string | null;
  vapiAssistantId: string | null;
}

export interface CreateOrganizationResult {
  organization: OrganizationAdmin;
  apiKey: string;
}

export interface PricingRule {
  id: string;
  insuranceType: string;
  priceCents: number;
  currency: string;
  isActive: boolean;
  organizationId: string;
  createdAt: string;
  updatedAt: string;
}

export interface Call {
  id: string;
  direction: CallDirection;
  status: CallStatus;
  vapiCallId: string | null;
  phoneNumber: string | null;
  leadId: string;
  applicationId: string | null;
  organizationId: string;
  startedAt: string | null;
  endedAt: string | null;
  summary: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Lead {
  id: string;
  externalId: string | null;
  source: LeadSource;
  status: LeadStatus;
  insuranceType: string | null;
  firstName: string | null;
  lastName: string | null;
  email: string | null;
  phone: string | null;
  metadata?: unknown;
  createdAt: string;
  updatedAt: string;
}

export type ApplicationStatus =
  | 'IN_PROGRESS'
  | 'DOCUMENTS_PENDING'
  | 'DOCUMENTS_RECEIVED'
  | 'AWAITING_VALIDATION'
  | 'VALIDATED'
  | 'PAID'
  | 'CONTRACT_SENT'
  | 'COMPLETED';

export type DocumentStatus = 'RECEIVED' | 'VALIDATED' | 'REJECTED';

export type OcrStatus = 'PENDING' | 'RUNNING' | 'DONE' | 'FAILED' | 'SKIPPED';

export type VerificationStatus = 'PASSED' | 'FLAGGED' | 'FAILED';

export interface DocumentExtraction {
  id: string;
  provider: string;
  rawText: string | null;
  fields: Record<string, unknown> | null;
  warnings: string[] | null;
  createdAt: string;
}

export interface DocumentVerification {
  id: string;
  status: VerificationStatus;
  confidenceScore: number;
  reasons: string[] | null;
  autoValidated: boolean;
  createdAt: string;
  updatedAt: string;
}

export type FollowUpChannel = 'SMS' | 'EMAIL' | 'CALL';

export interface ConsistencyIssue {
  severity: 'ERROR' | 'WARNING' | 'INFO';
  field: string;
  message: string;
}

export interface ConsistencyCheck {
  id: string;
  applicationId: string;
  issues: ConsistencyIssue[] | null;
  checkedCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface FollowUpLog {
  id: string;
  applicationId: string;
  channel: FollowUpChannel;
  stage: number;
  message: string | null;
  createdAt: string;
}

export interface BrokerApplication {
  id: string;
  status: ApplicationStatus;
  insuranceType: string | null;
  clientName: string | null;
  clientEmail: string | null;
  clientPhone: string | null;
  documentsTotal: number;
  documentsValidated: number;
  documentsRejected: number;
  lastCallStatus: CallStatus | null;
  lastCallAt: string | null;
  secureLinkExpiresAt: string | null;
  secureLinkUsedAt: string | null;
  score: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface BrokerDocument {
  id: string;
  name: string;
  contentType: string;
  url: string;
  status: DocumentStatus;
  requirementName: string | null;
  ocrStatus: OcrStatus;
  extraction: DocumentExtraction | null;
  verification: DocumentVerification | null;
  applicationId: string;
  organizationId: string;
  createdAt: string;
  updatedAt: string;
}

export interface BrokerCallMessage {
  id: string;
  role: CallMessageRole;
  content: string;
  callId: string;
  createdAt: string;
}

export interface BrokerCall extends Call {
  messages: BrokerCallMessage[];
  quality: BrokerCallQuality | null;
}

export interface SecureLinkInfo {
  id: string;
  token: string;
  expiresAt: string;
  usedAt: string | null;
  revokedAt: string | null;
  applicationId: string;
  createdAt: string;
}

export type AuditAction =
  | 'PAYMENT_LINK_CREATED'
  | 'APPLICATION_PAID'
  | 'CONTRACT_UPLOADED'
  | 'CONTRACT_SENT'
  | 'APPLICATION_STATUS_CHANGED'
  | 'DOCUMENT_REVIEWED';

export interface AuditEntry {
  id: string;
  action: AuditAction;
  entityType: string;
  entityId: string;
  userId: string | null;
  metadata: Record<string, unknown> | null;
  applicationId: string | null;
  organizationId: string;
  createdAt: string;
}

export interface BrokerApplicationDetail {
  id: string;
  status: ApplicationStatus;
  notes: string | null;
  formData: Record<string, unknown> | null;
  paymentRef: string | null;
  paidAt: string | null;
  leadId: string | null;
  lead: (Lead & { client: { id: string; firstName: string | null; lastName: string | null; email: string | null; phone: string | null } | null }) | null;
  documents: BrokerDocument[];
  calls: BrokerCall[];
  secureLinks: SecureLinkInfo[];
  consistencyCheck: ConsistencyCheck | null;
  followUps: FollowUpLog[];
  score: number | null;
  organizationId: string;
  createdAt: string;
  updatedAt: string;
}
export interface RoiFunnelStage {
  key: 'leads' | 'calls' | 'answered' | 'applications' | 'paid';
  value: number;
}

export interface RoiProductRow {
  insuranceType: string;
  priceCents: number | null;
  leads: number;
  applications: number;
  paid: number;
  revenueCents: number;
}

export interface RoiAnalytics {
  period: { from: string | null; to: string | null };
  funnel: RoiFunnelStage[];
  totals: {
    leads: number;
    callsPlaced: number;
    callsAnswered: number;
    callsCompleted: number;
    avgCallSeconds: number;
    applications: number;
    applicationsValidated: number;
    applicationsPaid: number;
    documentsValidated: number;
    followUpsSent: number;
    revenueCents: number;
  };
  rates: {
    answerRatePct: number;
    leadToAppPct: number;
    appToPaidPct: number;
    leadToPaidPct: number;
  };
  leadsByStatus: Record<string, number>;
  quality: {
    scoredCalls: number;
    avgScorePct: number;
    needsReviewCalls: number;
    positiveCount: number;
    neutralCount: number;
    negativeCount: number;
  };
  products: RoiProductRow[];
}

export const WEBHOOK_EVENT_TYPES = [
  'lead.created',
  'call.completed',
  'application.status_changed',
  'application.paid',
] as const;

export type WebhookEventType = (typeof WEBHOOK_EVENT_TYPES)[number];

export type WebhookDeliveryStatus = 'PENDING' | 'SUCCESS' | 'FAILED';

export interface BrokerWebhookDelivery {
  id: string;
  endpointId: string;
  event: string;
  status: WebhookDeliveryStatus;
  attempts: number;
  responseStatus: number | null;
  error: string | null;
  deliveredAt: string | null;
  createdAt: string;
}

export interface BrokerWebhookEndpoint {
  id: string;
  url: string;
  events: WebhookEventType[];
  isActive: boolean;
  secretPreview: string;
  deliveries: Array<Pick<BrokerWebhookDelivery, 'id' | 'event' | 'status' | 'createdAt'>>;
  _count: { deliveries: number };
  organizationId: string;
  createdAt: string;
  updatedAt: string;
}

export interface CallQualityCriterion {
  key: string;
  label: string;
  passed: boolean;
  weight: number;
  reason: string | null;
}

export interface BrokerCallQuality {
  id: string;
  callId: string;
  score: number;
  sentiment: 'POSITIF' | 'NEUTRE' | 'NEGATIF';
  criteria: CallQualityCriterion[];
  needsReview: boolean;
  createdAt: string;
}
