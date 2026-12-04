import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Line, Path, Polygon, Rect } from 'react-native-svg';
import { MAP_CENTER, PATROL_ROUTES, STATUS_META, STATION } from '../constants';
import type { GeoPoint, Issue, Track } from '../types';
import { toMeters } from '../lib/geo';
import { theme } from './theme';

interface Bounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

const PADDING_M = 90;

function collectBounds(origin: GeoPoint, points: GeoPoint[][]): Bounds {
  let b: Bounds = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity };
  const eat = (p: GeoPoint) => {
    const { x, y } = toMeters(p, origin);
    b = { minX: Math.min(b.minX, x), maxX: Math.max(b.maxX, x), minY: Math.min(b.minY, y), maxY: Math.max(b.maxY, y) };
  };
  eat(STATION);
  for (const group of points) for (const p of group) eat(p);
  if (!Number.isFinite(b.minX)) b = { minX: -500, maxX: 500, minY: -500, maxY: 500 };
  return {
    minX: b.minX - PADDING_M,
    maxX: b.maxX + PADDING_M,
    minY: b.minY - PADDING_M,
    maxY: b.maxY + PADDING_M,
  };
}

export interface PatrolMapProps {
  width: number;
  height: number;
  issues: Issue[];
  tracks: Track[];
  livePoints: GeoPoint[];
  showRoutes?: boolean;
  selectedIssueId?: string | null;
  onSelectIssue?: (id: string) => void;
}

