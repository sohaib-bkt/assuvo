import { Test } from '@nestjs/testing';
import { PublicLeadsService } from './public-leads.service';
import { PrismaService } from '../../prisma/prisma.service';
import { LeadSource } from '../../generated/prisma/client';
import { IntakeLeadDto } from './dto/intake-lead.dto';

const validDto = {
  externalId: 'ext-1',
  insuranceType: 'AUTO',
  vehicle: { licensePlate: 'AB-123-CD' },
  request: { driverType: 'PRINCIPAL', requestType: 'QUOTE' },
  profile: { gender: 'HOMME', birthDate: '01/01/1990', postalCode: '75001', city: 'Paris' },
  history: {
    licenseMonth: 3,
    licenseYear: 2015,
    claims: [
      { date: '2022-05-10', type: 'collision', responsibility: 100, injuries: 'MATERIEL' },
    ],
  },
  bonusMalus: { coefficient: 0.5 },
  currentInsurance: { insured: false },
  contact: {
    firstName: 'Ahmed',
    lastName: 'Benali',
    email: 'AHMED@EXAMPLE.COM',
    phone: '+212600000000',
    termsAccepted: true,
  },
} as IntakeLeadDto;

describe('PublicLeadsService', () => {
  let service: PublicLeadsService;

  const prisma = {
    lead: {
      create: jest.fn().mockResolvedValue({ id: 'lead-1' }),
    },
  };

  const queue = {
    add: jest.fn().mockResolvedValue({}),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [
        PublicLeadsService,
        { provide: PrismaService, useValue: prisma },
        { provide: 'BullQueue_lead-created', useValue: queue },
      ],
    }).compile();

    service = moduleRef.get(PublicLeadsService);
  });

  it('creates the lead, lowercases the email, and queues a job', async () => {
    const result = await service.create('org-1', validDto, LeadSource.FACEBOOK);

    expect(result).toEqual({ success: true, leadId: 'lead-1', status: 'NEW' });

    expect(prisma.lead.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        organizationId: 'org-1',
        source: LeadSource.FACEBOOK,
        insuranceType: 'AUTO',
        firstName: 'Ahmed',
        email: 'ahmed@example.com',
        metadata: expect.objectContaining({
          vehicle: { licensePlate: 'AB-123-CD' },
          bonusMalus: { coefficient: 0.5 },
          termsAccepted: true,
        }),
      }),
    });

    expect(queue.add).toHaveBeenCalledWith('process', {
      leadId: 'lead-1',
      organizationId: 'org-1',
    });
  });

  it('queues nothing when enqueue fails but still returns success', async () => {
    queue.add.mockRejectedValueOnce(new Error('redis down'));
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);

    const result = await service.create('org-1', validDto);

    expect(result.success).toBe(true);
    expect(consoleError).toHaveBeenCalled();
    consoleError.mockRestore();
  });
});