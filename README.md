# Credence

**Secure Digital Certificate Issuance & Integrity System**

Credence is a digital certificate issuance system designed to create, review, approve, and issue certificates with cryptographic integrity, digitally signed workflow steps, QR codes, and a tamper-evident audit trail.

Phase 1 implements the complete certificate issuance workflow.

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

## Project Structure

```text
Credence/
├── apps/
│   ├── web/                 # React frontend
│   └── api/                 # Express backend
├── packages/
│   └── shared/              # Shared types and cryptographic utilities
├── prisma/
│   ├── schema.prisma        # Database schema
│   ├── migrations/          # Database migrations
│   └── seed.ts              # Demo user seeding
├── scripts/
│   ├── setup-keys.ts
│   ├── export-registry.ts
│   └── verify-audit.ts
├── .env.example
├── package.json
└── README.md
```

## Requirements

Install the following before setting up Credence:

- Node.js 22 or compatible version
- npm
- PostgreSQL
- Git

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
copy .env.example .env
```

On Windows PowerShell, the above command can be used.

Configure the required variables in `.env`, including:

- `DATABASE_URL` — PostgreSQL connection string
- JWT secret
- Key encryption key
- Registry key configuration
- Seed password

Use the values and formats documented in `.env.example`.

**Never commit `.env` or real secrets to GitHub.**

Each developer must configure their own local secrets.

## 5. Setup Cryptographic Keys

Run the key setup script if required by the current project configuration:

```bash
npm run setup:keys
```

Follow the script output and the project's environment configuration.

Do not overwrite existing cryptographic keys blindly.

## 6. Run Database Migrations

Create the database structure using Prisma migrations:

```bash
npx prisma migrate deploy
```

This creates the database tables using the project's migration history.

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

Credence Phase 1 includes four seeded demo roles.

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

Run the test suite:

```bash
npm test
```

Run TypeScript checks:

```bash
npm run typecheck
```

Build the frontend:

```bash
npm run build -w apps/web
```

Verify the audit chain:

```bash
npm run audit:verify
```

Use the test and verification commands before submitting changes.

## 13. PDF Sample

The project includes a PDF generation test script.

Where configured:

```bash
npm run pdf:sample
```

This generates a sample certificate PDF for testing PDF layout and QR generation.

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

- Authentication
- Certificate creation
- Review and approval
- Certificate issuance
- Digital signatures
- Signed PDF generation
- QR code generation
- Audit trail

### Phase 2 — Verification & Revocation

Planned extensions include public certificate verification and certificate revocation workflows.

### Phase 3 — Advanced Trust Features

Future extensions to the trust infrastructure and certificate ecosystem.

---

**Credence — Trust in every certificate.**
