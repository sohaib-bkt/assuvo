import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomBytes } from 'crypto';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { StorageService, StoredFile } from '../storage/storage.service';
import { ApplicationStatus, DocumentStatus } from '../generated/prisma/client';

const DOSSIER_INCLUDE = {
  lead: {
    include: {
      client: true,
    },
  },
  organization: { select: { name: true } },
  documents: {
    orderBy: { createdAt: 'desc' as const },
  },
  secureLinks: {
    orderBy: { createdAt: 'desc' as const },
    take: 1,
  },
} satisfies Prisma.ApplicationInclude;

type ApplicationWithRelations = Prisma.ApplicationGetPayload<{
  include: typeof DOSSIER_INCLUDE;
}>;

export interface IssuedSecureLink {
  applicationId: string;
  token: string;
  link: string;
  expiresAt: Date;
  delivery: { sms: string; email: string };
}

export interface PublicDossier {
  applicationId: string;
  status: ApplicationStatus;
  insuranceType: string | null;
  organizationName: string;
  client: {
    firstName: string | null;
    lastName: string | null;
    email: string | null;
    phone: string | null;
  };
  formData: unknown;
  requiredDocuments: Array<{
    name: string;
    description: string | null;
    uploaded: boolean;
  }>;
  documents: Array<{
    id: string;
    name: string;
    contentType: string;
    requirementName: string | null;
    status: DocumentStatus;
    createdAt: Date;
  }>;
  expiresAt: Date;
}

export interface UpdateDossierInput {
  firstName?: string;
  lastName?: string;
  email?: string;
  phone?: string;
  formData?: Record<string, unknown>;
}

interface UploadedDocumentFile {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

const MAX_DOCUMENT_SIZE_BYTES = 10 * 1024 * 1024;

@Injectable()
export class ApplicationsService {
  private readonly logger = new Logger(ApplicationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly notifications: NotificationsService,
    private readonly storage: StorageService,
  ) {}

  /**
   * Full "agent triggered" flow (Sprint 3): ensure Client + Application exist
   * for the lead, mint an unguessable secure link, and deliver it by SMS/email.
   */
  async issueSecureLink(leadId: string, organizationId: string): Promise<IssuedSecureLink> {
    const lead = await this.prisma.lead.findFirst({
      where: { id: leadId, organizationId },
    });
    if (!lead) {
      throw new NotFoundException('LEAD_NOT_FOUND');
    }

    const application = await this.ensureApplicationForLead(lead.id, organizationId);

    const token = randomBytes(32).toString('base64url');
    const ttlDays = Number(this.config.get<number>('SECURE_LINK_TTL_DAYS') ?? 7);
    const expiresAt = new Date(Date.now() + ttlDays * 24 * 60 * 60 * 1000);

    await this.prisma.secureLink.create({
      data: { token, expiresAt, applicationId: application.id },
    });

    const webUrl = this.config.get<string>('WEB_URL') ?? 'http://localhost:3000';
    const link = `${webUrl.replace(/\/$/, '')}/client/${token}`;

    const delivery = await this.notifications.sendSecureLink({
      phone: lead.phone,
      email: lead.email,
      link,
      expiresAt,
    });

    this.logger.log(
      `[applications] secure link issued for lead=${leadId} app=${application.id} ` +
        `sms=${delivery.sms} email=${delivery.email}`,
    );

    return { applicationId: application.id, token, link, expiresAt, delivery };
  }

  async resolveValidToken(
    token: string,
  ): Promise<{ applicationId: string; organizationId: string }> {
    const secureLink = await this.prisma.secureLink.findUnique({
      where: { token },
      include: { application: true },
    });
    if (!secureLink || secureLink.revokedAt) {
      throw new NotFoundException('SECURE_LINK_NOT_FOUND');
    }
    if (secureLink.expiresAt.getTime() < Date.now()) {
      throw new NotFoundException('SECURE_LINK_EXPIRED');
    }
    return {
      applicationId: secureLink.applicationId,
      organizationId: secureLink.application.organizationId,
    };
  }

  async getDossierByToken(token: string): Promise<PublicDossier> {
    const application = await this.loadApplicationByToken(token);

    await this.prisma.secureLink.updateMany({
      where: { applicationId: application.id, usedAt: null },
      data: { usedAt: new Date() },
    });

    return this.buildDossier(application);
  }

  async updateDossierByToken(token: string, input: UpdateDossierInput): Promise<PublicDossier> {
    let application = await this.loadApplicationByToken(token);
    const leadId = application.lead?.id;

    if (leadId) {
      await this.prisma.client.upsert({
        where: { leadId },
        create: {
          leadId,
          organizationId: application.organizationId,
          firstName: input.firstName,
          lastName: input.lastName,
          email: input.email?.toLowerCase(),
          phone: input.phone,
        },
        update: {
          firstName: input.firstName,
          lastName: input.lastName,
          email: input.email?.toLowerCase(),
          phone: input.phone,
        },
      });
    }

    if (input.formData !== undefined) {
      application = await this.prisma.application.update({
        where: { id: application.id },
        data: { formData: input.formData as Prisma.InputJsonValue },
        include: DOSSIER_INCLUDE,
      });
    }

    return this.buildDossier(application);
  }

