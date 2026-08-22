import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CallMessageRole } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';

/**
 * Sprint 8 — post-call summary via LLM (Mistral chat API, already-used key).
 * French structured summary stored on the Call; the broker sees the essentials
 * without replaying the transcript. Skips gracefully without MISTRAL_API_KEY.
 */
@Injectable()
export class CallSummaryService {
  private static readonly PROMPT = `Tu es l'assistant du courtier Assuvo. Résume cet appel d'assurance en français, au format suivant, de façon factuelle et concise :

Besoin : <le besoin exprimé en une phrase>
Points clés : <2 à 4 puces d'informations importantes>
Blocages : <objections ou informations manquantes, ou "aucun">
Prochaine action : <ce que le client ou le courtier doit faire ensuite>`;

  private readonly logger = new Logger(CallSummaryService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  async summarizeCall(callId: string): Promise<string | null> {
    const apiKey = this.config.get<string>('MISTRAL_API_KEY');
    const call = await this.prisma.call.findUnique({
      where: { id: callId },
      include: { messages: { orderBy: { createdAt: 'asc' as const } } },
    });
    if (!call || !apiKey) {
      return null;
    }
    if (call.messages.length === 0) {
      return null;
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
          messages: [
            { role: 'system', content: CallSummaryService.PROMPT },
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
      const summary = payload.choices?.[0]?.message?.content?.trim() ?? null;
      if (!summary) {
        return null;
      }

      await this.prisma.call.update({ where: { id: callId }, data: { summary } });
      this.logger.log(`[call-summary] call=${callId} generated`);
      return summary;
    } catch (error) {
      this.logger.error(`[call-summary] call=${callId}: ${(error as Error).message}`);
      return null;
    }
  }
}
