// @vitest-environment jsdom
import { act, cleanup, render, screen, fireEvent } from '@testing-library/react';
import { expect, vi, it, afterEach } from 'vitest';
import { staffRequest, openTrackingSocket } from '../../api/client';
import TrackProgress from './TrackProgress';
vi.mock('../../api/client', () => ({ staffRequest: vi.fn(), openTrackingSocket: vi.fn() }));
vi.mock('./RescueMap', () => ({ RescueMap: () => <div>Campus map</div> }));
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.resetAllMocks();
});
it('refreshes on tracking events, reconnects and removes GPS after cancellation', async () => {
  vi.useFakeTimers();
  const at = new Date().toISOString();
  let ended = false;
  vi.mocked(staffRequest).mockImplementation(async () => ({
    incidents: [
      {
        id: 'SOS-1',
        status: ended ? 'cancelled' : 'assigned',
        name: 'Test person',
        closed: ended,
        severity: 'High',
        steps: { triggered: at, security_alert: at, assigned: at, cancelled: ended ? at : null },
        responder: 'Unit A',
      },
    ],
    selected: {
      id: 'SOS-1',
      branches: [],
      history: [],
      location: ended ? null : { latitude: 12, longitude: 77, received_at: at, accuracy: 3 },
    },
  }));
  vi.mocked(openTrackingSocket).mockImplementation(() => ({ close: vi.fn() }) as unknown as WebSocket);
  await act(async () => {
    render(<TrackProgress />);
  });
  const [, connection] = vi.mocked(openTrackingSocket).mock.calls[0];
  await act(async () => connection(true));
  expect(screen.getByText('Campus map')).toBeTruthy();
  expect(screen.getByText('Unrecorded')).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Search incidents'), { target: { value: 'nonexistent' } });
  expect(screen.getByText('No matching incident')).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Search incidents'), { target: { value: 'Unit A' } });
  await act(async () => connection(false));
  expect(screen.getAllByText('Stale').length).toBeGreaterThan(0);
  await act(async () => {
    await vi.advanceTimersByTimeAsync(2600);
  });
  expect(openTrackingSocket).toHaveBeenCalledTimes(2);
  ended = true;
  const [changed, reconnected] = vi.mocked(openTrackingSocket).mock.calls[1];
  await act(async () => {
    reconnected(true);
    changed({ type: 'tracking_changed', sosId: 'SOS-1' });
  });
  expect(screen.queryByText('Campus map')).toBeNull();
  expect(screen.getByText(/Location sharing ended/)).toBeTruthy();
  expect(screen.getByRole('list', { name: 'SOS response timeline' }).textContent).toContain('Cancelled');
});
