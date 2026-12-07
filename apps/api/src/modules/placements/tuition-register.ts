import { Module, Controller, Get, Post, Param, Query, Body, Req, Inject } from "@nestjs/common";
import { Prisma, type Account } from "@prisma/client";
import { z } from "zod";
import { AppService, PersistenceModule, HttpRequest, DB, uuid, parse, fail, text } from "../../shared";
import { pageQuery } from "../../pagination";
import { closePlacement } from "./closure";
import { classState, monthsTaught } from "./class-state";

const kinds = z.enum(["PLACEMENT", "INDEPENDENT"]);
const stages = z.enum(["AWAITING", "CONFIRMED", "STARTED", "PAUSED", "CLOSED"]);
const staff = ["ADMIN", "TUITION_MANAGER"];
type Row = {
  kind: "PLACEMENT" | "INDEPENDENT"; id: string; region: string; stage: z.infer<typeof stages>; status: string;
  learnerName: string; familyName: string; familyAccountId: string; teacherName: string; teacherAccountId: string;
  subject: string | null; mode: string | null; monthlyPaise: number | null; placementFeePaise: number | null;
  familyConfirmed: boolean; teacherConfirmed: boolean; startedOn: string | null; createdAt: Date; closedAt: Date | null;
  pausedAt: Date | null; pauseReason: string | null; sourceIds: string[];
  studentAccountId: string | null; replaced: boolean;
};
/** Guardian-hired placements and adult-student arrangements as one register, each reduced to the stage staff care about. */
const register = Prisma.sql`WITH base AS (
 SELECT 'PLACEMENT'::text kind,p.id,r.region,p.status,c.alias "learnerName",g.name "familyName",g.id "familyAccountId",t.name "teacherName",t."accountId" "teacherAccountId",
  r.subject,r.mode,p."monthlyPaise",p."placementFeePaise",p."guardianAccepted" "familyConfirmed",p."teacherAccepted" "teacherConfirmed",
  coalesce(to_char(p."startedAt" AT TIME ZONE 'Asia/Kolkata','YYYY-MM-DD'),CASE WHEN m."familyConfirmedAt" IS NOT NULL AND m."teacherConfirmedAt" IS NOT NULL THEN m."commencementDate" END) "startedOn",
  p."createdAt",p."closedAt",ARRAY[p."requestId"]||coalesce((SELECT array_agg(d.id) FROM "DirectEnquiry" d WHERE d.kind='GUARDIAN' AND d."sourceId"=p."requestId"),'{}') "sourceIds",
  c."studentAccountId",EXISTS(SELECT 1 FROM "TuitionRequest" x WHERE x."rematchFromPlacementId"=p.id) replaced
 FROM "Placement" p JOIN "TuitionRequest" r ON r.id=p."requestId" JOIN "Child" c ON c.id=p."childId" JOIN "Account" g ON g.id=p."guardianId" JOIN "Teacher" t ON t.id=p."teacherId"
 LEFT JOIN "TuitionMinimum" m ON m.kind='PLACEMENT' AND m."resourceId"=p.id
 UNION ALL
 SELECT 'INDEPENDENT',a.id,a.region,a.status,s.name,s.name,s.id,t.name,t."accountId",e.subject,e.mode,(a.terms->>'monthlyPaise')::int,(a.terms->>'placementFeePaise')::int,
  a."studentAcceptedAt" IS NOT NULL,a."teacherAcceptedAt" IS NOT NULL,
  CASE WHEN m."familyConfirmedAt" IS NOT NULL AND m."teacherConfirmedAt" IS NOT NULL THEN m."commencementDate" END,
  a."createdAt",a."closedAt",array_remove(ARRAY[a."enquiryId"],NULL)||coalesce((SELECT array_agg(d.id) FROM "DirectEnquiry" d WHERE d.kind='INDEPENDENT' AND d."sourceId"=a."enquiryId"),'{}'),
  a."studentAccountId",EXISTS(SELECT 1 FROM "StudentEnquiry" x WHERE x."rematchFromArrangementId"=a.id)
 FROM "StudentArrangement" a JOIN "Account" s ON s.id=a."studentAccountId" JOIN "Teacher" t ON t.id=a."teacherId"
 LEFT JOIN "StudentEnquiry" e ON e.id=a."enquiryId" LEFT JOIN "TuitionMinimum" m ON m.kind='INDEPENDENT' AND m."resourceId"=a.id
), register AS (
 SELECT b.*,h."pausedAt",h.reason "pauseReason",CASE WHEN b.status='CLOSED' THEN 'CLOSED' WHEN h.id IS NOT NULL THEN 'PAUSED' WHEN b."startedOn" <= to_char(now() AT TIME ZONE 'Asia/Kolkata','YYYY-MM-DD') OR (b."startedOn" IS NULL AND b.status='ACTIVE') THEN 'STARTED'
  WHEN b."startedOn" IS NOT NULL THEN 'CONFIRMED'
  WHEN b."familyConfirmed" AND b."teacherConfirmed" THEN 'CONFIRMED' ELSE 'AWAITING' END stage
 FROM base b LEFT JOIN "TuitionPause" h ON h."resourceId"=b.id AND h."resumedAt" IS NULL
)`;
const action = z.object({ action: z.enum(["PAUSE", "RESUME", "CLOSE", "REPLACE"]), reason: text(1000), confirmed: z.literal(true) }).strict();
const regionOf = (a: Account) => (a.role === "TUITION_MANAGER" ? a.region : undefined);
const inRegion = (region?: string) => (region ? Prisma.sql`region=${region}` : Prisma.sql`TRUE`);
const row = (r: Row) => {
  const { sourceIds: _s, familyAccountId: _f, teacherAccountId: _t, studentAccountId: _a, replaced: _r, ...rest } = r;
  return rest;
};

