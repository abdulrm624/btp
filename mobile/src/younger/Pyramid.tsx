import React from 'react';
import { View } from 'react-native';
import Svg, { Circle, Polygon } from 'react-native-svg';
import { pyramidLayout } from './geometry';
import type { YoungerEngine } from './YoungerEngine';
import type { GameView } from '../engine/types';

export function Pyramid({ size, engine, view }: { size: number; engine: YoungerEngine; view: GameView }) {
  const angle = (view.turnAngle ?? view.rotation) * Math.PI / 180;
  const cos = Math.cos(angle), sin = Math.sin(angle);
  const center = size / 2;

  return <View style={{ width: size, height: size, alignSelf: 'center' }}>
    <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
      {pyramidLayout(size).map(target => {
        const selected = view.selected.includes(target.id);
        const highlighted = (view.demo && target.id === 1) || (view.phase === 'colour' && view.highlight === target.id);
        const points = target.points.map(([x, y]) => {
          const dx = x - center, dy = y - center;
          return [center + dx * cos - dy * sin, center + dx * sin + dy * cos].join(',');
        }).join(' ');

        return <React.Fragment key={target.id}>
          <Polygon points={points} fill={highlighted ? '#87b7d7' : selected ? '#dededc' : '#fff'}
            stroke="#5b5b5b" strokeWidth={2} accessibilityLabel={`Triangle ${target.id}`}
            disabled={view.phase !== 'input' || selected} onPress={() => engine.tap(target.id, view.trial)} />
          {view.phase === 'indicator' && view.highlight === target.id &&
            <Circle pointerEvents="none" cx={target.x} cy={target.y} r={size * .035} fill="none" stroke="#383838" strokeWidth={3} />}
        </React.Fragment>;
      })}
    </Svg>
  </View>;
}
