-- A family can ask for a demo first; the teacher then accepts with a demo date and the tuition is confirmed after it.
ALTER TABLE "DirectEnquiry" ADD COLUMN "demoRequested" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "DirectEnquiry" ADD COLUMN "demoDate" TEXT CHECK("demoDate" IS NULL OR "demoDate" ~ '^20[0-9]{2}-[0-9]{2}-[0-9]{2}$');
ALTER TABLE "DirectEnquiry" ADD CONSTRAINT direct_enquiry_demo_date_requested CHECK("demoDate" IS NULL OR "demoRequested");
