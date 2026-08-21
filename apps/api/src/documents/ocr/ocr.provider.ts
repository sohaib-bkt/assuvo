export interface OcrAnalysisInput {
  buffer: Buffer;
  mimetype: string;
  originalName: string;
  requirementName?: string | null;
}

export interface OcrAnalysis {
  provider: string;
  rawText: string | null;
  fields: Record<string, string>;
  warnings: string[];
  confidence: number;
}

/**
 * Sprint 6 — pluggable document analysis.
 *
 * - `MistralOcrProvider` performs real OCR (PDF + images) when MISTRAL_API_KEY is set;
 *   confidence is derived from keyword hits in the extracted text.
 * - `HeuristicOcrProvider` (default) cannot read file contents, so it scores only
 *   verifiable signals (magic bytes, size, filename/requirement alignment).
 */
export interface OcrProvider {
  readonly name: string;
  analyze(input: OcrAnalysisInput): Promise<OcrAnalysis>;
}

export const OCR_PROVIDER = Symbol('OCR_PROVIDER');

const REQUIREMENT_KEYWORDS: Array<{ match: string[]; label: string }> = [
  { match: ['carte grise', 'certificat dimmatriculation', 'immatriculation'], label: 'carte-grise' },
  { match: ['permis de conduire', 'permis', 'conducteur'], label: 'permis' },
  { match: ['releve information', 'releve dinformation', 'antecedent', 'bonus', 'malus'], label: 'releve-information' },
  { match: ['justificatif de domicile', 'domicile', 'facture', 'quittance'], label: 'justificatif-domicile' },
];

/** Accent-insensitive, punctuation-light normalization for keyword matching. */
export function normalizeText(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function keywordsForRequirement(requirementName?: string | null): string[] {
  if (!requirementName) {
    return [];
  }
  const normalized = normalizeText(requirementName);
  const entry = REQUIREMENT_KEYWORDS.find((candidate) =>
    candidate.match.some((keyword) => normalized.includes(normalizeText(keyword))),
  );
  if (entry) {
    return entry.match.map((k) => normalizeText(k));
  }
  return [normalized];
}

/** Returns matched keyword ratio (0..1) of the requirement's keywords inside text. */
export function scoreKeywords(text: string, requirementName?: string | null): number {
  const keywords = keywordsForRequirement(requirementName);
  if (keywords.length === 0) {
    return 0;
  }
  const normalized = normalizeText(text);
  const hits = keywords.filter((keyword) => normalized.includes(keyword)).length;
  return hits / keywords.length;
}
