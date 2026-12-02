-- CreateTable
CREATE TABLE "Candidate" (
    "id" TEXT NOT NULL,
    "application_number" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "parent_name" TEXT NOT NULL,
    "date_of_birth" TEXT NOT NULL,
    "document_reference" TEXT NOT NULL,
    "document_type" TEXT NOT NULL,
    "issuing_authority" TEXT NOT NULL,
    "issue_date" TEXT NOT NULL,
    "expiry_date" TEXT NOT NULL,
    "location" TEXT NOT NULL,

    CONSTRAINT "Candidate_pkey" PRIMARY KEY ("id")
);
