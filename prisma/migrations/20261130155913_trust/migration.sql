-- CreateTable
CREATE TABLE "Timestamp" (
    "subject" TEXT NOT NULL,
    "digest" TEXT NOT NULL,
    "token" BYTEA,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,
    "stampedAt" TIMESTAMP(3),

    CONSTRAINT "Timestamp_pkey" PRIMARY KEY ("subject")
);

-- CreateTable
CREATE TABLE "AnchorBatch" (
    "id" TEXT NOT NULL,
    "root" TEXT NOT NULL,
    "ref" TEXT,
    "anchor" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AnchorBatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AnchorItem" (
    "key" TEXT NOT NULL,
    "record" JSONB NOT NULL,
    "position" INTEGER NOT NULL,
    "batchId" TEXT NOT NULL,

    CONSTRAINT "AnchorItem_pkey" PRIMARY KEY ("key")
);

-- AddForeignKey
ALTER TABLE "AnchorItem" ADD CONSTRAINT "AnchorItem_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "AnchorBatch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
