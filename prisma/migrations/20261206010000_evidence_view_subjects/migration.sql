-- Evidence views now cover teacher screening documents as well as guardian report scans.
ALTER TABLE "EvidenceView" RENAME COLUMN "verificationId" TO "subjectId";
ALTER TABLE "EvidenceView" ADD COLUMN "subject" TEXT NOT NULL DEFAULT 'GUARDIAN';
ALTER TABLE "EvidenceView" ADD COLUMN "documentKind" TEXT;
CREATE INDEX "EvidenceView_subject_viewerId_createdAt_idx" ON "EvidenceView"("subject", "viewerId", "createdAt");
CREATE OR REPLACE FUNCTION protect_evidence_view() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' OR OLD."closedAt" IS NOT NULL
    OR NEW."id" <> OLD."id" OR NEW."evidenceId" <> OLD."evidenceId" OR NEW."subjectId" <> OLD."subjectId"
    OR NEW."subject" <> OLD."subject" OR NEW."documentKind" IS DISTINCT FROM OLD."documentKind"
    OR NEW."viewerId" <> OLD."viewerId" OR NEW."viewerRole" <> OLD."viewerRole" OR NEW."browser" <> OLD."browser"
    OR NEW."userAgent" <> OLD."userAgent" OR NEW."createdAt" <> OLD."createdAt" THEN
    RAISE EXCEPTION 'Evidence view records are append-only';
  END IF;
  RETURN NEW;
END; $$ LANGUAGE plpgsql;
