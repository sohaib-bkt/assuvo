import type {
  AuthResponse,
  AuthTokens,
  AuthUser,
  Call,
  CallDirection,
  CallMessageRole,
  CallStatus,
  CreateOrganizationResult,
  Lead,
  LeadSource,
  LeadStatus,
  Organization,
  OrganizationAdmin,
  OrganizationVoiceSettings,
  PricingRule,
  UserRole,
} from "@assuvo/types";

export type {
  AuthResponse,
  AuthTokens,
  AuthUser,
  Call,
  CallDirection,
  CallMessageRole,
  CallStatus,
  CreateOrganizationResult,
  Lead,
  LeadSource,
  LeadStatus,
  Organization,
  OrganizationAdmin,
  OrganizationVoiceSettings,
  PricingRule,
  UserRole,
};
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