  async addDocumentByToken(
    token: string,
    file: UploadedDocumentFile,
    requirementName?: string,
  ): Promise<{ documentId: string }> {
    if (!file?.buffer || file.size === 0) {
      throw new BadRequestException('EMPTY_FILE');
    }
    if (file.size > MAX_DOCUMENT_SIZE_BYTES) {
      throw new BadRequestException('FILE_TOO_LARGE');
    }

    const application = await this.loadApplicationByToken(token);

    if (requirementName) {
      const requirement = await this.prisma.documentRequirement.findFirst({
        where: {
          organizationId: application.organizationId,
          insuranceType: application.lead?.insuranceType ?? 'AUTO',
          name: requirementName,
          isActive: true,
        },
      });
      if (!requirement) {
        throw new BadRequestException('UNKNOWN_REQUIREMENT');
      }
    }

    const stored: StoredFile = await this.storage.save(file.buffer, file.originalname);

    const document = await this.prisma.document.create({
      data: {
        name: requirementName ?? file.originalname,
        contentType: file.mimetype || 'application/octet-stream',
        url: stored.url,
        requirementName: requirementName ?? null,
        applicationId: application.id,
        organizationId: application.organizationId,
      },
    });

    await this.recomputeDocumentStatus(application.id, application.organizationId);

    return { documentId: document.id };
  }

  private async ensureApplicationForLead(leadId: string, organizationId: string) {
    const existing = await this.prisma.application.findUnique({ where: { leadId } });
    if (existing) {
      return existing;
    }

    await this.prisma.client.upsert({
      where: { leadId },
      create: { leadId, organizationId },
      update: {},
    });

    return this.prisma.application.create({
      data: { leadId, organizationId },
    });
  }

  private async loadApplicationByToken(token: string): Promise<ApplicationWithRelations> {
    const { applicationId } = await this.resolveValidToken(token);

    const application = await this.prisma.application.findUnique({
      where: { id: applicationId },
      include: DOSSIER_INCLUDE,
    });
    if (!application) {
      throw new NotFoundException('APPLICATION_NOT_FOUND');
    }
    return application;
  }

  private async buildDossier(application: ApplicationWithRelations): Promise<PublicDossier> {
    const insuranceType = application.lead?.insuranceType ?? 'AUTO';

    const requirements = await this.prisma.documentRequirement.findMany({
      where: {
        organizationId: application.organizationId,
        insuranceType,
        isActive: true,
      },
      orderBy: { name: 'asc' },
    });

    const uploadedNames = new Set(
      application.documents.map((d) => d.requirementName).filter((n): n is string => Boolean(n)),
    );

    return {
      applicationId: application.id,
      status: application.status,
      insuranceType: application.lead?.insuranceType ?? null,
      organizationName: application.organization.name,
      client: {
        firstName: application.lead?.client?.firstName ?? application.lead?.firstName ?? null,
        lastName: application.lead?.client?.lastName ?? application.lead?.lastName ?? null,
        email: application.lead?.client?.email ?? application.lead?.email ?? null,
        phone: application.lead?.client?.phone ?? application.lead?.phone ?? null,
      },
      formData: application.formData ?? null,
      requiredDocuments: requirements.map((r) => ({
        name: r.name,
        description: r.description,
        uploaded: uploadedNames.has(r.name),
      })),
      documents: application.documents.map((d) => ({
        id: d.id,
        name: d.name,
        contentType: d.contentType,
        requirementName: d.requirementName,
        status: d.status,
        createdAt: d.createdAt,
      })),
      expiresAt: application.secureLinks[0]?.expiresAt ?? new Date(),
    };
  }

  private async recomputeDocumentStatus(applicationId: string, organizationId: string): Promise<void> {
    const application = await this.prisma.application.findUnique({
      where: { id: applicationId },
      include: {
        lead: true,
        documents: { select: { requirementName: true } },
      },
    });
    if (!application) {
      return;
    }

    // Only touch pre-validation states; never downgrade broker-validated ones.
    if (
      application.status !== ApplicationStatus.IN_PROGRESS &&
      application.status !== ApplicationStatus.DOCUMENTS_PENDING
    ) {
      return;
    }

    const requirements = await this.prisma.documentRequirement.findMany({
      where: {
        organizationId,
        insuranceType: application.lead?.insuranceType ?? 'AUTO',
        isActive: true,
      },
      select: { name: true },
    });

    const uploadedNames = new Set(
      application.documents.map((d) => d.requirementName).filter((n): n is string => Boolean(n)),
    );
    const allCovered =
      requirements.length === 0 ||
      requirements.every((r) => uploadedNames.has(r.name));

    await this.prisma.application.update({
      where: { id: applicationId },
      data: {
        status: allCovered
          ? ApplicationStatus.DOCUMENTS_RECEIVED
          : ApplicationStatus.DOCUMENTS_PENDING,
      },
    });
  }
}
