import { SYNC_AUTO_DEBOUNCE_MS } from '../constants';
import type { LocalDatabase } from './database';
import type { Issue, OutboxEntry, SyncLogEntry, Track } from '../types';
import { mockStation } from '../lib/station';
import { uid } from '../lib/geo';

export interface SyncEngineEvents {
  onChanging?: () => void;
  onLog?: (entry: SyncLogEntry) => void;
}

/**
 * 同步引擎:
 * 1. 所有写入先进本地库 + outbox,写操作永不依赖网络(无网不闪退、不丢点)
 * 2. 在线时防抖自动同步;outbox 顺序重传,成功一条删一条
 * 3. pull 增量拉取站里的处理状态;冲突规则:现场字段归手机,处理状态归站里
 * 4. 离线/报错只记日志与 lastSyncError,数据原样保留等待下次
 */
export class SyncEngine {
  private db: LocalDatabase;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private running = false;
  private events: SyncEngineEvents;

  constructor(db: LocalDatabase, events: SyncEngineEvents = {}) {
    this.db = db;
    this.events = events;
  }

  requestSync() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      void this.syncNow();
    }, SYNC_AUTO_DEBOUNCE_MS);
  }

  async syncNow(): Promise<{ pushed: number; pulled: number; ok: boolean }> {
    if (this.running) return { pushed: 0, pulled: 0, ok: true };
    this.running = true;
    let pushed = 0;
    let pulled = 0;
    try {
      if (!mockStation.isOnline()) {
        await this.log('push', 'offline', '当前断网,数据已保存在本地,恢复网络后自动提交');
        return { pushed: 0, pulled: 0, ok: false };
      }

      // ---- push:outbox 顺序提交 ----
      const outbox = await this.db.getAllOutbox();
      for (const entry of outbox) {
        try {
          if (entry.kind === 'issue') {
            const issue = entry.payload as Issue;
            const res = await mockStation.pushIssue(issue);
            const fresh = await this.db.getIssue(issue.id);
            if (fresh) {
              fresh.syncState = 'synced';
              fresh.dirty = false;
              fresh.lastSyncError = undefined;
              fresh.updatedAt = res.serverUpdatedAt;
              await this.db.putIssue(fresh);
            }
          } else {
            const track = entry.payload as Track;
            await mockStation.pushTrack(track);
            const fresh = await this.db.getTrack(track.id);
            if (fresh) {
              fresh.syncState = 'synced';
              fresh.dirty = false;
              await this.db.putTrack(fresh);
            }
          }
          await this.db.removeOutbox(entry.id);
          pushed += 1;
        } catch (err) {
          const msg = err instanceof Error ? err.message : '提交失败';
          entry.attempts += 1;
          entry.lastError = msg;
          await this.db.updateOutbox(entry);
          if (entry.kind === 'issue') {
            const fresh = await this.db.getIssue(entry.entityId);
            if (fresh) {
              fresh.syncState = 'error';
              fresh.lastSyncError = msg;
              await this.db.putIssue(fresh);
            }
          }
          await this.log('push', 'failed', `提交失败已保留本地:${msg}`);
          break; // 网络类错误:停止本轮,等待下次自动同步
        }
      }
      if (pushed > 0) await this.log('push', 'ok', `成功提交 ${pushed} 条记录到站里`);

      // ---- pull:增量拉取处理状态 ----
      try {
        const since = (await this.db.getMeta<number>('lastPullAt')) ?? 0;
        const res = await mockStation.pullIssues(since);
        for (const remote of res.issues) {
          const local = await this.db.getIssue(remote.id);
          if (!local) continue; // 站里存在但本机没有(非本机数据),忽略
          const statusChanged =
            local.status !== remote.status || local.stationNote !== remote.stationNote;
          local.status = remote.status; // 处理状态永远以站里为准
          local.stationNote = remote.stationNote;
          local.updatedAt = Math.max(local.updatedAt, remote.updatedAt);
          await this.db.putIssue(local);
          if (statusChanged) pulled += 1;
        }
        await this.db.setMeta('lastPullAt', res.serverTime);
        if (pulled > 0)
          await this.log('pull', 'ok', `站里更新了 ${pulled} 个问题的处理状态,地图点位已变色`);
      } catch (err) {
        const msg = err instanceof Error ? err.message : '拉取失败';
        await this.log('pull', 'failed', `状态拉取失败:${msg}`);
      }

      this.events.onChanging?.();
      return { pushed, pulled, ok: true };
    } finally {
      this.running = false;
    }
  }

  async enqueueIssue(issue: Issue): Promise<void> {
    const entry: OutboxEntry = {
      id: uid('obx'),
      kind: 'issue',
      entityId: issue.id,
      payload: issue,
      attempts: 0,
      createdAt: Date.now(),
    };
    await this.db.enqueueOutbox(entry);
    this.requestSync();
  }

  async enqueueTrack(track: Track): Promise<void> {
    const entry: OutboxEntry = {
      id: uid('obx'),
      kind: 'track',
      entityId: track.id,
      payload: track,
      attempts: 0,
      createdAt: Date.now(),
    };
    await this.db.enqueueOutbox(entry);
    this.requestSync();
  }

  private async log(direction: SyncLogEntry['direction'], result: SyncLogEntry['result'], detail: string) {
    const entry: SyncLogEntry = { id: uid('log'), t: Date.now(), direction, result, detail };
    await this.db.addSyncLog(entry);
    this.events.onLog?.(entry);
  }

  dispose() {
    if (this.timer) clearTimeout(this.timer);
  }
}
