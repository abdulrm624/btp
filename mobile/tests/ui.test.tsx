jest.mock('../src/cloud/access', () => ({ useHosted: () => ({ user: { email: 'player@example.test' }, profile: { name: 'Sam' }, role: mockRole, cloud: { setup: { organisation: 'Example School' } } }) }));
import Choose from '../src/app/choose';
import { jest, test, expect, beforeEach } from '@jest/globals';
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { LetterStrip, Board } from '../src/ui/Board';
import { harness } from './helpers';
import Home from '../src/app/index';
import Instructions from '../src/app/instructions';
let mockRole = 'player';
const mockPush = jest.fn(), mockReplace = jest.fn(), mockCreate = jest.fn(), mockSelect = jest.fn(), mockStart = jest.fn();
jest.mock('expo-router', () => ({ router: { push: (...args: unknown[]) => mockPush(...args), replace: (...args: unknown[]) => mockReplace(...args), back: () => {} }, useLocalSearchParams: () => ({ category: 'numbers', mode: 'letter_reverse' }) }));
jest.mock('../src/ui/Model', () => ({ useModel: () => ({ repo: { profiles: () => [], warnings: [], createPlayer: (...args: unknown[]) => mockCreate(...args) }, selectPlayer: mockSelect, start: mockStart, player: { name: 'Sam', age: '12', key: 'sam__8', progress: {} } }) }));
beforeEach(() => { jest.clearAllMocks(); });
test('letter control contains every letter equally and blocks all callbacks outside the letter phase', async () => {
  const onLetter = jest.fn(); const ui = await render(<LetterStrip enabled={false} onLetter={onLetter} />);
  await fireEvent.changeText(ui.getByLabelText('Type a letter'), 'a');
  expect(ui.getAllByRole('button')).toHaveLength(26); await fireEvent.press(ui.getByLabelText('Letter A')); expect(onLetter).not.toHaveBeenCalled();
  await ui.rerender(<LetterStrip enabled onLetter={onLetter} />);
  await fireEvent.changeText(ui.getByLabelText('Type a letter'), '5');
  expect(onLetter).not.toHaveBeenCalled();
  await fireEvent.press(ui.getByLabelText('Letter Z')); expect(onLetter).toHaveBeenCalledWith('Z');
});
test('board blocks presentation taps, shows a letter only with its stimulus, then hides it for recall', async () => {
  const h = harness({ mode: 'letter_assoc' }); const ui = await render(<Board engine={h.engine} view={{ ...h.engine.view }} reduced />);
  const letter = h.engine.view.letters[1]; expect(ui.getByText(letter)).toBeTruthy(); await fireEvent.press(ui.getByTestId('cell-1')); expect(h.engine.view.selected).toEqual([]);
  h.input(); await ui.rerender(<Board engine={h.engine} view={{ ...h.engine.view }} reduced />); expect(ui.queryByText(letter)).toBeNull(); await fireEvent.press(ui.getByTestId('cell-1')); expect(h.engine.view.phase).toBe('letter');
});
test('home offers gameplay to players and adds student analytics for specialists', async () => {
  const ui = await render(<Home />);
  expect(ui.queryByText('Student Analytics')).toBeNull();
  await fireEvent.press(ui.getByText('Play Game'));
  expect(mockPush).toHaveBeenCalledWith('/choose');
  mockRole = 'specialist';
  await ui.rerender(<Home />);
  expect(ui.getByText('Play Game')).toBeTruthy();
  await fireEvent.press(ui.getByText('Student Analytics'));
  expect(mockPush).toHaveBeenLastCalledWith('/analytics');
  mockRole = 'player';
});
test('instructions connect the chosen category and mode to a new native game', async () => {
  const ui = await render(<Instructions />);
  expect(ui.getByText('★ Stars')).toBeTruthy();
  expect(ui.getByText('♥ Hearts')).toBeTruthy();
  await fireEvent.press(ui.getByText('Start game')); expect(mockStart).toHaveBeenCalledWith('numbers', 'letter_reverse', false); expect(mockReplace).toHaveBeenCalledWith('/game');
});





