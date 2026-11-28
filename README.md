# SayGo! · Phase 1

A mobile-friendly foundation for family-managed PSLE English oral practice. This phase includes email-link parent sign-in, child profiles, single-use child practice links, and a server-side gate for voice consent. The child home displays consent status. The app does not request microphone access in this phase.

## Run locally

Use Node.js 22 or newer and Docker with Compose.

```sh
cp .env.example .env
npm ci
docker compose up -d db
npm run db:generate
npm run db:deploy
npm run dev
```

Open http://localhost:3000. In local development the parent sign-in link appears in the API terminal. Use test email addresses and nicknames.

| Setting | Purpose |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string. The example matches the local Compose service. |
| `APP_ORIGIN` | Exact origin used in links and write requests. Use the HTTPS app origin outside localhost. |
| `API_PORT` | Local port for Fastify. Next.js forwards same-origin requests to it. |
| `AUTH_LOG_LINKS` | Enable console delivery only in localhost development. Set to `0` for email delivery. |
| `SMTP_URL`, `MAIL_FROM` | Server-only SMTP connection and sender for HTTPS deployments. |

For a phone, use an HTTPS deployment with an SMTP sender, Postgres, and the web and API processes on the same host. Expose only the web service. Production SMTP delivery and phone testing are pending.

## Review checklist

1. Request a parent sign-in link, open it, and select **Continue**. Try to reuse the original link.
2. Add a child using a nickname. Generate a practice link and open it in a separate browser profile or private window.
3. Confirm the child sees **Ask your parent to allow voice practice**. Grant consent in the parent window, then refocus or refresh the child window.
4. Withdraw consent and refocus or refresh again. Confirm the child sees that consent is needed.
5. Open the parent dashboard from the child-only window. Sign in as a different parent in a separate browser profile and confirm its list excludes the first family’s child.

Run `npm run check`, `npm run build`, and `npm test` with the local PostgreSQL service running. The integration test creates and cleans up its own family records.

## Source map

- `apps/web` contains Next.js routes.
- `apps/api` contains Fastify authentication, guardian-level access and voice consent.
- `packages/db` contains the Prisma schema and migrations.
- `packages/contracts` contains validation and the consent policy version.

## Deploy the Phase 1 review build

The Docker image runs Next.js on port 3000 and Fastify on the container's
loopback interface. Put port 3000 behind your hosting provider's HTTPS
endpoint. Keep the PostgreSQL connection string and SMTP credentials in
the host's secret store.

```sh
docker build -t saygo:phase-1 .
docker run --rm --env-file /path/to/deploy.env saygo:phase-1 npm run db:deploy
docker run --rm --env-file /path/to/deploy.env -p 127.0.0.1:3000:3000 saygo:phase-1
```

Use a database reachable from the container. Set `APP_ORIGIN` to the exact
external HTTPS origin, `AUTH_LOG_LINKS=0`, and configure `DATABASE_URL`,
`SMTP_URL`, and `MAIL_FROM`. Keep the image's internal API on its default
port 3001. The loopback port mapping above assumes a reverse proxy on the
same host. On a managed container platform, route HTTPS traffic to
container port 3000 through the platform's ingress.

Start with test accounts. Verify that a sign-in email arrives, its link opens
on the deployed hostname, and a single-use child practice link works on a
second device.

If your build network uses a private CA, pass its trusted CA bundle as a
BuildKit secret with `--secret id=build_ca,src=/path/to/ca-bundle.pem`.
The bundle is used during dependency installation and is never copied into
the image.
