/** 共通市場ルール。現行連続量と参照エンジン整数装備の双方で利用する。 */
export function smoothedPrice(base:number,previous:number,demand:number,supply:number,alpha:number,epsilon=0):number {
  if([base,previous,demand,supply,alpha,epsilon].some(v=>!Number.isFinite(v))||
    base<=0||previous<=0||demand<0||supply<0||alpha<0||alpha>1||epsilon<0||!Number.isFinite(base*4)||base*0.25===0)
    throw new RangeError('invalid market quote');
  const bound=(n:number,min:number,max:number)=>Math.max(min,Math.min(max,n));
  if(demand===0&&supply===0)return bound(previous,base*0.25,base*4);
  const ratio=supply===0?4:demand===0?0.25:
    bound(Math.sqrt((demand+epsilon)/(supply+epsilon)),0.25,4);
  // Weighted interpolation with a bounded target; avoid intermediate overflow.
  const target=base*ratio;
  const current=bound(previous,base*0.25,base*4);
  return bound(current+(target-current)*alpha,base*0.25,base*4);
}

/** 価格・残存注文・物理在庫・現金を同時に満たす数量のみ返す。 */
export function affordableTrade(request:number,stock:number,cash:number,price:number,wholeUnits=false):
  {quantity:number;paid:number} {
  if([request,stock,cash,price].some(v=>!Number.isFinite(v))||
    request<0||stock<0||cash<0||price<=0)throw new RangeError('invalid trade input');
  let quantity=Math.min(request,stock,cash/price);
  if(wholeUnits){
    quantity=Math.floor(quantity);
    if(!Number.isSafeInteger(quantity))throw new RangeError('trade quantity outside safe integer range');
  }
  // IEEE754の除算/乗算による残高超過を許さない。
  if(quantity*price>cash)quantity=wholeUnits?Math.max(0,quantity-1):quantity*(1-Number.EPSILON);
  const paid=quantity*price;
  if(paid>cash||!Number.isFinite(paid))throw new RangeError('trade payment overflow');
  // 極小の数量で乗算が0へアンダーフローした場合、無料取引しない。
  return paid===0?{quantity:0,paid:0}:{quantity,paid};
}
