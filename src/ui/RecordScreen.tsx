import React, { useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  DAMAGE_LEVEL_META,
  DEFAULT_WATCH_RADIUS,
  ISSUE_META,
  TREE_SPECIES,
} from '../constants';
import { useStore } from '../db/store';
import { makeMockPhoto } from '../lib/media';
import { directionToText, formatDistance } from '../lib/geo';
import { validateDraft, type IssueDraft } from '../lib/validation';
import { Badge, Card, Field, GhostButton, Input, PrimaryButton, SectionTitle } from './components';
import { theme } from './theme';
import type { GeoPoint, IssueType, Photo } from '../types';

const TYPES: IssueType[] = ['fire', 'logging', 'pest'];

export function RecordScreen({ initialPoint, onDone }: { initialPoint: GeoPoint | null; onDone: () => void }) {
  const { addIssue, patrol } = useStore();
  const [type, setType] = useState<IssueType>('fire');
  const [note, setNote] = useState('');
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const [fire, setFire] = useState({ direction: '', distance: '', sign: 'flame' as 'flame' | 'smoke' });
  const [logging, setLogging] = useState({ stumpCount: '', treeSpecies: undefined as string | undefined });
  const [pest, setPest] = useState({
    treeSpecies: undefined as string | undefined,
    damageLevel: undefined as 'light' | 'medium' | 'severe' | undefined,
    pineNematodeSuspected: false,
    treeNumber: '',
    watchRadius: String(DEFAULT_WATCH_RADIUS),
  });

  const point: GeoPoint | null = initialPoint ?? patrol.current ?? null;

  const draft: IssueDraft = useMemo(
    () => ({
      type,
      note,
      photoLabels: photos.map((p) => p.label ?? ''),
      fire: type === 'fire' ? fire : undefined,
      logging: type === 'logging' ? logging : undefined,
      pest:
        type === 'pest'
          ? { ...pest, watchRadius: pest.pineNematodeSuspected ? pest.watchRadius : '' }
          : undefined,
    }),
    [type, note, photos, fire, logging, pest],
  );

  const takePhoto = (kind: string, label: string) => {
    const ph = makeMockPhoto(kind, label);
    setPhotos((prev) => [...prev, ph]);
  };

  const reset = () => {
    setType('fire');
    setNote('');
    setPhotos([]);
    setErrors([]);
    setFire({ direction: '', distance: '', sign: 'flame' });
    setLogging({ stumpCount: '', treeSpecies: undefined });
    setPest({
      treeSpecies: undefined,
      damageLevel: undefined,
      pineNematodeSuspected: false,
      treeNumber: '',
      watchRadius: String(DEFAULT_WATCH_RADIUS),
    });
  };

  const switchType = (next: IssueType) => {
    setType(next);
    setErrors([]);
  };

  const save = async () => {
    const errs = validateDraft(draft);
    if (!point) errs.push('没有定位点,请先在地图页开始巡护');
    setErrors(errs);
    if (errs.length > 0) return;
    setSaving(true);
    try {
      await addIssue({
        type,
        point: point!,
        photos,
        note: note.trim(),
        fire: type === 'fire' ? { direction: Number(fire.direction), distance: Number(fire.distance), sign: fire.sign } : undefined,
        logging:
          type === 'logging'
            ? { stumpCount: Number(logging.stumpCount), treeSpecies: logging.treeSpecies }
            : undefined,
        pest:
          type === 'pest'
            ? {
                treeSpecies: pest.treeSpecies!,
                damageLevel: pest.damageLevel!,
                pineNematodeSuspected: pest.pineNematodeSuspected,
                treeNumber: pest.pineNematodeSuspected ? pest.treeNumber.trim() : undefined,
                watchRadius: pest.pineNematodeSuspected ? Number(pest.watchRadius) : undefined,
              }
            : undefined,
      });
      reset();
      onDone();
    } finally {
      setSaving(false);
    }
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
      <ScrollView style={styles.screen} contentContainerStyle={{ paddingBottom: 36 }}>
        <Card>
          <SectionTitle>打点记录</SectionTitle>
          {point ? (
            <Text style={styles.pointText}>
              📍 {point.lat.toFixed(5)}, {point.lng.toFixed(5)}
              {point.alt ? ` · 海拔 ${point.alt}m` : ''}
              {point.accuracy ? ` · 精度 ±${Math.round(point.accuracy)}m` : ''}
            </Text>
          ) : (
            <Text style={[styles.pointText, { color: theme.danger }]}>
              ⚠ 暂无定位:请先到地图页开始巡护,或在地图页选择"在当前位置打点"
            </Text>
          )}

          <View style={styles.typeRow}>
            {TYPES.map((t) => (
              <Pressable
                key={t}
                accessibilityRole="button"
                onPress={() => switchType(t)}
                style={[styles.typeCard, type === t && { borderColor: ISSUE_META[t].color, backgroundColor: `${ISSUE_META[t].color}14` }]}
              >
                <Text style={styles.typeIcon}>{ISSUE_META[t].icon}</Text>
                <Text style={[styles.typeLabel, type === t && { color: ISSUE_META[t].color }]}>
                  {ISSUE_META[t].label}
                </Text>
              </Pressable>
            ))}
          </View>
        </Card>

        {/* 火情隐患 */}
        {type === 'fire' && (
          <Card style={{ marginTop: 12 }}>
            <SectionTitle>火情专项信息</SectionTitle>
            <Field label="现场征兆" required>
              <View style={styles.chipRow}>
                <GhostButton title="🔥 明火" selected={fire.sign === 'flame'} onPress={() => setFire({ ...fire, sign: 'flame' })} />
                <GhostButton title="💨 烟点" selected={fire.sign === 'smoke'} onPress={() => setFire({ ...fire, sign: 'smoke' })} />
              </View>
            </Field>
            <Field label={`方向(罗盘度数,当前:${fire.direction ? directionToText(Number(fire.direction)) : '未填'})`} required>
              <Input
                keyboardType="numeric"
                placeholder="0-360,如 135 表示东南方向"
                value={fire.direction}
                onChangeText={(v) => setFire({ ...fire, direction: v.replace(/[^0-9.]/g, '') })}
              />
            </Field>
            <Field label="大致距离(米)" required>
              <Input
                keyboardType="numeric"
                placeholder="如 220"
                value={fire.distance}
                onChangeText={(v) => setFire({ ...fire, distance: v.replace(/[^0-9.]/g, '') })}
              />
              {fire.distance ? <Text style={styles.inlineHint}>约 {formatDistance(Number(fire.distance) || 0)}</Text> : null}
            </Field>
            <Field label="现场照片">
              <View style={styles.chipRow}>
                <GhostButton title="📷 拍明火/烟点" onPress={() => takePhoto(fire.sign === 'flame' ? 'fireFlame' : 'fireSmoke', `${fire.sign === 'flame' ? '明火' : '烟点'}方向照`)} />
                <GhostButton title="📷 拍周边环境" onPress={() => takePhoto('forest', '火情周边林相')} />
              </View>
            </Field>
          </Card>
        )}

        {/* 盗伐痕迹 */}
        {type === 'logging' && (
          <Card style={{ marginTop: 12 }}>
            <SectionTitle right={<PhotoRuleBadge count={photos.length} />}>盗伐专项信息</SectionTitle>
            <Field label="树桩数量(个)" required>
              <Input
                keyboardType="numeric"
                placeholder="如 3"
                value={logging.stumpCount}
                onChangeText={(v) => setLogging({ ...logging, stumpCount: v.replace(/[^0-9]/g, '') })}
              />
            </Field>
            <Field label="疑似树种">
              <View style={styles.chipRow}>
                {TREE_SPECIES.map((s) => (
                  <GhostButton key={s} title={s} selected={logging.treeSpecies === s} onPress={() => setLogging({ ...logging, treeSpecies: s })} />
                ))}
              </View>
            </Field>
            <Field label="现场照片(硬性要求:树桩 + 周边至少 2 张)" required>
              <View style={styles.chipRow}>
                <GhostButton title="📷 拍树桩(必拍)" onPress={() => takePhoto('stump', '树桩特写')} />
                <GhostButton title="📷 拍周边环境(必拍)" onPress={() => takePhoto('stumpWide', '盗伐现场周边')} />
                <GhostButton title="📷 补充林相" onPress={() => takePhoto('forest', '周边林相')} />
              </View>
            </Field>
          </Card>
        )}

        {/* 病虫害 */}
        {type === 'pest' && (
          <Card style={{ marginTop: 12 }}>
            <SectionTitle>病虫害专项信息</SectionTitle>
            <Field label="树种" required>
              <View style={styles.chipRow}>
                {TREE_SPECIES.map((s) => (
                  <GhostButton key={s} title={s} selected={pest.treeSpecies === s} onPress={() => setPest({ ...pest, treeSpecies: s })} />
                ))}
              </View>
            </Field>
            <Field label="受害程度" required>
              <View style={styles.chipRow}>
                {(Object.keys(DAMAGE_LEVEL_META) as Array<keyof typeof DAMAGE_LEVEL_META>).map((lv) => (
                  <GhostButton
                    key={lv}
                    title={DAMAGE_LEVEL_META[lv].label.split('(')[0]}
                    selected={pest.damageLevel === lv}
                    onPress={() => setPest({ ...pest, damageLevel: lv })}
                  />
                ))}
              </View>
            </Field>
            <Field label="是否疑似松材线虫病">
              <View style={styles.chipRow}>
                <GhostButton title="是,登记树号并划观察圈" selected={pest.pineNematodeSuspected} onPress={() => setPest({ ...pest, pineNematodeSuspected: true })} />
                <GhostButton title="否" selected={!pest.pineNematodeSuspected} onPress={() => setPest({ ...pest, pineNematodeSuspected: false })} />
              </View>
            </Field>
            {pest.pineNematodeSuspected && (
              <View style={styles.nematodeBox}>
                <Field label="树号(喷涂标牌编号)" required>
                  <Input placeholder="如 MS-0260" value={pest.treeNumber} onChangeText={(v) => setPest({ ...pest, treeNumber: v })} />
                </Field>
                <Field label={`观察圈半径(米,默认 ${DEFAULT_WATCH_RADIUS}m)`} required>
                  <Input
                    keyboardType="numeric"
                    value={pest.watchRadius}
                    onChangeText={(v) => setPest({ ...pest, watchRadius: v.replace(/[^0-9.]/g, '') })}
                  />
                  <Text style={styles.inlineHint}>保存后地图上以该树为中心画出观察圈,圈内林木重点复查</Text>
                </Field>
              </View>
            )}
            <Field label="现场照片">
              <View style={styles.chipRow}>
                <GhostButton title="📷 拍受害树" onPress={() => takePhoto('pestTree', '受害松树全景')} />
                <GhostButton title="📷 拍树皮虫道" onPress={() => takePhoto('pestBark', '树皮虫道特写')} />
              </View>
            </Field>
          </Card>
        )}

        <Card style={{ marginTop: 12 }}>
          <Field label="问题说明" required>
            <Input multiline placeholder="现场情况、判断依据、已采取措施……" value={note} onChangeText={setNote} />
          </Field>

          {photos.length > 0 && (
            <>
              <Text style={styles.photoHead}>已拍照片({photos.length})</Text>
              <View style={styles.photoGrid}>
                {photos.map((p) => (
                  <View key={p.id} style={styles.photoItem}>
                    <img src={p.uri} alt={p.label} style={styles.img} />
                    <Text style={styles.photoCap} numberOfLines={1}>{p.label}</Text>
                    <Pressable accessibilityRole="button" style={styles.delBtn} onPress={() => setPhotos((prev) => prev.filter((x) => x.id !== p.id))}>
                      <Text style={styles.delText}>删除</Text>
                    </Pressable>
                  </View>
                ))}
              </View>
            </>
          )}

          {errors.length > 0 && (
            <View style={styles.errorBox}>
              {errors.map((e) => (
                <Text key={e} style={styles.errorText}>• {e}</Text>
              ))}
            </View>
          )}

          <PrimaryButton title={useStore.getState().online ? '保存到本地并自动提交站里' : '保存到本地(断网,恢复后自动提交)'} loading={saving} onPress={() => void save()} style={{ marginTop: 12 }} />
        </Card>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function PhotoRuleBadge({ count }: { count: number }) {
  const ok = count >= 2;
  return <Badge text={ok ? `照片 ${count} 张 ✓` : `照片 ${count}/2`} color={ok ? theme.primary : theme.danger} />;
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: 12 },
  pointText: { fontSize: 12, color: theme.fg2, marginBottom: 10, lineHeight: 18 },
  inlineHint: { fontSize: 11, color: theme.fg3, marginTop: 4 },
  typeRow: { flexDirection: 'row', gap: 10 },
  typeCard: {
    flex: 1,
    borderWidth: 1.5,
    borderColor: theme.line,
    borderRadius: theme.radius,
    paddingVertical: 16,
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#fbfcfb',
  },
  typeIcon: { fontSize: 26 },
  typeLabel: { fontSize: 13, fontWeight: '700', color: theme.fg2 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  nematodeBox: {
    backgroundColor: '#faf6e8',
    borderRadius: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: '#e6d9a8',
  },
  photoHead: { fontSize: 13, fontWeight: '800', color: theme.fg, marginVertical: 8 },
  photoGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  photoItem: { width: 140, borderWidth: 1, borderColor: theme.line, borderRadius: 10, overflow: 'hidden', backgroundColor: '#fbfcfb' },
  img: { width: '100%', height: 104, objectFit: 'cover' },
  photoCap: { fontSize: 11, color: theme.fg2, paddingHorizontal: 6, paddingTop: 4 },
  delBtn: { alignSelf: 'flex-end', padding: 6 },
  delText: { fontSize: 12, color: theme.danger, fontWeight: '700' },
  errorBox: { backgroundColor: theme.dangerSoft, borderRadius: 10, padding: 12, marginTop: 12, gap: 4 },
  errorText: { color: theme.danger, fontSize: 13, fontWeight: '600', lineHeight: 19 },
});
