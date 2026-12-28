// @vitest-environment jsdom
import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { WorkspaceTransition } from './WorkspaceTransition';
import { RotatingPhrase } from '../auth/ReferenceMotion';
vi.mock('framer-motion', async () => {
  const actual = await vi.importActual<typeof import('framer-motion')>('framer-motion');
  return { ...actual, useReducedMotion: () => true };
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
it('reduced motion renders workspace content visible without an entrance transform', () => {
  const { container } = render(<WorkspaceTransition><h2>Emergency workspace</h2></WorkspaceTransition>);
  expect(screen.getByRole('heading', { name: 'Emergency workspace' })).toBeTruthy();
  const panel = container.querySelector<HTMLElement>('.workspace-transition')!;
  expect(panel.style.opacity).toBe('1');
  expect(['', 'none']).toContain(panel.style.transform);
});
it('reduced motion keeps hero role copy static and schedules no rotation interval', () => {
  const interval = vi.spyOn(window, 'setInterval');
  render(<RotatingPhrase/>);
  expect(screen.getByText('security teams.')).toBeTruthy();
  expect(interval).not.toHaveBeenCalled();
});
