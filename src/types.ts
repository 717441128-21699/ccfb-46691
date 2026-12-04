// 领域模型:全部以本地数据库为准(离线优先),服务端只做同步交换

export type IssueType = 'fire' | 'logging' | 'pest';

export type IssueStatus = 'pending' | 'processing' | 'resolved';

export type SyncState = 'local' | 'syncing' | 'synced' | 'error';

export interface GeoPoint {
  lat: number;
  lng: number;
  /** 海拔(米),模拟数据 */
  alt?: number;
  /** 定位精度(米) */
  accuracy?: number;
}

/** 带时间戳的轨迹点 */
export interface TrackPoint extends GeoPoint {
  t: number; // epoch ms
  speed?: number; // m/s
}

export interface Photo {
  id: string;
  /** data:image/...;base64,.... 离线演示直接内联,真实项目改为本地文件 uri */
  uri: string;
  label?: string;
  createdAt: number;
}

/** 火情隐患:明火/烟点方向与大致距离 */
export interface FireDetail {
  /** 罗盘方向(度,0=正北,顺时针) */
  direction: number;
  /** 大致距离(米) */
  distance: number;
  /** 明火还是烟点 */
  sign: 'flame' | 'smoke';
}

/** 盗伐:树桩与周边照片(至少两张)的约束在表单校验里处理 */
export interface LoggingDetail {
  /** 估算被盗伐株数 */
  stumpCount: number;
  /** 疑似树种 */
  treeSpecies?: string;
}

/** 病虫害:树种 + 受害程度;松材线虫疑似需树号与观察圈 */
export interface PestDetail {
  treeSpecies: string;
  damageLevel: 'light' | 'medium' | 'severe';
  /** 疑似松材线虫病 */
  pineNematodeSuspected: boolean;
  /** 树号(松材线虫疑似时必填) */
  treeNumber?: string;
  /** 观察圈半径(米),松材线虫疑似时必填 */
  watchRadius?: number;
}

export interface Issue {
  id: string;
  type: IssueType;
  point: GeoPoint;
  photos: Photo[];
  note: string;
  status: IssueStatus;
  fire?: FireDetail;
  logging?: LoggingDetail;
  pest?: PestDetail;
  /** 护林员录入时间 */
  createdAt: number;
  updatedAt: number;
  /** 本地创建、尚未成功提交给站里 */
  dirty: boolean;
  syncState: SyncState;
  /** 站里处理备注,随状态一起回传 */
  stationNote?: string;
  /** 最近一次同步错误信息 */
  lastSyncError?: string;
}

export type TrackStatus = 'recording' | 'finished' | 'abandoned';

export interface Track {
  id: string;
  /** 对应的规定线路 id */
  routeId: string;
  name: string;
  points: TrackPoint[];
  startedAt: number;
  endedAt?: number;
  status: TrackStatus;
  /** 线路覆盖率 0~1,结束时计算 */
  coverage?: number;
  /** 是否完成规定线路(覆盖率达标) */
  completed?: boolean;
  dirty: boolean;
  syncState: SyncState;
}

/** 规定巡护线路 */
export interface PatrolRoute {
  id: string;
  name: string;
  color: string;
  /** 折线路线点 */
  waypoints: GeoPoint[];
  /** 计划长度(米),种子数据里给出 */
  plannedLength: number;
}

export type OutboxKind = 'issue' | 'track';

export interface OutboxEntry {
  id: string;
  kind: OutboxKind;
  entityId: string;
  payload: unknown;
  attempts: number;
  lastError?: string;
  createdAt: number;
}

export type SyncDirection = 'push' | 'pull';
export type SyncResult = 'ok' | 'failed' | 'offline';

export interface SyncLogEntry {
  id: string;
  t: number;
  direction: SyncDirection;
  result: SyncResult;
  detail: string;
}

/** 站里(模拟服务端)保存的问题副本 */
export interface StationIssue {
  id: string;
  type: IssueType;
  status: IssueStatus;
  note: string;
  stationNote?: string;
  point: GeoPoint;
  createdAt: number;
  updatedAt: number;
  reporter: string;
}
