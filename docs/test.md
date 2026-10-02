# Assuvo — Guide de test (Sprints 1 & 2)

Tout pour vérifier le parcours : fondations multi-tenant (Admin SaaS / Courtier),
capture de lead par webhook et appel sortant IA (Vapi).

## 0. Pré-requis (une fois)

```bash
# 1. Démarrer Postgres + Redis (conteneurs)
docker compose -f infrastructure/docker-compose.yml up -d

# 2. Installer les dépendances (racine du repo)
pnpm install

# 3. Appliquer les migrations + seed (admin SaaS + 2 courtiers + grilles tarifaires)
pnpm --filter @assuvo/api db:migrate
pnpm --filter @assuvo/api db:seed
```

## 1. Lancer

```bash
pnpm dev          # web sur http://localhost:3000, API sur http://localhost:3001/api
```

## 2. Comptes de test (créés par le seed)

| Rôle        | Email                      | Mot de passe      |
|-------------|----------------------------|-------------------|
| SUPER_ADMIN | `super@assuvo.local`       | `superadmin1234`  |
| Courtier 1  | `broker@assuvo.local`      | `broker1234`      |
| Courtier 2  | `courtier2@assuvo.local`   | `broker2345`      |

Le seed imprime la **clé API** du courtier 1 (sinon le courtier peut en créer une :
`POST /api/api-keys`).

## 3. Tests automatisés

```bash
pnpm --filter @assuvo/api test      # 10 tests (auth, intake, voice/Vapi)
pnpm --filter @assuvo/api lint
pnpm typecheck                       # tsc API + web
pnpm build                           # build API + web
```

## 4. Test du parcours complet (bout en bout)

```bash
B=http://localhost:3001/api
KEY=<ta clé API du courtier 1>

echo "1. health:"; curl -s $B/health

SUPER=$(curl -s -X POST $B/auth/login -H "Content-Type: application/json" -d '{"email":"super@assuvo.local","password":"superadmin1234"}' | python3 -c "import sys,json;print(json.load(sys.stdin)['tokens']['accessToken'])")
BROKER=$(curl -s -X POST $B/auth/login -H "Content-Type: application/json" -d '{"email":"broker@assuvo.local","password":"broker1234"}' | python3 -c "import sys,json;print(json.load(sys.stdin)['tokens']['accessToken'])")

echo "2. Admin SaaS - lister les orgs:"; curl -s $B/platform/organizations -H "Authorization: Bearer $SUPER"
echo "3. Admin SaaS - créer un courtier:"; curl -s -X POST $B/platform/organizations -H "Authorization: Bearer $SUPER" \
  -H "Content-Type: application/json" -d '{"name":"Courtier Test","brokerEmail":"test@broker.io","brokerPassword":"password123","autoPriceCents":89000}'

echo "4. Isolation - leads du courtier 1 vs courtier 2 (le 2 voit 0):"
curl -s $B/leads -H "Authorization: Bearer $BROKER"

echo "5. Webhook - POST /webhooks/leads (nouveau lead NEW):"
curl -s -X POST $B/webhooks/leads -H "Authorization: Bearer $KEY" -H "Content-Type: application/json" \
  -d '{"firstName":"Karim","phone":"+33612345678","email":"karim@example.com","insuranceType":"AUTO","source":"FACEBOOK"}'

echo "6. Agent - servira le tarif (grille du courtier):"
curl -s -X POST $B/webhooks/vapi/tools/quote -H "Content-Type: application/json" \
  -d '{"organizationId":"<orgId du courtier 1>","insuranceType":"AUTO"}'
```

### Résultats attendus

- **Étape 5** : le webhook retourne `{ "success": true, "leadId": "...", "status": "NEW" }`.
- ~2 secondes après, dans les logs API (notre fichier si lancé en prod : `/tmp/opencode/api.log`) :

  ```
  [voice] no Vapi credentials configured, call skipped ...
  ```

  Et un enregistrement `Call` (status `SKIPPED`) est créé en base (une ligne
  `call: ... OUTBOUND SKIPPED to +33612345678` via la requête ci-dessous).

- **Étape 6** (champ `organizationId` = celui du courtier 1) :

  ```json
  { "quote": "950.00 EUR per year", "priceCents": 95000, "currency": "EUR" }
  ```

## 5. Vérifier la base directement (Call créé, isolation)

```bash
cd apps/api && mkdir -p .tmp && cat > .tmp/q.ts <<'EOF'
import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client';
const p = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
(async () => {
  const c = await p.call.findMany({ include: { lead: { select: { firstName: true, phone: true } } } });
  for (const x of c) console.log('call:', x.id.slice(0, 8), x.direction, x.status, 'to', x.phoneNumber);
  await p.$disconnect();
})();
EOF
npx ts-node .tmp/q.ts
rm -rf .tmp
``` 

## 6. Test dans le navigateur
 
1. **/register** → crée un courtier (rôle COURTRIER), redirige vers `/dashboard`
   (liste leads + bouton « Pricing grid »).
2. **/dashboard/pricing** (courtier) → affiche/édite la grille (ex. AUTO 950 €).
3. **Login `super@assuvo.local`** → dashboard = panneau **Admin SaaS** : liste des
   organisations, création, suspension. Chaque courtier → login distinct : les données
   sont bien isolées.
4. **Login `broker@assuvo.local`** → dashboard = leads du portefeuille ; changement de
   statut via la colonne Status.

## 7. Ce qui ne peut PAS être testé sans credentials externes

- Le **vrai appel vocal Vapi** (il faut `VAPI_API_KEY`, `VAPI_ASSISTANT_ID` et un
  numéro Twilio configuré par courtier via le panneau admin). Sans creds, tout le
  pipeline fonctionne mais l'appel est marqué `SKIPPED`.
- Le **webhook Vapi** (`/webhooks/vapi`) qui enregistre la transcription et passe le
  lead à `QUALIFIED`. Sans Vapi, ce parcours complet (call RINGING → completed →
  messages stockés → lead QUALIFIED) est couvert par le test unitaire
  `voice.service.spec.ts`.