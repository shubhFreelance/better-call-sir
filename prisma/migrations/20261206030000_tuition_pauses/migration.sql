-- A staff hold on a tuition (for example a family break). It does not change the tuition's own lifecycle.
CREATE TABLE "TuitionPause" (
 "id" UUID PRIMARY KEY,
 "kind" TEXT NOT NULL CHECK(kind IN ('PLACEMENT','INDEPENDENT')),
 "resourceId" UUID NOT NULL,
 "reason" TEXT NOT NULL CHECK(length(reason) BETWEEN 1 AND 1000),
 "pausedById" UUID NOT NULL REFERENCES "Account"(id),
 "pausedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "resumedById" UUID REFERENCES "Account"(id),
 "resumedAt" TIMESTAMP(3),
 "resumeReason" TEXT CHECK("resumeReason" IS NULL OR length("resumeReason") BETWEEN 1 AND 1000),
 CHECK(("resumedAt" IS NULL) = ("resumedById" IS NULL) AND ("resumedAt" IS NULL) = ("resumeReason" IS NULL))
);
-- At most one open pause per tuition.
CREATE UNIQUE INDEX "TuitionPause_open_resourceId_key" ON "TuitionPause"("resourceId") WHERE "resumedAt" IS NULL;
CREATE INDEX "TuitionPause_resourceId_pausedAt_idx" ON "TuitionPause"("resourceId","pausedAt");
-- A pause can only be resumed once; nothing else changes.
CREATE FUNCTION protect_tuition_pause() RETURNS trigger AS $$
BEGIN
  IF OLD."resumedAt" IS NOT NULL OR NEW."id" <> OLD."id" OR NEW."kind" <> OLD."kind" OR NEW."resourceId" <> OLD."resourceId"
    OR NEW."reason" <> OLD."reason" OR NEW."pausedById" <> OLD."pausedById" OR NEW."pausedAt" <> OLD."pausedAt" THEN
    RAISE EXCEPTION 'Tuition pauses can only be resumed once';
  END IF;
  RETURN NEW;
END; $$ LANGUAGE plpgsql;
CREATE TRIGGER tuition_pause_resume_only BEFORE UPDATE ON "TuitionPause" FOR EACH ROW EXECUTE FUNCTION protect_tuition_pause();
