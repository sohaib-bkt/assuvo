# Per-Org Vapi Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Each organization owns its Vapi credentials (`vapiApiKey`, `vapiAssistantId`, E.164 `twilioNumber`) with no platform fallback; missing credentials skip calls and show "Non configuré" in the UI.

**Architecture:** Add nullable `vapiApiKey` to `Organization`, thread it per-call through `VoiceService` → `VapiVoiceProvider` (provider becomes stateless), add `voice-status`/`voice-verify` broker endpoints, expose masked key in platform/broker config, add key field + verify button to both UIs.

**Tech Stack:** NestJS + Prisma + class-validator, Next.js + TanStack Query + shadcn/ui, Jest + ts-jest.

**Spec:** `docs/superpowers/specs/2026-09-06-per-org-vapi-design.md`

## Global Constraints

- Prisma schema lives at `apps/api/prisma/schema.prisma`; migrate with `pnpm exec prisma migrate dev --name <name>` run from `apps/api`, then `pnpm exec prisma generate`.
- After `nest build`, always run `mkdir -p dist/generated && cp -r src/generated/prisma dist/generated/prisma`.
- Web imports shared types only from `@/lib/types` (re-exported from `@assuvo/types`); `NEXT_PUBLIC_API_URL=http://localhost:3001/api` for local dev.
- Vapi API key is write-only: never returned in clear, never logged; masked as `first8…last4` like Stripe keys.
- Caller number stays E.164, sent as Vapi `twilioPhoneNumber`; E.164 regex is `^\+[1-9]\d{7,14}$`.

---

## File Map

| File | Responsibility |
|---|---|
| `apps/api/prisma/schema.prisma` | Add `vapiApiKey String?` to `Organization` |
| `apps/api/src/voice/voice.provider.ts` | Per-call `apiKey` input, stateless provider |
| `apps/api/src/voice/voice.module.ts` | Register provider with `useClass` (drop `ConfigService` factory) |
| `apps/api/src/voice/voice.service.ts` | Org-only credentials, `SKIPPED` when missing |
| `apps/api/src/voice/voice.service.spec.ts` | Update + new `SKIPPED` tests |
| `apps/api/src/organizations/dto/assistant-config.dto.ts` | Add `vapiApiKey`, E.164 validation |
| `apps/api/src/organizations/organizations.service.ts` | `getVoiceStatus`, `verifyVoice`, key-aware update |
| `apps/api/src/organizations/organizations.controller.ts` | `GET voice-status`, `POST voice-verify` routes |
| `apps/api/src/platform/dto/organization.dto.ts` | Add `vapiApiKey` to config/create DTOs, E.164 validation |
| `apps/api/src/platform/platform.service.ts` | Masked key in `getConfig`, key-aware `updateConfig`/`createOrganization` |
| `packages/types/src/index.ts` | `vapiApiKeyMasked` on `OrganizationConfig`, new `OrganizationVoiceStatus` |
| `apps/web/src/lib/types.ts` | Re-export `OrganizationVoiceStatus` |
| `apps/web/src/components/dashboard/assistants-panel.tsx` | Broker key field, badge, verify button, label fix |
| `apps/web/src/app/dashboard/admin/organizations/[id]/page.tsx` | Super-admin key field |

---

### Task 1: Prisma schema + migration + client

**Files:**
- Modify: `apps/api/prisma/schema.prisma:119-124`
- Test: `apps/api/prisma/migrations/<new>/migration.sql` (generated)

**Interfaces:**
- Consumes: nothing
- Produces: `Organization.vapiApiKey: string | null` for Tasks 2–4

- [ ] **Step 1: Add the column to the schema**

In `apps/api/prisma/schema.prisma`, inside `model Organization`, after `vapiAssistantId`:

```prisma
  twilioNumber    String?
  vapiAssistantId String?
  // Per-organization Vapi credentials. When null, voice calls for this
  // organization are SKIPPED and the UI shows "Non configuré".
  vapiApiKey      String?
```

- [ ] **Step 2: Create the migration and regenerate the client**

Run (workdir `apps/api`):

```bash
pnpm exec prisma migrate dev --name per-org-vapi-key
pnpm exec prisma generate
```

