import type { Alert } from '../engine/core/state';
import { catalogs, t, type Lang } from './i18n';

// Keep engine reason codes unchanged; only localize their UI representation.
export function formatAlertText(lang:Lang,alert:Alert):string {
  if(alert.kind==='commandRejected'){
    const reason=String(alert.params?.reason??'');
    const key='reason.'+reason;
    const translated=Object.prototype.hasOwnProperty.call(catalogs[lang],key)
      ? t(lang,key)
      : t(lang,'reason.unknown')+(reason?' ('+reason+')':'');
    return t(lang,alert.msgKey,{...alert.params,reason:translated});
  }
  return (alert.params && (alert.params.ja || alert.params.en)
    ? (lang==='ja'?alert.params.ja:alert.params.en)||t(lang,alert.msgKey,alert.params)
    : t(lang,alert.msgKey,alert.params)) as string;
}
