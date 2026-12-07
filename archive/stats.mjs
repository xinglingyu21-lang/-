export const fields=['minutes','total','learned','reviewed'];
export const labels=['学习时长','背诵总词次','新学单词','复习单词'];
export const today=()=>new Date(Date.now()+14400000).toISOString().slice(0,10);
export const shift=(day,n)=>new Date(Date.parse(day)+n*86400000).toISOString().slice(0,10);
export const states={studied:'已学习',rest:'已确认未学习',open:'学习日进行中',partial:'部分字段缺失',failed:'数据获取失败',unknown:'尚未同步'};
export function summary(rows,end) {
  const days=new Set(rows.filter(r=>r.state==='studied').map(r=>r.day));
  let longest=0,current=0,previous=null;
  for(const date of [...days].sort()){current=previous&&shift(previous,1)===date?current+1:1; longest=Math.max(current,longest);previous=date;}
  let streak=0;
  for(let date=end;days.has(date);date=shift(date,-1))streak++;
  const totals=fields.map(f=>{const known=rows.filter(r=>r[f]!=null);return {value:known.length?known.reduce((s,r)=>s+r[f],0):null,known:known.length};});
  return {totals,days:days.size,streak,longest};
}
export function range(day,period){
  if(period==='week'){const offset=(new Date(day).getUTCDay()+6)%7;return [shift(day,-offset),shift(day,6-offset)];}
  if(period==='month'){const first=day.slice(0,7)+'-01',next=new Date(first);next.setUTCMonth(next.getUTCMonth()+1);return[first,shift(next.toISOString().slice(0,10),-1)];}
  if(period==='year')return [day.slice(0,4)+'-01-01',day.slice(0,4)+'-12-31'];
  return ['0001-01-01','9999-12-31'];
}
