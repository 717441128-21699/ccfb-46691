import { create } from 'zustand';
import {
  COVERAGE_THRESHOLD,
  CURRENT_RANGER,
  MAP_CENTER,
  PATROL_ROUTES,
  routeOfDay,
} from '../constants';
import { openLocalDatabase, type LocalDatabase } from './database';
import { SyncEngine } from './syncEngine';
import { buildSeedData, seedStationIssues } from './seed';
import { SimulatedLocationTracker } from '../lib/locationSim';
import { mockStation } from '../lib/station';
import { isFireSeason } from '../lib/media';
import { routeCoverage, sameDay, uid } from '../lib/geo';
import type {
  Issue,
  IssueType,
  PatrolRoute,
  SyncLogEntry,
  Track,
  TrackPoint,
} from '../types';

export interface NewIssueInput {
  type: IssueType;
  point: Issue['point'];
  photos: Issue['photos'];
  note: string;
  fire?: Issue['fire'];
  logging?: Issue['logging'];
  pest?: Issue['pest'];
}

interface PatrolState {
  ready: boolean;
  db: LocalDatabase | null;
  engine: SyncEngine | null;
  issues: Issue[];
  tracks: Track[];
  syncLogs: SyncLogEntry[];
  online: boolean;
  syncing: boolean;
  selectedRouteId: string;
  // 巡护会话
  patrol: {
    active: boolean;
    routeId: string | null;
    trackId: string | null;
    points: TrackPoint[];
    startedAt: number | null;
    current: TrackPoint | null;
  };
  fireSeason: boolean;
  init(): Promise<void>;
  setRoute(routeId: string): void;
  startPatrol(): void;
  stopPatrol(): Promise<void>;
  addIssue(input: NewIssueInput): Promise<Issue>;
  manualSync(): Promise<void>;
  setOnline(v: boolean): void;
  refreshLogs(): Promise<void>;
  /** 当天规定线路未完成的提醒(防火期内) */
  patrolReminder(): { show: boolean; reason: string } | null;
}

let tracker: SimulatedLocationTracker | null = null;

