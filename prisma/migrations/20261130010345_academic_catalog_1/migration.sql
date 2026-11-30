-- AlterTable
ALTER TABLE "Attempt" ADD COLUMN "academicCourseId" TEXT;
ALTER TABLE "Attempt" ADD COLUMN "academicPaperId" TEXT;
ALTER TABLE "Attempt" ADD COLUMN "academicTopicId" TEXT;

-- CreateTable
CREATE TABLE "AcademicCourse" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "slug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "code" TEXT,
    "programme" TEXT,
    "description" TEXT,
    "language" TEXT NOT NULL DEFAULT 'English',
    "ownerId" TEXT NOT NULL,
    "organizationId" TEXT,
    "visibility" TEXT NOT NULL DEFAULT 'PRIVATE',
    "publicationStatus" TEXT NOT NULL DEFAULT 'DRAFT',
    "publishedAt" DATETIME,
    "publishedBy" TEXT,
    "syllabusProvenance" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "AcademicSemester" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "courseId" TEXT NOT NULL,
    "semesterNumber" INTEGER NOT NULL,
    "label" TEXT,
    CONSTRAINT "AcademicSemester_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "AcademicCourse" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "AcademicPaper" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "semesterId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "paperCode" TEXT,
    "credits" INTEGER,
    "durationMin" INTEGER NOT NULL,
    "totalQuestions" INTEGER NOT NULL,
    "marksPerQuestion" REAL NOT NULL DEFAULT 1,
    "negativeMark" REAL NOT NULL DEFAULT 0,
    "language" TEXT NOT NULL DEFAULT 'English',
    "syllabusProvenance" TEXT,
    "order" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    CONSTRAINT "AcademicPaper_semesterId_fkey" FOREIGN KEY ("semesterId") REFERENCES "AcademicSemester" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "AcademicUnit" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "paperId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "order" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "AcademicUnit_paperId_fkey" FOREIGN KEY ("paperId") REFERENCES "AcademicPaper" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "AcademicTopic" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "unitId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "order" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "AcademicTopic_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "AcademicUnit" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "AcademicQuestion" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "paperId" TEXT NOT NULL,
    "unitId" TEXT,
    "topicId" TEXT,
    "canonicalSlug" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "optionsJson" TEXT NOT NULL,
    "correctIndex" INTEGER NOT NULL,
    "explanation" TEXT NOT NULL,
    "difficulty" TEXT NOT NULL DEFAULT 'MEDIUM',
    "language" TEXT NOT NULL DEFAULT 'English',
    "sourceType" TEXT NOT NULL DEFAULT 'IMPORTED',
    "sourcePaper" TEXT,
    "year" INTEGER,
    "questionNumber" TEXT,
    "sourceRef" TEXT,
    "importBatchId" TEXT,
    "verificationStatus" TEXT NOT NULL DEFAULT 'UNVERIFIED',
    "reviewedBy" TEXT,
    "reviewedAt" DATETIME,
    "reviewNote" TEXT,
    "academicHash" TEXT NOT NULL,
    "createdBy" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AcademicQuestion_paperId_fkey" FOREIGN KEY ("paperId") REFERENCES "AcademicPaper" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AcademicQuestion_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "AcademicUnit" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "AcademicQuestion_topicId_fkey" FOREIGN KEY ("topicId") REFERENCES "AcademicTopic" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "AcademicImportBatch" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "courseId" TEXT NOT NULL,
    "semesterId" TEXT,
    "paperId" TEXT NOT NULL,
    "paperTitle" TEXT NOT NULL,
    "courseTitle" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "sourceCitation" TEXT,
    "importedBy" TEXT NOT NULL,
    "totalRows" INTEGER NOT NULL,
    "createdCount" INTEGER NOT NULL DEFAULT 0,
    "duplicateCount" INTEGER NOT NULL DEFAULT 0,
    "failedCount" INTEGER NOT NULL DEFAULT 0,
    "errorsJson" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "AcademicReviewEvent" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "questionId" TEXT NOT NULL,
    "reviewerId" TEXT NOT NULL,
    "reviewerRole" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "note" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "AcademicAuditEvent" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "courseId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "actorRole" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "detailJson" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateIndex
CREATE UNIQUE INDEX "AcademicCourse_slug_key" ON "AcademicCourse"("slug");

-- CreateIndex
CREATE INDEX "AcademicCourse_ownerId_idx" ON "AcademicCourse"("ownerId");

-- CreateIndex
CREATE INDEX "AcademicCourse_organizationId_idx" ON "AcademicCourse"("organizationId");

-- CreateIndex
CREATE INDEX "AcademicCourse_visibility_publicationStatus_idx" ON "AcademicCourse"("visibility", "publicationStatus");

-- CreateIndex
CREATE INDEX "AcademicSemester_courseId_idx" ON "AcademicSemester"("courseId");

-- CreateIndex
CREATE UNIQUE INDEX "AcademicSemester_courseId_semesterNumber_key" ON "AcademicSemester"("courseId", "semesterNumber");

-- CreateIndex
CREATE INDEX "AcademicPaper_semesterId_idx" ON "AcademicPaper"("semesterId");

-- CreateIndex
CREATE INDEX "AcademicUnit_paperId_idx" ON "AcademicUnit"("paperId");

-- CreateIndex
CREATE INDEX "AcademicTopic_unitId_idx" ON "AcademicTopic"("unitId");

-- CreateIndex
CREATE UNIQUE INDEX "AcademicQuestion_canonicalSlug_key" ON "AcademicQuestion"("canonicalSlug");

-- CreateIndex
CREATE INDEX "AcademicQuestion_paperId_idx" ON "AcademicQuestion"("paperId");

-- CreateIndex
CREATE INDEX "AcademicQuestion_unitId_idx" ON "AcademicQuestion"("unitId");

-- CreateIndex
CREATE INDEX "AcademicQuestion_topicId_idx" ON "AcademicQuestion"("topicId");

-- CreateIndex
CREATE INDEX "AcademicQuestion_academicHash_idx" ON "AcademicQuestion"("academicHash");

-- CreateIndex
CREATE INDEX "AcademicQuestion_verificationStatus_idx" ON "AcademicQuestion"("verificationStatus");

-- CreateIndex
CREATE INDEX "AcademicQuestion_paperId_verificationStatus_idx" ON "AcademicQuestion"("paperId", "verificationStatus");

-- CreateIndex
CREATE INDEX "AcademicQuestion_importBatchId_idx" ON "AcademicQuestion"("importBatchId");

-- CreateIndex
CREATE INDEX "AcademicImportBatch_paperId_idx" ON "AcademicImportBatch"("paperId");

-- CreateIndex
CREATE INDEX "AcademicImportBatch_importedBy_idx" ON "AcademicImportBatch"("importedBy");

-- CreateIndex
CREATE INDEX "AcademicReviewEvent_questionId_idx" ON "AcademicReviewEvent"("questionId");

-- CreateIndex
CREATE INDEX "AcademicAuditEvent_courseId_createdAt_idx" ON "AcademicAuditEvent"("courseId", "createdAt");

-- CreateIndex
CREATE INDEX "Attempt_academicPaperId_idx" ON "Attempt"("academicPaperId");
