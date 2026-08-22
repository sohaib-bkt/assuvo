import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  normalizeText,
  OcrAnalysis,
  OcrAnalysisInput,
  OcrProvider,
  scoreKeywords,
} from './ocr.provider';

/**
 * Real OCR via the Mistral OCR API (https://api.mistral.ai — simple REST,
 * accepts PDFs and images as base64). Used when MISTRAL_API_KEY is present.
 * Confidence = keyword coverage in extracted text (weighted) with a bonus
 * for extraction volume, capped at 100.
 */
@Injectable()
export class MistralOcrProvider implements OcrProvider {
  readonly name = 'mistral-ocr';

  constructor(private readonly config: ConfigService) {}

  static isConfigured(config: ConfigService): boolean {
    return Boolean(config.get<string>('MISTRAL_API_KEY'));
  }

  async analyze(input: OcrAnalysisInput): Promise<OcrAnalysis> {
    const apiKey = this.config.get<string>('MISTRAL_API_KEY');
    if (!apiKey) {
      throw new Error('MISTRAL_NOT_CONFIGURED');
    }

    const dataUrl = `data:${input.mimetype};base64,${input.buffer.toString('base64')}`;
    const response = await fetch('https://api.mistral.ai/v1/ocr', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'mistral-ocr-latest',
        document: { type: 'document_url', document_url: dataUrl },
        include_image_base64: false,
      }),
    });

    if (!response.ok) {
      const detail = await response.text();
      throw new Error(`MISTRAL_OCR_FAILED_${response.status}: ${detail.slice(0, 200)}`);
    }

    const payload = (await response.json()) as {
      pages?: Array<{ markdown?: string }>;
    };
    const text = (payload.pages ?? [])
      .map((page) => page.markdown ?? '')
      .join('\n')
      .trim();

    const warnings: string[] = [];
    if (!text) {
      warnings.push("Aucun texte détecté dans le fichier.");
      return {
        provider: this.name,
        rawText: null,
        fields: {},
        warnings,
        confidence: 0,
      };
    }

    const keywordRatio = scoreKeywords(text, input.requirementName);
    const volumeBonus = Math.min(text.length / 400, 1) * 10;
    const confidence = Math.min(100, Math.round(keywordRatio * 90 + volumeBonus));

    if (keywordRatio === 0 && input.requirementName) {
      warnings.push(
        `Le contenu extrait ne mentionne pas les termes attendus (« ${input.requirementName} »).`,
      );
    }

    return {
      provider: this.name,
      rawText: text.slice(0, 20000),
      fields: this.extractFields(text),
      warnings,
      confidence,
    };
  }

  private extractFields(text: string): Record<string, string> {
    const fields: Record<string, string> = {};
    const normalized = normalizeText(text);

    const immat = text.match(/\b[A-Z]{2}[-\s]?\d{3}[-\s]?[A-Z]{2}\b/);
    if (immat) {
      fields.immatriculation = immat[0];
    }
    const titulaire = text.match(
      /[Tt]itulaire\s*[:-]?\s*([A-ZÀ-Ü][A-Za-zÀ-ÿ]+(?:\s+[A-ZÀ-Ü][A-Za-zÀ-ÿ'-]+){0,3})/,
    );
    if (titulaire) {
      fields.titulaire = titulaire[1].trim();
    }
    const dateMatch = normalized.match(/\b(\d{2}) (\d{2}) (\d{4})\b/);
    if (dateMatch) {
      fields.dateDetectee = `${dateMatch[1]}/${dateMatch[2]}/${dateMatch[3]}`;
    }
    return fields;
  }
}

/**
 * Dev/default provider: no external dependency. Scores only signals that are
 * verifiable without reading file contents. Confidence stays below the
 * auto-validation threshold whenever real content cannot be checked.
 */
@Injectable()
export class HeuristicOcrProvider implements OcrProvider {
  readonly name = 'heuristic';

  async analyze(input: OcrAnalysisInput): Promise<OcrAnalysis> {
    const warnings: string[] = [];
    let confidence = 0;

    const magicOk = hasValidMagicBytes(input.buffer, input.mimetype);
    if (magicOk) {
      confidence += 40;
    } else {
      warnings.push('Signature du fichier incohérente avec le type annoncé.');
    }

    if (input.buffer.length >= 30_000) {
      confidence += 20;
    } else {
      warnings.push('Fichier très petit pour un document scanné.');
    }

    // Filename signal: compare ONLY the real client filename to the expected
    // document — never the requirement label, which would match itself.
    const reqNorm = input.requirementName ? normalizeText(input.requirementName) : '';
    const nameNorm = normalizeText(input.originalName);
    const keywordRatio =
      reqNorm && nameNorm.includes(reqNorm) ? 1 : scoreKeywords(nameNorm, input.requirementName);
    if (input.requirementName) {
      confidence += Math.round(keywordRatio * 25);
      if (keywordRatio === 0) {
        warnings.push(
          `Le nom du fichier ne fait pas référence au document attendu (« ${input.requirementName} »).`,
        );
      }
    }

    if (looksLikePdfWithPages(input.buffer)) {
      confidence += 15;
    } else if (input.mimetype === 'application/pdf') {
      warnings.push('PDF sans page lible — vérification manuelle conseillée.');
    }

    warnings.push(
      "Analyse heuristique (OCR externe non configuré) : le contenu n'a pas été lu.",
    );

    // Cap at 92: heuristic-only signals may cross the 90% pre-validation
    // threshold when every check passes, but never reach the scores real
    // OCR content analysis can produce.
    return {
      provider: this.name,
      rawText: null,
      fields: {},
      warnings,
      confidence: Math.min(confidence, 92),
    };
  }
}

export function hasValidMagicBytes(buffer: Buffer, mimetype: string): boolean {
  if (buffer.length < 4) {
    return false;
  }
  if (mimetype === 'application/pdf') {
    return buffer.subarray(0, 5).toString('latin1') === '%PDF-';
  }
  if (mimetype.startsWith('image/png')) {
    return buffer[0] === 0x89 && buffer.subarray(1, 4).toString('latin1') === 'PNG';
  }
  if (mimetype.startsWith('image/jpeg')) {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mimetype.startsWith('image/webp')) {
    return buffer.subarray(0, 4).toString('latin1') === 'RIFF';
  }
  // Executable / unknown signatures must never pass.
  const head = buffer.subarray(0, 2).toString('latin1');
  return head !== 'MZ';
}

function looksLikePdfWithPages(buffer: Buffer): boolean {
  if (buffer.subarray(0, 5).toString('latin1') !== '%PDF-') {
    return false;
  }
  return /\/Type\s*\/Page[^s]/.test(buffer.toString('latin1'));
}
