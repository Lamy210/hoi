/** Target speed still represents game days per real second. Bound each
 * request to 24 game hours and each backlog to one day. */
export function hoursPerBatch(speed:number):number{
  return speed===1?4:speed===2?8:speed===4?16:speed===8?24:0;
}
export function accrueHourCredit(credit:number,speed:number,dt:number):number{
  if(!hoursPerBatch(speed))return 0;
  return Math.min(24,Math.max(0,credit)+speed*24*Math.max(0,Math.min(1,dt)));
}
