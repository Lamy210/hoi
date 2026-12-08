import type {HourlyForecast} from '../engine/military/movementPreview';
export function hourDuration(hours:number,lang:string):string{
  const d=Math.floor(hours/24),h=hours%24;
  return lang==='ja'?(d?d+'日':'')+(h||!d?h+'時間':''):(d?d+'d ':'')+(h||!d?h+'h':'').trimEnd();
}
export function hourlyEtaRange(items:readonly {hourly?:HourlyForecast}[],lang:string):{range:string;latest:string}|null{
  const known=items.flatMap(x=>x.hourly?[x.hourly]:[]);
  if(!known.length||known.length!==items.length)return null;
  const min=Math.min(...known.map(x=>x.hours)),max=Math.max(...known.map(x=>x.hours));
  const range=hourDuration(min,lang)+(min===max?'':'–'+hourDuration(max,lang));
  return {range,latest:known.reduce((a,b)=>a.hours>=b.hours?a:b).arrivalDateTime};
}
