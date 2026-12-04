import React, { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ISSUE_META, STATUS_META } from '../constants';
import { useStore } from '../db/store';
import { formatTime } from '../lib/geo';
import { issueSummary } from '../lib/validation';
import { Badge, Card, EmptyState, GhostButton, PrimaryButton } from './components';
import { theme } from './theme';
import type { Issue, IssueStatus, IssueType } from '../types';

type Filter = 'all' | IssueType | 'local';

const FILTERS: Array<{ key: Filter; label: string }> = [
  { key: 'all', label: '全部' },
  { key: 'fire', label: '火情隐患' },
  { key: 'logging', label: '盗伐痕迹' },
  { key: 'pest', label: '病虫害' },
  { key: 'local', label: '仅存本机' },
];

export function ListScreen() {
  const issues = useStore((s) => s.issues);
  const [filter, setFilter] = useState<Filter>('all');
  const [statusFilter, setStatusFilter] = useState<IssueStatus | 'all'>('all');
  const [open, setOpen] = useState<Issue | null>(null);

  const data = useMemo(
    () =>
      issues.filter((i) => {
        if (filter === 'local' && i.syncState !== 'local') return false;
        if (filter !== 'all' && filter !== 'local' && i.type !== filter) return false;
        if (statusFilter !== 'all' && i.status !== statusFilter) return false;
        return true;
      }),
    [issues, filter, statusFilter],
  );

  const counts = useMemo(() => {
    return {
      pending: issues.filter((i) => i.status === 'pending').length,
      processing: issues.filter((i) => i.status === 'processing').length,
      resolved: issues.filter((i) => i.status === 'resolved').length,
      local: issues.filter((i) => i.syncState === 'local').length,
    };
  }, [issues]);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={{ paddingBottom: 32 }}>
      <Card>
        <View style={styles.statRow}>
          <MiniStat label="待处理" value={counts.pending} color={STATUS_META.pending.color} />
          <MiniStat label="处理中" value={counts.processing} color={STATUS_META.processing.color} />
          <MiniStat label="已处理" value={counts.resolved} color={STATUS_META.resolved.color} />
          <MiniStat label="未同步" value={counts.local} color={theme.warn} />
        </View>
      </Card>

      <View style={styles.filterRow}>
        {FILTERS.map((f) => (
          <GhostButton key={f.key} title={f.label} selected={filter === f.key} onPress={() => setFilter(f.key)} />
        ))}
      </View>
      <View style={styles.filterRow}>
        {(['all', 'pending', 'processing', 'resolved'] as const).map((s) => (
          <GhostButton
            key={s}
            title={s === 'all' ? '全部状态' : STATUS_META[s].label}
            selected={statusFilter === s}
            onPress={() => setStatusFilter(s)}
          />
        ))}
      </View>

      {data.length === 0 ? (
        <Card style={{ marginTop: 12 }}>
          <EmptyState icon="🗂️" text="没有符合条件的问题记录" />
        </Card>
      ) : (
        <View style={{ gap: 10, marginTop: 12 }}>
          {data.map((i) => (
            <Pressable key={i.id} accessibilityRole="button" onPress={() => setOpen(i)}>
              <Card>
                <View style={styles.itemHead}>
                  <View style={styles.itemTitleRow}>
                    <Text style={styles.itemIcon}>{ISSUE_META[i.type].icon}</Text>
                    <Text style={styles.itemTitle}>{ISSUE_META[i.type].label}</Text>
                  </View>
                  <View style={{ flexDirection: 'row', gap: 6 }}>
                    {i.syncState === 'local' && <Badge text="仅本机" color={theme.warn} />}
                    {i.syncState === 'error' && <Badge text="同步异常" color={theme.danger} />}
                    <Badge text={STATUS_META[i.status].label} color={STATUS_META[i.status].color} />
                  </View>
                </View>
                <Text style={styles.itemSummary}>{issueSummary(i)}</Text>
                <Text style={styles.itemNote} numberOfLines={2}>{i.note}</Text>
                <View style={styles.itemFoot}>
                  <Text style={styles.itemTime}>{formatTime(i.createdAt)}</Text>
                  {i.pest?.pineNematodeSuspected && <Badge text={`观察圈 ${i.pest.watchRadius}m`} color="#7a6a1e" />}
                  <Text style={styles.itemPhotos}>📷 {i.photos.length}</Text>
                </View>
              </Card>
            </Pressable>
          ))}
        </View>
      )}

      <Modal visible={!!open} transparent animationType="fade" onRequestClose={() => setOpen(null)}>
        <Pressable style={styles.mask} onPress={() => setOpen(null)}>
          <Pressable style={styles.modal} onPress={(e) => e.stopPropagation()}>
            {open && <Detail issue={open} onClose={() => setOpen(null)} />}
          </Pressable>
        </Pressable>
      </Modal>
    </ScrollView>
  );
}