export function PatrolMap({
  width,
  height,
  issues,
  tracks,
  livePoints,
  showRoutes = true,
  selectedIssueId,
  onSelectIssue,
}: PatrolMapProps) {
  const origin = MAP_CENTER;

  const bounds = useMemo(() => {
    const groups: GeoPoint[][] = [
      ...PATROL_ROUTES.map((r) => r.waypoints),
      ...tracks.map((t) => t.points),
      livePoints,
      issues.map((i) => i.point),
    ];
    return collectBounds(origin, groups);
  }, [origin, tracks, livePoints, issues]);

  const spanX = bounds.maxX - bounds.minX;
  const spanY = bounds.maxY - bounds.minY;
  const scale = Math.min(width / spanX, height / spanY);
  const offsetX = (width - spanX * scale) / 2;
  const offsetY = (height - spanY * scale) / 2;

  const project = (p: GeoPoint) => {
    const { x, y } = toMeters(p, origin);
    return {
      x: offsetX + (x - bounds.minX) * scale,
      // 屏幕 y 向下,米制 y 向北(向上),翻转
      y: offsetY + (bounds.maxY - y) * scale,
    };
  };

  const pathOf = (pts: GeoPoint[]) =>
    pts
      .map((p, i) => {
        const { x, y } = project(p);
        return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');

  const stationXY = project(STATION);
  const gridLines = useMemo(() => {
    const lines: { x1: number; y1: number; x2: number; y2: number }[] = [];
    const step = 250;
    for (let x = Math.ceil(bounds.minX / step) * step; x <= bounds.maxX; x += step) {
      const sx = offsetX + (x - bounds.minX) * scale;
      lines.push({ x1: sx, y1: 0, x2: sx, y2: height });
    }
    for (let y = Math.ceil(bounds.minY / step) * step; y <= bounds.maxY; y += step) {
      const sy = offsetY + (bounds.maxY - y) * scale;
      lines.push({ x1: 0, y1: sy, x2: width, y2: sy });
    }
    return lines;
  }, [bounds, scale, offsetX, offsetY, width, height]);

  return (
    <View style={[styles.wrap, { width, height }]}>
      <Svg width={width} height={height}>
        <Rect x={0} y={0} width={width} height={height} fill="#eaf0e8" />
        {gridLines.map((l, i) => (
          <Line key={i} {...l} stroke="#d7e0d4" strokeWidth={1} strokeDasharray="3 5" />
        ))}

        {/* 规定线路 */}
        {showRoutes &&
          PATROL_ROUTES.map((route) => (
            <Path
              key={route.id}
              d={pathOf(route.waypoints)}
              stroke={route.color}
              strokeWidth={2.5}
              strokeDasharray="8 6"
              fill="none"
              opacity={0.75}
            />
          ))}

        {/* 历史轨迹 */}
        {tracks.map((t) => (
          <Path
            key={t.id}
            d={pathOf(t.points)}
            stroke={t.completed ? theme.primary : theme.warn}
            strokeWidth={3}
            fill="none"
            opacity={0.9}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ))}

        {/* 实时巡护轨迹 */}
        {livePoints.length > 1 && (
          <Path d={pathOf(livePoints)} stroke={theme.blue} strokeWidth={4} fill="none" strokeLinecap="round" />
        )}

        {/* 松材线虫观察圈 */}
        {issues
          .filter((i) => i.pest?.pineNematodeSuspected && i.pest.watchRadius)
          .map((i) => {
            const c = project(i.point);
            const r = (i.pest!.watchRadius ?? 50) * scale;
            return (
              <React.Fragment key={`circle-${i.id}`}>
                <Circle cx={c.x} cy={c.y} r={r} fill="#7a6a1e22" stroke="#7a6a1e" strokeWidth={1.5} strokeDasharray="5 4" />
                <Line x1={c.x - r} y1={c.y} x2={c.x + r} y2={c.y} stroke="#7a6a1e88" strokeWidth={1} />
              </React.Fragment>
            );
          })}

        {/* 护林站 */}
        <Polygon
          points={`${stationXY.x},${stationXY.y - 9} ${stationXY.x + 8},${stationXY.y + 6} ${stationXY.x - 8},${stationXY.y + 6}`}
          fill={theme.primaryDark}
        />
        <Circle cx={stationXY.x} cy={stationXY.y + 9} r={3} fill={theme.primaryDark} />
      </Svg>

      {/* 问题打点覆盖层:Pressable 在 Web/原生都可靠,颜色随站里处理状态变化 */}
      {issues.map((i) => {
        const { x, y } = project(i.point);
        const color = STATUS_META[i.status].color;
        const selected = selectedIssueId === i.id;
        const size = selected ? 22 : 16;
        return (
          <Pressable
            key={i.id}
            accessibilityRole="button"
            accessibilityLabel={`${i.type} 问题打点`}
            onPress={() => onSelectIssue?.(i.id)}
            style={[
              styles.marker,
              {
                left: x - size / 2,
                top: y - size / 2,
                width: size,
                height: size,
                borderRadius: size / 2,
                backgroundColor: color,
              },
              selected && { borderWidth: 3, borderColor: `${color}55` },
            ]}
          >
            {i.syncState === 'local' && <View style={styles.markerLocalDot} />}
          </Pressable>
        );
      })}

      {/* 当前位置 */}
      {livePoints.length > 0 &&
        (() => {
          const cur = project(livePoints[livePoints.length - 1]);
          return (
            <View
              pointerEvents="none"
              style={[styles.current, { left: cur.x - 7, top: cur.y - 7 }]}
            />
          );
        })()}

      {/* 图例 */}
      <View style={styles.legend} pointerEvents="none">
        <LegendDot color={theme.danger} text="待处理" />
        <LegendDot color={theme.warn} text="处理中" />
        <LegendDot color={theme.primary} text="已处理" />
        <View style={styles.legendRow}>
          <View style={[styles.legendLine, { backgroundColor: theme.blue }]} />
          <Text style={styles.legendText}>实时轨迹</Text>
        </View>
        <View style={styles.legendRow}>
          <View style={[styles.legendLine, { backgroundColor: '#7a6a1e' }]} />
          <Text style={styles.legendText}>观察圈</Text>
        </View>
      </View>
    </View>
  );
}

function LegendDot({ color, text }: { color: string; text: string }) {
  return (
    <View style={styles.legendRow}>
      <View style={[styles.dot, { backgroundColor: color }]} />
      <Text style={styles.legendText}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { backgroundColor: '#eaf0e8', borderRadius: theme.radius, overflow: 'hidden' },
  marker: {
    position: 'absolute',
    borderWidth: 2,
    borderColor: '#ffffff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  markerLocalDot: {
    position: 'absolute',
    right: -3,
    top: -3,
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: theme.warn,
    borderWidth: 1,
    borderColor: '#fff',
  },
  current: {
    position: 'absolute',
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: theme.blue,
    borderWidth: 2,
    borderColor: '#fff',
  },
  legend: {
    position: 'absolute',
    right: 8,
    top: 8,
    backgroundColor: '#ffffffe6',
    borderRadius: 10,
    padding: 8,
    gap: 5,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.line,
  },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendText: { fontSize: 11, color: theme.fg2, fontWeight: '600' },
  dot: { width: 9, height: 9, borderRadius: 5 },
  legendLine: { width: 14, height: 3, borderRadius: 2 },
});
