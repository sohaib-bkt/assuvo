import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CallMessageRole, Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';

/**
 * Sprint 11 — automated post-call quality control. A fixed French criteria
 * grid (script adherence) is evaluated by the LLM together with the client
 * sentiment; the weighted result flags calls worth a human review.
 * Skips gracefully without MISTRAL_API_KEY.
 */
export interface QualityCriterionResult {
  key: string;
  label: string;
  passed: boolean;
  weight: number;
  reason: string | null;
}

interface LlmQualityResponse {
  criteria?: Array<{ key?: string; passed?: boolean; reason?: string | null }>;
  sentiment?: string;
}

const CRITERIA_GRID: Array<{ key: string; label: string; weight: number }> = [
  { key: 'salutation', label: 'Salutation et présentation', weight: 10 },
  { key: 'need', label: 'Identification du besoin', weight: 25 },
  { key: 'offer', label: 'Présentation du tarif / de l\u2019offre', weight: 20 },
  { key: 'objections', label: 'Traitement des objections', weight: 20 },
  { key: 'next_step', label: 'Prochaine action proposée', weight: 25 },
];

const SENTIMENTS = ['POSITIF', 'NEUTRE', 'NEGATIF'] as const;

const PROMPT = `Tu évalues la qualité d'un appel commercial d'assurance mené par un agent vocal IA (rôle Agent) avec un prospect français (rôle Client).

Grille de critères à évaluer :
- salutation : l'agent s'est présenté poliment (nom, société ou motif de l'appel)
- need : l'agent a identifié le besoin du client (type d'assurance, situation)
- offer : l'agent a présenté un tarif ou une offre concrète
- objections : l'agent a répondu aux questions ou objections du client (si aucune objection n'est soulevée et que l'appel est fluide, considérer comme réussi)
- next_step : une action claire est proposée en fin d'appel (envoi d'un lien, rappel, envoi de documents)

Réponds UNIQUEMENT en JSON valide, sans texte autour :
{
  "criteria": [
    { "key": "salutation", "passed": true, "reason": "courte justification en français" },
    { "key": "need", "passed": true, "reason": "..." },
    { "key": "offer", "passed": true, "reason": "..." },
    { "key": "objections", "passed": true, "reason": "..." },
    { "key": "next_step", "passed": false, "reason": "..." }
  ],
  "sentiment": "POSITIF" | "NEUTRE" | "NEGATIF"
}`;

@Injectable()
export class CallQualityService {
  private readonly logger = new Logger(CallQualityService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  async analyzeCall(callId: string): Promise<number | null> {
    const apiKey = this.config.get<string>('MISTRAL_API_KEY');
    if (!apiKey) {
      return null;
    }

    const call = await this.prisma.call.findUnique({
      where: { id: callId },
      include: { messages: { orderBy: { createdAt: 'asc' as const } }, quality: true },
    });
    if (!call || call.messages.length === 0) {
      return null;
    }
    // Idempotent: never re-bill an analysis that already exists.
    if (call.quality) {
      return call.quality.score;
    }

    const transcript = call.messages
      .map(
        (message) =>
          `${message.role === CallMessageRole.CUSTOMER ? 'Client' : 'Agent'} : ${message.content}`,
      )
      .join('\n');

    try {
      const response = await fetch('https://api.mistral.ai/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: 'mistral-small-latest',
          temperature: 0.2,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: PROMPT },
            { role: 'user', content: transcript.slice(0, 12000) },
          ],
        }),
      });
      if (!response.ok) {
        const detail = await response.text();
        throw new Error(`MISTRAL_LLM_${response.status}: ${detail.slice(0, 200)}`);
      }

      const payload = (await response.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const raw = payload.choices?.[0]?.message?.content?.trim();
      if (!raw) {
        return null;
      }
      const parsed = this.parseResponse(raw);
      if (!parsed) {
        throw new Error(`UNPARSEABLE_RESPONSE: ${raw.slice(0, 120)}`);
      }

      const criteria: QualityCriterionResult[] = CRITERIA_GRID.map((criterion) => {
        const match = parsed.criteria?.find((entry) => entry.key === criterion.key);
        return {
          key: criterion.key,
          label: criterion.label,
          passed: Boolean(match?.passed),
          weight: criterion.weight,
          reason: typeof match?.reason === 'string' ? match.reason : null,
        };
      });

      const totalWeight = criteria.reduce((sum, c) => sum + c.weight, 0);
      const score = Math.round(
        criteria.reduce((sum, c) => sum + (c.passed ? c.weight : 0), 0) / totalWeight * 100,
      );
      const parsedSentiment = parsed.sentiment ?? 'NEUTRE';
      const sentiment = SENTIMENTS.includes(parsedSentiment as (typeof SENTIMENTS)[number])
        ? parsedSentiment
        : 'NEUTRE';
      const needsReview = score < 50 || sentiment === 'NEGATIF';

      await this.prisma.callQuality.upsert({
        where: { callId },
        create: {
          callId,
          score,
          sentiment,
          criteria: criteria as unknown as Prisma.InputJsonValue,
          needsReview,
        },
        update: {
          score,
          sentiment,
          criteria: criteria as unknown as Prisma.InputJsonValue,
          needsReview,
        },
      });
      this.logger.log(`[call-quality] call=${callId} score=${score} sentiment=${sentiment} review=${needsReview}`);
      return score;
    } catch (error) {
      this.logger.error(`[call-quality] call=${callId}: ${(error as Error).message}`);
      return null;
    }
  }

  private parseResponse(raw: string): LlmQualityResponse | null {
    try {
      return JSON.parse(raw) as LlmQualityResponse;
    } catch {
      // Some models wrap JSON in markdown fences.
      const match = raw.match(/\{[\s\S]*\}/);
      if (!match) {
        return null;
      }
      try {
        return JSON.parse(match[0]) as LlmQualityResponse;
      } catch {
        return null;
      }
    }
  }
}
