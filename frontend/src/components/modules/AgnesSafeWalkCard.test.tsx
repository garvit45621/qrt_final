// @vitest-environment jsdom
import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { AgnesSafeWalkCard } from './AgnesSafeWalkCard';
import { apiTriggerSOS } from '../../api/client';
vi.mock('../../api/client', () => ({ apiGetSafeWalkPlan: vi.fn().mockResolvedValue({ plan: { checkpoint: { name: 'Test checkpoint' }, route_summary: 'Test route' } }), apiTriggerSOS: vi.fn(), getSavedStudentProfile: vi.fn(), getSavedWhatsAppNumber: vi.fn() }));
afterEach(() => { cleanup(); vi.useRealTimers(); vi.clearAllMocks(); });
it('missed check-in opens SOS exactly once under StrictMode without sending a second direct request', async () => {
  vi.useFakeTimers();
  const escalate = vi.fn();
  render(<React.StrictMode><AgnesSafeWalkCard onTriggerSOS={escalate}/></React.StrictMode>);
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Start Agnes SafeWalk' })); });
  await act(async () => { vi.advanceTimersByTime(31000); });
  expect(escalate).toHaveBeenCalledTimes(1);
  expect(apiTriggerSOS).not.toHaveBeenCalled();
  await act(async () => { vi.advanceTimersByTime(31000); });
  expect(escalate).toHaveBeenCalledTimes(1);
});
