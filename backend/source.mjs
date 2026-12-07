const dayMs = 86400000;
export const dayOf = ms => new Date(ms + 4 * 3600000).toISOString().slice(0, 10);
function check(ok, message) { if (!ok) throw Error(message); }
function dateLabel(label, today) {
  if (label === '今日' || label === '今天') return today;
  let date = String(label);
  if (/^\d{2}-\d{2}$/.test(date)) {
    const year = Number(today.slice(0,4)) - Number(date > today.slice(5));
    date = year + '-' + date;
  }
  check(/^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date)) &&
    new Date(date).toISOString().startsWith(date) && date <= today, '来源日期无效或晚于当前学习日');
  return date;
}
function number(v) {
  if (v == null) return null;
  check(Number.isSafeInteger(v) && v >= 0 && v <= 2147483647, '来源统计值格式异常');
  return v;
}
export function normalize(data, now = Date.now()) {
  check(data?.result_code === 200, '不背单词未返回有效统计，请检查绑定');
  const b = data.data_body;
  check(b && Array.isArray(b.learnList) && Array.isArray(b.durationList), '来源统计格式已变化');
  const stamp = b.currentTimeMillis ?? now;
  check(Number.isSafeInteger(stamp) && Math.abs(stamp-now) < dayMs, '来源时间戳无效或响应过期');
  const today = dayOf(stamp), rows = new Map();
  for (const [list, keys] of [[b.learnList,{learnNum:'learned',reviewNum:'reviewed',totalNum:'total'}],[b.durationList,{duration:'minutes'}]]) {
    const seen = new Set();
    for (const item of list) {
      const date = dateLabel(item.date,today);
      check(!seen.has(date),'来源日期重复，暂缓写入'); seen.add(date);
      const row = rows.get(date) ?? {date,learned:null,reviewed:null,minutes:null,total:null};
      for (const [src,key] of Object.entries(keys)) row[key] = number(item[src]);
      rows.set(date,row);
    }
  }
  check(rows.size,'来源没有返回带日期的记录');
  for (const r of rows.values()) {
    const known = [r.minutes,r.learned,r.reviewed,r.total];
    r.state = known.some(v=>v>0) ? 'studied' :
      [r.minutes,r.learned,r.reviewed].every(v=>v===0) ? (r.date < today ? 'rest' : 'open') : 'partial';
  }
  return [...rows.values()].sort((a,b)=>a.date.localeCompare(b.date));
}
export async function getSource(id) {
  check(typeof id==='string' && /^[1-9]\d{0,18}$/.test(id),'请输入有效的数字不背 ID');
  async function read(key) {
    let response;
    try { response=await fetch('https://learnywhere.cn/api/bb/dashboard/profile/search?userId='+key,{signal:AbortSignal.timeout(12000),redirect:'error',cache:'no-store'}); }
    catch { throw Error('不背单词接口连接超时或不可达'); }
    check(response.ok,'不背单词接口返回 HTTP '+response.status);
    try { return await response.json(); } catch { throw Error('来源返回内容无法解析'); }
  }
  const [actual,control] = await Promise.all([read(id),read('invalid')]);
  const rows = normalize(actual);
  if(control?.result_code === 200) {
    const fallback=normalize(control);
    check(JSON.stringify(rows)!==JSON.stringify(fallback),'接口返回了与无效 ID 相同的统计，无法确认归属');
  }
  return rows;
}
