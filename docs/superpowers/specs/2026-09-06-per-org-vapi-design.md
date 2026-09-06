# Per-Org Vapi Design — 2026-09-06

## Goal
Full per-organization Vapi credentials: each org owns its `vapiApiKey`,
`vapiAssistantId`, and caller `twilioNumber` (E.164). No platform fallback
in the happy path. Missing credentials → call `SKIPPED` with a reason
(soft-enforced), UI shows a blocking "not configured" state.

## Current state
- `Organization` has `vapiAssistantId` + `twilioNumber`; no `vapiApiKey`.
- `VoiceService.startOutboundCall` falls back org → `VAPI_ASSISTANT_ID` /
  `DEFAULT_TWILIO_NUMBER` (`apps/api/src/voice/voice.service.ts:51-58`).
- `VapiVoiceProvider` uses platform `VAPI_API_KEY` from constructor
  (`apps/api/src/voice/voice.provider.ts:30-34`).
- Super-admin page `apps/web/src/app/dashboard/admin/organizations/[id]/page.tsx`
  and broker tab in `apps/web/src/components/dashboard/assistants-panel.tsx`
  already edit assistant ID + caller number.
- Broker has duplicate endpoints `PATCH me/assistant-config` and
  `PATCH me/voice` (`apps/api/src/organizations/organizations.controller.ts`).

## Changes

### 1. Data model
- Add `Organization.vapiApiKey String?` (nullable for migration, required at
  app layer). Keep `vapiAssistantId`, `twilioNumber` (E.164, sent as Vapi
  `twilioPhoneNumber`).
- One Prisma migration, backfill `NULL`. Seed leaves it empty so the
  "not configured" state is visible.

### 2. Backend
- `VapiVoiceProvider.initiateCall` takes per-call `apiKey`; remove
  constructor `VAPI_API_KEY` (keep env read as deprecated fallback guard
  only if needed for tests, default off).
- `VoiceService.startOutboundCall`: load org key/assistant/number, no
  platform fallback. Missing key or assistant → call `SKIPPED` + warn log
  naming the org; store skip reason where the `Call` model allows.
- New `GET /organizations/me/voice-status` → `{ configured, vapiAssistantId,
  twilioNumber, vapiApiKeyMasked }` (key never returned in clear).
- New `POST /organizations/me/voice-verify` → server-side
  `GET https://api.vapi.ai/assistant/{id}` with org key; returns ok/error.
- DTOs: add write-only `vapiApiKey` to `UpdateOrganizationConfigDto` and
  `UpdateAssistantConfigDto`; mask on read like `stripeSecretKeyMasked`.
- Dedupe: keep `me/assistant-config`, deprecate/remove `me/voice`.

### 3. Frontend
- Super-admin org page + broker Assistants → Configuration: three required
  fields (API key password input with masked placeholder, Assistant ID with
  UUID hint, caller E.164). Fix label "ou ID du numéro Vapi" → E.164 only.
- Effective-configuration badge (Configuré / Non configuré — appels ignorés).
- Verify button → `voice-verify`, success/error toast.
- Wire broker checklist "Assistant IA configuré" to `voice-status.configured`.

### 4. Validation & errors
- Assistant ID: trim, UUID-ish format hint, `MaxLength(100)` kept.
- Caller: E.164 regex `^\+[1-9]\d{7,14}$`, `MaxLength(20)` kept.
- API key: write-only, trimmed, never logged or returned.
- Verify failures surface Vapi HTTP status without leaking the key.

### 5. Testing & rollout
- `prisma migrate dev --name per-org-vapi-key`, `prisma generate`.
- `tsc --noEmit`, `eslint`, `jest` (voice service SKIPPED cases, verify
  endpoint with mocked fetch).
- Curl `voice-status` / `voice-verify` through the tunnel.
- Existing orgs show "Non configuré" until filled; no downtime, no data loss.
- Follow-up: remove `VAPI_ASSISTANT_ID` fallback references and outdated
  `handoff.md:196` line once rolled out.
