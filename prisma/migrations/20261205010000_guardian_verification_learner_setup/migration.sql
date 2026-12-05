-- Education and learning permission collected with the verification, applied when staff approve.
ALTER TABLE "GuardianVerification" ADD COLUMN "learnerEducation" JSONB;
ALTER TABLE "GuardianVerification" ADD COLUMN "learningConsentAt" TIMESTAMP(3);