@Controller("api/v1")
class TuitionRegisterController {
  constructor(@Inject(AppService) private readonly service: AppService) {}

  async one(db: DB, actor: Account, kind: string, id: string) {
    parse(kinds, kind); parse(uuid, id);
    const region = regionOf(actor);
    const [r] = await db.$queryRaw<Row[]>(Prisma.sql`${register} SELECT * FROM register WHERE kind=${kind} AND id=${id}::uuid AND ${inRegion(region)}`);
    if (!r) fail(404, "NOT_FOUND", "This tuition is not in your register.");
    return r;
  }

  /** The signed-in family's, student's or teacher's classes by state; teachers also get an earnings estimate. */
  @Get("tuition-classes") async classes(@Req() req: HttpRequest) {
    const actor = await this.service.actor(req, ["GUARDIAN", "STUDENT", "INDEPENDENT_STUDENT", "TEACHER"]);
    const scope = actor.role === "TEACHER" ? Prisma.sql`"teacherAccountId"=${actor.id}::uuid`
      : actor.role === "STUDENT" ? Prisma.sql`kind='PLACEMENT' AND "studentAccountId"=${actor.id}::uuid`
      : actor.role === "INDEPENDENT_STUDENT" ? Prisma.sql`kind='INDEPENDENT' AND "familyAccountId"=${actor.id}::uuid`
      // Guardians see their own placements and adult students who gave them MANAGE support.
      : Prisma.sql`(kind='PLACEMENT' AND "familyAccountId"=${actor.id}::uuid) OR (kind='INDEPENDENT' AND "familyAccountId" IN (SELECT "studentAccountId" FROM "StudentGuardianGrant" WHERE "acceptedById"=${actor.id}::uuid AND status='ACTIVE' AND "supportMode"='MANAGE'))`;
    // shortcut: newest 200 tuitions per person, add paging when anyone has more.
    const rows = await this.service.db.$queryRaw<Row[]>(Prisma.sql`${register} SELECT * FROM register WHERE ${scope} ORDER BY coalesce("startedOn",to_char("createdAt",'YYYY-MM-DD')) DESC,id DESC LIMIT 200`);
    const teacher = actor.role === "TEACHER", money = actor.role !== "STUDENT";
    const items = rows.map((r) => {
      const state = classState(r), months = monthsTaught(r.startedOn, r.closedAt);
      return { kind: r.kind, id: r.id, state, paused: r.stage === "PAUSED", confirmed: r.stage !== "AWAITING", learnerName: r.learnerName, familyName: r.familyName, teacherName: r.teacherName,
        subject: r.subject, mode: r.mode, startedOn: r.startedOn, closedAt: r.closedAt, createdAt: r.createdAt,
        monthlyPaise: money ? r.monthlyPaise : null, monthsTaught: months, estimatedEarnedPaise: teacher ? months * (r.monthlyPaise ?? 0) : null };
    });
    const count = (st: string) => items.filter((i) => i.state === st).length;
    return {
      items, summary: { upcoming: count("UPCOMING"), ongoing: count("ONGOING"), completed: count("COMPLETED"), replaced: count("REPLACED") },
      earnings: teacher ? { monthlyIncomePaise: items.filter((i) => i.state === "ONGOING").reduce((n, i) => n + (i.monthlyPaise ?? 0), 0), estimatedEarnedPaise: items.reduce((n, i) => n + (i.estimatedEarnedPaise ?? 0), 0) } : null,
    };
  }

