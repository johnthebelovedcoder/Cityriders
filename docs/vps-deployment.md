# Deploying to a single VPS (Hostinger KVM 1 or similar)

Runs the web app (port 3000) and API (port 4000) under PM2, with Caddy providing HTTPS.
Postgres is **not** on the server: use a managed database (e.g. Neon) to save RAM.

## Why it fits a small server
- CI builds the app, the server never builds (builds need 2 GB+ RAM).
- Each Node process is capped (`--max-old-space-size`) and PM2 restarts it if it leaks.
- 2 GB swap is a safety net against out-of-memory kills.

## One-time setup
1. Create an Ubuntu 22.04/24.04 VPS and point DNS at its IP:
   - `A  @    -> <server IP>`
   - `A  api  -> <server IP>`
   - `CNAME www -> cityriders.ng`
2. Copy `deploy/setup-server.sh` to the server and run it as root. It adds swap, installs
   Node 22, pnpm, PM2 and Caddy, creates the `deploy` user, and enables a firewall (SSH, 80, 443).
3. Create a dedicated SSH key pair for CI. Put the public key in
   `/home/deploy/.ssh/authorized_keys` on the server.
4. Create `/etc/cityrider/api.env` and `/etc/cityrider/web.env` from
   `deploy/api.env.example` and `deploy/web.env.example`. Fill in the real database URL,
   `JWT_SECRET`, SMTP, SMS and Paystack values. Never commit these.
5. Copy `deploy/Caddyfile` to `/etc/caddy/Caddyfile`, then `systemctl reload caddy`.
6. In GitHub, add repository **secrets** `VPS_HOST` (server IP) and `VPS_SSH_KEY`
   (the private key), and a repository **variable** `NEXT_PUBLIC_API_URL` set to
   `https://api.cityriders.ng/api/v1`.

## Deploying
Every push to `main` deploys automatically (docs-only changes are skipped). The workflow
installs, builds, runs the API tests, copies the result to `/srv/cityrider`, runs
`prisma migrate deploy`, reloads PM2, and checks the API answers. A failing build or test
stops it before anything reaches the server. To re-deploy without a new commit:
GitHub, Actions, **Deploy to VPS**, Run workflow.

Because migrations run on every deploy, never push a migration that deletes data without
checking it first.

## Notes
- `NEXT_PUBLIC_*` values are baked in at build time, so change the GitHub variable and re-run.
- The CI runner and server are both Linux x64, so Prisma's engine binary matches. If you
  move the server to ARM, add the right `binaryTargets` to the Prisma schema.
- Back up the database separately (Neon keeps point-in-time history; otherwise run `pg_dump` nightly).
- Watch memory with `pm2 monit` and `free -h`. If it stays tight, upgrade to KVM 2.
