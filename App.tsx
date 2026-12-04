import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useStore } from './src/db/store';
import { MapScreen } from './src/ui/MapScreen';
import { RecordScreen } from './src/ui/RecordScreen';
import { ListScreen } from './src/ui/ListScreen';
import { SyncScreen } from './src/ui/SyncScreen';
import { theme } from './src/ui/theme';
import type { GeoPoint } from './src/types';

type Tab = 'map' | 'record' | 'list' | 'sync';

const TABS: Array<{ key: Tab; label: string; icon: string }> = [
  { key: 'map', label: '巡护地图', icon: '🗺️' },
  { key: 'record', label: '打点记录', icon: '📍' },
  { key: 'list', label: '问题列表', icon: '📋' },
  { key: 'sync', label: '同步状态', icon: '🔄' },
];

export default function App() {
  const init = useStore((s) => s.init);
  const ready = useStore((s) => s.ready);
  const online = useStore((s) => s.online);
  const issues = useStore((s) => s.issues);
  const [tab, setTab] = useState<Tab>('map');
  const [recordPoint, setRecordPoint] = useState<GeoPoint | null>(null);
  // 每次进入打点页都重新挂载,保证表单是干净初始态(不带上一次打点的残留)
  const [recordSession, setRecordSession] = useState(0);

  const goTab = (next: Tab) => {
    if (next === 'record') setRecordSession((n) => n + 1);
    setTab(next);
  };

  useEffect(() => {
    void init();
  }, [init]);

  if (!ready) {
    return (
      <View style={styles.boot}>
        <ActivityIndicator size="large" color={theme.primary} />
        <Text style={styles.bootText}>正在打开本地巡护数据库…</Text>
      </View>
    );
  }

  const localCount = issues.filter((i) => i.syncState !== 'synced').length;

  return (
    <SafeAreaView style={styles.root}>
      <StatusBar style="dark" />
      <View style={styles.content}>
        {tab === 'map' && (
          <MapScreen
            onRecord={(p) => {
              setRecordPoint(p);
              goTab('record');
            }}
          />
        )}
        {tab === 'record' && (
          <RecordScreen
            key={recordSession}
            initialPoint={recordPoint}
            onDone={() => {
              setRecordPoint(null);
              setTab('list');
            }}
          />
        )}
        {tab === 'list' && <ListScreen />}
        {tab === 'sync' && <SyncScreen />}
      </View>

      <View style={styles.tabBar}>
        {TABS.map((t) => {
          const active = tab === t.key;
          return (
            <Pressable
              key={t.key}
              accessibilityRole="button"
              accessibilityLabel={t.label}
              style={[styles.tab, active && styles.tabActive]}
              onPress={() => goTab(t.key)}
            >
              <Text style={styles.tabIcon}>{t.icon}</Text>
              <Text style={[styles.tabLabel, active && { color: theme.primaryDark, fontWeight: '800' }]}>
                {t.label}
              </Text>
              {t.key === 'sync' && (
                <View style={[styles.statusPill, { backgroundColor: online ? theme.primary : theme.danger }]}>
                  <Text style={styles.statusPillText}>{online ? '在线' : '断网'}</Text>
                </View>
              )}
              {t.key === 'list' && localCount > 0 && (
                <View style={styles.badgeDot}>
                  <Text style={styles.badgeDotText}>{localCount}</Text>
                </View>
              )}
            </Pressable>
          );
        })}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.bg },
  content: { flex: 1 },
  boot: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14, backgroundColor: theme.bg },
  bootText: { color: theme.fg3, fontSize: 14 },
  tabBar: {
    flexDirection: 'row',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: theme.line,
    backgroundColor: '#fff',
    paddingBottom: 6,
  },
  tab: { flex: 1, alignItems: 'center', paddingVertical: 8, gap: 2 },
  tabActive: { borderTopWidth: 2, borderTopColor: theme.primary },
  tabIcon: { fontSize: 20 },
  tabLabel: { fontSize: 11, color: theme.fg3, fontWeight: '600' },
  statusPill: { position: 'absolute', top: 4, right: 10, borderRadius: 999, paddingHorizontal: 6, paddingVertical: 1 },
  statusPillText: { color: '#fff', fontSize: 9, fontWeight: '700' },
  badgeDot: {
    position: 'absolute',
    top: 2,
    right: 14,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: theme.warn,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  badgeDotText: { color: '#fff', fontSize: 10, fontWeight: '800' },
});