test('Objects selection removes unsupported rules and passes only its chosen supported mode', async () => {
  const ui = await render(<Choose />); expect(ui.getByText('Grid Rotation 90°')).toBeTruthy(); await fireEvent.press(ui.getByText('Objects'));
  expect(ui.queryByText('Grid Rotation 90°')).toBeNull(); expect(ui.queryByText('Letter Association')).toBeNull();
  expect(ui.queryByLabelText('Reduced distractions')).toBeNull();
  await fireEvent.press(ui.getByText('Grid'));
  expect(ui.getByLabelText('Reduced distractions')).toBeTruthy();
  await fireEvent.press(ui.getByText('Objects'));
  await fireEvent.press(ui.getByText('Mental Reversal')); await fireEvent.press(ui.getByText('How to play'));
  expect(mockPush).toHaveBeenCalledWith({ pathname: '/instructions', params: { category: 'objects', mode: 'reverse', development: '0' } });
});


test('object movement scheduler is cancelled when the game board unmounts', async () => {
  const timer = jest.spyOn(global, 'requestAnimationFrame').mockImplementation(() => 42);
  const cancel = jest.spyOn(global, 'cancelAnimationFrame').mockImplementation(() => {});
  const h = harness({ category: 'objects' }); const ui = await render(<Board engine={h.engine} view={{ ...h.engine.view }} reduced />);
  expect(timer).toHaveBeenCalledTimes(1); await ui.unmount(); expect(cancel).toHaveBeenCalledWith(42); timer.mockRestore(); cancel.mockRestore();
});

test.each(['letter_assoc', 'letter_reverse'] as const)('%s shows the submitted letters on their own cells until the next round', async mode => {
  const { engine, input, advance } = harness({ mode });
  input();
  const [first, second] = engine.expected;
  const scene = () => <>
    <Board engine={engine} view={{ ...engine.view }} reduced />
    <LetterStrip enabled={engine.view.phase === 'letter'} onLetter={letter => engine.letter(letter)} />
  </>;
  const ui = await render(scene());
  await fireEvent.press(ui.getByTestId(`cell-${first}`));
  await ui.rerender(scene());
  expect(ui.queryByLabelText(/cell row .*letter /i)).toBeNull();
  await fireEvent.changeText(ui.getByLabelText('Type a letter'), engine.view.letters[first].toLowerCase());
  await ui.rerender(scene());
  expect(ui.getByLabelText(new RegExp('cell row .*letter ' + engine.view.letters[first] + '$', 'i'))).toBeTruthy();
  await fireEvent.press(ui.getByTestId(`cell-${second}`));
  await ui.rerender(scene());
  const wrong = engine.view.letters[second] === 'Z' ? 'Y' : 'Z';
  await fireEvent.changeText(ui.getByLabelText('Type a letter'), wrong);
  await ui.rerender(scene());
  expect(ui.getByLabelText(new RegExp(`letter ${wrong}$`))).toBeTruthy();
  expect(engine.session.rounds_correct).toBe(0);
  advance(1500);
  expect(engine.view.enteredLetters).toEqual({});
});

test.each([
  ['rotate_90', 'Cell row 1, column 3'],
  ['rotate_180', 'Cell row 3, column 3'],
  ['reverse_rot90', 'Cell row 2, column 3'],
  ['reverse_rot180', 'Cell row 3, column 2'],
] as const)('%s accepts taps on the cells at their settled positions', async (mode, firstLabel) => {
  const h = harness({ mode });
  h.advance(920); h.advance(430); h.advance(920); h.advance(430);
  h.advance(200);
  const ui = await render(<Board engine={h.engine} view={{ ...h.engine.view }} reduced />);
  await fireEvent.press(ui.getByTestId('cell-1'));
  expect(h.engine.view.selected).toEqual([]);
  h.input();
  await ui.rerender(<Board engine={h.engine} view={{ ...h.engine.view }} reduced />);
  await fireEvent.press(ui.getByLabelText(firstLabel));
  expect(h.engine.view.selected).toEqual([h.engine.expected[0]]);
  await fireEvent.press(ui.getByTestId(`cell-${h.engine.expected[1]}`));
  expect(h.engine.session.rounds_correct).toBe(1);
});