function MiniStat({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <View style={styles.mini}>
      <Text style={[styles.miniValue, { color }]}>{value}</Text>
      <Text style={styles.miniLabel}>{label}</Text>
    </View>
  );
}

function Detail({ issue, onClose }: { issue: Issue; onClose: () => void }) {
  return (
    <ScrollView style={{ maxHeight: 520 }}>
      <View style={styles.detailHead}>
        <Text style={styles.detailTitle}>
          {ISSUE_META[issue.type].icon} {ISSUE_META[issue.type].label}
        </Text>
        <Badge text={STATUS_META[issue.status].label} color={STATUS_META[issue.status].color} />
      </View>
      <Text style={styles.detailSummary}>{issueSummary(issue)}</Text>
      <Text style={styles.detailNote}>{issue.note}</Text>
      {issue.stationNote && (
        <View style={styles.stationBox}>
          <Text style={styles.stationLabel}>站里反馈(随状态同步回传)</Text>
          <Text style={styles.stationText}>{issue.stationNote}</Text>
        </View>
      )}
      <View style={styles.photoGrid}>
        {issue.photos.map((p) => (
          <View key={p.id} style={styles.photoBox}>
            <img src={p.uri} alt={p.label} style={styles.photo} />
            <Text style={styles.photoLabel}>{p.label}</Text>
          </View>
        ))}
      </View>
      <Text style={styles.coord}>
        {issue.point.lat.toFixed(5)}, {issue.point.lng.toFixed(5)} · {formatTime(issue.createdAt)}
      </Text>
      {issue.lastSyncError && <Text style={styles.syncErr}>上次同步失败:{issue.lastSyncError}</Text>}
      <PrimaryButton title="关闭" onPress={onClose} style={{ marginTop: 14 }} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: 12 },
  statRow: { flexDirection: 'row', gap: 8 },
  mini: { flex: 1, alignItems: 'center', backgroundColor: '#f6f8f5', borderRadius: 10, paddingVertical: 12 },
  miniValue: { fontSize: 22, fontWeight: '800' },
  miniLabel: { fontSize: 11, color: theme.fg3, marginTop: 2 },
  filterRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  itemHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  itemTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  itemIcon: { fontSize: 18 },
  itemTitle: { fontSize: 15, fontWeight: '800', color: theme.fg },
  itemSummary: { fontSize: 13, color: theme.primaryDark, fontWeight: '700', marginTop: 8 },
  itemNote: { fontSize: 13, color: theme.fg2, lineHeight: 19, marginTop: 4 },
  itemFoot: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 10 },
  itemTime: { fontSize: 11, color: theme.fg3, flex: 1 },
  itemPhotos: { fontSize: 12, color: theme.fg3 },
  mask: { flex: 1, backgroundColor: '#00000088', justifyContent: 'center', padding: 18 },
  modal: { backgroundColor: '#fff', borderRadius: 16, padding: 16 },
  detailHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  detailTitle: { fontSize: 18, fontWeight: '800', color: theme.fg },
  detailSummary: { fontSize: 14, color: theme.primaryDark, fontWeight: '700', marginTop: 8 },
  detailNote: { fontSize: 14, color: theme.fg2, lineHeight: 21, marginTop: 6 },
  stationBox: { backgroundColor: theme.primarySoft, borderRadius: 10, padding: 10, marginTop: 10 },
  stationLabel: { fontSize: 12, fontWeight: '800', color: theme.primaryDark },
  stationText: { fontSize: 13, color: theme.fg, marginTop: 3, lineHeight: 19 },
  photoGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 12 },
  photoBox: { width: 150, borderRadius: 10, overflow: 'hidden', borderWidth: 1, borderColor: theme.line },
  photo: { width: '100%', height: 112, objectFit: 'cover' },
  photoLabel: { fontSize: 11, color: theme.fg2, padding: 5, backgroundColor: '#f6f8f5' },
  coord: { fontSize: 12, color: theme.fg3, marginTop: 10 },
  syncErr: { fontSize: 12, color: theme.danger, marginTop: 6 },
});
