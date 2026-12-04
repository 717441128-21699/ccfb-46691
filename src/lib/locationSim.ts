import { PATROL_SPEED_MPS, PATROL_TICK_MS, SIM_JITTER_M } from '../constants';
import type { GeoPoint, PatrolRoute, TrackPoint } from '../types';
import { distanceMeters } from './geo';

/**
 * 模拟巡山定位:沿规定线路逐段插值推进,带 GPS 抖动。
 * 真实设备上把这一层换成 expo-location 的 watchPositionAsync 即可,
 * 输出契约一致:订阅回调持续收到 TrackPoint。
 */
export class SimulatedLocationTracker {
  private timer: ReturnType<typeof setInterval> | null = null;
  private segmentIndex = 0;
  private segmentDoneM = 0;
  private route: PatrolRoute;
  private listeners = new Set<(p: TrackPoint) => void>();
  private lastPoint: TrackPoint | null = null;

  constructor(route: PatrolRoute) {
    this.route = route;
  }

  subscribe(fn: (p: TrackPoint) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  start(startAt = Date.now()): TrackPoint {
    const first = this.route.waypoints[0];
    this.segmentIndex = 0;
    this.segmentDoneM = 0;
    this.lastPoint = { ...first, t: startAt, speed: 0, accuracy: SIM_JITTER_M };
    this.timer = setInterval(() => this.tick(), PATROL_TICK_MS);
    return this.lastPoint;
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  get running(): boolean {
    return this.timer !== null;
  }

  private tick() {
    const stepM = PATROL_SPEED_MPS * (PATROL_TICK_MS / 1000);
    this.segmentDoneM += stepM;
    const wps = this.route.waypoints;
    while (this.segmentIndex < wps.length - 1) {
      const a = wps[this.segmentIndex];
      const b = wps[this.segmentIndex + 1];
      const segLen = distanceMeters(a, b);
      if (this.segmentDoneM <= segLen) {
        const t = this.segmentDoneM / segLen;
        const base = interpolate(a, b, t);
        const point: TrackPoint = {
          lat: base.lat + (Math.random() - 0.5) * (SIM_JITTER_M / 111320) * 2,
          lng:
            base.lng +
            (Math.random() - 0.5) *
              (SIM_JITTER_M / (111320 * Math.cos((base.lat * Math.PI) / 180))) *
              2,
          alt: base.alt,
          accuracy: SIM_JITTER_M + Math.random() * 4,
          speed: PATROL_SPEED_MPS,
          t: Date.now(),
        };
        this.lastPoint = point;
        this.listeners.forEach((fn) => fn(point));
        return;
      }
      this.segmentDoneM -= segLen;
      this.segmentIndex += 1;
    }
    // 走完整条线路:持续在终点附近小幅移动,模拟终点值守
    const end = wps[wps.length - 1];
    const point: TrackPoint = {
      lat: end.lat + (Math.random() - 0.5) * 0.00008,
      lng: end.lng + (Math.random() - 0.5) * 0.00008,
      alt: end.alt,
      accuracy: SIM_JITTER_M,
      speed: 0.4,
      t: Date.now(),
    };
    this.lastPoint = point;
    this.listeners.forEach((fn) => fn(point));
  }
}

function interpolate(a: GeoPoint, b: GeoPoint, t: number): GeoPoint {
  return {
    lat: a.lat + (b.lat - a.lat) * t,
    lng: a.lng + (b.lng - a.lng) * t,
    alt: a.alt !== undefined && b.alt !== undefined ? Math.round(a.alt + (b.alt - a.alt) * t) : undefined,
  };
}

/** 演示用:不启动定时器,直接生成一条完整轨迹(种子数据) */
export function buildFullTrack(route: PatrolRoute, startAt: number, gapAtSegment = -1): TrackPoint[] {
  const pts: TrackPoint[] = [];
  let t = startAt;
  const stepM = PATROL_SPEED_MPS * (PATROL_TICK_MS / 1000);
  const wps = route.waypoints;
  pts.push({ ...wps[0], t, speed: 0, accuracy: SIM_JITTER_M });
  for (let i = 1; i < wps.length; i++) {
    if (i === gapAtSegment) break; // 用于制造"没巡完"的轨迹
    const a = wps[i - 1];
    const b = wps[i];
    const segLen = distanceMeters(a, b);
    const n = Math.max(1, Math.round(segLen / stepM));
    for (let k = 1; k <= n; k++) {
      t += PATROL_TICK_MS;
      const tt = k / n;
      pts.push({
        lat: a.lat + (b.lat - a.lat) * tt + (Math.random() - 0.5) * 0.00003,
        lng: a.lng + (b.lng - a.lng) * tt + (Math.random() - 0.5) * 0.00003,
        alt: a.alt,
        accuracy: SIM_JITTER_M,
        speed: PATROL_SPEED_MPS,
        t,
      });
    }
  }
  return pts;
}
