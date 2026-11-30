# Credence

**Secure Digital Certificate Issuance & Integrity System**

Credence issues digital certificates through a four-role workflow, then supports offline verification, revocation, timestamps, tamper-evident anchoring, and selective disclosure.

## Features

- Role-based authentication (Drafter, Reviewer, Approver, Issuer)
- Certificate draft creation
- Multi-stage certificate review and approval workflow
- Digitally signed workflow transitions using Ed25519
- Certificate PDF generation
- QR code embedded in issued certificates
- Certificate field commitments and Merkle-based integrity primitives
- Signature history
- Hash-linked audit log
- Signed trust registry and offline verification
- RFC 3161 timestamps for workflow signatures
- Signed-log or Besu anchoring with record proofs
- Selective disclosure of certificate fields
- Mock e-District draft creation (invented format; not a government integration)
- PostgreSQL database with Prisma ORM

## Tech Stack

| Technology | Purpose |
|---|---|
| React | Frontend |
| Vite | Frontend development and build |
| TypeScript | Type safety |
| Node.js | Runtime |
| Express | Backend API |
| PostgreSQL | Database |
| Prisma | Database ORM and migrations |
| Ed25519 | Digital signatures |
| Puppeteer | PDF generation |
| QR Code | Certificate QR generation |
| OpenSSL | RFC 3161 timestamp requests and verification |
| Docker Compose / Hyperledger Besu | Optional local four-validator QBFT demo chain |

## Project Structure

```text
Credence/
├── apps/
│   ├── web/                 # React frontend
│   └── api/                 # Express backend
├── packages/
│   └── shared/              # Shared types and cryptographic utilities
├── chain/                   # Optional local Besu network
├── prisma/
│   ├── schema.prisma        # Database schema
│   ├── migrations/          # Database migrations
│   └── seed.ts              # Demo user seeding
├── scripts/
│   ├── setup-keys.ts
│   ├── demo.ts
│   ├── anchor.ts
│   └── setup-chain.mjs
├── apps/api/src/
│   ├── timestamp/           # RFC 3161 client and retry worker
│   ├── anchor/              # Signed log, Besu, batching, and proof endpoint
│   └── mock/                # Mock e-District adapter and route
├── apps/web/src/
│   ├── pages/Disclose.tsx
│   └── components/TrustPanel.tsx
├── .env.example
├── package.json
└── README.md
```

## Requirements

Install the following before setting up Credence:

- Node.js 20.19+ or 22+
- npm
- PostgreSQL
- Git
- OpenSSL 3+ (timestamping and timestamp tests)
- curl (timestamp requests)
- Docker Compose (optional; only for the Besu network)

Verify installations:

```bash
node -v
npm -v
git --version
psql --version
```

## 1. Clone the Repository

```bash
git clone <REPOSITORY_URL>
```

Navigate into the project:

```bash
cd credence
```

## 2. Install Dependencies

```bash
npm install
```

## 3. Setup PostgreSQL

Create a local PostgreSQL database for Credence.

Example database name:

```text
credence
```

Create a PostgreSQL database using pgAdmin or the PostgreSQL command line.

Example using SQL:

```sql
CREATE DATABASE credence;
```

Each developer should use their own local development database unless the team explicitly decides to use a shared database.

## 4. Configure Environment Variables

Create a `.env` file in the project root.

Use `.env.example` as your reference:

```bash
cp .env.example .env
```

On Windows PowerShell, use `Copy-Item .env.example .env`.

Configure the required variables in `.env`, including:

- `DATABASE_URL` — PostgreSQL connection string
- JWT secret
- Key encryption key
- Registry key configuration
- Seed password

Use the values and formats documented in `.env.example`.

**Never commit `.env` or real secrets to GitHub.**

Each developer must configure their own local secrets.

The web app also needs the public registry key exposed to Vite. Add
`VITE_REGISTRY_PUBLIC_KEY` to `apps/web/.env` and set it to the same public key
as `REGISTRY_PUBLIC_KEY` in the root `.env`. This is a public key, not the
registry private key.

## 5. Setup Cryptographic Keys

Generate the initial local secrets once:

```bash
npx tsx scripts/setup-keys.ts
```

Copy the printed values into the root `.env`. Treat the output as secret: the
registry private key and encryption key protect the demo signing keys. Do not
run this again over existing keys unless you intend to replace them.

## 6. Run Database Migrations

Create the database structure using Prisma migrations:

```bash
npx prisma migrate deploy
```

This creates the database tables using the project's migration history.

For a fresh local database, also generate the Prisma client:

```bash
npx prisma generate
```

## 7. Seed Demo Users

Run the seed command:

```bash
npm run seed
```

This creates the demo accounts required to test the certificate workflow.

The seed process is designed to be idempotent.

## 8. Start the Backend

Open a terminal at the project root:

```bash
npm run dev -w apps/api
```

The API is expected to run at:

```text
http://localhost:3000
```

Keep this terminal running.

## 9. Start the Frontend

Open a second terminal at the project root:

```bash
npm run dev -w apps/web
```

Vite will display the local frontend URL, normally:

```text
http://localhost:5173
```

Open the displayed URL in your browser.

## 10. Demo Accounts

Credence includes four seeded demo roles.

| Role | Email |
|---|---|
| Drafter | `drafter@demo.local` |
| Reviewer | `reviewer@demo.local` |
| Approver | `approver@demo.local` |
| Issuer | `issuer@demo.local` |

All four accounts use the password configured through the `SEED_PASSWORD` environment variable during seeding.

