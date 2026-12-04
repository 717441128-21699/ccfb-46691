import { MAX_WATCH_RADIUS, MIN_WATCH_RADIUS } from '../constants';
import type { Issue, IssueType } from '../types';

export interface IssueDraft {
  type: IssueType;
  note: string;
  photoLabels: string[]; // 已拍照片的用途标签
  fire?: { direction: string; distance: string; sign: 'flame' | 'smoke' };
  logging?: { stumpCount: string; treeSpecies?: string };
  pest?: {
    treeSpecies?: string;
    damageLevel?: 'light' | 'medium' | 'severe';
    pineNematodeSuspected: boolean;
    treeNumber: string;
    watchRadius: string;
  };
}

/** 业务校验:不通关不能保存,从源头杜绝"记录残缺" */
export function validateDraft(draft: IssueDraft): string[] {
  const errors: string[] = [];
  if (draft.note.trim().length < 2) errors.push('请填写问题说明(至少 2 个字)');

  if (draft.type === 'fire') {
    const f = draft.fire;
    if (!f) {
      errors.push('请补全火情信息');
    } else {
      const dir = Number(f.direction);
      if (!f.direction || Number.isNaN(dir) || dir < 0 || dir > 360)
        errors.push('请记录明火/烟点的方向(0-360 度)');
      const dist = Number(f.distance);
      if (!f.distance || Number.isNaN(dist) || dist <= 0)
        errors.push('请记录到明火/烟点的大致距离(米)');
    }
  }

  if (draft.type === 'logging') {
    // 硬性要求:树桩 + 周边,至少两张照片
    const hasStump = draft.photoLabels.some((l) => l.includes('树桩'));
    const hasWide = draft.photoLabels.some((l) => l.includes('周边'));
    if (!hasStump) errors.push('盗伐必须拍摄树桩照片');
    if (!hasWide) errors.push('盗伐必须拍摄周边环境照片');
    if (draft.photoLabels.length < 2) errors.push('盗伐现场至少保存两张照片');
    const n = Number(draft.logging?.stumpCount);
    if (!draft.logging?.stumpCount || Number.isNaN(n) || n <= 0)
      errors.push('请填写被盗伐树桩数量');
  }

  if (draft.type === 'pest') {
    const p = draft.pest;
    if (!p?.treeSpecies) errors.push('请选择受害树种');
    if (!p?.damageLevel) errors.push('请选择受害程度');
    if (p?.pineNematodeSuspected) {
      if (!p.treeNumber.trim()) errors.push('疑似松材线虫病必须登记树号');
      const r = Number(p.watchRadius);
      if (!p.watchRadius || Number.isNaN(r) || r < MIN_WATCH_RADIUS || r > MAX_WATCH_RADIUS)
        errors.push(`观察圈半径需在 ${MIN_WATCH_RADIUS}-${MAX_WATCH_RADIUS} 米之间`);
    }
  }

  return errors;
}

export function issueSummary(i: Issue): string {
  if (i.type === 'fire' && i.fire)
    return `${i.fire.sign === 'flame' ? '明火' : '烟点'} · ${i.fire.direction}°方向 · 约${i.fire.distance}m`;
  if (i.type === 'logging' && i.logging)
    return `树桩 ${i.logging.stumpCount} 个 · 照片 ${i.photos.length} 张`;
  if (i.type === 'pest' && i.pest) {
    const base = `${i.pest.treeSpecies} · ${i.pest.damageLevel === 'light' ? '轻度' : i.pest.damageLevel === 'medium' ? '中度' : '重度'}`;
    return i.pest.pineNematodeSuspected ? `${base} · 树号 ${i.pest.treeNumber}` : base;
  }
  return i.note;
}
