-- CreateTable
CREATE TABLE "ExamResult" (
    "id" TEXT NOT NULL,
    "quizId" TEXT NOT NULL,
    "userId" TEXT,
    "guestAccessId" TEXT,
    "kind" TEXT NOT NULL,
    "grade" DOUBLE PRECISION NOT NULL,
    "correct" INTEGER NOT NULL,
    "total" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ExamResult_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ExamResult_quizId_userId_idx" ON "ExamResult"("quizId", "userId");

-- CreateIndex
CREATE INDEX "ExamResult_quizId_guestAccessId_idx" ON "ExamResult"("quizId", "guestAccessId");

-- AddForeignKey
ALTER TABLE "ExamResult" ADD CONSTRAINT "ExamResult_quizId_fkey" FOREIGN KEY ("quizId") REFERENCES "Quiz"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExamResult" ADD CONSTRAINT "ExamResult_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExamResult" ADD CONSTRAINT "ExamResult_guestAccessId_fkey" FOREIGN KEY ("guestAccessId") REFERENCES "GuestAccess"("id") ON DELETE CASCADE ON UPDATE CASCADE;