  /** Every tuition from enquiry acceptance to close, newest first; tuition managers see only their region. */
  @Get("staff/tuitions") async list(@Req() req: HttpRequest, @Query() input: unknown) {
    const actor = await this.service.actor(req, staff);
    const q = parse(pageQuery.extend({ stage: stages.optional(), search: z.string().trim().max(80).optional(), region: z.string().trim().min(1).max(80).optional() }), input);
    const region = regionOf(actor) ?? q.region;
    if (actor.role === "TUITION_MANAGER" && q.region && q.region !== actor.region) fail(403, "REGION_FORBIDDEN", "Tuition managers see only their assigned region.");
    const search = q.search ? `%${q.search.replace(/[\\%_]/g, (c) => "\\" + c)}%` : null;
    const where = Prisma.sql`${inRegion(region)} AND (${search}::text IS NULL OR "learnerName" ILIKE ${search} OR "familyName" ILIKE ${search} OR "teacherName" ILIKE ${search} OR subject ILIKE ${search})`;
    return this.service.db.$transaction(async (db) => {
      const anchor = q.cursor ? (await db.$queryRaw<{ createdAt: Date; id: string }[]>(Prisma.sql`${register} SELECT "createdAt",id FROM register WHERE id=${q.cursor}::uuid AND ${where}`))[0] : null;
      if (q.cursor && !anchor) fail(404, "NOT_FOUND", "Register cursor is unavailable.");
      const rows = await db.$queryRaw<Row[]>(Prisma.sql`${register} SELECT * FROM register WHERE ${where}
        AND (${q.stage ?? null}::text IS NULL OR stage=${q.stage ?? null})
        ${anchor ? Prisma.sql`AND ("createdAt",id) < (${anchor.createdAt},${anchor.id}::uuid)` : Prisma.empty}
        ORDER BY "createdAt" DESC,id DESC LIMIT ${q.limit + 1}`);
      const counts = await db.$queryRaw<{ stage: string; count: number }[]>(Prisma.sql`${register} SELECT stage,count(*)::int count FROM register WHERE ${where} GROUP BY stage`);
      await this.service.audit(db, actor, req, "TUITION_REGISTER_READ", "tuition-register", "Staff viewed the tuition register", undefined, { region: region ?? null, stage: q.stage ?? null });
      const items = rows.slice(0, q.limit).map(row);
      return {
        items, nextCursor: rows.length > q.limit ? items.at(-1)!.id : null, region: region ?? null,
        summary: Object.fromEntries(stages.options.map((s) => [s.toLowerCase(), counts.find((c) => c.stage === s)?.count ?? 0])),
      };
    }, { isolationLevel: "RepeatableRead" });
  }

