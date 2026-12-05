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

/** Records a staff opening of a report scan; the browser's own preview id is reused so its close can be matched. */
export async function recordEvidenceView(db: DB, req: HttpRequest, viewer: { id: string; role: string }, evidence: { id: string; verificationId: string }) {
  const preview = typeof req.query.preview === "string" && uuid.safeParse(req.query.preview).success ? req.query.preview : null;
  const existing = preview ? await db.evidenceView.findUnique({ where: { id: preview } }) : null;
  // The same preview fetched again (a browser re-request) is one view, not two.
  if (existing && existing.viewerId === viewer.id && existing.evidenceId === evidence.id) return existing.id;
  const id = preview && !existing ? preview : crypto.randomUUID(), userAgent = userAgentOf(req);
  await db.evidenceView.create({ data: { id, evidenceId: evidence.id, verificationId: evidence.verificationId, viewerId: viewer.id, viewerRole: viewer.role, browser: browserName(userAgent), userAgent } });
  return id;
}

const decisions = ["GUARDIAN_VERIFICATION_APPROVED", "GUARDIAN_VERIFICATION_REJECTED", "GUARDIAN_VERIFICATION_CHANGES_REQUESTED", "GUARDIAN_VERIFICATION_REVOKED"];

@Controller("api/v1")
class EvidenceViewsController {
  constructor(@Inject(AppService) private readonly service: AppService) {}

  async rows(db: DB, rows: EvidenceView[]) {
    const verifications = await db.guardianVerification.findMany({
      where: { id: { in: [...new Set(rows.map((r) => r.verificationId))] } },
      select: { id: true, learnerName: true, guardianName: true, status: true, reviewerId: true, reviewedAt: true, currentEvidenceId: true },
    });
    const people = await db.account.findMany({
      where: { id: { in: [...rows.map((r) => r.viewerId), ...verifications.flatMap((v) => (v.reviewerId ? [v.reviewerId] : []))] } },
      select: { id: true, name: true, email: true },
    });
    const person = (id: string | null | undefined) => people.find((p) => p.id === id);
    return rows.map((r) => {
      const v = verifications.find((x) => x.id === r.verificationId), decider = person(v?.reviewerId);
      return {
        id: r.id, evidenceId: r.evidenceId, verificationId: r.verificationId,
        openedAt: r.createdAt, closedAt: r.closedAt, secondsOpen: r.secondsOpen, imageLoaded: r.imageLoaded,
        browser: r.browser, userAgent: r.userAgent,
        viewer: { id: r.viewerId, name: person(r.viewerId)?.name ?? null, email: person(r.viewerId)?.email ?? null, role: r.viewerRole },
        verification: {
          learnerName: v?.learnerName ?? null, guardianName: v?.guardianName ?? null, status: v?.status ?? null,
          decidedBy: decider ? { id: decider.id, name: decider.name } : null, decidedAt: v?.reviewedAt ?? null,
          currentEvidence: !!v && v.currentEvidenceId === r.evidenceId && v.status !== "DELETED",
        },
      };
    });
  }

