export const WEBHOOK_EVENTS = [
  'lead.created',
  'call.completed',
  'application.status_changed',
  'application.paid',
] as const;

export type WebhookEventType = (typeof WEBHOOK_EVENTS)[number];

export const WEBHOOK_EVENT_LABELS: Record<WebhookEventType, string> = {
  'lead.created': 'Lead créé',
  'call.completed': 'Appel terminé',
  'application.status_changed': 'Statut dossier modifié',
  'application.paid': 'Dossier payé',
};

export interface WebhookEventBody {
  event: WebhookEventType;
  createdAt: string;
  data: Record<string, unknown>;
}
