import { Module, Controller, Get, Post, Param, Query, Body, Req, Inject } from "@nestjs/common";
import type { EvidenceView } from "@prisma/client";
import { z } from "zod";
import { AppService, PersistenceModule, HttpRequest, DB, uuid, parse, fail } from "../../shared";
import { pageQuery, pageBefore, pageResult } from "../../pagination";

/** A readable browser and platform from the User-Agent header, e.g. "Edge on Windows". */
// shortcut: pattern match for common browsers only; use a maintained parser if reports need versions.
export function browserName(userAgent: string) {
  const browser = /Edg\//.test(userAgent) ? "Edge" : /OPR\/|Opera/.test(userAgent) ? "Opera" : /Firefox\//.test(userAgent) ? "Firefox"
    : /Chrome\//.test(userAgent) ? "Chrome" : /Safari\//.test(userAgent) ? "Safari" : "Unknown browser";
  const platform = /Windows/.test(userAgent) ? "Windows" : /Android/.test(userAgent) ? "Android" : /iPhone|iPad/.test(userAgent) ? "iOS"
    : /Mac OS X/.test(userAgent) ? "macOS" : /Linux/.test(userAgent) ? "Linux" : "unknown device";
  return `${browser} on ${platform}`;
}
export const userAgentOf = (req: HttpRequest) => String(req.headers["user-agent"] ?? "").slice(0, 400);
type Subject = "GUARDIAN" | "TEACHER";

/** Records a staff opening of a private document; the browser's own preview id is reused so its close can be matched. */
export async function recordEvidenceView(
  db: DB, req: HttpRequest, viewer: { id: string; role: string },
  evidence: { id: string; subject: Subject; subjectId: string; documentKind?: string | null },
) {
  const preview = typeof req.query.preview === "string" && uuid.safeParse(req.query.preview).success ? req.query.preview : null;
  const existing = preview ? await db.evidenceView.findUnique({ where: { id: preview } }) : null;
  // The same preview fetched again (a browser re-request) is one view, not two.
  if (existing && existing.viewerId === viewer.id && existing.evidenceId === evidence.id) return existing.id;
  const id = preview && !existing ? preview : crypto.randomUUID(), userAgent = userAgentOf(req);
  await db.evidenceView.create({ data: { id, evidenceId: evidence.id, subject: evidence.subject, subjectId: evidence.subjectId, documentKind: evidence.documentKind ?? null, viewerId: viewer.id, viewerRole: viewer.role, browser: browserName(userAgent), userAgent } });
  return id;
}

const guardianDecisions = ["GUARDIAN_VERIFICATION_APPROVED", "GUARDIAN_VERIFICATION_REJECTED", "GUARDIAN_VERIFICATION_CHANGES_REQUESTED", "GUARDIAN_VERIFICATION_REVOKED"];
const subjectQuery = z.enum(["GUARDIAN", "TEACHER"]).default("GUARDIAN");
const decisionOf = (action: string, after: unknown) =>
  action === "TEACHER_REVIEW" ? String(((after ?? {}) as Record<string, unknown>).status ?? "REVIEWED") : action.replace("GUARDIAN_VERIFICATION_", "");

@Controller("api/v1")
class EvidenceViewsController {
  constructor(@Inject(AppService) private readonly service: AppService) {}

