-- CreateTable
CREATE TABLE "AiCache" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "query" TEXT,
    "data" JSONB NOT NULL,
    "provider" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AiCache_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AiCache_userId_kind_query_idx" ON "AiCache"("userId", "kind", "query");

-- CreateIndex
CREATE UNIQUE INDEX "AiCache_userId_kind_key_key" ON "AiCache"("userId", "kind", "key");

-- AddForeignKey
ALTER TABLE "AiCache" ADD CONSTRAINT "AiCache_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

