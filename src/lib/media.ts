import { FIRE_SEASON } from '../constants';

/** 防火期:9/15 - 次年 4/30 */
export function isFireSeason(date = new Date()): boolean {
  const m = date.getMonth() + 1;
  const d = date.getDate();
  const { startMonth, startDay, endMonth, endDay } = FIRE_SEASON;
  if (m >= startMonth || m <= endMonth) {
    if (m === startMonth) return d >= startDay;
    if (m === endMonth) return d <= endDay;
    return true;
  }
  return false;
}

type PhotoScene = 'flame' | 'smoke' | 'stump' | 'forest' | 'tree' | 'bark';

interface SvgPhotoOptions {
  bg: string;
  title: string;
  subtitle: string;
  accent: string;
  scene: PhotoScene;
  stamp: string;
}

/** 模拟照片:SVG 现场示意图 -> data URI,完全离线、无外部资源 */
function svgPhoto(opts: SvgPhotoOptions): string {
  const sceneShapes: Record<PhotoScene, string> = {
    flame: `
      <path d="M200 210 C170 180 185 150 200 130 C215 155 245 165 230 200 C225 215 210 220 200 210Z" fill="#ff7a18"/>
      <path d="M200 205 C188 188 196 170 203 158 C214 176 224 184 216 202 C212 210 205 212 200 205Z" fill="#ffd23f"/>`,
    smoke: `
      <circle cx="185" cy="150" r="26" fill="#cfd3d8" opacity=".9"/>
      <circle cx="215" cy="128" r="32" fill="#dde1e6" opacity=".9"/>
      <circle cx="205" cy="98" r="38" fill="#e8ebef" opacity=".95"/>
      <circle cx="235" cy="72" r="30" fill="#f1f3f6"/>
      <rect x="190" y="190" width="22" height="26" fill="#7a5a3a"/>`,
    stump: `
      <ellipse cx="200" cy="205" rx="62" ry="20" fill="#6e4a2b"/>
      <rect x="138" y="140" width="124" height="66" rx="8" fill="#8a5e36"/>
      <ellipse cx="200" cy="140" rx="62" ry="18" fill="#c89b6a"/>
      <ellipse cx="200" cy="140" rx="40" ry="11" fill="none" stroke="#8a5e36" stroke-width="3"/>
      <ellipse cx="200" cy="140" rx="22" ry="6" fill="none" stroke="#8a5e36" stroke-width="3"/>
      <path d="M120 215 L96 246 M280 215 L304 244" stroke="#5a7a3a" stroke-width="7" stroke-linecap="round"/>`,
    forest: `
      <path d="M110 220 L140 150 L170 220 Z" fill="#3f7a45"/><rect x="136" y="218" width="8" height="26" fill="#6e4a2b"/>
      <path d="M170 215 L205 128 L240 215 Z" fill="#356b3c"/><rect x="200" y="212" width="10" height="34" fill="#6e4a2b"/>
      <path d="M235 222 L262 162 L290 222 Z" fill="#3f7a45"/><rect x="258" y="220" width="8" height="24" fill="#6e4a2b"/>`,
    tree: `
      <rect x="192" y="150" width="16" height="90" fill="#7a5230"/>
      <path d="M200 70 C160 100 150 130 168 158 L232 158 C250 130 240 100 200 70Z" fill="#4a7a3f"/>
      <path d="M178 118 L196 108 M224 132 L206 122 M184 142 L200 134" stroke="#b5482f" stroke-width="4" stroke-linecap="round"/>
      <circle cx="186" cy="106" r="6" fill="#c96a3a"/><circle cx="216" cy="124" r="5" fill="#b5482f"/>`,
    bark: `
      <rect x="150" y="80" width="100" height="160" rx="14" fill="#8a6a45"/>
      <path d="M170 90 C160 130 178 160 168 200 C164 218 172 230 170 236" stroke="#5e4426" stroke-width="5" fill="none"/>
      <path d="M215 86 C226 120 208 150 220 190 C224 208 216 226 220 236" stroke="#5e4426" stroke-width="5" fill="none"/>
      <circle cx="195" cy="140" r="7" fill="#3a2a18"/><circle cx="205" cy="180" r="5" fill="#3a2a18"/>`,
  };

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300" viewBox="0 0 400 300">
  <rect width="400" height="300" fill="${opts.bg}"/>
  <rect x="0" y="0" width="400" height="46" fill="#00000055"/>
  <text x="14" y="30" font-family="sans-serif" font-size="20" fill="#fff" font-weight="bold">${opts.title}</text>
  <g>${sceneShapes[opts.scene]}</g>
  <rect x="0" y="252" width="400" height="48" fill="#00000066"/>
  <text x="14" y="272" font-family="sans-serif" font-size="15" fill="#fff">${opts.subtitle}</text>
  <text x="14" y="292" font-family="sans-serif" font-size="12" fill="#d8dde3">${opts.stamp}</text>
  <circle cx="368" cy="30" r="11" fill="${opts.accent}"/>
</svg>`;
  return `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(svg)))}`;
}

let seq = 0;
export function makeMockPhoto(kind: string, label: string, t = Date.now()): { id: string; uri: string; label: string; createdAt: number } {
  seq += 1;
  const stamp = `青山护林站 · ${new Date(t).toLocaleString('zh-CN', { hour12: false })} · NO.${String(seq).padStart(3, '0')}`;
  const presets: Record<string, Parameters<typeof svgPhoto>[0]> = {
    fireFlame: { bg: '#3a2e26', title: '明火现场', subtitle: label, accent: '#ff5a3c', scene: 'flame', stamp },
    fireSmoke: { bg: '#4a4f55', title: '烟点方向', subtitle: label, accent: '#cfd3d8', scene: 'smoke', stamp },
    stump: { bg: '#33402a', title: '被盗伐树桩', subtitle: label, accent: '#8a5e36', scene: 'stump', stamp },
    stumpWide: { bg: '#2e3a28', title: '伐桩周边环境', subtitle: label, accent: '#5a7a3a', scene: 'forest', stamp },
    pestTree: { bg: '#2f3d2a', title: '受害松树', subtitle: label, accent: '#b5482f', scene: 'tree', stamp },
    pestBark: { bg: '#3a3128', title: '树皮虫道特写', subtitle: label, accent: '#7a5230', scene: 'bark', stamp },
    forest: { bg: '#2e3d2b', title: '现场周边林相', subtitle: label, accent: '#4a7a3f', scene: 'forest', stamp },
  };
  const p = presets[kind] ?? presets.forest;
  return {
    id: `ph-${t.toString(36)}-${seq}`,
    uri: svgPhoto(p),
    label,
    createdAt: t,
  };
}
