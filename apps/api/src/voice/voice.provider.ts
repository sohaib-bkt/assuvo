import { Injectable, Logger } from '@nestjs/common';

export interface InitiateCallInput {
  apiKey: string;
  phoneNumber: string;
  callerNumber?: string | null;
  assistantId: string;
  metadata?: Record<string, unknown>;
}

export interface InitiateCallResult {
  vapiCallId: string;
}

export interface VoiceCallProvider {
  initiateCall(input: InitiateCallInput): Promise<InitiateCallResult>;
}

export const VOICE_CALL_PROVIDER = 'VOICE_CALL_PROVIDER';

export class VoiceProviderNotConfiguredError extends Error {
  constructor() {
    super('Vapi voice provider is not configured (organization vapiApiKey missing)');
  }
}

@Injectable()
export class VapiVoiceProvider implements VoiceCallProvider {
  private readonly logger = new Logger(VapiVoiceProvider.name);

  async initiateCall(input: InitiateCallInput): Promise<InitiateCallResult> {
    if (!input.apiKey?.trim()) {
      throw new VoiceProviderNotConfiguredError();
    }

    const response = await fetch('https://api.vapi.ai/call/phone', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${input.apiKey.trim()}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        assistantId: input.assistantId,
        phoneNumber: input.callerNumber
          ? { twilioPhoneNumber: input.callerNumber }
          : undefined,
        customer: { number: input.phoneNumber },
        metadata: input.metadata,
      }),
    });

    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      this.logger.error(`Vapi call failed (${response.status}): ${detail}`);
      throw new Error(`VAPI_CALL_FAILED:${response.status}`);
    }

    const json = (await response.json()) as { id?: string };
    return { vapiCallId: json.id ?? '' };
  }
}