The seed script creates or updates the demo users according to its implementation.

These are development/demo accounts only. Do not use demo credentials in production.

## 11. Certificate Workflow

The Phase 1 workflow:

```text
Drafter
   |
   | Create certificate
   v
DRAFT
   |
   | Submit
   v
IN_REVIEW
   |
   | Reviewer reviews
   v
IN_APPROVAL
   |
   | Approver approves
   v
READY_TO_ISSUE
   |
   | Issuer issues
   v
ISSUED
   |
   v
Signed PDF + QR Code + Signature History
```

### Workflow Roles

| Role | Responsibility |
|---|---|
| Drafter | Creates and submits certificates |
| Reviewer | Reviews submitted certificates |
| Approver | Approves reviewed certificates |
| Issuer | Issues approved certificates |

Rejected certificates may return to the draft stage according to the workflow rules.

## 12. Testing

The integration tests use a separate PostgreSQL database named `credence_test`.
Point `DATABASE_URL` at your local PostgreSQL server; the setup script creates
and migrates `credence_test` on that same server and seeds its demo users. Do
not point it at production or a shared database.

```bash
npm run test:db:setup
npm test
```

The timestamp tests create a throwaway local OpenSSL authority, so `npm test`
does not need FreeTSA or a running Besu chain. The suite covers Phase 2
verification and Phase 3 timestamping, record proofs, signed-log anchoring,
selective disclosure, the proof endpoint, and the mock e-District route.

Run the workspace type-check and builds:

```bash
npm run typecheck
npm run build -w apps/api
npm run build -w apps/web
npx prisma validate
```

The web build runs `setup:ocr` first to copy OCR runtime files into the ignored
`apps/web/public/ocr/` directory.

Verify the audit chain:

```bash
npm run audit:verify
```

Use the test and verification commands before submitting changes.

### Phase 3 manual demo

The demo reset command **deletes all data in the database named by
`DATABASE_URL`**. Use a disposable database (for example, `credence_demo`) in
your root `.env`, set `DEMO_MODE=1` only while running the demo, and verify the
database target before continuing:

```bash
npm run demo:reset
npm run demo:run
npm run demo:run
npm run anchor
```

The run command creates `genuine.pdf` and `forged.pdf`; the forged printout
changes the holder name while retaining the genuine QR. The anchor command
publishes pending records through the configured anchor (`ANCHOR=log` by
default). Do not run `demo:reset` against a database containing data you need.

The timestamp worker starts when the API is launched with `TSA_URL` set. Set
`TSA_CA_FILE` and `TSA_UNTRUSTED_FILE` to trusted FreeTSA certificate files as
shown in `.env.example`; relative paths resolve from the repository root. The
certificates belong in the ignored `tsa/` directory; verify their fingerprints
against the official [FreeTSA site](https://www.freetsa.org/index_en.php). A
signature without a verified token is reported as “not yet timestamped”.

For the optional Besu anchor, generate chain files and start the local network:

```bash
npm run chain:setup
docker compose -f chain/docker-compose.yml up -d
```

Wait until `net_peerCount` on `http://127.0.0.1:8545` returns `0x3`, then set
`ANCHOR=besu` and a private key dedicated to this local demo chain in `.env`
(for example, generate one with `openssl rand -hex 32` and prefix it with
`0x`). Never use a production wallet key.
The four validators run on one machine; this is a demonstration, not
independent trust. Generated validator keys are stored under the ignored
`chain/generated/` directory. Stop the network with:

```bash
docker compose -f chain/docker-compose.yml down
```

The mock e-District endpoint is enabled with `MOCK_EDISTRICT=1`. It accepts a
drafter-authenticated `POST /mock/edistrict/applications` request and creates a
draft only. Its input format is invented and is not connected to a government
system. The web app exposes selective disclosure at `/disclose` and trust
status on issued document pages.

## 13. PDF Sample

Render a sample certificate PDF without accessing the database:

```bash
npx tsx scripts/pdf-sample.ts
```

This writes `sample.pdf` in the project root.

## 14. Development Guidelines

- Follow the existing project architecture.
- Do not commit `.env` files or private cryptographic keys.
- Do not modify database migrations casually.
- Test changes before submitting.
- Do not use the development database as a test database for uncontrolled integration tests.
- Keep changes scoped to the assigned task.
- Coordinate schema and workflow changes with the team.

## 15. Git Workflow

Create a branch for your task:

```bash
git checkout -b feature/your-feature-name
```

After implementing your changes:

```bash
git status
```

Review your changes before staging.

Commit your changes:

```bash
git add <your-files>
git commit -m "feat: describe your change"
```

Push your branch:

```bash
git push origin feature/your-feature-name
```

Create a Pull Request on GitHub.

Avoid committing secrets, generated files, unrelated changes, or database dumps.

## 16. Database Notes

The PostgreSQL database is local to each developer by default.

GitHub stores the project code, schema, migrations, and setup scripts, but does not automatically store the actual database records.

Each developer creates their own database and seeds the demo accounts.

Certificates and other records created on one developer's machine are not automatically visible to other team members.

## 17. Phase Roadmap

### Phase 1 — Certificate Issuance

- Complete

### Phase 2 — Verification & Revocation

- Complete

### Phase 3 — Advanced Trust Features

- Timestamping, anchoring, proofs, and selective disclosure
- Optional Besu QBFT demo network
- Mock e-District draft workflow and demo tooling

---

**Credence — Trust in every certificate.**
