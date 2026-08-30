import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomBytes } from 'crypto';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { StorageService, StoredFile } from '../storage/storage.service';
import { AuditService } from '../audit/audit.service';
import { OutboundWebhookService } from '../webhooks/outbound-webhook.service';
import { PaymentsService } from '../payments/payments.service';
import { LeadScoreService } from '../scoring/lead-score.service';
import {
  DOCUMENT_OCR_QUEUE,
  DocumentOcrJob,
} from '../documents/document-ocr.processor';
import {
  ApplicationStatus,
  DocumentStatus,
} from '../generated/prisma/client';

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

const DETAIL_INCLUDE = {
  lead: {
    include: {
      client: true,
      score: true,
    },
  },
  organization: { select: { name: true } },
  documents: {
    orderBy: { createdAt: 'desc' as const },
    include: {
      extraction: true,
      verification: true,
    },
  },
  secureLinks: {
    orderBy: { createdAt: 'desc' as const },
  },
  calls: {
    orderBy: { createdAt: 'desc' as const },
    include: {
      messages: {
        orderBy: { createdAt: 'asc' as const },
      },
      quality: true,
    },
  },
  consistencyCheck: true,
  followUps: {
    orderBy: { createdAt: 'desc' as const },
  },
} satisfies Prisma.ApplicationInclude;

/**
 * Dossier pipeline order (left → right). Forward moves are allowed, backward
 * moves are restricted to the "re-open" set below, and the money/contract
 * stages are gated so that validation cannot be skipped.
 */
const FLOW_ORDER: readonly ApplicationStatus[] = [
  ApplicationStatus.IN_PROGRESS,
  ApplicationStatus.DOCUMENTS_PENDING,
  ApplicationStatus.DOCUMENTS_RECEIVED,
  ApplicationStatus.AWAITING_VALIDATION,
  ApplicationStatus.VALIDATED,
  ApplicationStatus.PAID,
  ApplicationStatus.CONTRACT_SENT,
  ApplicationStatus.COMPLETED,
] as const;

/** Backward transitions a broker may still perform (re-open the dossier). */
const REOPEN_STATUSES: ReadonlySet<ApplicationStatus> = new Set([
  ApplicationStatus.IN_PROGRESS,
  ApplicationStatus.DOCUMENTS_PENDING,
]);

/** Wait… a broker manually setting PAID must also stamp paidAt; see updateStatus. */
const STATUS_INDEX = new Map(FLOW_ORDER.map((s, i) => [s, i]));

/** Compare two statuses along the pipeline; -1 = earlier, 0 = same, 1 = later. */
function compareStatus(a: ApplicationStatus, b: ApplicationStatus): number {
  const ai = STATUS_INDEX.get(a);
  const bi = STATUS_INDEX.get(b);
  if (ai === undefined || bi === undefined) {
    return 0;
  }
  return ai === bi ? 0 : ai < bi ? -1 : 1;
}

/** Stages that require the dossier to have been validated before being reachable. */
function isPaymentStageBlocked(from: ApplicationStatus, to: ApplicationStatus): boolean {
  if (to === ApplicationStatus.PAID) {
    // Payment already accepted (PAID → CONTRACT_SENT/COMPLETED) or dossier valid.
    return from !== ApplicationStatus.VALIDATED && from !== ApplicationStatus.PAID;
  }
  if (to === ApplicationStatus.CONTRACT_SENT) {
    return (
      from !== ApplicationStatus.VALIDATED &&
      from !== ApplicationStatus.PAID
    );
  }
  if (to === ApplicationStatus.COMPLETED) {
    return from !== ApplicationStatus.PAID && from !== ApplicationStatus.CONTRACT_SENT;
  }
  return false;
}

function isStatusTransitionAllowed(
  from: ApplicationStatus,
  to: ApplicationStatus,
): boolean {
  if (from === to) {
    return true;
  }

  const direction = compareStatus(from, to);

  if (direction < 0) {
    // Forward move: never skip the validation gate before money/stages.
    return !isPaymentStageBlocked(from, to);
  }

  // Backward: only allow re-opening to collect more documents / info.
  return REOPEN_STATUSES.has(to);
}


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
    url: string;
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

type ContractUploadFile = UploadedDocumentFile;

const MAX_DOCUMENT_SIZE_BYTES = 10 * 1024 * 1024;