Expected: new directory `apps/api/prisma/migrations/<timestamp>_per-org-vapi-key/` containing `migration.sql` with `ALTER TABLE "Organization" ADD COLUMN "vapiApiKey" TEXT;`, and `src/generated/prisma/client` types including `vapiApiKey`.

- [ ] **Step 3: Verify the generated client knows the field**

Run (workdir `apps/api`):

```bash
grep -c "vapiApiKey" src/generated/prisma/client/index.d.ts
```

Expected: a nonzero count.

- [ ] **Step 4: Commit**

```bash
git add apps/api/prisma/schema.prisma apps/api/prisma/migrations
git status --short
git commit -m "feat(api): add per-org vapiApiKey to Organization"
```

Check `git status` first: if the generated Prisma client under `apps/api` is git-tracked and changed, add those paths too.

---

### Task 2: Stateless voice provider + org-only service (TDD)

**Files:**
- Modify: `apps/api/src/voice/voice.provider.ts:4-34`
- Modify: `apps/api/src/voice/voice.module.ts:11-16`
- Modify: `apps/api/src/voice/voice.service.ts:36-58`, `70-76`
- Test: `apps/api/src/voice/voice.service.spec.ts`

**Interfaces:**
- Consumes: `Organization.vapiApiKey` from Task 1
- Produces: `initiateCall(input: { apiKey: string; phoneNumber: string; callerNumber?: string | null; assistantId: string; metadata?: Record<string, unknown> })` for Task 3 tests

- [ ] **Step 1: Update the failing spec — org mocks carry `vapiApiKey`**

In `apps/api/src/voice/voice.service.spec.ts`, change the first test's org mock to:

```ts
organization: { twilioNumber: '+3312345678', vapiAssistantId: 'assistant-1', vapiApiKey: 'key-1' },
```

and the expectation to:

```ts
expect(provider.initiateCall).toHaveBeenCalledWith(
  expect.objectContaining({
    apiKey: 'key-1',
    phoneNumber: '+33612345678',
    callerNumber: '+3312345678',
    assistantId: 'assistant-1',
  }),
);
```

- [ ] **Step 2: Add SKIPPED tests for missing key / missing assistant**

Append inside `describe('startOutboundCall')`:

```ts
it('skips the call when the org has no vapi api key', async () => {
  prisma.lead.findFirst.mockResolvedValue({
    id: 'lead-1',
    phone: '+33612345678',
    organization: { twilioNumber: '+3312345678', vapiAssistantId: 'assistant-1', vapiApiKey: null },
  });

  await service.startOutboundCall('lead-1', 'org-1');

  expect(provider.initiateCall).not.toHaveBeenCalled();
  expect(prisma.call.update).toHaveBeenCalledWith({
    where: { id: 'call-1' },
    data: expect.objectContaining({ status: CallStatus.SKIPPED }),
  });
});

it('skips the call when the org has no vapi assistant id', async () => {
  prisma.lead.findFirst.mockResolvedValue({
    id: 'lead-1',
    phone: '+33612345678',
    organization: { twilioNumber: '+3312345678', vapiAssistantId: null, vapiApiKey: 'key-1' },
  });

  await service.startOutboundCall('lead-1', 'org-1');

  expect(provider.initiateCall).not.toHaveBeenCalled();
  expect(prisma.call.update).toHaveBeenCalledWith({
    where: { id: 'call-1' },
    data: expect.objectContaining({ status: CallStatus.SKIPPED }),
  });
});
```

- [ ] **Step 3: Run the spec to verify the new tests fail**

Run (workdir `apps/api`):

```bash
pnpm exec jest src/voice/voice.service.spec.ts
```

Expected: FAIL — `initiateCall` called without `apiKey`, SKIPPED tests fail.

- [ ] **Step 4: Make the provider stateless with per-call `apiKey`**

Replace `apps/api/src/voice/voice.provider.ts:4-34` with:

```ts
export interface InitiateCallInput {
  apiKey: string;
  phoneNumber: string;
  callerNumber?: string | null;
  assistantId: string;
  metadata?: Record<string, unknown>;
}
```

and the provider class with:

```ts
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
```

Remove the `ConfigService` import and constructor. Update the error message to `'Vapi voice provider is not configured (organization vapiApiKey missing)'`.

