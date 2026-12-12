import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Line, Polyline, Rect, Text as SvgText } from 'react-native-svg';
import type { ChartSeries } from '../engine/performanceCharts';
import { Body, colors, Panel, s } from './common';

export function AnalyticsChart({ chart }: { chart: ChartSeries }) {
  const [available, setAvailable] = useState(0);
  const { title, color, points, type, axis, unit, limit } = chart;
  const isBar = type === 'bar';
  const categoryLabels = axis === 'Game mode';
  const left = 42, right = 16, top = 24, bottom = 137;
  const minStep = categoryLabels ? 58 : isBar ? 43 : 23;
  const width = Math.max(available, left + right + points.length * minStep);
  const step = (width - left - right) / Math.max(1, points.length);
  const maximum = Math.max(unit === 'level' ? 1 : 0.1, ...points.map(point => point.value));
  const scale = Math.pow(10, Math.floor(Math.log10(maximum / 4)));
  const tickStep = Math.max(unit === 'level' ? 1 : 0, Math.ceil(maximum / (4 * scale)) * scale);
  const max = chart.maximum ?? tickStep * Math.ceil(maximum / tickStep);
  const intervals = chart.maximum ? 4 : Math.max(1, Math.round(max / tickStep));
  const x = (i: number) => left + step * (i + .5);
  const y = (value: number) => bottom - value / max * (bottom - top);
  const format = (value: number) => String(Number(value.toFixed(2)));
  const labelsEvery = isBar ? 1 : Math.max(1, Math.ceil(35 / step));
  const scrolls = available > 0 && width > available + 1;

  return <Panel>
    <Text accessibilityRole="header" style={s.subtitle}>{title}</Text>
    {limit && <Body>Latest {limit} {axis.toLowerCase()}s</Body>}
    {points.length === 0 ? <Body>{axis === 'Lapse' ? 'No attention lapses recorded.' : 'No completed rounds in this view.'}</Body> :
      <View onLayout={event => setAvailable(event.nativeEvent.layout.width)}>
        <ScrollView horizontal scrollEnabled={scrolls} showsHorizontalScrollIndicator={scrolls}>
          <Svg width={width} height={166} accessible
            accessibilityLabel={title + '. ' + points.map(point => (categoryLabels ? '' : axis + ' ') + point.label + ': ' +
              format(point.value) + ' ' + unit).join('. ')}>
            {Array.from({ length: intervals + 1 }, (_, i) => {
              const value = max * i / intervals;
              return <React.Fragment key={i}>
                <Line x1={left} x2={width - right} y1={y(value)} y2={y(value)} stroke={colors.border} />
                <SvgText x={left - 7} y={y(value) + 4} textAnchor="end" fill={colors.muted} fontSize={11}>{format(value)}</SvgText>
              </React.Fragment>;
            })}
            <Line x1={left} x2={left} y1={top} y2={bottom} stroke={colors.border} />
            {!isBar && points.length > 1 && <Polyline
              points={points.map((point, i) => x(i) + ',' + y(point.value)).join(' ')}
              fill="none" stroke={color} strokeWidth={2.5} />}
            {points.map((point, i) => {
              const barWidth = Math.min(48, step * .65);
              return <React.Fragment key={i}>
                {isBar ? <>
                  <Rect x={x(i) - barWidth / 2} y={y(point.value)} width={barWidth}
                    height={bottom - y(point.value)} fill={color} rx={3} />
                  <SvgText x={x(i)} y={y(point.value) - 6} textAnchor="middle" fill={colors.ink} fontSize={10}>
                    {format(point.value)}{unit === '%' ? '%' : ''}
                  </SvgText>
                </> : <Circle cx={x(i)} cy={y(point.value)} r={3.5} fill={color} />}
                {i % labelsEvery === 0 && <SvgText x={x(i)} y={bottom + 17} textAnchor="middle" fill={colors.muted} fontSize={11}>
                  {categoryLabels ? String(i + 1) : point.label}
                </SvgText>}
              </React.Fragment>;
            })}
          </Svg>
        </ScrollView>
        <Text style={styles.caption}>{axis} · {unit === 's' ? 'seconds' : unit === '%' ? 'percent' : 'level'}{scrolls ? ' · Swipe to see more' : ''}</Text>
        {categoryLabels && <View style={styles.legend}>
          {points.map((point, i) => <View key={point.label} style={s.row}>
            <Body>{i + 1}. {point.label}</Body>
            <Text style={s.value}>{format(point.value)}%</Text>
          </View>)}
        </View>}
      </View>}
  </Panel>;
}

const styles = StyleSheet.create({
  caption: { color: colors.muted, fontSize: 13, textAlign: 'center' },
  legend: { gap: 6, marginTop: 12 },
});

