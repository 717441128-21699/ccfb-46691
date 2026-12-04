import { STATION_LATENCY_MS } from '../constants';
import type {
  GeoPoint,
  Issue,
  IssueStatus,
  StationIssue,
  Track,
} from '../types';
import { uid } from './geo';

/**
 * 站里服务的本地模拟。
 * - 与手机端存储完全隔离(独立 localStorage 前缀 / 内存),模拟真实服务端
 * - online 开关 = 断网;离线时任何请求直接 reject,同步引擎据此排队
 * - 延迟模拟弱网;status 变更通过 pull 增量回传手机
 */
const SERVER_KEY = 'station:server:v1';
const ONLINE_KEY = 'station:online';

interface ServerState {
  issues: StationIssue[];
  tracks: Array<{ id: string; routeId: string; name: string; pointCount: number; startedAt: number; endedAt?: number; coverage?: number; completed?: boolean; reporter: string }>;
  nextStatusAt: Record<string, number>;
}

function load(): ServerState {
  try {
    const raw = localStorage.getItem(SERVER_KEY);
    if (raw) return JSON.parse(raw) as ServerState;
  } catch {
    /* ignore */
  }
  return { issues: [], tracks: [], nextStatusAt: {} };
}

function save(state: ServerState) {
  localStorage.setItem(SERVER_KEY, JSON.stringify(state));
}

function delay(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

export const mockStation = {
  isOnline(): boolean {
    return localStorage.getItem(ONLINE_KEY) !== '0';
  },
  setOnline(v: boolean) {
    localStorage.setItem(ONLINE_KEY, v ? '1' : '0');
    window.dispatchEvent(new Event('station-online-change'));
  },
  onChange(handler: () => void): () => void {
    window.addEventListener('station-online-change', handler);
    return () => window.removeEventListener('station-online-change', handler);
  },

  async guard() {
    await delay(STATION_LATENCY_MS * (0.6 + Math.random() * 0.8));
    if (!this.isOnline()) throw new Error('网络不可用,请求未到达站里');
  },

  /** 手机 -> 站里:提交一个问题(新增或重传,按 id 幂等) */
  async pushIssue(issue: Issue): Promise<{ accepted: true; serverUpdatedAt: number }> {
    await this.guard();
    const state = load();
    const now = Date.now();
    const existing = state.issues.find((x) => x.id === issue.id);
    if (existing) {
      // 手机端不允许改处理状态,重传只更新现场字段,状态以站里为准
      existing.note = issue.note;
      existing.updatedAt = now;
    } else {
      const dto: StationIssue = {
        id: issue.id,
        type: issue.type,
        status: 'pending',
        note: issue.note,
        stationNote: issue.stationNote,
        point: issue.point,
        createdAt: issue.createdAt,
        updatedAt: now,
        reporter: '周林海',
      };
      state.issues.push(dto);
      // 模拟站里的处置节奏:新问题在未来 20~90 秒进入处理中/已处理
      state.nextStatusAt[issue.id] = now + 20000 + Math.random() * 70000;
    }
    save(state);
    return { accepted: true, serverUpdatedAt: now };
  },

  async pushTrack(track: Track): Promise<{ accepted: true; serverUpdatedAt: number }> {
    await this.guard();
    const state = load();
    const now = Date.now();
    const rows = state.tracks.filter((t) => t.id !== track.id);
    rows.push({
      id: track.id,
      routeId: track.routeId,
      name: track.name,
      pointCount: track.points.length,
      startedAt: track.startedAt,
      endedAt: track.endedAt,
      coverage: track.coverage,
      completed: track.completed,
      reporter: '周林海',
    });
    state.tracks = rows;
    save(state);
    return { accepted: true, serverUpdatedAt: now };
  },

  /** 站里 -> 手机:增量拉取问题状态 */
  async pullIssues(since = 0): Promise<{ issues: StationIssue[]; serverTime: number }> {
    await this.guard();
    const state = load();
    const now = Date.now();
    // 模拟站里工作人员按节奏处置
    let changed = false;
    for (const iss of state.issues) {
      const due = state.nextStatusAt[iss.id];
      if (due && now >= due && iss.status === 'pending') {
        iss.status = Math.random() < 0.55 ? 'resolved' : 'processing';
        iss.stationNote =
          iss.status === 'resolved'
            ? '已派员现场处置并复核,问题闭环。'
            : '处置队伍已出发,正在处理。';
        iss.updatedAt = now;
        delete state.nextStatusAt[iss.id];
        changed = true;
      }
    }
    if (changed) save(state);
    return {
      issues: state.issues.filter((i) => i.updatedAt > since),
      serverTime: now,
    };
  },

  /** 演示用:站里控制台直接改状态 */
  async adminSetStatus(id: string, status: IssueStatus, note?: string): Promise<void> {
    await this.guard();
    const state = load();
    const iss = state.issues.find((x) => x.id === id);
    if (iss) {
      iss.status = status;
      iss.stationNote = note;
      iss.updatedAt = Date.now();
      delete state.nextStatusAt[id];
      save(state);
    }
  },

  async adminSnapshot(): Promise<{ issues: StationIssue[]; trackCount: number }> {
    await this.guard();
    const state = load();
    return { issues: state.issues, trackCount: state.tracks.length };
  },

  /** 仅演示用:清空站里数据 */
  async adminReset(): Promise<void> {
    save({ issues: [], tracks: [], nextStatusAt: {} });
  },
};

/** 站里收到的位置上报(轨迹推图用,演示) */
export function stationPointLabel(p: GeoPoint): string {
  return `${p.lat.toFixed(5)}, ${p.lng.toFixed(5)}`;
}

export function makeServerId(): string {
  return uid('srv');
}
