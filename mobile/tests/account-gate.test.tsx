import React from 'react';
import {Text,Button} from 'react-native';
import {test,expect,jest,beforeEach} from '@jest/globals';
import {render,fireEvent,waitFor} from '@testing-library/react-native';
import {AccountGate,useAccount} from '../src/ui/AccountGate';
import {accounts} from '../src/data/accountNative';
jest.mock('../src/data/accountNative',()=>({accounts:{origin:'http://127.0.0.1:4000',session:null,restore:jest.fn(),configure:jest.fn(),login:jest.fn(),register:jest.fn(),recover:jest.fn(),setPassword:jest.fn(),clear:jest.fn(),logout:jest.fn()}}));
const user={id:'a',email:'guardian@example.test',name:'Sam',age:8,guardian:true,hasPassword:true};
const mocked=accounts as jest.Mocked<typeof accounts>;
beforeEach(()=>{jest.clearAllMocks();mocked.restore.mockResolvedValue(null);mocked.configure.mockResolvedValue();mocked.logout.mockResolvedValue();});
function Private(){const a=useAccount();return <><Text>Private results for {a.user.id}</Text><Button title="Leave account" onPress={()=>void a.logout()}/></>;}
test('login needs only email/password and failed credentials never expose private routes',async()=>{
 const ui=await render(<AccountGate>{()=> <Private/>}</AccountGate>);await waitFor(()=>expect(ui.getByText('Log in')).toBeTruthy());
 expect(ui.queryByLabelText('Account service address')).toBeNull();expect(ui.queryByLabelText('Email verification code')).toBeNull();
 await fireEvent.changeText(ui.getByLabelText('Account email'),user.email);await fireEvent.changeText(ui.getByLabelText('Account password'),'wrong password');
 mocked.login.mockRejectedValueOnce(new Error('Email or password is incorrect.'));await fireEvent.press(ui.getByText('Log in'));
 await waitFor(()=>expect(ui.getByText('Email or password is incorrect.')).toBeTruthy());expect(ui.queryByText('Private results for a')).toBeNull();
 mocked.login.mockResolvedValueOnce({user} as never);await fireEvent.press(ui.getByText('Log in'));await waitFor(()=>expect(ui.getByText('Private results for a')).toBeTruthy());
 await fireEvent.press(ui.getByText('Leave account'));await waitFor(()=>expect(ui.getByText('Log in')).toBeTruthy());expect(ui.getByLabelText('Account email').props.value).toBe('');expect(ui.getByLabelText('Account password').props.value).toBe('');
});
test('younger registration signs in without email verification and offers a saved recovery key',async()=>{
 const ui=await render(<AccountGate>{()=> <Private/>}</AccountGate>);await fireEvent.press(await ui.findByText('Create an account'));
 await fireEvent.changeText(ui.getByLabelText('Registration name'),'Sam');await fireEvent.changeText(ui.getByLabelText('Registration age'),'8');expect(ui.getByText('Parent / guardian email')).toBeTruthy();
 await fireEvent.changeText(ui.getByLabelText('Account email'),user.email);await fireEvent.changeText(ui.getByLabelText('Account password'),'secret password');await fireEvent(ui.getByLabelText('Guardian manages this account'),'valueChange',true);
 mocked.register.mockResolvedValueOnce({user,recoveryCode:'f'.repeat(64)} as never);await fireEvent.press(ui.getByText('Create account'));
 expect(mocked.register).toHaveBeenCalledWith(user.email,'secret password',{name:'Sam',age:8,guardian:true});expect(ui.queryByLabelText('Email verification code')).toBeNull();
 await fireEvent.press(await ui.findByText('Continue to app'));expect(ui.getByText('Private results for a')).toBeTruthy();
 await fireEvent.press(ui.getByText('Leave account'));await fireEvent.press(await ui.findByText('Create an account'));expect(ui.getByLabelText('Registration name').props.value).toBe('');expect(ui.getByLabelText('Registration age').props.value).toBe('');
});
test('forgot password asks for recovery key and new password rather than sending email',async()=>{
 const ui=await render(<AccountGate>{()=> <Private/>}</AccountGate>);await fireEvent.press(await ui.findByText('Forgot password?'));
 await fireEvent.changeText(ui.getByLabelText('Account email'),user.email);await fireEvent.changeText(ui.getByLabelText('Account recovery key'),'f'.repeat(64));await fireEvent.changeText(ui.getByLabelText('Account password'),'new password 123');
 mocked.recover.mockResolvedValueOnce({user,recoveryCode:'e'.repeat(64)} as never);await fireEvent.press(ui.getByRole('button',{name:'Reset password'}));
 expect(mocked.recover).toHaveBeenCalledWith(user.email,'f'.repeat(64),'new password 123');expect(await ui.findByText('Account ready')).toBeTruthy();
});
