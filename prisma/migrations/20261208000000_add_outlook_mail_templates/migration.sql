-- CreateTable
CREATE TABLE IF NOT EXISTS "OutlookMailTemplate" (
    "key" TEXT NOT NULL,
    "isEnabled" BOOLEAN NOT NULL DEFAULT true,
    "fromMode" TEXT NOT NULL DEFAULT 'FIXED',
    "fromEmail" TEXT NOT NULL DEFAULT 'hr@mangotreetechnology.com',
    "includeManager" BOOLEAN NOT NULL DEFAULT true,
    "toEmails" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "ccEmails" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "subject" TEXT NOT NULL,
    "bodyTemplate" TEXT NOT NULL,
    "updatedById" TEXT,
    "updatedByName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OutlookMailTemplate_pkey" PRIMARY KEY ("key")
);