@Injectable()
export class ApplicationsService {
  private readonly logger = new Logger(ApplicationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly notifications: NotificationsService,
    private readonly storage: StorageService,
    private readonly audit: AuditService,
    private readonly payments: PaymentsService,
    private readonly leadScore: LeadScoreService,
    private readonly outboundWebhooks: OutboundWebhookService,
    @InjectQueue(DOCUMENT_OCR_QUEUE)
    private readonly documentOcrQueue: Queue<DocumentOcrJob>,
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
      organizationId: application.organizationId,
    });

    this.logger.log(
      `[applications] secure link issued for lead=${leadId} app=${application.id} ` +
        `sms=${delivery.sms} email=${delivery.email}`,
    );

    return { applicationId: application.id, token, link, expiresAt, delivery };
  }

  async resolveValidToken(
    token: string,
  ): Promise<{ applicationId: string; organizationId: string; secureLinkId: string }> {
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
      secureLinkId: secureLink.id,
    };
  }

  async getDossierByToken(token: string): Promise<PublicDossier> {
    const application = await this.loadApplicationByToken(token);

    // Mark only the token actually used (not every link of the dossier).
    const { secureLinkId } = await this.resolveValidToken(token);
    await this.prisma.secureLink.update({
      where: { id: secureLinkId },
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
        originalName: file.originalname,
        contentType: file.mimetype || 'application/octet-stream',
        url: stored.url,
        requirementName: requirementName ?? null,
        applicationId: application.id,
        organizationId: application.organizationId,
      },
    });

    await this.recomputeDocumentStatus(application.id, application.organizationId);

    // Sprint 6: async antivirus -> OCR -> verification pipeline.
    await this.documentOcrQueue
      .add('analyze', { documentId: document.id })
      .catch((error) => {
        this.logger.error(
          `Failed to enqueue document-ocr job for doc=${document.id}: ${(error as Error).message}`,
        );
      });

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
        url: d.url,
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

    // Always recompute lead score when documents change.
    if (application.leadId) {
      await this.leadScore.computeForLead(application.leadId).catch(() => undefined);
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
    if (application.leadId) {
      await this.leadScore.computeForLead(application.leadId).catch(() => undefined);
    }
  }

  // ─── Broker dashboard (Sprint 4) ───────────────────────────────────────────

  async listForOrganization(organizationId: string, status?: ApplicationStatus) {
    const applications = await this.prisma.application.findMany({
      where: { organizationId, ...(status ? { status } : {}) },
      orderBy: [
        { lead: { score: { score: 'desc' as const } } },
        { updatedAt: 'desc' },
      ],
      include: {
        lead: { include: { client: true, score: true } },
        documents: { select: { status: true } },
        calls: {
          orderBy: { createdAt: 'desc' as const },
          take: 1,
          select: { status: true, createdAt: true },
        },
        secureLinks: {
          orderBy: { createdAt: 'desc' as const },
          take: 1,
          select: { expiresAt: true, usedAt: true, revokedAt: true },
        },
      },
    });

    return applications.map((application) => ({
      id: application.id,
      status: application.status,
      insuranceType: application.lead?.insuranceType ?? null,
      clientName:
        [application.lead?.client?.firstName ?? application.lead?.firstName, application.lead?.client?.lastName ?? application.lead?.lastName]
          .filter(Boolean)
          .join(' ') || null,
      clientEmail: application.lead?.client?.email ?? application.lead?.email ?? null,
      clientPhone: application.lead?.client?.phone ?? application.lead?.phone ?? null,
      documentsTotal: application.documents.length,
      documentsValidated: application.documents.filter((d) => d.status === DocumentStatus.VALIDATED).length,
      documentsRejected: application.documents.filter((d) => d.status === DocumentStatus.REJECTED).length,
      lastCallStatus: application.calls[0]?.status ?? null,
      lastCallAt: application.calls[0]?.createdAt ?? null,
      secureLinkExpiresAt: application.secureLinks[0]?.expiresAt ?? null,
      secureLinkUsedAt: application.secureLinks[0]?.usedAt ?? null,
      score: application.lead?.score?.score ?? null,
      createdAt: application.createdAt,
      updatedAt: application.updatedAt,
    }));
  }

  async getDetailForOrganization(organizationId: string, id: string) {
    const application = await this.prisma.application.findFirst({
      where: { id, organizationId },
      include: DETAIL_INCLUDE,
    });
    if (!application) {
      throw new NotFoundException('APPLICATION_NOT_FOUND');
    }
    return application;
  }

  async updateStatus(
    organizationId: string,
    id: string,
    status: ApplicationStatus,
    userId?: string,
  ) {
    const current = await this.prisma.application.findFirst({
      where: { id, organizationId },
      select: { id: true, status: true, paidAt: true, leadId: true },
    });
    if (!current) {
      throw new NotFoundException('APPLICATION_NOT_FOUND');
    }

    if (!isStatusTransitionAllowed(current.status, status)) {
      throw new BadRequestException('INVALID_STATUS_TRANSITION');
    }

    const data: Prisma.ApplicationUpdateManyMutationInput = { status };
    if (status === ApplicationStatus.PAID && !current.paidAt) {
      // Broker marking the dossier paid manually must be stamped like the
      // Stripe webhook does, so paidAt stays consistent for ALREADY_PAID checks.
      data.paidAt = new Date();
    }

    const updated = await this.prisma.application.updateMany({
      where: { id, organizationId },
      data,
    });
    if (updated.count === 0) {
      throw new NotFoundException('APPLICATION_NOT_FOUND');
    }

    await this.audit.log({
      organizationId,
      applicationId: id,
      userId,
      action: 'APPLICATION_STATUS_CHANGED',
      entityType: 'Application',
      entityId: id,
      metadata: { from: current.status, status },
    });
    await this.outboundWebhooks
      .emit(organizationId, 'application.status_changed', {
        applicationId: id,
        status,
        leadId: current.leadId,
      })
      .catch(() => undefined);

    return this.prisma.application.findFirst({
      where: { id, organizationId },
      include: DOSSIER_INCLUDE,
      orderBy: { createdAt: 'desc' as const },
    });
  }

  async reviewDocument(
    organizationId: string,
    applicationId: string,
    documentId: string,
    decision: DocumentStatus,
    userId?: string,
  ) {
    if (decision === DocumentStatus.RECEIVED) {
      throw new BadRequestException('DECISION_MUST_BE_VALIDATED_OR_REJECTED');
    }
    const application = await this.prisma.application.findFirst({
      where: { id: applicationId, organizationId },
      select: { id: true, status: true, lead: { select: { insuranceType: true } } },
    });
    if (!application) {
      throw new NotFoundException('APPLICATION_NOT_FOUND');
    }

    const document = await this.prisma.document.findFirst({
      where: { id: documentId, applicationId: application.id, organizationId },
    });
    if (!document) {
      throw new NotFoundException('DOCUMENT_NOT_FOUND');
    }

    const updatedDocument = await this.prisma.document.update({
      where: { id: document.id },
      data: { status: decision },
    });

    await this.audit.log({
      organizationId,
      applicationId: application.id,
      userId,
      action: 'DOCUMENT_REVIEWED',
      entityType: 'Document',
      entityId: document.id,
      metadata: { decision, requirementName: document.requirementName },
    });

    await this.recomputeReviewStatus(application.id);

    return updatedDocument;
  }

  /**
   * Sprint 5 — broker triggers a Stripe Payment Link priced from the
   * organization's pricing grid for this dossier's insurance type.
   */
  async createPaymentLink(organizationId: string, applicationId: string, userId?: string) {
    const application = await this.prisma.application.findFirst({
      where: { id: applicationId, organizationId },
      include: {
        lead: {
          include: { client: true },
        },
        organization: { select: { name: true } },
      },
    });
    if (!application) {
      throw new NotFoundException('APPLICATION_NOT_FOUND');
    }

    // Payment links may only be issued once the broker has validated the dossier.
    if (application.status !== ApplicationStatus.VALIDATED) {
      throw new BadRequestException('DOSSIER_NOT_VALIDATED');
    }

    if (application.paidAt) {
      throw new BadRequestException('ALREADY_PAID');
    }

    const insuranceType = application.lead?.insuranceType ?? 'AUTO';
    const pricingRule = await this.prisma.pricingRule.findUnique({
      where: { organizationId_insuranceType: { organizationId, insuranceType } },
    });
    if (!pricingRule || !pricingRule.isActive) {
      throw new BadRequestException('NO_ACTIVE_PRICE_FOR_INSURANCE_TYPE');
    }

    const clientName =
      [application.lead?.firstName, application.lead?.lastName].filter(Boolean).join(' ') ||
      `Dossier ${application.id}`;

    const link = await this.payments.createPaymentLink({
      organizationId,
      amountCents: pricingRule.priceCents,
      currency: pricingRule.currency,
      description: `Assurance ${insuranceType} — ${clientName}`,
      metadata: {
        applicationId: application.id,
        organizationId,
        insuranceType,
      },
    });

    await this.prisma.application.update({
      where: { id: application.id },
      data: { paymentRef: link.ref },
    });

    // Send the payment link to the client (email + SMS, never throws).
    const delivery = await this.notifications.sendPaymentLink({
      phone: application.lead?.client?.phone ?? application.lead?.phone ?? null,
      email: application.lead?.client?.email ?? application.lead?.email ?? null,
      paymentUrl: link.url,
      clientName:
        application.lead?.client?.firstName ??
        application.lead?.firstName ??
        clientName,
      organizationName: application.organization.name,
      amount: new Intl.NumberFormat('fr-FR', {
        style: 'currency',
        currency: pricingRule.currency,
      }).format(pricingRule.priceCents / 100),
      organizationId,
    });
    this.logger.log(
      `[payments] payment link ref=${link.ref} delivery=sms:${delivery.sms},email:${delivery.email}`,
    );

    await this.audit.log({
      organizationId,
      applicationId: application.id,
      userId,
      action: 'PAYMENT_LINK_CREATED',
      entityType: 'Application',
      entityId: application.id,
      metadata: {
        url: link.url,
        ref: link.ref,
        amountCents: pricingRule.priceCents,
        delivery,
      },
    });

    return { paymentUrl: link.url, paymentRef: link.ref, delivery };
  }

  /**
   * Sprint 5 — broker uploads the final contract PDF and emails it to the
   * client with the file attached; dossier moves to CONTRACT_SENT.
   */
  async uploadAndSendContract(
    organizationId: string,
    applicationId: string,
    file: ContractUploadFile,
    userId?: string,
  ) {
    if (!file?.buffer || file.size === 0) {
      throw new BadRequestException('EMPTY_FILE');
    }
    const isPdf =
      file.mimetype === 'application/pdf' ||
      file.originalname.toLowerCase().endsWith('.pdf');
    if (!isPdf) {
      throw new BadRequestException('CONTRACT_MUST_BE_PDF');
    }
    if (file.size > MAX_DOCUMENT_SIZE_BYTES) {
      throw new BadRequestException('FILE_TOO_LARGE');
    }

    const application = await this.prisma.application.findFirst({
      where: { id: applicationId, organizationId },
      include: {
        lead: {
          include: { client: true },
        },
        organization: { select: { name: true } },
      },
    });
    if (!application) {
      throw new NotFoundException('APPLICATION_NOT_FOUND');
    }

    // A contract may only be sent after the dossier has been validated.
    if (!isStatusTransitionAllowed(application.status, ApplicationStatus.CONTRACT_SENT)) {
      throw new BadRequestException('INVALID_STATUS_TRANSITION');
    }

    const clientEmail = application.lead?.client?.email ?? application.lead?.email;
    if (!clientEmail) {
      throw new BadRequestException('CLIENT_EMAIL_MISSING');
    }

    const stored: StoredFile = await this.storage.save(file.buffer, file.originalname);

    await this.audit.log({
      organizationId,
      applicationId: application.id,
      userId,
      action: 'CONTRACT_UPLOADED',
      entityType: 'Contract',
      entityId: stored.key,
      metadata: { fileName: file.originalname, sizeBytes: file.size },
    });

    const delivery = await this.notifications.sendContractEmail({
      to: clientEmail,
      clientName:
        application.lead?.client?.firstName ??
        application.lead?.firstName ??
          'Madame, Monsieur',
      organizationName: application.organization.name,
      fileName: file.originalname,
      contentBase64: file.buffer.toString('base64'),
      organizationId,
    });

    await this.audit.log({
      organizationId,
      applicationId: application.id,
      userId,
      action: 'CONTRACT_SENT',
      entityType: 'Application',
      entityId: application.id,
      metadata: { emailDelivery: delivery, recipient: clientEmail },
    });

    await this.prisma.application.update({
      where: { id: application.id },
      data: { status: ApplicationStatus.CONTRACT_SENT },
    });

    return {
      status: ApplicationStatus.CONTRACT_SENT,
      contractUrl: stored.url,
      emailDelivery: delivery,
    };
  }

  listAuditForOrganization(organizationId: string, applicationId: string) {
    return this.audit.listForApplication(organizationId, applicationId);
  }

  /**
   * After a review action:
   * - any rejected document sends the dossier back to DOCUMENTS_PENDING
   *   so the client knows to re-upload;
   * - all documents validated moves it to AWAITING_VALIDATION.
   */
  private async recomputeReviewStatus(applicationId: string): Promise<void> {
    const application = await this.prisma.application.findUnique({
      where: { id: applicationId },
      include: { documents: { select: { status: true } } },
    });
    if (!application || application.documents.length === 0) {
      return;
    }
    if (
      application.status !== ApplicationStatus.DOCUMENTS_RECEIVED &&
      application.status !== ApplicationStatus.AWAITING_VALIDATION &&
      application.status !== ApplicationStatus.DOCUMENTS_PENDING
    ) {
      return;
    }

    const hasRejected = application.documents.some((d) => d.status === DocumentStatus.REJECTED);
    const allValidated = application.documents.every((d) => d.status === DocumentStatus.VALIDATED);

    let next: ApplicationStatus | null = null;
    if (hasRejected) {
      next = ApplicationStatus.DOCUMENTS_PENDING;
    } else if (allValidated) {
      next = ApplicationStatus.AWAITING_VALIDATION;
    }

    if (next && next !== application.status) {
      await this.prisma.application.update({
        where: { id: applicationId },
        data: { status: next },
      });
    }
  }

  private async assertOwned(organizationId: string, id: string): Promise<void> {
    const application = await this.prisma.application.findFirst({
      where: { id, organizationId },
      select: { id: true },
    });
    if (!application) {
      throw new NotFoundException('APPLICATION_NOT_FOUND');
    }
  }
}
