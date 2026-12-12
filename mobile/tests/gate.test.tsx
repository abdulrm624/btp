import { jest, test, expect, beforeEach } from '@jest/globals';
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { AnalyticsGate } from '../src/ui/AnalyticsGate';
const mockAuth = {
  configured: jest.fn(async () => false), setup: jest.fn(async (_password: string) => 'test-recovery-code'),
  unlock: jest.fn(async (_password: string) => {}), reset: jest.fn(async (_code: string, _password: string) => 'new-test-code'),
};
jest.mock('../src/data/auth', () => ({ analyticsAuth: { configured: () => mockAuth.configured(), setup: (p: string) => mockAuth.setup(p), unlock: (p: string) => mockAuth.unlock(p), reset: (c: string, p: string) => mockAuth.reset(c, p) } }));
beforeEach(() => { jest.clearAllMocks(); mockAuth.configured.mockResolvedValue(false); });
test('first setup requires matching passwords and acknowledgement of the recovery code', async () => {
  const onUnlocked = jest.fn(); const ui = await render(<AnalyticsGate onUnlocked={onUnlocked} />);
  await ui.findByText('Set up analytics access'); await fireEvent.changeText(ui.getByLabelText('Analytics password'), 'test passphrase');
  await fireEvent.changeText(ui.getByLabelText('Repeat password'), 'mismatch'); await fireEvent.press(ui.getByText('Save password'));
  expect(ui.getByText('The two passwords must match.')).toBeTruthy(); expect(mockAuth.setup).not.toHaveBeenCalled(); expect(onUnlocked).not.toHaveBeenCalled();
  await fireEvent.changeText(ui.getByLabelText('Repeat password'), 'test passphrase'); await fireEvent.press(ui.getByText('Save password'));
  await ui.findByText('Save your recovery code'); expect(onUnlocked).not.toHaveBeenCalled(); await fireEvent.press(ui.getByText('I saved the code')); expect(onUnlocked).toHaveBeenCalledTimes(1);
});
test('an incorrect password cannot reveal analytics', async () => {
  mockAuth.configured.mockResolvedValue(true); mockAuth.unlock.mockRejectedValueOnce(new Error('Incorrect password'));
  const onUnlocked = jest.fn(); const ui = await render(<AnalyticsGate onUnlocked={onUnlocked} />); await ui.findByText('Unlock analytics');
  await fireEvent.changeText(ui.getByLabelText('Analytics password'), 'wrong'); await fireEvent.press(ui.getByText('Unlock'));
  expect(await ui.findByText('Incorrect password')).toBeTruthy(); expect(onUnlocked).not.toHaveBeenCalled();
  await fireEvent.changeText(ui.getByLabelText('Analytics password'), 'test passphrase'); await fireEvent.press(ui.getByText('Unlock')); expect(onUnlocked).toHaveBeenCalledTimes(1);
});