  /** One tuition with every recorded action (who, when, browser) and the private staff notes. */
  @Get("staff/tuitions/:kind/:id") async detail(@Req() req: HttpRequest, @Param("kind") kind: string, @Param("id") id: string) {
    const actor = await this.service.actor(req, staff);
    return this.service.db.$transaction(async (db) => {
      const r = await this.one(db, actor, kind, id);
      const audits = await db.audit.findMany({ where: { aggregateId: { in: [id, ...r.sourceIds] }, action: { not: "TUITION_REGISTER_DETAIL_READ" } }, orderBy: { createdAt: "asc" }, take: 200 });
      const notes = await db.tuitionStaffNote.findMany({ where: { resourceId: id }, orderBy: { createdAt: "desc" } });
      const people = await db.account.findMany({ where: { id: { in: [...audits.map((a) => a.actorId), ...notes.map((n) => n.authorId)] } }, select: { id: true, name: true, role: true } });
      const person = (pid: string) => { const p = people.find((x) => x.id === pid); return { id: pid, name: p?.name ?? null, role: p?.role ?? null }; };
      await this.service.audit(db, actor, req, "TUITION_REGISTER_DETAIL_READ", id, "Staff opened a tuition record");
      return {
        ...row(r),
        timeline: audits.map((a) => ({ id: a.id, action: a.action, at: a.createdAt, actor: person(a.actorId), browser: a.browser, reason: a.reason })),
        notes: notes.map((n) => ({ id: n.id, body: n.body, at: n.createdAt, author: person(n.authorId) })),
      };
    }, { isolationLevel: "RepeatableRead" });
  }

  /** Family and teacher contact details for staff; each look is recorded with the browser. */
  @Get("staff/tuitions/:kind/:id/contacts") async contacts(@Req() req: HttpRequest, @Param("kind") kind: string, @Param("id") id: string) {
    const actor = await this.service.actor(req, staff);
    return this.service.db.$transaction(async (db) => {
      const r = await this.one(db, actor, kind, id);
      const people = await db.account.findMany({ where: { id: { in: [r.familyAccountId, r.teacherAccountId] } }, select: { id: true, name: true, email: true, phone: true } });
      const contact = (pid: string) => { const p = people.find((x) => x.id === pid); return { name: p?.name ?? null, email: p?.email ?? null, phone: p?.phone ?? null }; };
      await this.service.audit(db, actor, req, "TUITION_CONTACTS_READ", id, "Staff viewed family and teacher contact details");
      return { family: contact(r.familyAccountId), teacher: contact(r.teacherAccountId) };
    });
  }

  @Post("staff/tuitions/:kind/:id/notes") async note(@Req() req: HttpRequest, @Param("kind") kind: string, @Param("id") id: string, @Body() body: unknown) {
    const actor = await this.service.actor(req, staff), data = parse(z.object({ body: text(2000) }).strict(), body);
    return this.service.once(req, actor, "tuition-register.note", { kind, id, ...data }, async (db) => {
      await this.one(db, actor, kind, id);
      const n = await db.tuitionStaffNote.create({ data: { kind, resourceId: id, authorId: actor.id, body: data.body } });
      await this.service.audit(db, actor, req, "TUITION_STAFF_NOTE_ADDED", id, "Staff added a private note", undefined, { noteId: n.id });
      return { id: n.id, body: n.body, at: n.createdAt, author: { id: actor.id, name: actor.name, role: actor.role } };
    }, async (db) => { await this.one(db, actor, kind, id); });
  }

