-- Every audited action records the browser it came from, so a later question about who confirmed what can be answered.
ALTER TABLE "Audit" ADD COLUMN "browser" TEXT;
-- Tuition managers are regional staff who look after agreed tuitions.
ALTER TABLE "StaffChange" DROP CONSTRAINT "StaffChange_role_check";
ALTER TABLE "StaffChange" ADD CONSTRAINT "StaffChange_role_check" CHECK(role IN ('ADMIN','OPERATOR','REVIEWER','FINANCE','TUITION_MANAGER'));
CREATE TABLE "TuitionStaffNote" (
 "id" UUID PRIMARY KEY,
 "kind" TEXT NOT NULL CHECK(kind IN ('PLACEMENT','INDEPENDENT')),
 "resourceId" UUID NOT NULL,
 "authorId" UUID NOT NULL REFERENCES "Account"(id),
 "body" TEXT NOT NULL CHECK(length(body) BETWEEN 1 AND 2000),
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "TuitionStaffNote_resourceId_createdAt_idx" ON "TuitionStaffNote"("resourceId","createdAt");
-- Notes cannot be edited; privacy erasure may still delete them.
CREATE FUNCTION protect_tuition_staff_note() RETURNS trigger AS $$
BEGIN RAISE EXCEPTION 'Tuition staff notes cannot be edited'; END; $$ LANGUAGE plpgsql;
CREATE TRIGGER tuition_staff_note_no_update BEFORE UPDATE ON "TuitionStaffNote" FOR EACH ROW EXECUTE FUNCTION protect_tuition_staff_note();
