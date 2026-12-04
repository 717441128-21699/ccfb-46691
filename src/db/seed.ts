import {
  COVERAGE_THRESHOLD,
  CURRENT_RANGER,
  DEFAULT_WATCH_RADIUS,
  MAP_CENTER,
  PATROL_ROUTES,
  routeOfDay,
} from '../constants';
import type { Issue, IssueStatus, SyncState, Track, TrackPoint } from '../types';
import { polylineLength, routeCoverage, uid } from '../lib/geo';
import { buildFullTrack } from '../lib/locationSim';
import { makeMockPhoto } from '../lib/media';

function atTime(daysAgo: number, hour: number, minute = 0): number {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  d.setHours(hour, minute, 0, 0);
  return d.getTime();
}

function pointAlong(routeId: string, fraction: number, jitter = 0.0004) {
  const route = PATROL_ROUTES.find((r) => r.id === routeId)!;
  const total = polylineLength(route.waypoints);
  let acc = 0;
  const target = total * Math.min(0.98, Math.max(0.02, fraction));
  for (let i = 1; i < route.waypoints.length; i++) {
    const a = route.waypoints[i - 1];
    const b = route.waypoints[i];
    const seg = polylineLength([a, b]);
    if (acc + seg >= target) {
      const t = (target - acc) / seg;
      return {
        lat: a.lat + (b.lat - a.lat) * t + (Math.random() - 0.5) * jitter,
        lng: a.lng + (b.lng - a.lng) * t + (Math.random() - 0.5) * jitter,
        alt: a.alt,
      };
    }
    acc += seg;
  }
  return route.waypoints[route.waypoints.length - 1];
}

function makeTrack(
  routeId: string,
  daysAgo: number,
  hour: number,
  opts: { gapSegment?: number; status?: Track['status']; syncState?: SyncState } = {},
): Track {
  const route = PATROL_ROUTES.find((r) => r.id === routeId)!;
  const startedAt = atTime(daysAgo, hour, 12);
  const points: TrackPoint[] = buildFullTrack(route, startedAt, opts.gapSegment ?? -1);
  const coverage = routeCoverage(points, route, MAP_CENTER);
  const completed = coverage >= COVERAGE_THRESHOLD && opts.status !== 'abandoned';
  const endedAt = points.length ? points[points.length - 1].t : startedAt;
  return {
    id: uid('trk'),
    routeId,
    name: `${route.name} · ${new Date(startedAt).toLocaleDateString('zh-CN')}`,
    points,
    startedAt,
    endedAt,
    status: opts.status ?? (completed ? 'finished' : 'finished'),
    coverage: Math.round(coverage * 100) / 100,
    completed,
    dirty: opts.syncState === 'local',
    syncState: opts.syncState ?? 'synced',
  };
}

interface IssueSeed {
  type: Issue['type'];
  routeId: string;
  fraction: number;
  daysAgo: number;
  hour: number;
  note: string;
  status: IssueStatus;
  syncState: SyncState;
  build: (p: Issue['point'], t: number) => Partial<Issue>;
}

