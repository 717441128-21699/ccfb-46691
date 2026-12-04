import React, { useMemo, useState } from 'react';
import {
  Dimensions,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { PATROL_ROUTES, STATUS_META, ISSUE_META, CURRENT_RANGER } from '../constants';
import { useStore } from '../db/store';
import { formatClock, formatDistance, formatDuration, polylineLength } from '../lib/geo';
import { PatrolMap } from './PatrolMap';
import { Badge, Card, GhostButton, PrimaryButton, SectionTitle } from './components';
import { theme } from './theme';
import type { Issue } from '../types';
import { issueSummary } from '../lib/validation';

export function MapScreen({ onRecord }: { onRecord: (point: Issue['point']) => void }) {
  const {
    issues,
    tracks,
    patrol,
    selectedRouteId,
    setRoute,
    startPatrol,
    stopPatrol,
    patrolReminder,
    fireSeason,
  } = useStore();
  const [selected, setSelected] = useState<string | null>(null);
  const screenW = Math.min(Dimensions.get('window').width - 24, 720);
  const mapH = 360;

  const reminder = patrolReminder();
  const selectedIssue = issues.find((i) => i.id === selected) ?? null;
  const liveLength = useMemo(
    () => (patrol.points.length > 1 ? polylineLength(patrol.points) : 0),
    [patrol.points],
  );

  return (
    <ScrollView style={styles.screen} contentContainerStyle={{ paddingBottom: 28 }}>
      {/* 防火期未巡完提醒 */}
      {reminder?.show && (
        <View style={styles.reminder}>
          <Text style={styles.reminderIcon}>{fireSeason ? '🔥' : '⚠️'}</Text>
          <Text style={styles.reminderText}>{reminder.reason}</Text>
        </View>
      )}

      <Card>
        <View style={styles.headerRow}>
          <View>
            <Text style={styles.title}>巡护地图</Text>
            <Text style={styles.sub}>
              {CURRENT_RANGER.station} · {CURRENT_RANGER.name} · {fireSeason ? '防火期' : '非防火期'}
            </Text>
          </View>
          <Badge text={patrol.active ? '巡护中' : '未开始'} color={patrol.active ? theme.blue : theme.fg3} />
        </View>

        <PatrolMap
          width={screenW - 32}
          height={mapH}
          issues={issues}
          tracks={tracks}
          livePoints={patrol.points}
          selectedIssueId={selected}
          onSelectIssue={setSelected}
        />

        {patrol.active && (
          <View style={styles.liveStats}>
            <Stat label="已巡时长" value={formatDuration(Date.now() - (patrol.startedAt ?? Date.now()))} />
            <Stat label="轨迹里程" value={formatDistance(liveLength)} />
            <Stat label="轨迹点" value={`${patrol.points.length}`} />
            <Stat label="当前时间" value={patrol.current ? formatClock(patrol.current.t) : '--:--:--'} />
          </View>
        )}
      </Card>

      <SectionTitle>规定线路</SectionTitle>
      <Card>
        <View style={styles.routeChips}>
          {PATROL_ROUTES.map((r) => (
            <GhostButton
              key={r.id}
              title={`${r.name} ${r.plannedLength}m`}
              selected={selectedRouteId === r.id}
              onPress={() => setRoute(r.id)}
              style={styles.chip}
            />
          ))}
        </View>
        <View style={styles.actionRow}>
          {!patrol.active ? (
            <PrimaryButton title="▶ 开始巡护(模拟定位)" onPress={startPatrol} style={{ flex: 1 }} />
          ) : (
            <PrimaryButton title="■ 结束巡护并保存轨迹" danger onPress={() => void stopPatrol()} style={{ flex: 1 }} />
          )}
        </View>
        <Text style={styles.hint}>
          巡护中按模拟轨迹每秒记录定位点,全程离线写入本地数据库;打点请点下方"打点记录"。
        </Text>
      </Card>

      {/* 点位详情 */}
      <Modal visible={!!selectedIssue} transparent animationType="fade" onRequestClose={() => setSelected(null)}>
        <Pressable style={styles.modalMask} onPress={() => setSelected(null)}>
          <Pressable style={styles.modalCard} onPress={(e) => e.stopPropagation()}>
            {selectedIssue && <IssueDetail issue={selectedIssue} onClose={() => setSelected(null)} />}
          </Pressable>
        </Pressable>
      </Modal>

      {patrol.active && (
        <PrimaryButton
          title="📍 在当前位置打点记录"
          onPress={() =>
            patrol.current &&
            onRecord({
              lat: patrol.current.lat,
              lng: patrol.current.lng,
              alt: patrol.current.alt,
              accuracy: patrol.current.accuracy,
            })
          }
          style={{ marginTop: 14 }}
        />
      )}
    </ScrollView>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

function IssueDetail({ issue, onClose }: { issue: Issue; onClose: () => void }) {
  const meta = ISSUE_META[issue.type];
  return (
    <ScrollView style={{ maxHeight: 460 }}>
      <View style={styles.detailHead}>
        <Text style={styles.detailTitle}>
          {meta.icon} {meta.label}
        </Text>
        <Badge text={STATUS_META[issue.status].label} color={STATUS_META[issue.status].color} />
      </View>
      <Text style={styles.detailSummary}>{issueSummary(issue)}</Text>
      <Text style={styles.detailNote}>{issue.note}</Text>
      {issue.stationNote && (
        <View style={styles.stationNote}>
          <Text style={styles.stationNoteLabel}>站里反馈</Text>
          <Text style={styles.stationNoteText}>{issue.stationNote}</Text>
        </View>
      )}
      <View style={styles.photoRow}>
        {issue.photos.map((p) => (
          <View key={p.id} style={styles.photoBox}>
            <img src={p.uri} alt={p.label} style={styles.photoImg} />
            <Text style={styles.photoLabel}>{p.label}</Text>
          </View>
        ))}
      </View>
      <View style={styles.metaGrid}>
        <Text style={styles.metaText}>坐标 {issue.point.lat.toFixed(5)}, {issue.point.lng.toFixed(5)}</Text>
        <Text style={styles.metaText}>
          同步:{issue.syncState === 'synced' ? '已交站里' : issue.syncState === 'local' ? '仅存本机' : '同步异常'}
        </Text>
      </View>
      <PrimaryButton title="关闭" onPress={onClose} style={{ marginTop: 12 }} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: 12 },
  title: { fontSize: 20, fontWeight: '800', color: theme.fg },
  sub: { fontSize: 12, color: theme.fg3, marginTop: 2 },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 10 },
  reminder: {
    flexDirection: 'row',
    gap: 8,
    backgroundColor: theme.warnSoft,
    borderColor: theme.warn,
    borderWidth: 1,
    borderRadius: theme.radius,
    padding: 12,
    marginBottom: 10,
    alignItems: 'center',
  },
  reminderIcon: { fontSize: 20 },
  reminderText: { flex: 1, color: '#8a5a10', fontSize: 13, fontWeight: '600', lineHeight: 19 },
  liveStats: { flexDirection: 'row', marginTop: 10, gap: 8 },
  stat: { flex: 1, backgroundColor: '#f6f8f5', borderRadius: 10, paddingVertical: 10, alignItems: 'center' },
  statValue: { fontSize: 15, fontWeight: '800', color: theme.primaryDark },
  statLabel: { fontSize: 11, color: theme.fg3, marginTop: 2 },
  routeChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { marginBottom: 2 },
  actionRow: { flexDirection: 'row', marginTop: 12 },
  hint: { fontSize: 12, color: theme.fg3, marginTop: 10, lineHeight: 18 },
  modalMask: { flex: 1, backgroundColor: '#00000088', justifyContent: 'center', padding: 18 },
  modalCard: { backgroundColor: '#fff', borderRadius: 16, padding: 16 },
  detailHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  detailTitle: { fontSize: 18, fontWeight: '800', color: theme.fg },
  detailSummary: { fontSize: 14, color: theme.primaryDark, fontWeight: '700', marginTop: 8 },
  detailNote: { fontSize: 14, color: theme.fg2, lineHeight: 21, marginTop: 6 },
  stationNote: { backgroundColor: theme.primarySoft, borderRadius: 10, padding: 10, marginTop: 10 },
  stationNoteLabel: { fontSize: 12, fontWeight: '800', color: theme.primaryDark },
  stationNoteText: { fontSize: 13, color: theme.fg, marginTop: 3, lineHeight: 19 },
  photoRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 12 },
  photoBox: { width: 150, borderRadius: 10, overflow: 'hidden', borderWidth: 1, borderColor: theme.line },
  photoImg: { width: '100%', height: 112, objectFit: 'cover' },
  photoLabel: { fontSize: 11, color: theme.fg2, padding: 5, backgroundColor: '#f6f8f5' },
  metaGrid: { marginTop: 10, gap: 4 },
  metaText: { fontSize: 12, color: theme.fg3 },
});
