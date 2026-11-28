-- Prisma 6 schema cannot express these. Append to the first migration.
CREATE UNIQUE INDEX "Signature_active_role"
  ON "Signature" ("documentId", "role") WHERE "voidedAt" IS NULL;
CREATE UNIQUE INDEX "Signature_active_signer"
  ON "Signature" ("documentId", "signerId") WHERE "voidedAt" IS NULL;
CREATE UNIQUE INDEX "UserKey_one_active"
  ON "UserKey" ("userId") WHERE "retiredAt" IS NULL;
