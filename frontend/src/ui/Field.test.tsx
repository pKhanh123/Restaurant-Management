import React from 'react';
import { act, create } from 'react-test-renderer';
import { describe, expect, it, vi } from 'vitest';
import { Field } from './Field';
vi.mock('react-native',()=>({Platform:{OS:'web'},StyleSheet:{create:(value:unknown)=>value},Text:'Text',TextInput:'TextInput',View:'View'}));
vi.mock('../contexts/ThemeContext',()=>({useTheme:()=>({theme:{surfaceBase:'#fff',textPrimary:'#000',textSecondary:'#444',borderSubtle:'#aaa',danger:'#c00'}})}));
(globalThis as {IS_REACT_ACT_ENVIRONMENT?:boolean}).IS_REACT_ACT_ENVIRONMENT=true;
describe('Field error semantics',()=>{
  it('links an error to its input and preserves caller help when the error clears',async()=>{
    let screen:any;
    await act(async()=>{screen=create(<Field label="Số lượng" error="Số lượng không hợp lệ" aria-describedby="external-help"/>);});
    const input=screen!.root.findByType('TextInput' as any);
    expect(input.props['aria-invalid']).toBe(true);expect(input.props.accessibilityLabel).toBe('Số lượng');
    const helper=screen!.root.findByProps({accessibilityLiveRegion:'assertive'});
    expect(input.props['aria-describedby']).toBe(`external-help ${helper.props.nativeID}`);
    await act(async()=>{screen!.update(<Field label="Số lượng" aria-describedby="external-help"/>);});
    expect(screen!.root.findByType('TextInput' as any).props['aria-invalid']).toBeUndefined();
    expect(screen!.root.findByType('TextInput' as any).props['aria-describedby']).toBe('external-help');
    await act(async()=>screen!.unmount());
  });
});