const seeds: IssueSeed[] = [
  // ---- 火情隐患(6)----
  {
    type: 'fire', routeId: 'route-1', fraction: 0.28, daysAgo: 6, hour: 10,
    note: '沟口发现村民烧荒白烟,已劝阻并盯守熄灭', status: 'resolved', syncState: 'synced',
    build: (p, t) => ({
      fire: { direction: 135, distance: 220, sign: 'smoke' },
      photos: [makeMockPhoto('fireSmoke', '烟点方向(东南 220m)', t)],
    }),
  },
  {
    type: 'fire', routeId: 'route-4', fraction: 0.55, daysAgo: 5, hour: 15,
    note: '瞭望线下方林缘有明显明火,疑似电线打火', status: 'resolved', syncState: 'synced',
    build: (p, t) => ({
      fire: { direction: 210, distance: 90, sign: 'flame' },
      photos: [
        makeMockPhoto('fireFlame', '明火方向(西南 90m)', t),
        makeMockPhoto('fireSmoke', '伴生烟点', t + 2000),
      ],
    }),
  },
  {
    type: 'fire', routeId: 'route-2', fraction: 0.4, daysAgo: 3, hour: 11,
    note: '路边有未熄烟头,周围枯草连片,已就地掩埋', status: 'processing', syncState: 'synced',
    build: (p, t) => ({
      fire: { direction: 45, distance: 15, sign: 'flame' },
      photos: [makeMockPhoto('fireFlame', '明火点(东北 15m)', t)],
    }),
  },
  {
    type: 'fire', routeId: 'route-3', fraction: 0.68, daysAgo: 2, hour: 14,
    note: '山脊看到可疑烟柱,方向偏北,距离待核实', status: 'pending', syncState: 'synced',
    build: (p, t) => ({
      fire: { direction: 12, distance: 650, sign: 'smoke' },
      photos: [makeMockPhoto('fireSmoke', '远处烟柱(北偏东 650m)', t)],
    }),
  },
  {
    type: 'fire', routeId: 'route-1', fraction: 0.8, daysAgo: 1, hour: 9,
    note: '祭祀用火痕迹,纸灰尚温,未见明火', status: 'pending', syncState: 'synced',
    build: (p, t) => ({
      fire: { direction: 280, distance: 40, sign: 'smoke' },
      photos: [makeMockPhoto('fireSmoke', '余烟方向(西 40m)', t)],
    }),
  },
  {
    type: 'fire', routeId: 'route-4', fraction: 0.2, daysAgo: 0, hour: 8,
    note: '今早巡护发现高压线下灌木有焦黑痕迹,疑似昨夜打火', status: 'pending', syncState: 'local',
    build: (p, t) => ({
      fire: { direction: 160, distance: 55, sign: 'flame' },
      photos: [makeMockPhoto('fireFlame', '灼烧痕迹(南偏东 55m)', t)],
    }),
  },

  // ---- 盗伐痕迹(7)----
  {
    type: 'logging', routeId: 'route-2', fraction: 0.3, daysAgo: 6, hour: 10,
    note: '杉木幼林边发现新鲜树桩 3 个,截面树脂未干', status: 'resolved', syncState: 'synced',
    build: (p, t) => ({
      logging: { stumpCount: 3, treeSpecies: '杉木' },
      photos: [makeMockPhoto('stump', '树桩特写 1', t), makeMockPhoto('stumpWide', '周边环境', t + 3000)],
    }),
  },
  {
    type: 'logging', routeId: 'route-1', fraction: 0.5, daysAgo: 5, hour: 13,
    note: '沟内马尾松被盗伐 2 株,发现油锯痕迹与轮胎印', status: 'resolved', syncState: 'synced',
    build: (p, t) => ({
      logging: { stumpCount: 2, treeSpecies: '马尾松' },
      photos: [
        makeMockPhoto('stump', '树桩特写', t),
        makeMockPhoto('stumpWide', '周边轮胎印', t + 4000),
        makeMockPhoto('forest', '周边林相', t + 8000),
      ],
    }),
  },
  {
    type: 'logging', routeId: 'route-2', fraction: 0.72, daysAgo: 4, hour: 16,
    note: '毛竹林内多处竹蔸,疑似盗伐毛竹', status: 'processing', syncState: 'synced',
    build: (p, t) => ({
      logging: { stumpCount: 8, treeSpecies: '毛竹' },
      photos: [makeMockPhoto('stump', '竹蔸特写', t), makeMockPhoto('stumpWide', '周边竹林', t + 2500)],
    }),
  },
  {
    type: 'logging', routeId: 'route-3', fraction: 0.35, daysAgo: 3, hour: 10,
    note: '监测线附近发现阔叶树桩 1 个,时间较久', status: 'processing', syncState: 'synced',
    build: (p, t) => ({
      logging: { stumpCount: 1, treeSpecies: '阔叶混交' },
      photos: [makeMockPhoto('stump', '老树桩', t), makeMockPhoto('stumpWide', '周边环境', t + 3000)],
    }),
  },
  {
    type: 'logging', routeId: 'route-1', fraction: 0.15, daysAgo: 2, hour: 9,
    note: '入山口新设路障被破坏,旁边有拖拽痕迹', status: 'pending', syncState: 'synced',
    build: (p, t) => ({
      logging: { stumpCount: 1 },
      photos: [makeMockPhoto('stump', '现场树桩', t), makeMockPhoto('stumpWide', '拖拽痕迹周边', t + 2000)],
    }),
  },
  {
    type: 'logging', routeId: 'route-2', fraction: 0.55, daysAgo: 1, hour: 14,
    note: '又发现两处新鲜杉木桩,盗伐分子可能夜间作案', status: 'pending', syncState: 'synced',
    build: (p, t) => ({
      logging: { stumpCount: 2, treeSpecies: '杉木' },
      photos: [makeMockPhoto('stump', '新鲜树桩', t), makeMockPhoto('stumpWide', '夜间作案现场周边', t + 3500)],
    }),
  },
  {
    type: 'logging', routeId: 'route-3', fraction: 0.85, daysAgo: 0, hour: 10,
    note: '今晨发现监测线末端松木桩,先本地存着回站再传', status: 'pending', syncState: 'local',
    build: (p, t) => ({
      logging: { stumpCount: 1, treeSpecies: '马尾松' },
      photos: [makeMockPhoto('stump', '今晨树桩', t), makeMockPhoto('stumpWide', '周边环境', t + 2000)],
    }),
  },

  // ---- 病虫害(9,含 4 个松材线虫疑似)----
  {
    type: 'pest', routeId: 'route-3', fraction: 0.22, daysAgo: 7, hour: 10,
    note: '马尾松针叶发黄,少量松褐天牛蛀孔', status: 'resolved', syncState: 'synced',
    build: (p, t) => ({
      pest: { treeSpecies: '马尾松', damageLevel: 'light', pineNematodeSuspected: false },
      photos: [makeMockPhoto('pestTree', '受害松树', t)],
    }),
  },
  {
    type: 'pest', routeId: 'route-3', fraction: 0.45, daysAgo: 6, hour: 11,
    note: '疑似松材线虫病树,整株针叶失绿下垂,已挂警示带', status: 'resolved', syncState: 'synced',
    build: (p, t) => ({
      pest: {
        treeSpecies: '马尾松', damageLevel: 'severe', pineNematodeSuspected: true,
        treeNumber: 'MS-0217', watchRadius: DEFAULT_WATCH_RADIUS,
      },
      photos: [makeMockPhoto('pestTree', '病树 MS-0217', t), makeMockPhoto('pestBark', '树皮虫道', t + 3000)],
    }),
  },
  {
    type: 'pest', routeId: 'route-3', fraction: 0.58, daysAgo: 5, hour: 11,
    note: '疑似松材线虫,周边 50m 内另有 2 株发黄,观察圈已划', status: 'processing', syncState: 'synced',
    build: (p, t) => ({
      pest: {
        treeSpecies: '马尾松', damageLevel: 'medium', pineNematodeSuspected: true,
        treeNumber: 'MS-0231', watchRadius: 50,
      },
      photos: [makeMockPhoto('pestTree', '病树 MS-0231', t)],
    }),
  },
  {
    type: 'pest', routeId: 'route-1', fraction: 0.62, daysAgo: 4, hour: 15,
    note: '杉木局部叶枯,通风不良沟谷处偏重', status: 'processing', syncState: 'synced',
    build: (p, t) => ({
      pest: { treeSpecies: '杉木', damageLevel: 'medium', pineNematodeSuspected: false },
      photos: [makeMockPhoto('pestTree', '受害杉木', t), makeMockPhoto('forest', '沟谷林相', t + 2000)],
    }),
  },
  {
    type: 'pest', routeId: 'route-3', fraction: 0.75, daysAgo: 3, hour: 12,
    note: '新发现疑似病树,树号已喷涂登记,待取样送检', status: 'pending', syncState: 'synced',
    build: (p, t) => ({
      pest: {
        treeSpecies: '马尾松', damageLevel: 'severe', pineNematodeSuspected: true,
        treeNumber: 'MS-0244', watchRadius: 80,
      },
      photos: [makeMockPhoto('pestTree', '病树 MS-0244', t), makeMockPhoto('pestBark', '蛀孔特写', t + 2500)],
    }),
  },
  {
    type: 'pest', routeId: 'route-2', fraction: 0.48, daysAgo: 2, hour: 13,
    note: '油茶少量卷叶虫危害,发生面积不大', status: 'pending', syncState: 'synced',
    build: (p, t) => ({
      pest: { treeSpecies: '油茶', damageLevel: 'light', pineNematodeSuspected: false },
      photos: [makeMockPhoto('pestTree', '受害油茶叶', t)],
    }),
  },
  {
    type: 'pest', routeId: 'route-3', fraction: 0.12, daysAgo: 2, hour: 9,
    note: '巡查发现第四株疑似松材线虫病树,观察圈 60m', status: 'pending', syncState: 'synced',
    build: (p, t) => ({
      pest: {
        treeSpecies: '马尾松', damageLevel: 'medium', pineNematodeSuspected: true,
        treeNumber: 'MS-0252', watchRadius: 60,
      },
      photos: [makeMockPhoto('pestTree', '病树 MS-0252', t)],
    }),
  },
  {
    type: 'pest', routeId: 'route-1', fraction: 0.42, daysAgo: 1, hour: 11,
    note: '毛竹竹丛出现黄叶,少量蚧壳虫', status: 'pending', syncState: 'synced',
    build: (p, t) => ({
      pest: { treeSpecies: '毛竹', damageLevel: 'light', pineNematodeSuspected: false },
      photos: [makeMockPhoto('pestTree', '受害毛竹', t)],
    }),
  },
  {
    type: 'pest', routeId: 'route-3', fraction: 0.9, daysAgo: 0, hour: 9,
    note: '今晨发现疑似病树,山中断网先存本地', status: 'pending', syncState: 'local',
    build: (p, t) => ({
      pest: {
        treeSpecies: '马尾松', damageLevel: 'severe', pineNematodeSuspected: true,
        treeNumber: 'MS-0258', watchRadius: DEFAULT_WATCH_RADIUS,
      },
      photos: [makeMockPhoto('pestTree', '病树 MS-0258', t), makeMockPhoto('pestBark', '虫道特写', t + 2000)],
    }),
  },
];

