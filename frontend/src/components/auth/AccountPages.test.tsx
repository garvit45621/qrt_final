// @vitest-environment jsdom
import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { AccountPages } from './AccountPages';
import { apiLogin, staffRequest } from '../../api/client';
vi.mock('../../api/client', () => ({ apiLogin: vi.fn(), staffRequest: vi.fn() }));
afterEach(() => { cleanup(); vi.resetAllMocks(); });

it('login asks only for ID and password and uses the approved account role', async () => {
  const onLogin = vi.fn();
  vi.mocked(apiLogin).mockResolvedValue({ success: true, user: { id: 'staff-id', name: 'Test Staff', role: 'officer' } });
  const { container } = render(<AccountPages mode="login" onLogin={onLogin}/>);
  expect(container.querySelectorAll('input').length).toBe(2);
  expect(screen.queryByLabelText('Staff role')).toBeNull();
  fireEvent.change(screen.getByLabelText('ID'), { target: { value: 'staff-id' } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'test-only-password' } });
  fireEvent.submit(container.querySelector('form')!);
  await waitFor(() => expect(apiLogin).toHaveBeenCalledWith(undefined, { id: 'staff-id', passkey: 'test-only-password' }));
  expect(onLogin).toHaveBeenCalled();
});

it('signup requires a requested role and submits it with profile details', async () => {
  vi.mocked(staffRequest).mockResolvedValue({ success: true, message: 'Awaiting administrator approval.' });
  const { container } = render(<AccountPages mode="signup" onLogin={vi.fn()}/>);
  expect(screen.getByLabelText('Staff role').querySelectorAll('option').length).toBe(5);
  fireEvent.submit(container.querySelector('form')!);
  expect(screen.getByRole('alert').textContent).toContain('Choose the staff role');
  expect(staffRequest).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText('Staff role'), { target: { value: 'officer' } });
  for (const [label, value] of [['Full name', 'Test Staff'], ['ID', 'staff-id'], ['Mobile number (with country code)', '+919000000000'], ['Email address', 'test@example.com'], ['College name', 'Test College'], ['Password', 'test-only-password'], ['Confirm password', 'different-password']]) {
    fireEvent.change(screen.getByLabelText(label, { exact: true }), { target: { value } });
  }
  fireEvent.submit(container.querySelector('form')!);
  expect(screen.getByRole('alert').textContent).toContain('Passwords must match');
  expect(staffRequest).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: 'test-only-password' } });
  fireEvent.submit(container.querySelector('form')!);
  await waitFor(() => expect(screen.getByRole('status').textContent).toContain('approval'));
  const body = JSON.parse(vi.mocked(staffRequest).mock.calls[0][1]!.body as string);
  expect(body.collegeName).toBe('Test College'); expect(body.mobile).toBe('+919000000000'); expect(body.email).toBe('test@example.com');
  expect(body.role).toBe('officer'); expect(body).not.toHaveProperty('confirmPassword');
});

it('recovery requests SMS then submits the code and new password', async () => {
  vi.mocked(staffRequest).mockResolvedValueOnce({ requestId: 'test-request', message: 'Check your SMS.' }).mockResolvedValueOnce({ success: true, message: 'Password reset.' });
  const { container } = render(<AccountPages mode="recovery" onLogin={vi.fn()}/>);
  fireEvent.change(screen.getByLabelText('Mobile number (with country code)'), { target: { value: '+919000000000' } });
  fireEvent.submit(container.querySelector('form')!);
  await screen.findByLabelText('SMS verification code');
  fireEvent.change(screen.getByLabelText('SMS verification code'), { target: { value: '123456' } });
  fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'replacement-password' } });
  fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: 'replacement-password' } });
  fireEvent.submit(container.querySelector('form')!);
  await screen.findByRole('link', { name: 'Go to login' });
  expect(JSON.parse(vi.mocked(staffRequest).mock.calls[1][1]!.body as string)).toEqual({ requestId: 'test-request', code: '123456', password: 'replacement-password' });
});
