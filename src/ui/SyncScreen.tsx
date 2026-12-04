import React, { useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { mockStation } from '../lib/station';
import { formatClock, formatDuration, formatTime } from '../lib/geo';
import { useStore } from '../db/store';
import { Badge, Card, EmptyState, GhostButton, PrimaryButton, SectionTitle } from './components';
import { theme } from './theme';
import type { IssueStatus, StationIssue } from '../types';
import { ISSUE_META, STATUS_META } from '../constants';

export function SyncScreen() {
  const {
    online,
    setOnline,
    syncing,
    manualSync,
    issues,
    tracks,
    syncLogs,
    db,
    patrol,
  } = useStore();
  const [outboxCount, setOutboxCount] = useState(0);
  const [snapshot, setSnapshot] = useState<{ issues: StationIssue[]; trackCount: number } | null>(null);
  const [snapErr, setSnapErr] = useState('');

  const refreshOutbox = async () => {
    if (db) setOutboxCount((await db.getAllOutbox()).length);
  };

  const refreshSnapshot = async () => {
    try {
      setSnapshot(await mockStation.adminSnapshot());
      setSnapErr('');
    } catch (e) {
      setSnapErr(e instanceof Error ? e.message : '站里不可达');
    }
  };

  useEffect(() => {
    void refreshOutbox();
    void refreshSnapshot();
    const t = setInterval(() => {
      void refreshOutbox();
      if (mockStation.isOnline()) void refreshSnapshot();
    }, 6000);
    return () => clearInterval(t);
  }, [db, issues, tracks]);

  const localIssues = issues.filter((i) => i.syncState !== 'synced').length;
  const localTracks = tracks.filter((t) => t.syncState !== 'synced').length;

  const stationStatus = useMemo(() => {
    const map = new Map(snapshot?.issues.map((i) => [i.id, i.status]));
    return map;
  }, [snapshot]);

  const changeStatus = async (id: string, status: IssueStatus) => {
    const note =
      status === 'resolved'
        ? '站里控制台:已现场处置并复核闭环'
        : status === 'processing'
          ? '站里控制台:已派单,处置中'
          : '站里控制台:重新打开待处理';
    await mockStation.adminSetStatus(id, status, note);
    await manualSync();
    await refreshSnapshot();
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={{ paddingBottom: 36 }}>
      {/* 网络与同步总览 */}
      <Card>
        <View style={styles.headRow}>
          <View>
            <Text style={styles.title}>同步状态</Text>
            <Text style={styles.subtitle}>
              {online ? '📶 有信号:自动同步已开启' : '📵 当前断网:全部数据仅存本机本地库'}
            </Text>
          </View>
          <View style={[styles.dot, { backgroundColor: online ? theme.primary : theme.danger }]} />
        </View>

        <View style={styles.netRow}>
          <GhostButton title={online ? '切换为:断网模式' : '切换为:恢复网络'} selected={!online} onPress={() => setOnline(!online)} />
          <PrimaryButton title={syncing ? '同步中…' : '立即同步'} loading={syncing} onPress={() => void manualSync()} />
        </View>
        {!online && (
          <Text style={styles.offlineHint}>
            断网模式下打点、拍照、轨迹记录全部正常并写入 IndexedDB;恢复网络后 outbox 自动按序提交,站里状态自动回传。
          </Text>
        )}

        <View style={styles.metricRow}>
          <Metric label="待提交问题" value={localIssues} danger={localIssues > 0} />
          <Metric label="待提交轨迹" value={localTracks} danger={localTracks > 0} />
          <Metric label="发件箱队列" value={outboxCount} danger={outboxCount > 0} />
          <Metric label="站里收到轨迹" value={snapshot?.trackCount ?? '—'} />
        </View>
      </Card>

      {/* 巡护任务核实 */}
      <SectionTitle right={<Text style={styles.sectionHint}>站里核实依据</Text>}>巡护轨迹</SectionTitle>
      <Card>
        {tracks.length === 0 ? (
          <EmptyState icon="🥾" text="还没有巡护轨迹" />
        ) : (
          <View style={{ gap: 10 }}>
            {tracks.map((t) => (
              <View key={t.id} style={styles.trackRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.trackName}>{t.name}</Text>
                  <Text style={styles.trackMeta}>
                    {formatTime(t.startedAt)} 出发 · {t.points.length} 个定位点 · 覆盖率{' '}
                    <Text style={{ fontWeight: '800', color: t.completed ? theme.primary : theme.warn }}>
                      {Math.round((t.coverage ?? 0) * 100)}%
                    </Text>
                  </Text>
                  {t.endedAt && (
                    <Text style={styles.trackMeta}>
                      时长 {formatDuration(t.endedAt - t.startedAt)}
                    </Text>
                  )}
                </View>
                <View style={{ alignItems: 'flex-end', gap: 6 }}>
                  <Badge text={t.completed ? '已巡完 ✓' : '未巡完 ✕'} color={t.completed ? theme.primary : theme.warn} />
                  <Badge text={t.syncState === 'synced' ? '站里已收' : '仅本机'} color={t.syncState === 'synced' ? theme.blue : theme.fg3} />
                </View>
              </View>
            ))}
          </View>
        )}
        {patrol.active && (
          <Text style={styles.liveNote}>巡护进行中,结束并保存后才会进入上面的核实列表</Text>
        )}
      </Card>

      {/* 站里控制台 */}
      <SectionTitle right={<Text style={styles.sectionHint}>模拟站里工作人员</Text>}>站里处理台</SectionTitle>
      <Card>
        {!online ? (
          <EmptyState icon="📵" text="断网中,无法连接站里;恢复网络后可操作" />
        ) : snapErr ? (
          <EmptyState icon="❌" text={snapErr} />
        ) : !snapshot || snapshot.issues.length === 0 ? (
          <EmptyState icon="🏕️" text="站里暂未收到问题" />
        ) : (
          <View style={{ gap: 10 }}>
            {snapshot.issues.slice(0, 12).map((s) => (
              <View key={s.id} style={styles.stationRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.stationTitle}>
                    {ISSUE_META[s.type].icon} {ISSUE_META[s.type].label} · {formatTime(s.createdAt)}
                  </Text>
                  <Text style={styles.stationNote} numberOfLines={1}>{s.note}</Text>
                </View>
                <View style={styles.stationActions}>
                  <GhostButton
                    title="待处理"
                    selected={stationStatus.get(s.id) === 'pending'}
                    onPress={() => void changeStatus(s.id, 'pending')}
                  />
                  <GhostButton
                    title="处理中"
                    selected={stationStatus.get(s.id) === 'processing'}
                    onPress={() => void changeStatus(s.id, 'processing')}
                  />
                  <GhostButton
                    title="已处理"
                    selected={stationStatus.get(s.id) === 'resolved'}
                    onPress={() => void changeStatus(s.id, 'resolved')}
                  />
                </View>
              </View>
            ))}
            <Text style={styles.tip}>
              在上面改状态 → 手机端下一次自动/手动同步后,对应打点在地图上变为{STATUS_META.resolved.color === '#2e7d4f' ? '绿色' : '对应颜色'}(待处理红 / 处理中橙 / 已处理绿)。
            </Text>
          </View>
        )}
      </Card>

      {/* 同步日志 */}
      <SectionTitle>同步日志</SectionTitle>
      <Card>
        {syncLogs.length === 0 ? (
          <EmptyState icon="📋" text="暂无同步记录" />
        ) : (
          <View style={{ gap: 8 }}>
            {syncLogs.slice(0, 30).map((l) => (
              <View key={l.id} style={styles.logRow}>
                <View style={[styles.logIcon, {
                  backgroundColor:
                    l.result === 'ok' ? theme.primarySoft : l.result === 'offline' ? theme.warnSoft : theme.dangerSoft,
                }]}>
                  <Text style={{ fontSize: 12 }}>
                    {l.direction === 'push' ? '↑' : '↓'}
                  </Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.logText}>{l.detail}</Text>
                  <Text style={styles.logTime}>{formatClock(l.t)}</Text>
                </View>
                <Badge
                  text={l.result === 'ok' ? '成功' : l.result === 'offline' ? '离线' : '失败'}
                  color={l.result === 'ok' ? theme.primary : l.result === 'offline' ? theme.warn : theme.danger}
                />
              </View>
            ))}
          </View>
        )}
      </Card>
    </ScrollView>
  );
}

