-- CreateTable
CREATE TABLE IF NOT EXISTS "DepartmentTaskType" (
    "departmentId" TEXT NOT NULL,
    "taskTypes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "updatedById" TEXT,
    "updatedByName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DepartmentTaskType_pkey" PRIMARY KEY ("departmentId")
);
