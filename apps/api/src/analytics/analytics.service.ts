import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

const PAID_STATUSES = ['PAID', 'CONTRACT_SENT', 'COMPLETED'] as const;
const VALIDATED_STATUSES = ['VALIDATED', 'PAID', 'CONTRACT_SENT', 'COMPLETED'] as const;
const ANSWERED_STATUSES = ['ANSWERED', 'COMPLETED'] as const;

export interface RoiAnalytics {
  period: { from: string | null; to: string | null };
  funnel: Array<{ key: string; value: number }>;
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
  products: Array<{
    insuranceType: string;
    priceCents: number | null;
    leads: number;
    applications: number;
    paid: number;
    revenueCents: number;
  }>;
}

@Injectable()
export class AnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  async getRoi(
    organizationId: string,
    days?: number,
  ): Promise<RoiAnalytics> {
    const range =
      days && days > 0
        ? { from: new Date(Date.now() - days * 86_400_000), to: new Date() }
        : null;
    const createdAt = range ? { gte: range.from, lte: range.to } : undefined;

    const [
      totalLeads,
      leadsByStatusRows,
      calls,
      applicationsTotal,
      applicationsValidated,
      applicationsPaid,
      paidApps,
      documentsValidated,
      followUpsSent,
      pricingRules,
      productLeadRows,
      productApplicationRows,
      qualityRows,
    ] = await Promise.all([
      this.prisma.lead.count({ where: { organizationId, createdAt } }),
      this.prisma.lead.groupBy({
        by: ['status'],
        where: { organizationId, createdAt },
        _count: { _all: true },
      }),
      this.prisma.call.findMany({
        where: { organizationId, createdAt },
        select: { status: true, startedAt: true, endedAt: true },
      }),
      this.prisma.application.count({ where: { organizationId, createdAt } }),
      this.prisma.application.count({
        where: { organizationId, status: { in: [...VALIDATED_STATUSES] }, createdAt },
      }),
      this.prisma.application.count({
        where: { organizationId, status: { in: [...PAID_STATUSES] }, createdAt },
      }),
      this.prisma.application.findMany({
        where: { organizationId, status: { in: [...PAID_STATUSES] }, createdAt },
        select: { lead: { select: { insuranceType: true } } },
      }),
      this.prisma.document.count({
        where: { organizationId, status: 'VALIDATED', createdAt },
      }),
      this.prisma.followUpLog.count({
        where: { application: { organizationId }, createdAt },
      }),
      this.prisma.pricingRule.findMany({
        where: { organizationId, isActive: true },
        select: { insuranceType: true, priceCents: true },
      }),
      this.prisma.lead.groupBy({
        by: ['insuranceType'],
        where: { organizationId, createdAt },
        _count: { _all: true },
      }),
      this.prisma.application.findMany({
        where: { organizationId, createdAt },
        select: { status: true, lead: { select: { insuranceType: true } } },
      }),
      this.prisma.callQuality.findMany({
        where: { call: { organizationId, createdAt } },
        select: { score: true, needsReview: true, sentiment: true },
      }),
    ]);

    const callsPlaced = calls.length;
    const callsAnswered = calls.filter((c) =>
      (ANSWERED_STATUSES as readonly string[]).includes(c.status),
    ).length;
    const completedCalls = calls.filter((c) => c.status === 'COMPLETED');
    const durationsSec = completedCalls
      .filter((c) => c.startedAt && c.endedAt)
      .map((c) => Math.max(0, (c.endedAt!.getTime() - c.startedAt!.getTime()) / 1000));
    const avgCallSeconds =
      durationsSec.length > 0
        ? Math.round(durationsSec.reduce((a, b) => a + b, 0) / durationsSec.length)
        : 0;

    const priceByType = new Map(pricingRules.map((r) => [r.insuranceType, r.priceCents]));
    const revenueCents = paidApps.reduce(
      (sum, app) => sum + (priceByType.get(app.lead?.insuranceType ?? '') ?? 0),
      0,
    );

    const pct = (num: number, den: number) =>
      den > 0 ? Math.round((num / den) * 100) : 0;

    const products = productLeadRows
      .map((row) => {
        const insuranceType = row.insuranceType ?? 'AUTRE';
        const apps = productApplicationRows.filter(
          (a) => (a.lead?.insuranceType ?? 'AUTRE') === insuranceType,
        );
        const paidCount = apps.filter((a) =>
          (PAID_STATUSES as readonly string[]).includes(a.status),
        ).length;
        return {
          insuranceType,
          priceCents: priceByType.get(insuranceType) ?? null,
          leads: row._count._all,
          applications: apps.length,
          paid: paidCount,
          revenueCents: paidCount * (priceByType.get(insuranceType) ?? 0),
        };
      })
      .sort((a, b) => b.leads - a.leads);

    const leadsByStatus = Object.fromEntries(
      leadsByStatusRows.map((row) => [row.status, row._count._all]),
    );

    const avgQuality =
      qualityRows.length > 0
        ? Math.round(
            qualityRows.reduce((sum, q) => sum + q.score, 0) / qualityRows.length,
          )
        : 0;

    return {
      period: {
        from: range ? range.from.toISOString() : null,
        to: range ? range.to.toISOString() : null,
      },
      funnel: [
        { key: 'leads', value: totalLeads },
        { key: 'calls', value: callsPlaced },
        { key: 'answered', value: callsAnswered },
        { key: 'applications', value: applicationsTotal },
        { key: 'paid', value: applicationsPaid },
      ],
      totals: {
        leads: totalLeads,
        callsPlaced,
        callsAnswered,
        callsCompleted: completedCalls.length,
        avgCallSeconds,
        applications: applicationsTotal,
        applicationsValidated,
        applicationsPaid,
        documentsValidated,
        followUpsSent,
        revenueCents,
      },
      rates: {
        answerRatePct: pct(callsAnswered, callsPlaced),
        leadToAppPct: pct(applicationsTotal, totalLeads),
        appToPaidPct: pct(applicationsPaid, applicationsTotal),
        leadToPaidPct: pct(applicationsPaid, totalLeads),
      },
      leadsByStatus,
      quality: {
        scoredCalls: qualityRows.length,
        avgScorePct: avgQuality,
        needsReviewCalls: qualityRows.filter((q) => q.needsReview).length,
        positiveCount: qualityRows.filter((q) => q.sentiment === 'POSITIF').length,
        neutralCount: qualityRows.filter((q) => q.sentiment === 'NEUTRE').length,
        negativeCount: qualityRows.filter((q) => q.sentiment === 'NEGATIF').length,
      },
      products,
    };
  }
}
