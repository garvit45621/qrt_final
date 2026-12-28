// @vitest-environment jsdom
import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { VoiceSOSTrigger } from './VoiceSOSTrigger';
vi.mock('../../api/client', () => ({ apiAcousticThreatTriage: vi.fn().mockResolvedValue(null) }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
it('does not request microphone access until enabled and releases a late stream after unmount', async () => {
  let resolve!: (stream: MediaStream) => void;
  const stop = vi.fn();
  const getUserMedia = vi.fn(() => new Promise<MediaStream>(result => { resolve = result; }));
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } });
  (window as any).SpeechRecognition = class { start() {} stop() {} };
  const { unmount } = render(<VoiceSOSTrigger onTriggerSOS={vi.fn()}/>);
  expect(getUserMedia).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Enable Voice SOS ("Help Suraksha")' }));
  expect(getUserMedia).toHaveBeenCalledTimes(1);
  unmount();
  await act(async () => { resolve({ getTracks: () => [{ stop }] } as unknown as MediaStream); });
  expect(stop).toHaveBeenCalledTimes(1);
  delete (window as any).SpeechRecognition;
});