  /** Staff pause, resume, close or start a replacement on the family's behalf; each needs a reason and is recorded. */
  @Post("staff/tuitions/:kind/:id/actions") async act(@Req() req: HttpRequest, @Param("kind") kind: string, @Param("id") id: string, @Body() body: unknown) {
    const actor = await this.service.actor(req, staff), data = parse(action, body);
    return this.service.once(req, actor, "tuition-register.action", { kind, id, ...data }, async (db) => {
      await this.one(db, actor, kind, id);
      await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${id},0))`;
      const r = await this.one(db, actor, kind, id), reason = data.reason;
      if (r.stage === "CLOSED") fail(409, "TUITION_CLOSED", "This tuition is already closed.");
      const open = await db.tuitionPause.findFirst({ where: { resourceId: id, resumedAt: null } });
      let after: Record<string, string> = {};
      if (data.action === "PAUSE") {
        if (open) fail(409, "ALREADY_PAUSED", "This tuition is already paused.");
        await db.tuitionPause.create({ data: { kind, resourceId: id, reason, pausedById: actor.id } });
      } else if (data.action === "RESUME") {
        if (!open) fail(409, "NOT_PAUSED", "This tuition is not paused.");
        await db.tuitionPause.update({ where: { id: open.id }, data: { resumedAt: new Date(), resumedById: actor.id, resumeReason: reason } });
      } else if (kind === "PLACEMENT") {
        await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${r.teacherAccountId},0))`;
        const p = await db.placement.findUniqueOrThrow({ where: { id } }), old = await db.tuitionRequest.findUniqueOrThrow({ where: { id: p.requestId } });
        const closed = await closePlacement(db, p);
        if (open) await db.tuitionPause.update({ where: { id: open.id }, data: { resumedAt: new Date(), resumedById: actor.id, resumeReason: "Tuition closed" } });
        if (data.action === "REPLACE") {
          // Same learner needs and availability as the family last recorded; staff then match as for any assisted request.
          const request = await db.tuitionRequest.create({ data: { guardianId: p.guardianId, childId: p.childId, rematchFromPlacementId: id, discoveryMethod: "ASSISTED", subject: old.subject, mode: old.mode, language: old.language, locality: old.locality, budgetPaise: old.budgetPaise, schedule: old.schedule, region: old.region, schedulePreferences: old.schedulePreferences ?? Prisma.DbNull, scheduleStatus: old.scheduleStatus } });
          const c = await db.supportCase.create({ data: { accountId: p.guardianId, region: old.region, placementId: id, category: "REPLACEMENT", description: `Staff started a replacement ${request.id}: ${reason}` } });
          await this.service.event(db, "request.created", request.id);
          after = { requestId: request.id, caseId: c.id };
        } else {
          const c = await db.supportCase.create({ data: { accountId: p.guardianId, region: old.region, placementId: id, category: "GENERAL", description: `Staff closed the tuition: ${reason}` } });
          after = { caseId: c.id };
        }
        await this.service.event(db, "placement.closed", id, closed.version);
      } else {
        const a = await db.studentArrangement.update({ where: { id }, data: { status: "CLOSED", closedAt: new Date(), closureReason: reason, version: { increment: 1 } } });
        if (open) await db.tuitionPause.update({ where: { id: open.id }, data: { resumedAt: new Date(), resumedById: actor.id, resumeReason: "Tuition closed" } });
        const e = a.enquiryId ? await db.studentEnquiry.findUnique({ where: { id: a.enquiryId } }) : null;
        if (e) {
          await db.studentEnquiry.update({ where: { id: e.id }, data: { status: "WITHDRAWN", selectedCandidateId: null, version: { increment: 1 } } });
          await db.studentCandidate.updateMany({ where: { enquiryId: e.id }, data: { position: null, expiresAt: new Date(), version: { increment: 1 } } });
        }
        if (data.action === "REPLACE") {
          if (!e) fail(409, "NO_ENQUIRY", "This arrangement has no enquiry to repeat. Ask the student to send a new enquiry.");
          const n = await db.studentEnquiry.create({ data: { studentAccountId: e.studentAccountId, profileVersion: e.profileVersion, educationScope: e.educationScope as Prisma.InputJsonValue, discoveryMethod: "ASSISTED", subject: e.subject, mode: e.mode, language: e.language, locality: e.locality, budgetPaise: e.budgetPaise, preferences: e.preferences as Prisma.InputJsonValue, region: e.region, excludedTeacherId: a.teacherId, rematchFromArrangementId: a.id } });
          await db.supportCase.create({ data: { accountId: e.studentAccountId, region: e.region, studentEnquiryId: n.id, category: "REPLACEMENT", description: `Staff started a replacement: ${reason}` } });
          await this.service.event(db, "student-enquiry.created", n.id);
          after = { enquiryId: n.id };
        }
        await this.service.event(db, "student-arrangement.closed", id, a.version);
      }
      await this.service.audit(db, actor, req, "TUITION_STAFF_" + data.action, id, reason, { stage: r.stage }, after);
      return row(await this.one(db, actor, kind, id));
    }, async (db) => { await this.one(db, actor, kind, id); });
  }
}
@Module({ imports: [PersistenceModule], controllers: [TuitionRegisterController] })
export class TuitionRegisterModule {}