- [ ] **Step 5: Update the module registration**

Replace `apps/api/src/voice/voice.module.ts:11-16` providers with:

```ts
providers: [
  VoiceService,
  VapiVoiceProvider,
  { provide: VOICE_CALL_PROVIDER, useExisting: VapiVoiceProvider },
],
```

and remove the `ConfigService` import.

- [ ] **Step 6: Use org-only credentials in `VoiceService`**

Replace `apps/api/src/voice/voice.service.ts:51-58` with:

```ts
const assistantId = lead.organization.vapiAssistantId?.trim() || '';
const apiKey = lead.organization.vapiApiKey?.trim() || '';
const callerNumber = lead.organization.twilioNumber?.trim() || null;
```

Remove the `ConfigService` import and constructor param. Then, after the `prisma.call.create` block and before the `try`, insert:

```ts
if (!apiKey || !assistantId) {
  await this.prisma.call.update({
    where: { id: call.id },
    data: { status: CallStatus.SKIPPED },
  });
  this.logger.warn(
    `[voice] org ${organizationId} missing Vapi credentials, call skipped (lead=${leadId}). ` +
      'Set vapiApiKey + vapiAssistantId on the organization to enable calls.',
  );
  return;
}
```

And add `apiKey` to the `provider.initiateCall` call:

```ts
const { vapiCallId } = await this.provider.initiateCall({
  apiKey,
  phoneNumber: lead.phone,
  callerNumber,
  assistantId,
  metadata: { leadId, organizationId, callId: call.id },
});
```

- [ ] **Step 7: Update the spec module (drop `ConfigService`)**

In `apps/api/src/voice/voice.service.spec.ts`, remove the `ConfigService` import and the `{ provide: ConfigService, useValue: ... }` block. In the first test's org mock (Step 1) the key is present. In the `'skips the call when the voice provider is not configured'` test, change the org mock to `{ twilioNumber: null, vapiAssistantId: null, vapiApiKey: null }` — it now passes without hitting the provider.

- [ ] **Step 8: Run the spec to verify it passes**

Run (workdir `apps/api`):

```bash
pnpm exec jest src/voice/voice.service.spec.ts
```

Expected: PASS, all tests green.

- [ ] **Step 9: Commit**

```bash
git add apps/api/src/voice/
git commit -m "feat(api): per-org Vapi credentials, skip calls when missing"
```

---

### Task 3: Broker voice endpoints (status + verify)

**Files:**
- Modify: `apps/api/src/organizations/dto/assistant-config.dto.ts`
- Modify: `apps/api/src/organizations/organizations.service.ts`
- Modify: `apps/api/src/organizations/organizations.controller.ts`

**Interfaces:**
- Consumes: `initiateCall` signature from Task 2 (verify uses raw `fetch`, not the provider)
- Produces: `GET /organizations/me/voice-status`, `POST /organizations/me/voice-verify` for Task 6

- [ ] **Step 1: Extend the DTO with key + E.164 validation**

Replace `apps/api/src/organizations/dto/assistant-config.dto.ts` with:

```ts
import { IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class UpdateAssistantConfigDto {
  @ApiPropertyOptional({ description: "Clé API Vapi de l'organisation (jamais retournée en clair)" })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  vapiApiKey?: string;

  @ApiPropertyOptional({ description: "ID de l'assistant Vapi (ex: xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx)" })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  vapiAssistantId?: string;

  @ApiPropertyOptional({ description: "Numéro d'appelant au format E.164 (ex: +33612345678)" })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  @Matches(/^\+[1-9]\d{7,14}$/, { message: 'twilioNumber must be E.164 (e.g. +33612345678)' })
  twilioNumber?: string;
}
```

- [ ] **Step 2: Add `getVoiceStatus` + `verifyVoice` to the service**

In `apps/api/src/organizations/organizations.service.ts`, add after `updateAssistantConfig`:

```ts
async getVoiceStatus(organizationId: string) {
  const organization = await this.prisma.organization.findUnique({
    where: { id: organizationId },
    select: { id: true, twilioNumber: true, vapiAssistantId: true, vapiApiKey: true },
  });
  if (!organization) {
    throw new NotFoundException('ORGANIZATION_NOT_FOUND');
  }
  return {
    id: organization.id,
    configured: Boolean(organization.vapiApiKey?.trim() && organization.vapiAssistantId?.trim()),
    vapiAssistantId: organization.vapiAssistantId ?? null,
    twilioNumber: organization.twilioNumber ?? null,
    vapiApiKeyMasked: organization.vapiApiKey ? this.maskKey(organization.vapiApiKey) : null,
  };
}

async verifyVoice(organizationId: string) {
  const organization = await this.prisma.organization.findUnique({
    where: { id: organizationId },
    select: { vapiApiKey: true, vapiAssistantId: true },
  });
  if (!organization) {
    throw new NotFoundException('ORGANIZATION_NOT_FOUND');
  }
  const apiKey = organization.vapiApiKey?.trim() || '';
  const assistantId = organization.vapiAssistantId?.trim() || '';
  if (!apiKey || !assistantId) {
    return { ok: false as const, error: 'VOICE_NOT_CONFIGURED' };
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  try {
    const response = await fetch(`https://api.vapi.ai/assistant/${encodeURIComponent(assistantId)}`, {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: controller.signal,
    });
    if (!response.ok) {
      return { ok: false as const, error: `VAPI_VERIFY_FAILED:${response.status}` };
    }
    const json = (await response.json()) as { name?: string };
    return { ok: true as const, assistantName: json.name ?? null };
  } catch {
    return { ok: false as const, error: 'VAPI_VERIFY_ERROR' };
  } finally {
    clearTimeout(timeout);
  }
}
```

Also handle `vapiApiKey` in `updateAssistantConfig` — add:

```ts
if (dto.vapiApiKey !== undefined) {
  data.vapiApiKey = dto.vapiApiKey.trim() || null;
}
```

- [ ] **Step 3: Add the controller routes**

In `apps/api/src/organizations/organizations.controller.ts`, add after `updateAssistantConfig`:

```ts
@Get('me/voice-status')
getVoiceStatus(@CurrentUser() user: AuthenticatedUser) {
  return this.organizationsService.getVoiceStatus(user.organizationId);
}

