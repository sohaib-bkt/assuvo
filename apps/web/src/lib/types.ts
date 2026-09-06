import type {
  AuthResponse,
  AuthTokens,
  AuthUser,
  AuditAction,
  AuditEntry,
  BrokerApplication,
  BrokerApplicationDetail,
  BrokerCall,
  BrokerCallMessage,
  BrokerDocument,
  Call,
  CallDirection,
  CallMessageRole,
  CallStatus,
  ConsistencyCheck,
  ConsistencyIssue,
  CreateOrganizationResult,
  ApplicationStatus,
  DocumentExtraction,
  DocumentStatus,
  DocumentVerification,
  FollowUpChannel,
  FollowUpLog,
  Lead,
  LeadSource,
  LeadStatus,
  Organization,
  OrganizationAdmin,
  OrganizationConfig,
  OrganizationVoiceSettings,
  OrganizationVoiceStatus,
  OcrStatus,
  PricingRule,
  SecureLinkInfo,
  UserRole,
  VerificationStatus,
} from "@assuvo/types";

export type {
  AuthResponse,
  AuthTokens,
  AuthUser,
  AuditAction,
  AuditEntry,
  BrokerApplication,
  BrokerApplicationDetail,
  BrokerCall,
  BrokerCallMessage,
  BrokerDocument,
  Call,
  CallDirection,
  CallMessageRole,
  CallStatus,
  ConsistencyCheck,
  ConsistencyIssue,
  CreateOrganizationResult,
  ApplicationStatus,
  DocumentExtraction,
  DocumentStatus,
  DocumentVerification,
  FollowUpChannel,
  FollowUpLog,
  Lead,
  LeadSource,
  LeadStatus,
  Organization,
  OrganizationAdmin,
  OrganizationConfig,
  OrganizationVoiceSettings,
  OrganizationVoiceStatus,
  OcrStatus,
  PricingRule,
  SecureLinkInfo,
  UserRole,
  VerificationStatus,
};
export type {
  RoiAnalytics,
  BrokerWebhookEndpoint,
  BrokerWebhookDelivery,
  WebhookEventType,
  WebhookDeliveryStatus,
  BrokerCallQuality,
  CallQualityCriterion,
} from "@assuvo/types";
export type Role = UserRole;

export interface MeResponse {
  id: string;
  email: string;
  firstName?: string | null;
  lastName?: string | null;
  role: Role;
  isActive: boolean;
  createdAt: string;
  organizationId: string;
  organization: { id: string; name: string };
}