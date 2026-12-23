# Vercel deployment

Cityrider uses two Vercel projects connected to the same repository. Keep the Render services running until the Vercel deployment has been verified.

## Projects

| Project | Root directory | Framework |
| --- | --- | --- |
| cityrider-web | `apps/web` | Next.js |
| cityrider-api | `apps/api` | NestJS |

Enable access to source files outside the root directory for both projects. The build commands and installation commands are in each app's `vercel.json`. Use Node.js 24 and the pnpm version specified in the root `package.json`.

## Environment

Set `NEXT_PUBLIC_API_URL` in the web project to the API deployment URL followed by `/api/v1`. Set `NEXT_PUBLIC_DEMO_MODE=false` for live deployments. Rebuild the web project after changing public variables. A separate demo project can use `NEXT_PUBLIC_DEMO_MODE=true` with no API URL.

The API requires `DATABASE_URL`, `DATABASE_URL_UNPOOLED`, `JWT_SECRET`, and `CORS_ORIGINS`. Set `CORS_ORIGINS` to the exact web origin. Carry over the existing production integration settings for email, SMS and Paystack where used. Use the existing production database only after confirming its identity and migration state. Run Prisma migrations against the confirmed database before switching traffic.

## Runtime checks

NestJS process schedules do not reliably run on Vercel Functions. The existing jobs cover invoice generation, expired payment cleanup and expired reset token cleanup. Configure a durable scheduler before switching the API. Avoid running the invoice job on both hosts during the transition. Socket.IO connections can land on different function instances, so live events need shared messaging or a dedicated persistent service.

Verify login, MFA, tracking, invoice generation, uploads and payment callbacks against the deployed API. Update the Paystack webhook to the new API URL only after verification. Keep Render available for rollback until these checks pass.
