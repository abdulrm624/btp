import React from 'react';
import { Body, Metric, Panel } from './common';
import { MODES } from '../engine/rules';
import type { Summary } from '../cloud/results';

export const CATEGORY = { numbers: 'Grid', objects: 'Objects', pyramid: 'Younger pyramid' };

export function BasicResults({ result }: { result: Summary }) {
  return <Panel>
    <Metric label="Score" value={result.score} />
    <Metric label="Accuracy" value={result.accuracy === null ? 'No attempts' : (result.accuracy * 100).toFixed(1) + '%'} />
    <Metric label="Correct rounds" value={result.correct + ' of ' + result.attempted} />
    <Metric label="Highest level" value={result.highest} />
    <Body>{CATEGORY[result.category]} · {MODES[result.mode]}</Body>
    <Metric label="Session duration" value={(result.durationMs / 1000).toFixed(1) + ' s'} />
  </Panel>;
}
