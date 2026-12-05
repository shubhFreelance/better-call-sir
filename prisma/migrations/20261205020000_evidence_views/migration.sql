-- Staff openings of guardian report scans, kept as accountable evidence of review.
CREATE TABLE "EvidenceView" (
  "id" UUID NOT NULL,
  "evidenceId" UUID NOT NULL,
  "verificationId" UUID NOT NULL,
  "viewerId" UUID NOT NULL,
  "viewerRole" TEXT NOT NULL,
  "browser" TEXT NOT NULL,
  "userAgent" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "imageLoaded" BOOLEAN NOT NULL DEFAULT false,
  "closedAt" TIMESTAMP(3),
  "secondsOpen" INTEGER,
  CONSTRAINT "EvidenceView_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "EvidenceView_viewerId_createdAt_idx" ON "EvidenceView"("viewerId", "createdAt");
CREATE INDEX "EvidenceView_createdAt_id_idx" ON "EvidenceView"("createdAt", "id");
-- Rows cannot be deleted; the only change allowed is recording the close once.
CREATE FUNCTION protect_evidence_view() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' OR OLD."closedAt" IS NOT NULL
    OR NEW."id" <> OLD."id" OR NEW."evidenceId" <> OLD."evidenceId" OR NEW."verificationId" <> OLD."verificationId"
    OR NEW."viewerId" <> OLD."viewerId" OR NEW."viewerRole" <> OLD."viewerRole" OR NEW."browser" <> OLD."browser"
    OR NEW."userAgent" <> OLD."userAgent" OR NEW."createdAt" <> OLD."createdAt" THEN
    RAISE EXCEPTION 'Evidence view records are append-only';
  END IF;
  RETURN NEW;
END; $$ LANGUAGE plpgsql;
CREATE TRIGGER evidence_view_append_only BEFORE UPDATE OR DELETE ON "EvidenceView" FOR EACH ROW EXECUTE FUNCTION protect_evidence_view();
