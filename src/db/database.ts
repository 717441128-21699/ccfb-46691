import { openDB, type IDBPDatabase } from 'idb';
import type {
  Issue,
  OutboxEntry,
  SyncLogEntry,
  Track,
} from '../types';

/**
 * 本地数据库抽象。
 * Web 端实现:IndexedDB(主)+ localStorage(降级,隐私模式等场景)。
 * 原生端:新增一个实现同样接口的 SqliteDatabase(expo-sqlite)即可,
 * 上层 store / 同步引擎不感知存储细节 —— 这也是"无网不闪退、数据不丢"的落点。
 */
export interface LocalDatabase {
  init(): Promise<void>;
  // 问题
  getAllIssues(): Promise<Issue[]>;
  getIssue(id: string): Promise<Issue | undefined>;
  putIssue(issue: Issue): Promise<void>;
  // 轨迹
  getAllTracks(): Promise<Track[]>;
  getTrack(id: string): Promise<Track | undefined>;
  putTrack(track: Track): Promise<void>;
  // 发件箱
  enqueueOutbox(entry: OutboxEntry): Promise<void>;
  getAllOutbox(): Promise<OutboxEntry[]>;
  updateOutbox(entry: OutboxEntry): Promise<void>;
  removeOutbox(id: string): Promise<void>;
  // 同步日志
  addSyncLog(entry: SyncLogEntry): Promise<void>;
  getSyncLogs(): Promise<SyncLogEntry[]>;
  // 元信息(lastPullAt 等)
  getMeta<T>(key: string): Promise<T | undefined>;
  setMeta(key: string, value: unknown): Promise<void>;
}

const DB_NAME = 'forest-patrol-db';
const DB_VERSION = 1;
const STORES = ['issues', 'tracks', 'outbox', 'synclog', 'meta'] as const;

class IdbDatabase implements LocalDatabase {
  private db!: IDBPDatabase;

  async init(): Promise<void> {
    this.db = await openDB(DB_NAME, DB_VERSION, {
      upgrade(d) {
        for (const name of STORES) {
          if (!d.objectStoreNames.contains(name)) d.createObjectStore(name);
        }
      },
    });
  }

  private async all<T>(store: string): Promise<T[]> {
    return (await this.db.getAll(store)) as T[];
  }

  getAllIssues() {
    return this.all<Issue>('issues');
  }
  getIssue(id: string) {
    return this.db.get('issues', id) as Promise<Issue | undefined>;
  }
  async putIssue(issue: Issue): Promise<void> {
    await this.db.put('issues', issue, issue.id);
  }

  getAllTracks() {
    return this.all<Track>('tracks');
  }
  getTrack(id: string) {
    return this.db.get('tracks', id) as Promise<Track | undefined>;
  }
  async putTrack(track: Track): Promise<void> {
    await this.db.put('tracks', track, track.id);
  }

  async enqueueOutbox(entry: OutboxEntry) {
    await this.db.put('outbox', entry, entry.id);
  }
  getAllOutbox() {
    return this.all<OutboxEntry>('outbox');
  }
  async updateOutbox(entry: OutboxEntry): Promise<void> {
    await this.db.put('outbox', entry, entry.id);
  }
  removeOutbox(id: string) {
    return this.db.delete('outbox', id);
  }

  async addSyncLog(entry: SyncLogEntry) {
    await this.db.put('synclog', entry, entry.id);
    const keys = await this.db.getAllKeys('synclog');
    if (keys.length > 100) {
      for (const k of keys.slice(0, keys.length - 100)) await this.db.delete('synclog', k);
    }
  }
  getSyncLogs() {
    return this.all<SyncLogEntry>('synclog');
  }

  async getMeta<T>(key: string): Promise<T | undefined> {
    return (await this.db.get('meta', key)) as T | undefined;
  }
  async setMeta(key: string, value: unknown): Promise<void> {
    await this.db.put('meta', value, key);
  }
}

const LS_PREFIX = 'fp:';

class LsDatabase implements LocalDatabase {
  async init(): Promise<void> {
    if (!localStorage.getItem(`${LS_PREFIX}ready`)) localStorage.setItem(`${LS_PREFIX}ready`, '1');
  }

  private readArray<T>(name: string): T[] {
    try {
      return JSON.parse(localStorage.getItem(`${LS_PREFIX}${name}`) ?? '[]') as T[];
    } catch {
      return [];
    }
  }
  private writeArray<T>(name: string, rows: T[]) {
    localStorage.setItem(`${LS_PREFIX}${name}`, JSON.stringify(rows));
  }

  async getAllIssues(): Promise<Issue[]> {
    return this.readArray<Issue>('issues');
  }
  async getIssue(id: string) {
    return this.readArray<Issue>('issues').find((i) => i.id === id);
  }
  async putIssue(issue: Issue) {
    const rows = this.readArray<Issue>('issues').filter((i) => i.id !== issue.id);
    rows.push(issue);
    this.writeArray('issues', rows);
  }

  async getAllTracks(): Promise<Track[]> {
    return this.readArray<Track>('tracks');
  }
  async getTrack(id: string) {
    return this.readArray<Track>('tracks').find((t) => t.id === id);
  }
  async putTrack(track: Track) {
    const rows = this.readArray<Track>('tracks').filter((t) => t.id !== track.id);
    rows.push(track);
    this.writeArray('tracks', rows);
  }

  async enqueueOutbox(entry: OutboxEntry) {
    const rows = this.readArray<OutboxEntry>('outbox').filter((e) => e.id !== entry.id);
    rows.push(entry);
    this.writeArray('outbox', rows);
  }
  async getAllOutbox() {
    return this.readArray<OutboxEntry>('outbox');
  }
  async updateOutbox(entry: OutboxEntry) {
    return this.putOutboxRow(entry);
  }
  private putOutboxRow(entry: OutboxEntry) {
    const rows = this.readArray<OutboxEntry>('outbox').filter((e) => e.id !== entry.id);
    rows.push(entry);
    this.writeArray('outbox', rows);
  }
  async removeOutbox(id: string) {
    this.writeArray(
      'outbox',
      this.readArray<OutboxEntry>('outbox').filter((e) => e.id !== id),
    );
  }

  async addSyncLog(entry: SyncLogEntry) {
    const rows = this.readArray<SyncLogEntry>('synclog');
    rows.push(entry);
    this.writeArray('synclog', rows.slice(-100));
  }
  async getSyncLogs() {
    return this.readArray<SyncLogEntry>('synclog');
  }

  async getMeta<T>(key: string): Promise<T | undefined> {
    const raw = localStorage.getItem(`${LS_PREFIX}meta:${key}`);
    return raw ? (JSON.parse(raw) as T) : undefined;
  }
  async setMeta(key: string, value: unknown) {
    localStorage.setItem(`${LS_PREFIX}meta:${key}`, JSON.stringify(value));
  }
}

let instance: LocalDatabase | null = null;

export async function openLocalDatabase(): Promise<LocalDatabase> {
  if (instance) return instance;
  try {
    const db = new IdbDatabase();
    await db.init();
    instance = db;
  } catch {
    const db = new LsDatabase();
    await db.init();
    instance = db;
  }
  return instance;
}
