import type { AdaptiveProgress, AdaptivePolicy } from '../younger/policy';
import type { Category, Mode } from './rules';
export type Phase = 'guidance' | 'indicator' | 'colour' | 'cue_start' | 'cue_turn' | 'demo' | 'demo_rotate' | 'demo_pause' | 'ready' | 'show' | 'gap' | 'breathing' | 'rotating' | 'rotatePause' | 'input' | 'letter' | 'result' | 'expanding' | 'finished';
export type Status = 'running' | 'completed' | 'lives' | 'exited' | 'reset' | 'interrupted' | 'imported';
export interface Progress { levelIndex: number; tier: number; completed: number }
export interface Lapse { started_at: string; start_ms: number; duration_ms: number; trigger: 'no_input_idle' }
export interface Round {
  level: number; correct: boolean; response_time_ms: number; sequence_length: number;
  mode: Mode; effective_mode: Mode; game_type_label: string; expected_sequence: number[];
  shown_sequence: number[]; player_sequence: number[]; grid_rotation_degrees: number;
  grid_size: number; visible_objects?: number; consecutive_correct_before: number; experience?: string; policy_version?: string; difficulty?: number; rotation_mapping?: Record<number,number>;
}
export interface Session {
  id: string; playerKey: string; started_at: string; ended_at: string; status: Status;
  mode: Mode; category: Category; score: number; stars: number; lives: number;
  starting_level: number; highest_level_reached: number; stopped_level: number;
  stopped_grid_size: number; game_duration_ms: number; wall_duration_ms: number;
  rounds_played: number; rounds_correct: number; level_history: Round[]; lapses: Lapse[];
  progress: Progress; development: boolean; object_layout?: string; experience?: string; adaptive_policy_version?: string; adaptive_policy?: AdaptivePolicy; adaptive_progress?: AdaptiveProgress; guidance_duration_ms?: number; unscored_trials?: number;
}
export interface GameView {
  phase: Phase; sequence: number[]; selected: number[]; letters: Record<number, string>;
  enteredLetters?: Record<number, string>;
  turnAngle?: number;
  roundLevelIndex?: number;
  highlight: number | null; effectiveMode: Mode; rotation: number; levelIndex: number;
  tier: number; completed: number; streak: number; recovery: boolean; recoveryTarget: number;
  score: number; stars: number; lives: number; highest: number; remaining: number; message: string;
  trial: number; revision: number; audioRequest?: {id:number; clips:string[]}; demo?: boolean;
}
export interface Profile { key: string; name: string; age: string; created_at: string; progress: Record<string, Progress>; adaptive?: AdaptiveProgress }


