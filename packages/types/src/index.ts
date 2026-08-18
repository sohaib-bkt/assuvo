export enum UserRole {
  ADMIN = 'ADMIN',
  AGENT = 'AGENT',
  BROKER = 'BROKER',
}

export enum LeadStatus {
  NEW = 'NEW',
  CONTACTED = 'CONTACTED',
  QUALIFIED = 'QUALIFIED',
  REJECTED = 'REJECTED',
  HUMAN_REVIEW = 'HUMAN_REVIEW',
}

export enum LeadSource {
  WEBSITE = 'WEBSITE',
  ADVERTISING = 'ADVERTISING',
  FORM = 'FORM',
  WHATSAPP = 'WHATSAPP',
  INBOUND_CALL = 'INBOUND_CALL',
  CRM = 'CRM',
  API = 'API',
  FACEBOOK = 'FACEBOOK',
  GOOGLE = 'GOOGLE',
  MANUAL = 'MANUAL',
}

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

export interface Lead {
  id: string;
  externalId: string | null;
  source: LeadSource;
  status: LeadStatus;
  firstName: string | null;
  lastName: string | null;
  email: string | null;
  phone: string | null;
  metadata?: unknown;
  createdAt: string;
  updatedAt: string;
}