import test from "node:test";
import assert from "node:assert/strict";
import { journeyStage } from "../apps/web/app/tuition-journey";

const base: any = { status: "PENDING", sourceOpen: true, proposal: null, kind: "GUARDIAN", arrangementId: null };
const date = (d: string) => d;
const booking = (b: object): any => ({ agreed: false, teacherAgreed: false, familyAgreed: false, started: false, closed: false, startDate: null, ...b });

test("each request state shows the right step and whose move it is", () => {
  assert.deepEqual(journeyStage(base, undefined, false, date), { step: 1, next: "Waiting for the teacher to reply. You will get a notification." });
  assert.equal(journeyStage(base, undefined, true, date).next, "Reply to this request: accept, suggest another time or decline.");
  assert.equal(journeyStage({ ...base, status: "PROPOSED", proposal: { proposedBy: "TEACHER" } }, undefined, false, date).next, "The teacher suggested another time. Confirm it or suggest another.");
  assert.equal(journeyStage({ ...base, status: "PROPOSED", proposal: { proposedBy: "FAMILY" } }, undefined, true, date).next, "The family suggested another time. Agree or suggest another.");
  assert.equal(journeyStage({ ...base, status: "DECLINED" }, undefined, false, date).step, null);
  assert.equal(journeyStage({ ...base, sourceOpen: false }, undefined, false, date).next, "This request is closed.");
  const accepted = { ...base, status: "ACCEPTED", arrangementId: "a" };
  assert.deepEqual(journeyStage(accepted, booking({ familyAgreed: true }), false, date), { step: 2, next: "You confirmed. Waiting for the teacher to confirm." });
  assert.deepEqual(journeyStage(accepted, booking({ familyAgreed: true }), true, date), { step: 2, next: "Confirm the first class date and fees." });
  assert.deepEqual(journeyStage(accepted, booking({ agreed: true, startDate: "2026-12-14" }), true, date), { step: 3, next: "Tuition confirmed. First class on {0}.", values: ["2026-12-14"] });
  assert.equal(journeyStage(accepted, booking({ agreed: true, started: true }), false, date).next, "Classes have started.");
  assert.equal(journeyStage(accepted, booking({ closed: true }), false, date).step, null);
});
