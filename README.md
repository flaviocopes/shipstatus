# ShipStatus // MK-1

A Next.js 16 + Tailwind CSS v4 + shadcn/ui status and release board built on [AWS Amplify](https://aws.amazon.com/amplify/) (`aws amplifygen3`) with managed PostgreSQL 17, Better Auth, and Postgres Row-Level Security (RLS).

- Live app: [shipstatus.amplify.app](https://shipstatus.amplify.app)
- Tech stack: Next.js 16, React 19, Tailwind CSS v4, shadcn/ui, `@aws-amplifygen3/backend-client-js`, PostgreSQL 17, Better Auth

## Run locally (zero AWS cost)

You need Node.js 22.12+, the latest AWS CLI v2 (`aws amplifygen3`), and Docker, OrbStack, or Finch running.

```bash
git clone https://github.com/flaviocopes/shipstatus
cd shipstatus
npm install
aws amplifygen3 local run
```

`aws amplifygen3 local run` boots Postgres 17, Better Auth, the PostgREST Data API, the Amplify Local Console (`http://localhost:54323`), Mailpit (`http://localhost:8025`), applies all SQL files in `migrations/`, and starts `next dev` on `http://localhost:3000`.

### Seed sample updates and a local maintainer account

In a second terminal while `local run` is active:

```bash
printf %s "local-demo-pass-2026" | aws amplifygen3 local backend user create --email demo@shipstatus.dev --name "Flavio Demo"
aws amplifygen3 local backend seed
```

Now open:

- `http://localhost:3000` to view the public status desk (anonymous callers see only published updates)
- `http://localhost:3000/login` to sign in with `demo@shipstatus.dev` or sign up a second account to test RLS
- `http://localhost:3000/dashboard` to toggle service channels and manage published and draft updates
- `http://localhost:54323` for the Amplify Local Console
- `http://localhost:8025` for Mailpit (captures local password reset emails)

### Useful local commands

```bash
aws amplifygen3 local gen-types --output-file src/db.types.ts
aws amplifygen3 local db lint --level error
aws amplifygen3 local stop
```

## Deploy to your own AWS account

Sign in with the AWS CLI (pick one of the 9 supported Regions such as `us-east-1` or `eu-west-1`), change `"name"` in `amplify.jsonc` to your own app name, then create and deploy:

```bash
aws login
aws amplifygen3 create
aws amplifygen3 deploy
```

> Note: Root `backend.auth` in `amplify.jsonc` leaves self-sign-up enabled for `local run` and `preview` so anyone cloning the repo can test `/login` and RLS locally, while `env.production.backend.auth` sets `"disableSignUp": true` to keep the live demo read-only. For a production app with public sign-ups, remove `disableSignUp` (and enable `"requireEmailVerification": true`) and restrict `services_auth_update` to an `admins` table.
