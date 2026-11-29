import {runStrategyBalance} from './strategyBalance';
const args=process.argv.slice(2);
if(args.length!==0&&(args.length!==2||args[0]!=='--days'))throw new Error('usage: npm run balance -- --days 180');
const days=args.length?Number(args[1]):180;
console.log(JSON.stringify(runStrategyBalance(days),null,2));
