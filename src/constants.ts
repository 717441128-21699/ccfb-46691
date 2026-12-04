import type { GeoPoint, IssueType, PatrolRoute } from './types';

/** 模拟林场:福建南平一带(虚构坐标) */
export const MAP_CENTER: GeoPoint = { lat: 26.65, lng: 118.18 };

export const STATION: GeoPoint = { lat: 26.652, lng: 118.178 };

/** 米/度,等距圆柱投影在本纬度的换算常量 */
export const METERS_PER_DEG_LAT = 111320;
export const METERS_PER_DEG_LNG = 111320 * Math.cos((MAP_CENTER.lat * Math.PI) / 180);

/** 防火期:每年 9 月 15 日至次年 4 月 30 日 */
export const FIRE_SEASON = { startMonth: 9, startDay: 15, endMonth: 4, endDay: 30 };

/** 线路覆盖率达标线 */
export const COVERAGE_THRESHOLD = 0.85;
/** 轨迹点算作"经过"线路的距离(米) */
export const COVERAGE_BUFFER_M = 25;

/** 松材线虫观察圈默认半径(米) */
export const DEFAULT_WATCH_RADIUS = 50;
export const MIN_WATCH_RADIUS = 10;
export const MAX_WATCH_RADIUS = 200;

/** 模拟巡山:每个 tick 间隔与步速 */
export const PATROL_TICK_MS = 1000;
export const PATROL_SPEED_MPS = 1.6; // 约 5.8 km/h 步行巡山
export const SIM_JITTER_M = 6; // 模拟 GPS 抖动

/** 同步配置 */
export const SYNC_AUTO_DEBOUNCE_MS = 4000;
export const STATION_LATENCY_MS = 700;

export const ISSUE_META: Record<
  IssueType,
  { label: string; short: string; color: string; icon: string }
> = {
  fire: { label: '火情隐患', short: '火', color: '#d43d2a', icon: '🔥' },
  logging: { label: '盗伐痕迹', short: '伐', color: '#8a5a2b', icon: '🪵' },
  pest: { label: '病虫害', short: '虫', color: '#7a6a1e', icon: '🐛' },
};

export const STATUS_META = {
  pending: { label: '待处理', color: '#d43d2a' },
  processing: { label: '处理中', color: '#e08a1e' },
  resolved: { label: '已处理', color: '#2e7d4f' },
} as const;

export const DAMAGE_LEVEL_META = {
  light: { label: '轻度(少量枝叶受害)' },
  medium: { label: '中度(半株以上受害)' },
  severe: { label: '重度(整株枯死/连片)' },
} as const;

export const TREE_SPECIES = ['马尾松', '杉木', '毛竹', '阔叶混交', '油茶', '其他'];

/** 当前登录护林员(演示用) */
export const CURRENT_RANGER = { id: 'r001', name: '周林海', station: '青山护林站' };

/** 米制偏移点 -> 经纬坐标(相对 MAP_CENTER) */
export function offsetPoint(eastM: number, northM: number): GeoPoint {
  return {
    lat: MAP_CENTER.lat + northM / METERS_PER_DEG_LAT,
    lng: MAP_CENTER.lng + eastM / METERS_PER_DEG_LNG,
    alt: Math.round(180 + northM * 0.12 + Math.abs(eastM) * 0.03),
  };
}

/** 规定巡护线路(米制偏移折点,offsetPoint 转经纬度) */
export const PATROL_ROUTES: PatrolRoute[] = [
  {
    id: 'route-1',
    name: '一号沟巡线',
    color: '#2f6f9f',
    plannedLength: 2350,
    waypoints: [
      offsetPoint(0, 0),
      offsetPoint(120, 180),
      offsetPoint(260, 320),
      offsetPoint(200, 520),
      offsetPoint(340, 720),
      offsetPoint(520, 860),
      offsetPoint(640, 1080),
    ],
  },
  {
    id: 'route-2',
    name: '二道坡巡线',
    color: '#6a5acd',
    plannedLength: 1900,
    waypoints: [
      offsetPoint(0, 0),
      offsetPoint(-180, 160),
      offsetPoint(-320, 360),
      offsetPoint(-260, 580),
      offsetPoint(-440, 760),
      offsetPoint(-520, 980),
    ],
  },
  {
    id: 'route-3',
    name: '松材线虫监测线',
    color: '#2e7d4f',
    plannedLength: 2600,
    waypoints: [
      offsetPoint(0, 0),
      offsetPoint(200, -120),
      offsetPoint(460, -60),
      offsetPoint(620, 140),
      offsetPoint(820, 300),
      offsetPoint(760, 540),
      offsetPoint(940, 720),
    ],
  },
  {
    id: 'route-4',
    name: '防火瞭望线',
    color: '#c2691c',
    plannedLength: 1500,
    waypoints: [
      offsetPoint(0, 0),
      offsetPoint(-140, -160),
      offsetPoint(-60, -380),
      offsetPoint(120, -520),
      offsetPoint(80, -720),
    ],
  },
];

/** 当天规定线路:按星期轮换,保证任何一天都有明确任务 */
export function routeOfDay(date = new Date()): PatrolRoute {
  const idx = (date.getDay() + 6) % 7; // 周一=0
  return PATROL_ROUTES[idx % PATROL_ROUTES.length];
}
