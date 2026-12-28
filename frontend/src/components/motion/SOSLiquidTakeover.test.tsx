// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SOSLiquidTakeover } from './SOSLiquidTakeover';
import { apiTriggerSOS } from '../../api/client';

vi.mock('../../context/LanguageContext', () => ({ useLanguage: () => ({ t: (_key: string, fallback: string) => fallback }) }));
vi.mock('../../api/client', () => ({
  apiTriggerSOS: vi.fn(),
  apiAcousticThreatTriage: vi.fn().mockResolvedValue(null),
  calculateHaversineDistance: vi.fn().mockReturnValue({ text: 'Unknown' }),
  getSavedWhatsAppNumber: () => '',
  getSavedStudentProfile: () => ({ id: 'test-person', name: 'Test person' }),
  formatDisplayPhone: (value: string) => value,
}));

beforeEach(() => {
  vi.clearAllMocks();
  window.matchMedia = vi.fn().mockReturnValue({ matches: true, addListener: vi.fn(), removeListener: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn() });
});
afterEach(cleanup);

describe('SOS status without external dispatch', () => {
  it('does not dispatch while closed', () => {
    render(<SOSLiquidTakeover isOpen={false} onClose={vi.fn()}/>);
    expect(apiTriggerSOS).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('sends once under StrictMode and sends again only after a new opening', () => {
    vi.mocked(apiTriggerSOS).mockReturnValue(new Promise(() => {}));
    const { rerender } = render(<React.StrictMode><SOSLiquidTakeover isOpen onClose={vi.fn()}/></React.StrictMode>);
    expect(apiTriggerSOS).toHaveBeenCalledTimes(1);
    rerender(<React.StrictMode><SOSLiquidTakeover isOpen={false} onClose={vi.fn()}/></React.StrictMode>);
    rerender(<React.StrictMode><SOSLiquidTakeover isOpen onClose={vi.fn()}/></React.StrictMode>);
    expect(apiTriggerSOS).toHaveBeenCalledTimes(2);
  });

  it('dispatches immediately and exposes sending status, then server receipt', async () => {
    let receive!: (value: unknown) => void;
    vi.mocked(apiTriggerSOS).mockImplementation(() => new Promise(resolve => { receive = resolve; }) as ReturnType<typeof apiTriggerSOS>);
    render(<SOSLiquidTakeover isOpen onClose={vi.fn()}/>);
    expect(apiTriggerSOS).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('heading', { name: 'Sending emergency alert' })).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole('dialog'));
    receive({ dispatchAlerts: { whatsapp: 'SKIPPED', sms: 'SKIPPED' } });
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Emergency alert received' })).toBeTruthy());
  });

  it('shows unconfirmed delivery after network failure', async () => {
    vi.mocked(apiTriggerSOS).mockRejectedValue(new Error('Offline'));
    render(<SOSLiquidTakeover isOpen onClose={vi.fn()}/>);
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Unable to confirm delivery' })).toBeTruthy());
    expect(screen.getByText('Network error — tap SMS App below')).toBeTruthy();
  });

  it('dismisses with Escape and restores focus and scroll locking', () => {
    vi.mocked(apiTriggerSOS).mockReturnValue(new Promise(() => {}));
    const trigger = document.createElement('button');
    document.body.append(trigger);
    trigger.focus();
    const close = vi.fn();
    const { rerender } = render(<SOSLiquidTakeover isOpen onClose={close}/>);
    expect(document.body.style.overflow).toBe('hidden');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(close).toHaveBeenCalledTimes(1);
    rerender(<SOSLiquidTakeover isOpen={false} onClose={close}/>);
    expect(document.activeElement).toBe(trigger);
    expect(document.body.style.overflow).toBe('');
    trigger.remove();
  });
});
