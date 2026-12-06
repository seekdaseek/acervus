import { readFileSync } from 'node:fs'
// Sensitivity of the carry-over variant: lookback, per-period cap, start day. Run: node scripts/sensitivity.mjs
const prices = JSON.parse(readFileSync('docs/backtest-sol-365d.json','utf8')).prices.map(([t,p])=>({t,p}))
const W=5, last=prices.at(-1).p
function run(lookback, capX, offset, carry=true){
  const rows=[]; for(let i=lookback+offset;i<prices.length;i+=7){ const avg=prices.slice(i-lookback,i).reduce((a,d)=>a+d.p,0)/lookback; rows.push({p:prices[i].p,avg}) }
  let plainSol=0, plainSp=0; for(const r of rows){plainSol+=W/r.p; plainSp+=W}
  let c=0,sol=0,sp=0; for(const r of rows){ c+=W; if(r.p<=r.avg){const s=carry?Math.min(c,W*capX):Math.min(c,W); c-=s; sol+=s/r.p; sp+=s} else if(!carry){c-=W} }
  const cash=c;
  return {cash, value:sol*last+cash, plainValue:plainSol*last, weeks:rows.length, vsPlainSolPct:+(((sol/(sp/plainSp*1)) / (plainSol/ (plainSp/plainSp)) -1)*100).toFixed(2), sol:+sol.toFixed(3), plainSol:+plainSol.toFixed(3), spent:sp, plainSpent:plainSp}
}
for (const lb of [14,30,60]) for (const cap of [2,4,8]) { const res=[0,1,2,3,4,5,6].map(o=>run(lb,cap,o)); const sol=res.map(r=>+((r.value/r.plainValue-1)*100).toFixed(2)); console.log(`lookback ${lb}d cap ${cap}x  SOL stacked at equal money (unspent carry buys at the last price) vs plain by start offset (days 0-6):`, sol.join(' ')) }
