/** Presentation only: never report arrival before the committed engine snapshot. */
export function displaySegmentFraction(progress:number,days:number,speed:number,elapsedMs:number,maxExtraDays=1):number{
  if(!Number.isFinite(progress)||!Number.isFinite(days)||days<=0)return 0;
  const extra=Number.isFinite(speed)&&Number.isFinite(elapsedMs)?Math.max(0,Math.min(Math.max(0,maxExtraDays),speed*Math.max(0,elapsedMs)/1000)):0;
  return Math.max(0,Math.min(0.999,(progress+extra)/days));
}