@Post('me/voice-verify')
verifyVoice(@CurrentUser() user: AuthenticatedUser) {
  return this.organizationsService.verifyVoice(user.organizationId);
}
```

Add `Post` to the `@nestjs/common` import. Mark the legacy `@Patch('me/voice')` handler `@Deprecated()` with a comment pointing to `me/assistant-config` (keep it functioning).

- [ ] **Step 4: Type-check and commit**

Run (workdir `apps/api`):

```bash
pnpm exec tsc --noEmit
```

Expected: no errors. Then:

```bash
git add apps/api/src/organizations/
git commit -m "feat(api): voice-status and voice-verify endpoints, key-aware assistant config"
```

---

### Task 4: Platform config carries the key (masked)

**Files:**
- Modify: `apps/api/src/platform/dto/organization.dto.ts`
- Modify: `apps/api/src/platform/platform.service.ts`

**Interfaces:**
- Consumes: `Organization.vapiApiKey` from Task 1
- Produces: `GET /platform/organizations/:id/config` including `vapiApiKeyMasked` for Task 7

- [ ] **Step 1: Extend the DTOs**

In `apps/api/src/platform/dto/organization.dto.ts`:
- Add `vapiApiKey` (`@IsOptional() @IsString()`) to `CreateOrganizationDto` (after `vapiAssistantId`) and to `UpdateOrganizationConfigDto`.
- Add E.164 `@Matches(/^\+[1-9]\d{7,14}$/, ...)` to `twilioNumber` in `UpdateOrganizationConfigDto` and `UpdateOrganizationVoiceDto`, importing `Matches` from `class-validator`.

- [ ] **Step 2: Return the masked key from `getConfig`**

In `platform.service.ts` `getConfig`: add `vapiApiKey: true` to the select, and add to the return object:

```ts
vapiApiKeyMasked: org.vapiApiKey ? this.maskKey(org.vapiApiKey) : null,
```

- [ ] **Step 3: Accept the key in `updateConfig` and `createOrganization`**

In `updateConfig`, add:

```ts
if (dto.vapiApiKey !== undefined) data.vapiApiKey = dto.vapiApiKey.trim() || null;
```

In `createOrganization`, add `vapiApiKey: dto.vapiApiKey ?? null,` to the `data` object.

- [ ] **Step 4: Type-check and commit**

Run (workdir `apps/api`):

```bash
pnpm exec tsc --noEmit
```

Expected: no errors. Then:

```bash
git add apps/api/src/platform/
git commit -m "feat(api): platform org config carries masked vapiApiKey"
```

---

### Task 5: Shared types

**Files:**
- Modify: `packages/types/src/index.ts`
- Modify: `apps/web/src/lib/types.ts`

**Interfaces:**
- Consumes: backend shapes from Tasks 3–4
- Produces: `OrganizationVoiceStatus` for Task 6

- [ ] **Step 1: Extend `OrganizationConfig`, add `OrganizationVoiceStatus`**

In `packages/types/src/index.ts`, add `vapiApiKeyMasked: string | null;` to `OrganizationConfig`, and after `OrganizationVoiceSettings` add:

```ts
export interface OrganizationVoiceStatus {
  id: string;
  configured: boolean;
  vapiAssistantId: string | null;
  twilioNumber: string | null;
  vapiApiKeyMasked: string | null;
}
```

- [ ] **Step 2: Re-export from the web**

In `apps/web/src/lib/types.ts`, add `OrganizationVoiceStatus` to both the import list and the export list (alphabetical spot after `OrganizationVoiceSettings`).

- [ ] **Step 3: Type-check and commit**

Run (workdir `apps/web`):

```bash
pnpm exec tsc --noEmit
```

Expected: no errors (new optional usage only). Then:

```bash
git add packages/types/src/index.ts apps/web/src/lib/types.ts
git commit -m "feat(types): voice status + masked vapi key"
```

---

### Task 6: Broker UI — key field, badge, verify

**Files:**
- Modify: `apps/web/src/components/dashboard/assistants-panel.tsx`

**Interfaces:**
- Consumes: `GET voice-status`, `POST voice-verify` from Task 3; `OrganizationVoiceStatus` from Task 5

- [ ] **Step 1: Add key state + status query + mutations**

Add `const [vapiApiKey, setVapiApiKey] = useState("");`, extend `AssistantConfig` with `vapiApiKeyMasked?: string | null`, and add:

```tsx
const { data: voiceStatus } = useQuery({
  queryKey: ["voice-status"],
  queryFn: () => api.get<OrganizationVoiceStatus>("/organizations/me/voice-status"),
});
```

Add a verify mutation:

```tsx
const verifyVoiceMutation = useMutation({
  mutationFn: () => api.post<{ ok: boolean; assistantName?: string | null; error?: string }>("/organizations/me/voice-verify", {}),
  onSuccess: (data) => {
    if (data.ok) toast.success(`Assistant vérifié${data.assistantName ? ` — ${data.assistantName}` : ""}`);
    else toast.error(`Vérification échouée: ${data.error ?? "erreur inconnue"}`);
  },
  onError: (error: Error) => toast.error(error.message),
});
```

Include `vapiApiKey: vapiApiKey.trim() || undefined` in the existing `saveAssistantConfigMutation` payload, and invalidate `["voice-status"]` on save success. Import `OrganizationVoiceStatus` type.

- [ ] **Step 2: Render key field, badge, verify button, fixed label**

In the Configuration → Vapi card: show a `Configuré` / `Non configuré — appels ignorés` badge from `voiceStatus?.configured`; add a password `Input` for the API key with placeholder `voiceStatus?.vapiApiKeyMasked ? Conserver la clé actuelle (${voiceStatus.vapiApiKeyMasked}) : "sk-…"`; change label `Numéro d'appelant (Vapi caller number ID)` to `Numéro d'appelant (format E.164)` with placeholder `+33612345678`; add a `Vérifier` outline button calling `verifyVoiceMutation.mutate()`.

- [ ] **Step 3: Wire the checklist to the status**

Change the checklist item `Assistant IA configuré pour cette organisation` from `Boolean(assistantConfig?.vapiAssistantId)` to `Boolean(voiceStatus?.configured)`.

- [ ] **Step 4: Type-check and commit**

Run (workdir `apps/web`):

```bash
pnpm exec tsc --noEmit
```

Expected: no errors. Then:

```bash
git add apps/web/src/components/dashboard/assistants-panel.tsx
git commit -m "feat(web): per-org Vapi key field, status badge, verify button"
```

---

### Task 7: Super-admin UI — key field

**Files:**
- Modify: `apps/web/src/app/dashboard/admin/organizations/[id]/page.tsx`

**Interfaces:**
- Consumes: `vapiApiKeyMasked` in `OrganizationConfig` from Tasks 4–5

- [ ] **Step 1: Add key state + save plumbing**

Add `const [vapiApiKey, setVapiApiKey] = useState("");` and include `vapiApiKey: vapiApiKey.trim() || undefined` in the `save.mutate` body.

- [ ] **Step 2: Render the password input in the Vapi card**

In the `Assistant vocal (Vapi)` card, after the Assistant ID input, add:

```tsx
<div className="space-y-2">
  <Label htmlFor="cfg-vapi-key">Vapi API key (clé secrète)</Label>
  <Input
    id="cfg-vapi-key"
    type="password"
    placeholder={config.vapiApiKeyMasked ? `Conserver la clé actuelle (${config.vapiApiKeyMasked})` : "Clé API Vapi de l'organisation"}
    value={vapiApiKey}
    onChange={(e) => setVapiApiKey(e.target.value)}
  />
  <p className="text-xs text-muted-foreground">
    Requise — sans elle, les appels de cette organisation sont ignorés.
  </p>