  /** Names, current status and latest decision for the guardian requests or teachers behind these views. */
  async subjects(db: DB, subject: Subject, ids: string[]) {
    if (subject === "TEACHER") {
      const teachers = await db.teacher.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, status: true } });
      const reviews = await db.audit.findMany({ where: { action: "TEACHER_REVIEW", aggregateId: { in: ids } }, orderBy: { createdAt: "desc" } });
      return ids.map((id) => {
        const t = teachers.find((x) => x.id === id), review = reviews.find((r) => r.aggregateId === id);
        return { id, name: t?.name ?? null, guardianName: null, status: t?.status ?? null, deciderId: review?.actorId ?? null, decidedAt: review?.createdAt ?? null };
      });
    }
    const vs = await db.guardianVerification.findMany({ where: { id: { in: ids } }, select: { id: true, learnerName: true, guardianName: true, status: true, reviewerId: true, reviewedAt: true } });
    return ids.map((id) => {
      const v = vs.find((x) => x.id === id);
      return { id, name: v?.learnerName ?? null, guardianName: v?.guardianName ?? null, status: v?.status ?? null, deciderId: v?.reviewerId ?? null, decidedAt: v?.reviewedAt ?? null };
    });
  }

  async rows(db: DB, rows: EvidenceView[]) {
    const subjects = (await Promise.all((["GUARDIAN", "TEACHER"] as const).map((s) =>
      this.subjects(db, s, [...new Set(rows.filter((r) => r.subject === s).map((r) => r.subjectId))])))).flat();
    const current = new Set([
      ...(await db.guardianVerification.findMany({ where: { currentEvidenceId: { in: rows.map((r) => r.evidenceId) }, status: { not: "DELETED" } }, select: { currentEvidenceId: true } })).map((v) => v.currentEvidenceId),
      ...(await db.evidence.findMany({ where: { id: { in: rows.map((r) => r.evidenceId) }, status: "CLEAN" }, select: { id: true } })).map((e) => e.id),
    ]);
    const media = await db.evidence.findMany({ where: { id: { in: rows.map((r) => r.evidenceId) } }, select: { id: true, mediaType: true } });
    const people = await db.account.findMany({
      where: { id: { in: [...rows.map((r) => r.viewerId), ...subjects.flatMap((s) => (s.deciderId ? [s.deciderId] : []))] } },
      select: { id: true, name: true, email: true },
    });
    const person = (id: string | null | undefined) => people.find((p) => p.id === id);
    return rows.map((r) => {
      const s = subjects.find((x) => x.id === r.subjectId), decider = person(s?.deciderId);
      return {
        id: r.id, subject: r.subject, subjectId: r.subjectId, evidenceId: r.evidenceId, documentKind: r.documentKind,
        mediaType: media.find((m) => m.id === r.evidenceId)?.mediaType ?? null,
        openedAt: r.createdAt, closedAt: r.closedAt, secondsOpen: r.secondsOpen, imageLoaded: r.imageLoaded,
        browser: r.browser, userAgent: r.userAgent,
        viewer: { id: r.viewerId, name: person(r.viewerId)?.name ?? null, email: person(r.viewerId)?.email ?? null, role: r.viewerRole },
        subjectName: s?.name ?? null, guardianName: s?.guardianName ?? null, status: s?.status ?? null,
        decidedBy: decider ? { id: decider.id, name: decider.name } : null, decidedAt: s?.decidedAt ?? null,
        currentEvidence: current.has(r.evidenceId),
      };
    });
  }

  async page(db: DB, where: { viewerId?: string; subject: Subject }, q: z.infer<typeof pageQuery>) {
    const anchor = q.cursor ? await db.evidenceView.findFirst({ where: { ...where, id: q.cursor } }) : null;
    if (q.cursor && !anchor) fail(404, "NOT_FOUND", "Evidence view cursor is unavailable.");
    const rows = await db.evidenceView.findMany({ where: { ...where, ...pageBefore(anchor) }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: q.limit + 1 });
    // shortcut: counts scan the viewer's rows; add a summary table if one person's history grows past tens of thousands.
    const [views, completed, reviewed] = await Promise.all([
      db.evidenceView.count({ where }),
      db.evidenceView.count({ where: { ...where, imageLoaded: true, closedAt: { not: null } } }),
      db.evidenceView.groupBy({ by: ["subjectId"], where }).then((g) => g.length),
    ]);
    return { ...pageResult(await this.rows(db, rows), q.limit), summary: { views, reviewed, completed } };
  }

  @Post("guardian-evidence-views/:id/completions") async complete(@Req() req: HttpRequest, @Param("id") id: string, @Body() body: unknown) {
    parse(uuid, id);
    const a = await this.service.actor(req, ["ADMIN", "REVIEWER"]),
      data = parse(z.object({ imageLoaded: z.boolean(), secondsOpen: z.number().int().min(0).max(86400) }).strict(), body);
    return this.service.once(req, a, "evidence-view.complete", data, async (db) => {
      const view = await db.evidenceView.findUnique({ where: { id } });
      if (!view || view.viewerId !== a.id) fail(404, "NOT_FOUND", "Evidence view not found.");
      if (view.closedAt) fail(409, "ALREADY_CLOSED", "This evidence view is already recorded as closed.");
      const now = new Date(), elapsed = Math.floor((now.getTime() - view.createdAt.getTime()) / 1000);
      // The browser reports how long the preview stayed open; it cannot exceed the time since the server served the document.
      const row = await db.evidenceView.update({ where: { id }, data: { closedAt: now, imageLoaded: data.imageLoaded, secondsOpen: Math.min(data.secondsOpen, elapsed) } });
      return (await this.rows(db, [row]))[0];
    });
  }

  @Get("staff/evidence-views") async mine(@Req() req: HttpRequest, @Query() input: unknown) {
    const a = await this.service.actor(req, ["ADMIN", "REVIEWER"]), { subject, ...q } = parse(pageQuery.extend({ subject: subjectQuery }), input);
    return this.service.db.$transaction((db) => this.page(db, { viewerId: a.id, subject }, q), { isolationLevel: "RepeatableRead" });
  }

  @Get("admin/evidence-views") async all(@Req() req: HttpRequest, @Query() input: unknown) {
    const a = await this.service.actor(req, ["ADMIN"]), { viewerId, subject, ...q } = parse(pageQuery.extend({ viewerId: uuid.optional(), subject: subjectQuery }), input);
    if (!a.superAdmin) fail(403, "SUPER_ADMIN_REQUIRED", "Only a super admin can see every staff member's evidence access.");
    return this.service.db.$transaction(async (db) => {
      await this.service.audit(db, a, req, "EVIDENCE_ACCESS_LOG_READ", viewerId ?? a.id, "Super admin reviewed staff evidence access");
      const result = await this.page(db, viewerId ? { viewerId, subject } : { subject }, q);
      const groups = await db.evidenceView.groupBy({ by: ["viewerId"], where: { subject }, _count: { _all: true }, _max: { createdAt: true } });
      const names = await db.account.findMany({ where: { id: { in: groups.map((g) => g.viewerId) } }, select: { id: true, name: true, role: true } });
      const viewers = groups.map((g) => ({ id: g.viewerId, name: names.find((n) => n.id === g.viewerId)?.name ?? null, role: names.find((n) => n.id === g.viewerId)?.role ?? null, views: g._count._all, lastViewedAt: g._max.createdAt }))
        .sort((x, y) => y.views - x.views);
      return { ...result, viewers };
    }, { isolationLevel: "RepeatableRead" });
  }

  /** The review desk at a glance: what waits in the queues this staff member can act on, and their own recent activity. */
  @Get("staff/overview") async overview(@Req() req: HttpRequest) {
    const a = await this.service.actor(req, ["ADMIN", "REVIEWER"]);
    const region = a.role === "ADMIN" ? {} : { region: a.region }, days = 14, now = new Date();
    const since = new Date(now.getTime() - days * 86400000), week = new Date(now.getTime() - 7 * 86400000), month = new Date(now.getTime() - 30 * 86400000);
    return this.service.db.$transaction(async (db) => {
      const teacherCount = (status: string) => db.teacher.count({ where: { ...region, status } });
      const guardianCount = (status: string) => db.guardianVerification.count({ where: { ...region, status } });
      const [teachersWaiting, teachersChanges, teachersApproved, teachersSuspended, guardiansWaiting, guardiansChanges, guardiansApproved, oldest] = await Promise.all([
        teacherCount("SUBMITTED"), teacherCount("CHANGES_REQUESTED"), teacherCount("APPROVED"), teacherCount("SUSPENDED"),
        guardianCount("PENDING"), guardianCount("CHANGES_REQUESTED"), guardianCount("APPROVED"),
        db.guardianVerification.findFirst({ where: { ...region, status: "PENDING" }, orderBy: { updatedAt: "asc" }, select: { updatedAt: true } }),
      ]);
      const decisions = await db.audit.findMany({ where: { actorId: a.id, action: { in: [...guardianDecisions, "TEACHER_REVIEW"] }, createdAt: { gte: month } }, select: { action: true, createdAt: true } });
      const views = await db.evidenceView.findMany({ where: { viewerId: a.id, createdAt: { gte: month } }, select: { createdAt: true, imageLoaded: true, closedAt: true } });
      // Days are counted in India time so "today" matches what reviewers see on the clock.
      const day = (d: Date) => new Date(d.getTime() + 330 * 60000).toISOString().slice(0, 10);
      const daily = Array.from({ length: days }, (_, i) => {
        const date = day(new Date(now.getTime() - (days - 1 - i) * 86400000));
        return { date, decisions: decisions.filter((d) => day(d.createdAt) === date).length, documentsOpened: views.filter((v) => day(v.createdAt) === date).length };
      });
      const recent = views.filter((v) => v.createdAt >= since), closed = views.filter((v) => v.closedAt);
      return {
        asOf: now,
        teachers: { waiting: teachersWaiting, changesRequested: teachersChanges, approved: teachersApproved, suspended: teachersSuspended },
        guardians: { waiting: guardiansWaiting, changesRequested: guardiansChanges, approved: guardiansApproved, oldestWaitingSince: oldest?.updatedAt ?? null },
        mine: {
          decisionsLast7Days: decisions.filter((d) => d.createdAt >= week).length,
          decisionsLast30Days: decisions.length,
          teacherDecisionsLast30Days: decisions.filter((d) => d.action === "TEACHER_REVIEW").length,
          documentsOpenedLast14Days: recent.length,
          viewedFullyPercent: closed.length ? Math.round((closed.filter((v) => v.imageLoaded).length / closed.length) * 100) : null,
        },
        daily,
      };
    }, { isolationLevel: "RepeatableRead" });
  }

  @Get("admin/guardian-verification-decisions") async decisions(@Req() req: HttpRequest, @Query() input: unknown) {
    const a = await this.service.actor(req, ["ADMIN"]), { subject, ...q } = parse(pageQuery.extend({ subject: subjectQuery }), input);
    if (!a.superAdmin) fail(403, "SUPER_ADMIN_REQUIRED", "Only a super admin can see every staff decision.");
    const actions = subject === "TEACHER" ? ["TEACHER_REVIEW"] : guardianDecisions;
    return this.service.db.$transaction(async (db) => {
      const anchor = q.cursor ? await db.audit.findFirst({ where: { id: q.cursor, action: { in: actions } } }) : null;
      if (q.cursor && !anchor) fail(404, "NOT_FOUND", "Decision cursor is unavailable.");
      // shortcut: filters the audit log by action without an action index; add one if the log grows large.
      const rows = await db.audit.findMany({ where: { action: { in: actions }, ...pageBefore(anchor) }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: q.limit + 1 });
      const names = await this.subjects(db, subject, [...new Set(rows.map((r) => r.aggregateId))]);
      const staff = await db.account.findMany({ where: { id: { in: rows.map((r) => r.actorId) } }, select: { id: true, name: true, email: true, role: true } });
      return pageResult(rows.map((r) => {
        const n = names.find((x) => x.id === r.aggregateId), s = staff.find((x) => x.id === r.actorId), after = (r.after ?? {}) as Record<string, unknown>;
        return {
          id: r.id, subject, subjectId: r.aggregateId, decision: decisionOf(r.action, r.after), decidedAt: r.createdAt, reason: r.reason,
          staff: { id: r.actorId, name: s?.name ?? null, email: s?.email ?? null, role: s?.role ?? null },
          subjectName: n?.name ?? null, guardianName: n?.guardianName ?? null,
          browser: typeof after.browser === "string" ? after.browser : null,
        };
      }), q.limit);
    }, { isolationLevel: "RepeatableRead" });
  }
}
@Module({ imports: [PersistenceModule], controllers: [EvidenceViewsController] })
export class EvidenceViewsModule {}
