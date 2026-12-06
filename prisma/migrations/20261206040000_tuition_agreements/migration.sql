-- One tuition agreement: the teacher chooses the first class date, then the family confirms it once.
ALTER TABLE "TuitionBooking" ADD COLUMN "startDate" TEXT CHECK("startDate" IS NULL OR "startDate" ~ '^20[0-9]{2}-[0-9]{2}-[0-9]{2}$');
ALTER TABLE "TuitionBooking" ADD COLUMN "teacherAgreedAt" TIMESTAMP(3);
ALTER TABLE "TuitionBooking" ADD COLUMN "familyAgreedAt" TIMESTAMP(3);
ALTER TABLE "TuitionBooking" ADD CONSTRAINT tuition_booking_agreement_order CHECK("familyAgreedAt" IS NULL OR ("teacherAgreedAt" IS NOT NULL AND "startDate" IS NOT NULL));