</div>
```

Also fix the caller label `Numéro d'appelant (Vapi caller number ID)` → `Numéro d'appelant (format E.164)` and placeholder `+33612345678`.

- [ ] **Step 3: Type-check and commit**

Run (workdir `apps/web`):

```bash
pnpm exec tsc --noEmit
```

Expected: no errors. Then:

```bash
git add apps/web/src/app/dashboard/admin/organizations/\[id\]/page.tsx
git commit -m "feat(web): super-admin per-org Vapi key field"
```

---

### Task 8: End-to-end verification

**Files:** none (verification only)

- [ ] **Step 1: Lint + type-check + unit tests**

Run (workdir `apps/api`):

```bash
pnpm exec tsc --noEmit && pnpm exec eslint src/voice src/organizations src/platform && pnpm exec jest src/voice
```

Expected: all green. Then (workdir `apps/web`):

```bash
pnpm exec tsc --noEmit
```

Expected: no errors.

- [ ] **Step 2: Rebuild + restart the API**

Run (workdir `apps/api`):

```bash
pnpm exec nest build && mkdir -p dist/generated && cp -r src/generated/prisma dist/generated/prisma && kill $(lsof -t -i:3001 -sTCP:LISTEN) 2>/dev/null; nohup node --enable-source-maps dist/main.js > /tmp/opencode/api.log 2>&1 & sleep 5; curl -s http://localhost:3001/api/health
```

Expected: `{"status":"ok","database":"up"}`.

- [ ] **Step 3: Exercise the new endpoints**

Run:

```bash
TOKEN=$(curl -s -X POST http://localhost:3001/api/auth/login -H "Content-Type: application/json" -d '{"email":"broker@assuvo.local","password":"broker1234"}' | python3 -c "import sys,json; print(json.load(sys.stdin)['tokens']['accessToken'])")
curl -s http://localhost:3001/api/organizations/me/voice-status -H "Authorization: Bearer $TOKEN"
curl -s -X POST http://localhost:3001/api/organizations/me/voice-verify -H "Authorization: Bearer $TOKEN"
```

Expected: `voice-status` returns `{ configured: false, ... }` for the seed org (no key yet); `voice-verify` returns `{ ok: false, error: "VOICE_NOT_CONFIGURED" }`.

- [ ] **Step 4: Update the handoff doc**

In `handoff.md`, change line 196 `- ⏳ Vapi Assistant ID per org (voice service ready, UI pending)` to `- ✅ Vapi per-org credentials (vapiApiKey + assistant ID + caller number, UI done)`, and commit:

```bash
git add handoff.md
git commit -m "docs: mark per-org Vapi complete"
```
