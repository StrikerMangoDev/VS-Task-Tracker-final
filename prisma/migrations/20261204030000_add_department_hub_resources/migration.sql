-- CreateTable
CREATE TABLE "DepartmentHubResource" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "resourceType" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "departmentId" TEXT NOT NULL,
    "fileUrl" TEXT,
    "fileName" TEXT,
    "fileSize" INTEGER,
    "fileExt" TEXT,
    "videoUrl" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DepartmentHubResource_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DepartmentHubResource_departmentId_idx" ON "DepartmentHubResource"("departmentId");

-- CreateIndex
CREATE INDEX "DepartmentHubResource_category_idx" ON "DepartmentHubResource"("category");

-- CreateIndex
CREATE INDEX "DepartmentHubResource_createdAt_idx" ON "DepartmentHubResource"("createdAt" DESC);

-- AddForeignKey
ALTER TABLE "DepartmentHubResource" ADD CONSTRAINT "DepartmentHubResource_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DepartmentHubResource" ADD CONSTRAINT "DepartmentHubResource_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
