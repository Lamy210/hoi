import {describe,expect,it} from 'vitest';
import {formatAlertText} from '../../src/ui/alertText';
import type {Alert} from '../../src/engine/core/state';

const rejection=(reason:string)=>({id:1,tick:0,priority:3,kind:'commandRejected',msgKey:'alert.commandRejected',params:{reason}} satisfies Alert);
describe('command rejection text',()=>{
  it('localizes known reason codes in both languages',()=>{
    expect(formatAlertText('ja',rejection('noPath'))).toBe('命令は却下: 到達可能な経路がない');
    expect(formatAlertText('en',rejection('insufficientManpower'))).toBe('Order rejected: Insufficient manpower');
  });
  it('keeps unknown reason code visible for diagnosis',()=>{
    expect(formatAlertText('ja',rejection('newReason'))).toBe('命令は却下: 不明な却下理由 (newReason)');
    expect(formatAlertText('en',rejection('toString'))).toContain('(toString)');
  });
});
