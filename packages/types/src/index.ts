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