// @vitest-environment jsdom
import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { AccountPages } from './AccountPages';
import { apiLogin, staffRequest } from '../../api/client';
vi.mock('../../api/client', () => ({ apiLogin: vi.fn(), staffRequest: vi.fn() }));
afterEach(() => { cleanup(); vi.resetAllMocks(); });
it('separates personnel and admin login', async () => {
  vi.mocked(apiLogin).mockResolvedValue({success:false,error:'Invalid credentials'});
  const {container}=render(<AccountPages mode="admin" onLogin={vi.fn()}/>);
  fireEvent.change(screen.getByLabelText('Email or username'),{target:{value:'admin'}});
  fireEvent.change(screen.getByLabelText('Password'),{target:{value:'password'}});
  fireEvent.submit(container.querySelector('form')!);
  await waitFor(()=>expect(apiLogin).toHaveBeenCalledWith(undefined,{id:'admin',passkey:'password'},'admin'));
});
it('selects a role before showing the minimal registration form', async () => {
  vi.mocked(staffRequest).mockResolvedValue({message:'Account created.'});
  const {container}=render(<AccountPages mode="signup" onLogin={vi.fn()}/>);
  expect(screen.getAllByRole('radio')).toHaveLength(3);
  expect(screen.queryByText('General User / Student')).toBeNull();
  expect(screen.queryByText('System Admin')).toBeNull();
  fireEvent.click(screen.getByRole('radio',{name:/QRT Responder/}));
  fireEvent.click(screen.getByRole('button',{name:'Continue'}));
  for(const [label,value] of [['Full name','Test User'],['Email or username','test@example.com'],['Password','password-for-test'],['Confirm password','mismatch']])fireEvent.change(screen.getByLabelText(label),{target:{value}});
  fireEvent.submit(container.querySelector('form')!);
  expect(screen.getByRole('alert').textContent).toContain('Passwords must match');
  expect(staffRequest).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText('Confirm password'),{target:{value:'password-for-test'}});
  fireEvent.submit(container.querySelector('form')!);
  await waitFor(()=>expect(staffRequest).toHaveBeenCalled());
  expect(JSON.parse(vi.mocked(staffRequest).mock.calls[0][1]!.body as string)).toEqual({name:'Test User',email:'test@example.com',password:'password-for-test',role:'qrt'});
});
it('keeps student accounts for the mobile app and blocks the removed web portal', async () => {
  const onLogin = vi.fn();
  vi.mocked(apiLogin).mockResolvedValue({ success: true, user: { role: 'student', name: 'Student', id: 'student-1' } });
  const { container } = render(<AccountPages mode="login" onLogin={onLogin} />);
  fireEvent.change(screen.getByLabelText('Email or username'), { target: { value: 'student-1' } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'password' } });
  fireEvent.submit(container.querySelector('form')!);
  await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('Student web portal has been removed'));
  expect(onLogin).not.toHaveBeenCalled();
});