export const useStore = create<PatrolState>((set, get) => ({
  ready: false,
  db: null,
  engine: null,
  issues: [],
  tracks: [],
  syncLogs: [],
  online: mockStation.isOnline(),
  syncing: false,
  selectedRouteId: routeOfDay().id,
  patrol: { active: false, routeId: null, trackId: null, points: [], startedAt: null, current: null },
  fireSeason: isFireSeason(),

  async init() {
    const db = await openLocalDatabase();
    const seeded = await db.getMeta<boolean>('seeded');
    if (!seeded) {
      const { issues, tracks } = buildSeedData();
      for (const i of issues) await db.putIssue(i);
      for (const tr of tracks) await db.putTrack(tr);
      // 站里预置已同步的数据(独立存储)
      if (mockStation.isOnline()) {
        for (const dto of seedStationIssues(issues)) {
          const local = issues.find((x) => x.id === dto.id)!;
          await mockStation.pushIssue(local).catch(() => undefined);
          if (dto.status !== 'pending') {
            await mockStation.adminSetStatus(dto.id, dto.status, '站里复核处置完成').catch(() => undefined);
          }
        }
      }
      await db.setMeta('seeded', true);
    }

    const engine = new SyncEngine(db, {
      onChanging: async () => {
        set({
          issues: await db.getAllIssues(),
          tracks: await db.getAllTracks(),
        });
      },
    });

    // 对账修复:异常退出、升级或种子写入后,可能出现"本地标记未同步但 outbox 丢条目"。
    // 启动时把这些孤儿记录重新入队,保证任何打点最终都能交到站里(不丢数据的最后一道防线)。
    const [allIssues, allTracks, outbox] = await Promise.all([
      db.getAllIssues(),
      db.getAllTracks(),
      db.getAllOutbox(),
    ]);
    const queuedIds = new Set(outbox.map((o) => o.entityId));
    for (const issue of allIssues) {
      if (issue.syncState !== 'synced' && !queuedIds.has(issue.id)) {
        await engine.enqueueIssue(issue);
      }
    }
    for (const track of allTracks) {
      if (track.syncState !== 'synced' && !queuedIds.has(track.id)) {
        await engine.enqueueTrack(track);
      }
    }

    const [issues, tracks, syncLogs] = await Promise.all([
      db.getAllIssues(),
      db.getAllTracks(),
      db.getSyncLogs(),
    ]);

    set({
      ready: true,
      db,
      engine,
      issues: issues.sort((a, b) => b.createdAt - a.createdAt),
      tracks: tracks.sort((a, b) => b.startedAt - a.startedAt),
      syncLogs: syncLogs.sort((a, b) => b.t - a.t),
    });

    // 联网状态变化 -> 自动补传
    mockStation.onChange(() => {
      set({ online: mockStation.isOnline() });
      if (mockStation.isOnline()) engine.requestSync();
    });

    // 周期性拉取站里状态(在线时 12s 一次)
    setInterval(() => {
      if (mockStation.isOnline()) engine.requestSync();
    }, 12000);
  },

  setRoute(routeId) {
    if (!get().patrol.active) set({ selectedRouteId: routeId });
  },

  startPatrol() {
    const { selectedRouteId, patrol } = get();
    if (patrol.active) return;
    const route = routeById(selectedRouteId);
    const startedAt = Date.now();
    const first = { ...route.waypoints[0], t: startedAt, speed: 0, accuracy: 8 };
    const trackId = uid('trk-live');
    tracker = new SimulatedLocationTracker(route);
    const points: TrackPoint[] = [first];
    tracker.subscribe((p) => {
      const st = get();
      if (!st.patrol.active) return;
      const next = [...st.patrol.points, p];
      set({ patrol: { ...st.patrol, points: next, current: p } });
    });
    tracker.start(startedAt);
    set({
      patrol: { active: true, routeId: selectedRouteId, trackId, points, startedAt, current: first },
    });
  },

  async stopPatrol() {
    const { patrol, db, engine, selectedRouteId } = get();
    if (!patrol.active || !patrol.trackId || !db || !engine) return;
    tracker?.stop();
    tracker = null;
    const route = routeById(patrol.routeId ?? selectedRouteId);
    const coverage = routeCoverage(patrol.points, route, MAP_CENTER);
    const completed = coverage >= COVERAGE_THRESHOLD;
    const track: Track = {
      id: patrol.trackId,
      routeId: route.id,
      name: `${route.name} · ${new Date().toLocaleDateString('zh-CN')}`,
      points: patrol.points,
      startedAt: patrol.startedAt ?? Date.now(),
      endedAt: Date.now(),
      status: 'finished',
      coverage: Math.round(coverage * 100) / 100,
      completed,
      dirty: true,
      syncState: 'local',
    };
    await db.putTrack(track);
    await engine.enqueueTrack(track);
    set({
      tracks: (await db.getAllTracks()).sort((a, b) => b.startedAt - a.startedAt),
      patrol: { active: false, routeId: null, trackId: null, points: [], startedAt: null, current: null },
    });
    if (!completed && get().fireSeason) {
      // 提醒由 patrolReminder() 派生渲染,这里保证状态已落库
    }
  },

  async addIssue(input) {
    const db = get().db;
    const engine = get().engine;
    if (!db || !engine) throw new Error('数据库未就绪');
    const now = Date.now();
    const issue: Issue = {
      id: uid('iss'),
      type: input.type,
      point: input.point,
      photos: input.photos,
      note: input.note,
      status: 'pending',
      fire: input.fire,
      logging: input.logging,
      pest: input.pest,
      createdAt: now,
      updatedAt: now,
      dirty: true,
      syncState: 'local',
    };
    await db.putIssue(issue);
    await engine.enqueueIssue(issue);
    set({ issues: (await db.getAllIssues()).sort((a, b) => b.createdAt - a.createdAt) });
    return issue;
  },

  async manualSync() {
    const engine = get().engine;
    const db = get().db;
    if (!engine || !db) return;
    set({ syncing: true });
    try {
      await engine.syncNow();
      set({
        issues: (await db.getAllIssues()).sort((a, b) => b.createdAt - a.createdAt),
        tracks: (await db.getAllTracks()).sort((a, b) => b.startedAt - a.startedAt),
        syncLogs: (await db.getSyncLogs()).sort((a, b) => b.t - a.t),
      });
    } finally {
      set({ syncing: false });
    }
  },

  setOnline(v) {
    mockStation.setOnline(v);
    set({ online: v });
  },

  async refreshLogs() {
    const db = get().db;
    if (db) set({ syncLogs: (await db.getSyncLogs()).sort((a, b) => b.t - a.t) });
  },

  patrolReminder() {
    const { fireSeason, tracks, patrol, selectedRouteId } = get();
    if (!fireSeason) return null;
    const routeId = patrol.active ? patrol.routeId ?? selectedRouteId : selectedRouteId;
    const todayTracks = tracks.filter(
      (t) => sameDay(t.startedAt, Date.now()) && t.routeId === routeId,
    );
    const done = todayTracks.some((t) => t.completed);
    if (done) return null;
    if (patrol.active) {
      return {
        show: true,
        reason: `巡护进行中:今日规定线路「${routeById(routeId).name}」尚未走完,请按线路继续巡护`,
      };
    }
    return {
      show: true,
      reason: `防火期提醒:今日规定线路「${routeById(routeId).name}」还未巡完(覆盖率需达到 ${Math.round(
        COVERAGE_THRESHOLD * 100,
      )}%),请尽快进山巡护`,
    };
  },
}));

function routeById(id: string): PatrolRoute {
  return PATROL_ROUTES.find((r) => r.id === id) ?? routeOfDay();
}

export { CURRENT_RANGER };