function Metric({ label, value, danger }: { label: string; value: number | string; danger?: boolean }) {
  return (
    <View style={styles.metric}>
      <Text style={[styles.metricValue, danger && { color: theme.danger }]}>{value}</Text>
      <Text style={styles.metricLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: 12 },
  headRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { fontSize: 18, fontWeight: '800', color: theme.fg },
  subtitle: { fontSize: 12, color: theme.fg3, marginTop: 4 },
  dot: { width: 14, height: 14, borderRadius: 7 },
  netRow: { flexDirection: 'row', gap: 10, marginTop: 14, alignItems: 'center' },
  offlineHint: { fontSize: 12, color: '#8a5a10', backgroundColor: theme.warnSoft, borderRadius: 10, padding: 10, marginTop: 10, lineHeight: 18 },
  metricRow: { flexDirection: 'row', gap: 8, marginTop: 14 },
  metric: { flex: 1, backgroundColor: '#f6f8f5', borderRadius: 10, paddingVertical: 12, alignItems: 'center' },
  metricValue: { fontSize: 20, fontWeight: '800', color: theme.fg },
  metricLabel: { fontSize: 10, color: theme.fg3, marginTop: 2, textAlign: 'center' },
  sectionHint: { fontSize: 12, color: theme.fg3, fontWeight: '500' },
  trackRow: { flexDirection: 'row', alignItems: 'center', gap: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.line, paddingBottom: 10 },
  trackName: { fontSize: 14, fontWeight: '700', color: theme.fg },
  trackMeta: { fontSize: 12, color: theme.fg3, marginTop: 2 },
  liveNote: { fontSize: 12, color: theme.blue, marginTop: 10 },
  stationRow: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.line, paddingBottom: 10, gap: 8 },
  stationTitle: { fontSize: 13, fontWeight: '700', color: theme.fg },
  stationNote: { fontSize: 12, color: theme.fg3, marginTop: 2 },
  stationActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tip: { fontSize: 12, color: theme.fg3, lineHeight: 18, marginTop: 4 },
  logRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  logIcon: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  logText: { fontSize: 13, color: theme.fg2, lineHeight: 18 },
  logTime: { fontSize: 11, color: theme.fg3, marginTop: 1 },
});
