// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react';
import { it, vi, expect, afterEach } from 'vitest';
import { staffRequest, openTrackingSocket } from '../../api/client';
import { LiveSOSTracking } from './LiveSOSTracking';

vi.mock('../../api/client', () => ({ staffRequest: vi.fn(), openTrackingSocket: vi.fn() }));
vi.mock('./LiveSOSMap', () => ({ LiveSOSMap: () => <div>Map</div> }));
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.resetAllMocks();
});

it('labels old fixes, reconnects and removes location after access ends', async () => {
  vi.useFakeTimers();
  vi.mocked(staffRequest).mockResolvedValue({
    sosId: 'abc',
    name: 'Sender',
    location: { latitude: 1, longitude: 2, received_at: new Date().toISOString() },
  });
  const socket = vi.mocked(openTrackingSocket);
  socket.mockImplementation((_event, online) => {
    online(true);
    return { close: vi.fn() } as unknown as WebSocket;
  });
  render(<LiveSOSTracking ids={['abc']} self />);
  const tick = (ms: number) =>
    act(async () => {
      await vi.advanceTimersByTimeAsync(ms);
    });
  await tick(0);
  expect(screen.getByText(/LIVE ·/)).toBeTruthy();
  await tick(31000);
  expect(screen.getByText(/STALE .*LAST KNOWN/)).toBeTruthy();
  await tick(60000);
  expect(screen.getByText(/OFFLINE .*LAST KNOWN/)).toBeTruthy();
  act(() => socket.mock.calls[0][1](false));
  await tick(3000);
  expect(socket).toHaveBeenCalledTimes(2);
  vi.mocked(staffRequest).mockRejectedValue({ status: 404 });
  await act(async () => socket.mock.calls[1][0]({ type: 'tracking_changed', sosId: 'abc' }));
  expect(screen.queryByText('Map')).toBeNull();
  expect(screen.queryByText(/Sender/)).toBeNull();
});
