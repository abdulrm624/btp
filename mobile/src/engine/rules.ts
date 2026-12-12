export const MODES = {
  normal: 'Normal', reverse: 'Mental Reversal', rotate_90: 'Grid Rotation 90°',
  rotate_180: 'Grid Rotation 180°', reverse_rot90: 'Reversal + Rotation 90°',
  reverse_rot180: 'Reversal + Rotation 180°', letter_assoc: 'Letter Association',
  letter_reverse: 'Letter Reversal', mixed: 'Mixed', pyramid_rotation: 'Pyramid Rotation 120°', adaptive: 'Younger journey',
} as const;
export type Mode = keyof typeof MODES;
export type Category = 'numbers' | 'objects' | 'pyramid';
export const MIXED_POOL: Mode[] = ['normal', 'reverse', 'rotate_90', 'rotate_180', 'letter_assoc'];
export const LEVELS = [
  [1, 1000, 500], [2, 920, 430], [3, 850, 380], [4, 780, 330], [5, 710, 290],
  [6, 650, 250], [7, 590, 220], [8, 530, 200], [9, 470, 180],
].map(([count, showMs, gapMs]) => ({ count, showMs, gapMs }));
export const SESSION_MS = 240000;
export const LAPSE_MS = 8000;
export const TIERS = [3, 4, 5];
export const isReverse = (mode: Mode) => ['reverse', 'reverse_rot90', 'reverse_rot180', 'letter_reverse'].includes(mode);
export const isLetter = (mode: Mode) => mode === 'letter_assoc' || mode === 'letter_reverse';
export const rotation = (mode: Mode) => ['rotate_90', 'reverse_rot90'].includes(mode) ? 90 : ['rotate_180', 'reverse_rot180'].includes(mode) ? 180 : 0;
export const FULL_MODES: Mode[] = ['normal','reverse','rotate_90','rotate_180','reverse_rot90','reverse_rot180','letter_assoc','letter_reverse','mixed'];
export const allowedModes = (category: Category): Mode[] => category === 'pyramid' ? ['normal','reverse','pyramid_rotation','adaptive'] : category === 'objects' ? ['normal','reverse'] : [...FULL_MODES];
export function position(id: number, size: number, degrees = 0): [number, number] {
  const r = Math.floor((id - 1) / size), c = (id - 1) % size;
  switch ((degrees % 360 + 360) % 360) {
    case 90: return [c, size - 1 - r];
    case 180: return [size - 1 - r, size - 1 - c];
    case 270: return [size - 1 - c, r];
    default: return [r, c];
  }
}
export const expectedSequence = (sequence: number[], mode: Mode) => isReverse(mode) ? [...sequence].reverse() : [...sequence];
