import { test, expect, type Page } from "@playwright/test";

const base = { guardianId: "10000000-0000-4000-8000-000000000001", region: "Raipur", guardianName: "Synthetic guardian", relationship: "PARENT", ageBand: "UNDER_15", managementMode: "GUARDIAN_ONLY", studentEmail: null, studentAccountId: null, studentAcknowledgedAt: null, acknowledgmentMethod: "STAFF_CALL", guardianAcknowledgedAt: "2026-11-01T10:00:00.000Z", documentNamesGuardian: true, currentEvidenceId: null, reason: null, reviewedAt: null, callMethod: null, version: 1, createdAt: "2026-11-01T10:00:00.000Z", updatedAt: "2026-11-01T10:00:00.000Z", evidence: null, scanStatus: "NOT_UPLOADED", policyVersion: "guardian-verification-v1" };
const proof = (n: number, learnerName: string, status: string, learnerId: string | null = null) => ({ ...base, id: `71000000-0000-4000-8000-00000000000${n}`, learnerName, status, learnerId });
const learnerId = "20000000-0000-4000-8000-000000000099";

async function guardianWithRoster(page: Page) {
  await page.goto("/login");
  await page.getByText("Development accounts", { exact: true }).click();
  await page.getByRole("button", { name: /Kavita/ }).first().click();
  await page.waitForURL(/dashboard/);
  const verifications = [proof(1, "Aarav", "APPROVED", learnerId), proof(2, "Meera", "APPROVED"), proof(3, "Riya", "DRAFT"), proof(4, "Kabir", "PENDING"), proof(5, "Old attempt", "REJECTED")];
  await page.route(/\/api\/v1\/guardian-verifications(\?.*)?$/, (r) => r.request().method() === "GET" ? r.fulfill({ json: { items: verifications, nextCursor: null } }) : r.continue());
  await page.route(/\/api\/v1\/guardian-verifications\/71000000-0000-4000-8000-000000000003$/, (r) => r.fulfill({ json: verifications[2] }));
  await page.route(/\/api\/v1\/children(\?.*)?$/, (r) => r.request().method() === "GET" ? r.fulfill({ json: { items: [{ id: learnerId, alias: "Aarav", grade: 8, board: "CBSE", educationStage: "SCHOOL" }, { id: "20000000-0000-4000-8000-000000000098", alias: "Ishaan", grade: 6, board: "CBSE", educationStage: "SCHOOL" }], nextCursor: null } }) : r.continue());
}

test("guardian verification lists every learner with their relationship status and only offers verification for new learners", async ({ page }) => {
  await guardianWithRoster(page);
  await page.goto("/guardian-verification");
  await expect(page.getByRole("button", { name: "Close verification" })).toHaveCount(0);
  const roster = page.getByRole("complementary", { name: "Your learners" });
  for (const [name, status] of [["Aarav", "Verified"], ["Meera", "Verified · profile next"], ["Riya", "In progress"], ["Kabir", "Waiting for staff review"], ["Ishaan", "Not verified"]])
    await expect(roster.getByRole("button", { name: new RegExp(`^${name}`) })).toContainText(status);
  await expect(roster.getByRole("button", { name: /Old attempt/ })).toHaveCount(0);
  await roster.getByRole("button", { name: /^Aarav/ }).click();
  await expect(roster.getByRole("status")).toContainText("You have already verified your relationship with Aarav. You don't need to verify again.");
  await expect(roster.getByRole("link", { name: "Manage learner profile" })).toHaveAttribute("href", "/dashboard/learners");
  await roster.getByRole("button", { name: /^Riya/ }).click();
  await roster.getByRole("button", { name: "Continue verification" }).click();
  await expect(page.getByRole("button", { name: "Close verification" })).toBeVisible();
  await expect(roster.getByRole("button", { name: "Register a new student", exact: true })).toBeDisabled();
});

test("choosing an unverified learner opens the verification with the guardian and learner names filled in", async ({ page }) => {
  await guardianWithRoster(page);
  await page.goto("/guardian-verification");
  const roster = page.getByRole("complementary", { name: "Your learners" });
  await roster.getByRole("button", { name: /^Ishaan/ }).click();
  await expect(roster.getByRole("status")).toContainText("Your relationship with Ishaan is not verified yet.");
  await roster.getByRole("button", { name: "Verify Ishaan" }).click();
  await expect(page.getByLabel(/Guardian.s full name/)).toHaveValue("Kavita");
  const learner = page.getByLabel(/Learner.s name on the school report/);
  await expect(learner).toHaveValue("Ishaan");
  await learner.fill("Ishaan Sharma");
  await expect(learner).toHaveValue("Ishaan Sharma");
});