  async page(db: DB, where: { viewerId?: string }, q: z.infer<typeof pageQuery>) {
    const anchor = q.cursor ? await db.evidenceView.findFirst({ where: { ...where, id: q.cursor } }) : null;
    if (q.cursor && !anchor) fail(404, "NOT_FOUND", "Evidence view cursor is unavailable.");
    const rows = await db.evidenceView.findMany({ where: { ...where, ...pageBefore(anchor) }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: q.limit + 1 });
    // shortcut: counts scan the viewer's rows; add a summary table if one person's history grows past tens of thousands.
    const [views, completed, requests] = await Promise.all([
      db.evidenceView.count({ where }),
      db.evidenceView.count({ where: { ...where, imageLoaded: true, closedAt: { not: null } } }),
      db.evidenceView.groupBy({ by: ["verificationId"], where }).then((g) => g.length),
    ]);
    return { ...pageResult(await this.rows(db, rows), q.limit), summary: { views, requests, completed } };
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
      // The browser reports how long the preview stayed open; it cannot exceed the time since the server served the image.
      const row = await db.evidenceView.update({ where: { id }, data: { closedAt: now, imageLoaded: data.imageLoaded, secondsOpen: Math.min(data.secondsOpen, elapsed) } });
      return (await this.rows(db, [row]))[0];
    });
  }

  @Get("staff/evidence-views") async mine(@Req() req: HttpRequest, @Query() input: unknown) {
    const a = await this.service.actor(req, ["ADMIN", "REVIEWER"]), q = parse(pageQuery, input);
    return this.service.db.$transaction((db) => this.page(db, { viewerId: a.id }, q), { isolationLevel: "RepeatableRead" });
  }

  @Get("admin/evidence-views") async all(@Req() req: HttpRequest, @Query() input: unknown) {
    const a = await this.service.actor(req, ["ADMIN"]), q = parse(pageQuery.extend({ viewerId: uuid.optional() }), input);
    if (!a.superAdmin) fail(403, "SUPER_ADMIN_REQUIRED", "Only a super admin can see every staff member's evidence access.");
    const { viewerId, ...page } = q;
    return this.service.db.$transaction(async (db) => {
      await this.service.audit(db, a, req, "EVIDENCE_ACCESS_LOG_READ", viewerId ?? a.id, "Super admin reviewed staff evidence access");
      const result = await this.page(db, viewerId ? { viewerId } : {}, page);
      const groups = await db.evidenceView.groupBy({ by: ["viewerId"], _count: { _all: true }, _max: { createdAt: true } });
      const names = await db.account.findMany({ where: { id: { in: groups.map((g) => g.viewerId) } }, select: { id: true, name: true, role: true } });
      const viewers = groups.map((g) => ({ id: g.viewerId, name: names.find((n) => n.id === g.viewerId)?.name ?? null, role: names.find((n) => n.id === g.viewerId)?.role ?? null, views: g._count._all, lastViewedAt: g._max.createdAt }))
        .sort((x, y) => y.views - x.views);
      return { ...result, viewers };
    }, { isolationLevel: "RepeatableRead" });
  }

  @Get("admin/guardian-verification-decisions") async decisions(@Req() req: HttpRequest, @Query() input: unknown) {
    const a = await this.service.actor(req, ["ADMIN"]), q = parse(pageQuery, input);
    if (!a.superAdmin) fail(403, "SUPER_ADMIN_REQUIRED", "Only a super admin can see every staff decision.");
    return this.service.db.$transaction(async (db) => {
      const anchor = q.cursor ? await db.audit.findFirst({ where: { id: q.cursor, action: { in: decisions } } }) : null;
      if (q.cursor && !anchor) fail(404, "NOT_FOUND", "Decision cursor is unavailable.");
      // shortcut: filters the audit log by action without an action index; add one if the log grows large.
      const rows = await db.audit.findMany({ where: { action: { in: decisions }, ...pageBefore(anchor) }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: q.limit + 1 });
      const verifications = await db.guardianVerification.findMany({ where: { id: { in: rows.map((r) => r.aggregateId) } }, select: { id: true, learnerName: true, guardianName: true } });
      const staff = await db.account.findMany({ where: { id: { in: rows.map((r) => r.actorId) } }, select: { id: true, name: true, email: true, role: true } });
      return pageResult(rows.map((r) => {
        const v = verifications.find((x) => x.id === r.aggregateId), s = staff.find((x) => x.id === r.actorId), after = (r.after ?? {}) as Record<string, unknown>;
        return {
          id: r.id, verificationId: r.aggregateId, decision: r.action.replace("GUARDIAN_VERIFICATION_", ""), decidedAt: r.createdAt, reason: r.reason,
          staff: { id: r.actorId, name: s?.name ?? null, email: s?.email ?? null, role: s?.role ?? null },
          learnerName: v?.learnerName ?? null, guardianName: v?.guardianName ?? null,
          browser: typeof after.browser === "string" ? after.browser : null,
        };
      }), q.limit);
    }, { isolationLevel: "RepeatableRead" });
  }
}
@Module({ imports: [PersistenceModule], controllers: [EvidenceViewsController] })
export class EvidenceViewsModule {}
