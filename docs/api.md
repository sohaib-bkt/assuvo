# Assuvo — API Reference (Sprint 1)

Base URL: `http://localhost:3001/api` (dev). Swagger UI available at `/api/docs` when
`NODE_ENV !== production`.

All authenticated endpoints require `Authorization: Bearer <accessToken>`.

## Auth

### POST /auth/register

Create an organization + its first admin user.

```json
{
  "organizationName": "Acme Insurance",
  "email": "admin@acme.io",
  "password": "password123",
  "firstName": "Ada",
  "lastName": "Lovelace"
}
```

Response `200`:

```json
{
  "user": { "id": "...", "email": "admin@acme.io", "role": "COURTIER", "organizationId": "..." },
  "tokens": { "accessToken": "...", "refreshToken": "..." }
}
```

### POST /auth/login

```json
{ "email": "admin@acme.io", "password": "password123" }
```

### POST /auth/refresh

```json
{ "refreshToken": "..." }
// → { "accessToken": "...", "refreshToken": "..." }
```

### POST /auth/logout (auth)

Invalidates the stored refresh token. Returns `204`.

## Users

### GET /users/me (auth)

Returns the current user with their organization.

## Leads

Scoped to the caller's organization. Requires `Bearer` token.

| Method | Path               | Description                       |
| ------ | ------------------ | --------------------------------- |
| POST   | /leads             | Create a lead                     |
| GET    | /leads?status=NEW  | List leads (optional status filter)|
| GET    | /leads/:id         | Get one lead                      |
| PATCH  | /leads/:id/status  | Update lead status                |

### POST /leads

```json
{
  "firstName": "John",
  "lastName": "Doe",
  "email": "john@example.com",
  "phone": "+33612345678",
  "source": "WEBSITE"
}
```

### PATCH /leads/:id/status

```json
{ "status": "QUALIFIED" }
```

## Health

### GET /health

Returns `{ "status": "ok", "database": "up" }` — checks the DB connection.

## Enums

- `UserRole`: `SUPER_ADMIN` | `COURTIER`
- `LeadStatus`: `NEW` | `CONTACTED` | `QUALIFIED` | `REJECTED` | `HUMAN_REVIEW`
- `LeadSource`: `WEBSITE` | `ADVERTISING` | `FORM` | `WHATSAPP` | `INBOUND_CALL` | `CRM` | `API`