export interface SeedData {
  issues: Issue[];
  tracks: Track[];
}

export function buildSeedData(): SeedData {
  const issues: Issue[] = seeds.map((s, idx) => {
    const t = atTime(s.daysAgo, s.hour, 5 + (idx % 50));
    const point = pointAlong(s.routeId, s.fraction);
    const partial = s.build(point, t);
    return {
      id: uid('iss'),
      type: s.type,
      point,
      photos: partial.photos ?? [],
      note: s.note,
      status: s.status,
      fire: partial.fire,
      logging: partial.logging,
      pest: partial.pest,
      createdAt: t,
      updatedAt: t,
      dirty: s.syncState === 'local',
      syncState: s.syncState,
    } as Issue;
  });

  const tracks: Track[] = [
    makeTrack('route-1', 6, 8),
    makeTrack('route-4', 5, 14),
    makeTrack('route-2', 4, 8, { gapSegment: 4 }), // 没走完:只巡了前 3 段
    makeTrack('route-3', 3, 8),
    makeTrack('route-1', 2, 8),
    makeTrack('route-2', 1, 8),
    makeTrack('route-3', 0, 7, { syncState: 'local' }), // 今天的轨迹还没同步
  ];

  return { issues, tracks };
}

/** 站里初始数据:把"已同步"的问题预置到站里,部分已是处理中/已处理 */
export function seedStationIssues(issues: Issue[]) {
  return issues
    .filter((i) => i.syncState === 'synced')
    .map((i) => ({
      id: i.id,
      type: i.type,
      status: i.status,
      note: i.note,
      point: i.point,
      createdAt: i.createdAt,
      updatedAt: i.status === 'pending' ? i.updatedAt : i.updatedAt + 1000,
      reporter: CURRENT_RANGER.name,
    }));
}

export function todayRouteId(): string {
  return routeOfDay().id;
}
