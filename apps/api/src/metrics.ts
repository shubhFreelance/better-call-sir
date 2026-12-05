import {monitorEventLoopDelay} from 'node:perf_hooks';

// shortcut: in-memory, per-process samples only; export to Prometheus/OpenTelemetry once more than one API instance runs.
const windowMs = 15 * 60_000, maxSamples = 50_000, startedAt = Date.now();
const samples: {at: number; ms: number; status: number}[] = [];
const loop = monitorEventLoopDelay({resolution: 20});
loop.enable();

function trim(now: number) {
  let drop = 0;
  while (drop < samples.length && (samples[drop].at < now - windowMs || samples.length - drop > maxSamples)) drop++;
  if (drop) samples.splice(0, drop);
}
export function recordRequest(ms: number, status: number, now = Date.now()) {
  samples.push({at: now, ms, status});
  trim(now);
}
const percentile = (sorted: number[], p: number) => sorted.length ? Math.round(sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)]) : null;
export function requestStats(now = Date.now()) {
  trim(now);
  const sorted = samples.map(s => s.ms).sort((a, b) => a - b), total = samples.length;
  const serverErrors = samples.filter(s => s.status >= 500).length, clientErrors = samples.filter(s => s.status >= 400 && s.status < 500).length;
  const minutes = Math.max(1, Math.min(windowMs, now - startedAt) / 60_000);
  return {
    windowMinutes: windowMs / 60_000, total, perMinute: Math.round(total / minutes * 10) / 10, serverErrors, clientErrors,
    errorRatePercent: total ? Math.round(serverErrors / total * 1000) / 10 : 0,
    p50Ms: percentile(sorted, 0.5), p95Ms: percentile(sorted, 0.95), p99Ms: percentile(sorted, 0.99),
  };
}
export function processStats() {
  const memory = process.memoryUsage(), mb = (bytes: number) => Math.round(bytes / 1048576 * 10) / 10;
  return {
    uptimeSeconds: Math.round((Date.now() - startedAt) / 1000), nodeVersion: process.version,
    memory: {rssMb: mb(memory.rss), heapUsedMb: mb(memory.heapUsed)},
    eventLoopDelayMs: {p50: Math.round(loop.percentile(50) / 1e5) / 10, p99: Math.round(loop.percentile(99) / 1e5) / 10},
  };
}
type Status = 'OK' | 'DEGRADED' | 'DOWN';
const rank: Record<Status, number> = {OK: 0, DEGRADED: 1, DOWN: 2};
export const worst = (...statuses: Status[]) => statuses.reduce((a, b) => rank[b] > rank[a] ? b : a, 'OK' as Status);
/** Thresholds: degraded when slow or failing, down when unreachable or clearly stalled. */
export const thresholds = {
  api: (r: ReturnType<typeof requestStats>, loopP99: number): Status => (r.total >= 20 && r.errorRatePercent >= 5) || (r.p95Ms ?? 0) >= 1500 || loopP99 >= 200 ? 'DEGRADED' : 'OK',
  database: (latencyMs: number | null): Status => latencyMs === null ? 'DOWN' : latencyMs >= 1000 ? 'DEGRADED' : 'OK',
  // The worker polls every two seconds, so a pending job older than a few minutes means it is stalled or stopped.
  queue: (oldestSeconds: number | null, failed: number): Status => oldestSeconds !== null && oldestSeconds >= 900 ? 'DOWN' : (oldestSeconds ?? 0) >= 180 || failed > 0 ? 'DEGRADED' : 'OK',
};
