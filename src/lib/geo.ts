import {
  COVERAGE_BUFFER_M,
  METERS_PER_DEG_LAT,
  METERS_PER_DEG_LNG,
} from '../constants';
import type { GeoPoint, PatrolRoute, TrackPoint } from '../types';

export function uid(prefix = 'id'): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/** 等距投影:经纬 -> 相对原点的米制平面坐标 */
export function toMeters(p: GeoPoint, origin: GeoPoint): { x: number; y: number } {
  return {
    x: (p.lng - origin.lng) * METERS_PER_DEG_LNG,
    y: (p.lat - origin.lat) * METERS_PER_DEG_LAT,
  };
}

export function distanceMeters(a: GeoPoint, b: GeoPoint): number {
  const dx = (b.lng - a.lng) * METERS_PER_DEG_LNG;
  const dy = (b.lat - a.lat) * METERS_PER_DEG_LAT;
  return Math.hypot(dx, dy);
}

export function polylineLength(points: GeoPoint[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) total += distanceMeters(points[i - 1], points[i]);
  return total;
}

/** 点到线段距离(米制平面,林场范围误差可忽略) */
export function pointToSegmentM(
  p: { x: number; y: number },
  a: { x: number; y: number },
  b: { x: number; y: number },
): number {
  const vx = b.x - a.x;
  const vy = b.y - a.y;
  const len2 = vx * vx + vy * vy;
  if (len2 === 0) return Math.hypot(p.x - a.x, p.y - a.y);
  let t = ((p.x - a.x) * vx + (p.y - a.y) * vy) / len2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p.x - (a.x + t * vx), p.y - (a.y + t * vy));
}

export function pointToPolylineM(p: GeoPoint, line: GeoPoint[], origin: GeoPoint): number {
  const pm = toMeters(p, origin);
  let best = Infinity;
  for (let i = 1; i < line.length; i++) {
    const d = pointToSegmentM(pm, toMeters(line[i - 1], origin), toMeters(line[i], origin));
    if (d < best) best = d;
  }
  return best;
}

/**
 * 线路覆盖率:把每条线路边按 buffer 切成小采样段,
 * 轨迹点经过附近(COVERAGE_BUFFER_M 内)即视为覆盖。
 */
export function routeCoverage(points: TrackPoint[], route: PatrolRoute, origin: GeoPoint): number {
  const SAMPLE_M = 20;
  const segments: { x: number; y: number; covered: boolean }[] = [];
  for (let i = 1; i < route.waypoints.length; i++) {
    const a = toMeters(route.waypoints[i - 1], origin);
    const b = toMeters(route.waypoints[i], origin);
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const n = Math.max(1, Math.round(len / SAMPLE_M));
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5) / n;
      segments.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, covered: false });
    }
  }
  if (segments.length === 0 || points.length === 0) return 0;
  const trackM = points.map((p) => toMeters(p, origin));
  for (const s of segments) {
    for (const tp of trackM) {
      if (Math.hypot(s.x - tp.x, s.y - tp.y) <= COVERAGE_BUFFER_M) {
        s.covered = true;
        break;
      }
    }
  }
  return segments.filter((s) => s.covered).length / segments.length;
}

export function formatDistance(m: number): string {
  return m >= 1000 ? `${(m / 1000).toFixed(2)} km` : `${Math.round(m)} m`;
}

export function formatTime(t: number): string {
  const d = new Date(t);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function formatClock(t: number): string {
  const d = new Date(t);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

export function formatDuration(ms: number): string {
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) return `${h}小时${m}分`;
  if (m > 0) return `${m}分${sec}秒`;
  return `${sec}秒`;
}

export function directionToText(deg: number): string {
  const dirs = ['北', '东北', '东', '东南', '南', '西南', '西', '西北'];
  return dirs[Math.round(((deg % 360) / 45)) % 8];
}

export function sameDay(a: number, b: number): boolean {
  const da = new Date(a);
  const db = new Date(b);
  return (
    da.getFullYear() === db.getFullYear() &&
    da.getMonth() === db.getMonth() &&
    da.getDate() === db.getDate()
  );
}
