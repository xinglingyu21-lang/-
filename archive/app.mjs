import {readPhoto} from './photo.mjs';
import {fields,labels,today,shift,summary,range,states} from './stats.mjs?photo=1';
import {workbook,csv} from './export.mjs';
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const value=v=>v==null?'—':v.toLocaleString('zh-CN');
const time=t=>t?new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(t)):'尚无记录';
const units=['分钟','词次','个','个'];
const colors=['#4279ae','#af5c80'];
export async function request(client,config,action,args={}){
   const {data:{session}}=await client.auth.getSession();if(!session)throw Error('请先登录原网站');
   let response;
   try{response=await fetch(config.url+'/functions/v1/study-archive',{method:'POST',headers:{'content-type':'application/json',apikey:config.key,authorization:'Bearer '+session.access_token},body:JSON.stringify({action,...args}),signal:AbortSignal.timeout(55000)});}
   catch{throw Error('无法连接云端，请检查网络后重试');}
   const result=await response.json().catch(()=>({}));
   if(!response.ok)throw Error(result.error||'云端请求失败（'+response.status+'）');
   return result;
 }
export function start(client,config){
 if('serviceWorker' in navigator)navigator.serviceWorker.register('/archive-worker.js').catch(()=>{});
 const css=document.createElement('link');css.rel='stylesheet';css.href='/archive/style.css';document.head.append(css);
 const root=document.createElement('main');root.id='archive';root.hidden=true;document.body.append(root);
 let data=null,tab='首页',date=today(),period='week',metric=0,kind='line',busy=false,msg='',preview=null,uid=null,version=0;
 let picture='',draft=null,importing=location.hash==='#import';
 let index=new Map(),failed=new Set();
 const uidOf=()=>data.people.find(p=>p.id===data.me);
 const record=(p,d)=>index.get(p.id+'|'+d);
 const status=(p,d)=>record(p,d)?.state??(failed.has(p.id+'|'+d)?'failed':'unknown');
 const api=(action,args)=>request(client,config,action,args);
 function renderData(d){data=d;index=new Map(d.days.map(r=>[r.person+'|'+r.day,r]));failed=new Set(d.failedDays.map(r=>r.person+'|'+r.day));}
 async function open(id){
   if(id===uid)return;uid=id;const turn=++version;data=null;preview=null;msg='';busy=false;URL.revokeObjectURL(picture);picture='';draft=null;
   root.hidden=!id;document.body.classList.toggle('archive-active',!!id);if(!id){root.replaceChildren();return;}
   paint();try{const d=await api('view');if(turn===version)renderData(d);}catch(e){if(turn===version)msg=e.message;}if(turn===version)paint();
 }
 client.auth.onAuthStateChange((_e,session)=>{setTimeout(()=>open(session?.user.id??null),0);});
 client.auth.getSession().then(({data})=>open(data.session?.user.id??null));
 const name=(p)=>'<span class="dot d'+p.slot+'"></span>'+esc(p.nickname);
 const button=(act,title,extra='')=>'<button data-act="'+act+'" '+extra+'>'+title+'</button>';
 function personCards(stats=false){
  return '<div class="pair">'+data.people.map(p=>{
   const r=record(p,date),all=data.days.filter(r=>r.person===p.id&&r.day<=date);
   const [from,to]=range(date,period),rows=all.filter(r=>r.day>=from&&r.day<=to),sum=summary(stats?rows:all,date),state=status(p,date);
   return '<article class="person p'+p.slot+'"><h2>'+name(p)+'</h2><p class="sub">'+(stats?'已归档 '+rows.length+' 个日期':states[state])+'</p><dl>'+fields.map((f,i)=>{
     const s=sum.totals[i],v=stats?s.value:r?.[f];
     return '<div><dt>'+labels[i]+'</dt><dd>'+value(v)+' <small>'+units[i]+'</small></dd>'+(stats&&s.known<rows.length?'<small>已知 '+s.known+' 天</small>':'')+'</div>';
   }).join('')+'<div><dt>'+(stats?'最长连续学习':'截至所选日连续学习')+'</dt><dd>'+value(stats?sum.longest:sum.streak)+' <small>天</small></dd></div><div><dt>'+(stats?'区间学习天数':'累计学习天数')+'</dt><dd>'+sum.days+' <small>天</small></dd></div></dl></article>';
  }).join('')+'</div>';
 }
 function chart(){
  const days=Array.from({length:7},(_,i)=>shift(date,i-6)),f=fields[metric],series=data.people.map(p=>days.map(d=>record(p,d)?.[f]??null));
  const max=Math.max(1,...series.flat().filter(v=>v!=null)),w=640,h=160,x=i=>46+i*91,y=v=>129-101*v/max;
  let marks='<path d="M30 28H616 M30 79H616 M30 129H616" stroke="currentColor" opacity=".15"/>';
  marks+='<text x="1" y="30">'+max+'</text><text x="12" y="132">0</text>';
  for(let k=0;k<series.length;k++){let previous=null;series[k].forEach((v,i)=>{
    if(v==null){previous=null;return;}
    if(kind==='bar')marks+='<rect x="'+(x(i)-11+k*10)+'" y="'+y(v)+'" width="9" height="'+Math.max(1,129-y(v))+'" rx="2" fill="'+colors[k]+'"/>';
    else {if(previous!==null)marks+='<path d="M'+x(i-1)+' '+y(previous)+' L'+x(i)+' '+y(v)+'" stroke="'+colors[k]+'" stroke-width="3"/>';marks+='<circle cx="'+x(i)+'" cy="'+y(v)+'" r="4" fill="'+colors[k]+'"/>';}
    previous=v;
  });}
  days.forEach((d,i)=>marks+='<text x="'+x(i)+'" y="152" text-anchor="middle">'+d.slice(5)+'</text>');
  return '<section class="panel"><div class="head"><h2>近七天趋势</h2><select id="metric" aria-label="趋势指标">'+labels.map((s,i)=>'<option value="'+i+'" '+(metric===i?'selected':'')+'>'+s+'</option>').join('')+'</select><select id="kind" aria-label="图形"><option value="line">折线图</option><option value="bar" '+(kind==='bar'?'selected':'')+'>柱状图</option></select></div><p>'+data.people.map(name).join('　')+'</p><svg role="img" aria-label="近七天'+labels[metric]+'，单位'+units[metric]+'" viewBox="0 0 '+w+' '+h+'">'+marks+'</svg><small>空白表示缺少该项数据。单位为'+units[metric]+'。</small></section>';
 }
 function dateControl(){return '<div class="head dates">'+button('prev','‹','aria-label="前一天"')+'<input id="date" type="date" aria-label="学习日期" min="2000-01-01" max="'+today()+'" value="'+date+'">'+button('next','›','aria-label="后一天" '+(date>=today()?'disabled':''))+'</div>';}
 function dayList(){
  const [a,b]=range(date,'month'),dates=[];for(let d=a;d<=b&&d<=today();d=shift(d,1))dates.push(d);
  const offset=(new Date(a).getUTCDay()+6)%7;
  return '<section class="panel"><h2>学习日历 · '+date.slice(0,7)+'</h2><div class="calendar">'+['一','二','三','四','五','六','日'].map(x=>'<small>'+x+'</small>').join('')+'<i style="grid-column:span '+(offset||1)+'" '+(!offset?'hidden':'')+'></i>'+dates.map(d=>button('pick',Number(d.slice(-2))+'<div>'+data.people.map(p=>'<i class="mark s'+p.slot+' '+status(p,d)+'"></i>').join('')+'</div>','class="'+(d===date?'chosen':'')+'" data-date="'+d+'" aria-label="'+d+' '+data.people.map(p=>esc(p.nickname)+' '+states[status(p,d)]).join('，')+'"')).join('')+'</div><p class="sub">圆点依次代表'+data.people.map(p=>esc(p.nickname)).join('、')+'。选中日期可查看详情。</p></section>'+personCards()+'<section class="panel"><h2>本月记录</h2><div class="tablewrap"><table><thead><tr><th>日期</th>'+data.people.map(p=>'<th>'+name(p)+'</th>').join('')+'</tr></thead><tbody>'+dates.reverse().map(d=>'<tr><td>'+button('pick',d,'data-date="'+d+'"')+'</td>'+data.people.map(p=>'<td>'+states[status(p,d)]+'</td>').join('')+'</tr>').join('')+'</tbody></table></div></section>';
 }
 function heat(){
   const [start,end]=range(date,'year');
   return '<section class="panel"><h2>'+start.slice(0,4)+' 年学习热力图</h2>'+data.people.map(p=>{
    let cells='';for(let d=start;d<=end;d=shift(d,1)){const r=record(p,d),v=r?.minutes;cells+='<button class="heatcell '+(d>today()?'future':v==null?status(p,d):v===0?'zero':'level'+Math.min(4,Math.ceil(v/15)))+'" data-act="heat" data-date="'+d+'" title="'+d+' · '+states[status(p,d)]+' · '+value(v)+' 分钟" aria-label="'+d+' '+value(v)+' 分钟" '+(d>today()?'disabled':'')+'></button>';}
    const off=(new Date(start).getUTCDay()+6)%7;return '<h3>'+name(p)+'</h3><div class="heatscroll"><div class="heat p'+p.slot+'">'+('<i></i>'.repeat(off))+cells+'</div></div>';
   }).join('')+'<small>颜色从浅到深表示 1–15、16–30、31–45、46 分钟以上。空心格为未知，灰色实心格为已返回 0 分钟。</small></section>';
 }
 function settings(){
   const me=uidOf();
   return '<section class="panel"><h2>我的资料</h2><form id="nick"><label>显示昵称<input name="name" required maxlength="64" value="'+esc(me.nickname)+'"></label><button>保存昵称</button></form></section><section class="panel"><h2>导出双方历史</h2><p>导出全部已归档日期和状态。缺失字段保留空白。</p>'+button('xlsx','Excel 工作簿')+' '+button('csv','CSV 表格')+'</section>';
 }
 function photoPanel(){
   if(!importing)return '';
   return '<section class="panel" id="photo-panel"><h2>导入到 '+esc(uidOf().nickname)+'</h2><label>选择「我的学习」截图<input id="photo-file" type="file" accept="image/*" '+(busy?'disabled':'')+'></label>'+(picture?'<details><summary>查看原图</summary><img style="width:100%" src="'+esc(picture)+'" alt="本次选择的截图"></details>':'')+(draft?'<form id="photo-confirm"><label>学习日期<input type="date" name="day" required min="2000-01-01" max="'+today()+'" value="'+esc(draft.day)+'"></label><label>今日学习＆复习（词）<input type="number" name="total" min="0" max="100000" required value="'+esc(draft.total)+'"></label><label>今日时长（分钟）<input type="number" name="minutes" min="0" max="1440" required value="'+esc(draft.minutes)+'"></label><small>请核对截图所属日期。同一天再次保存会更新该日记录。</small><button '+(busy?'disabled':'')+'>确认保存</button></form>':'')+'</section>';
 }
 function paint(){
   if(!uid)return;
   root.innerHTML='<div class="wrap"><header><a href="/">← 原网站</a><span>北京时间 · 04:00 换日</span></header><div class="title"><h1>双人学习档案</h1>'+(data?button('photo','从截图导入','class="primary"'):'')+'</div><nav aria-label="学习档案导航">'+['首页','历史','统计','设置'].map(t=>button('tab',t,'data-tab="'+t+'" aria-pressed="'+(tab===t)+'"')).join('')+'</nav><p role="status" class="message" '+(!msg?'hidden':'')+'>'+esc(msg)+'</p>'+(data?photoPanel():'')+(!data?(msg?button('reload','重新加载'):'正在读取档案…'):(tab!=='设置'?dateControl():'')+(tab==='首页'?personCards()+chart():tab==='历史'?dayList():tab==='统计'?'<div class="period">'+[['week','周度'],['month','月度'],['year','年度'],['all','累计']].map(([k,t])=>button('period',t,'data-period="'+k+'" aria-pressed="'+(k===period)+'"')).join('')+'</div>'+personCards(true)+'<p class="sub">仅合计截至所选日已归档的数值。缺失字段不计入合计，未知日期会中断已确认的连续天数。</p>'+heat():settings()))+'<footer>— 表示接口未提供该项。旧网站手填记录可从「原网站」查看。</footer></div>';
 }
 async function perform(fn){
    if(busy)return;const turn=version;busy=true;msg='';paint();
    try {const message=await fn();const d=await api('view');if(turn===version){renderData(d);msg=message;}}
    catch(e){if(turn===version)msg=e.message;}finally{if(turn===version){busy=false;paint();}}
 }
 function download(format){
   const rows=[['学习日期','昵称','状态','学习时长（分钟）','学习＆复习词数']];
   const dates=[...new Set([...data.days.map(r=>r.day),...data.failedDays.map(r=>r.day)])].sort();
   for(const d of dates)for(const p of data.people){const r=record(p,d);rows.push([d,p.nickname,states[status(p,d)],...fields.map(f=>r?.[f]??null)]);}
   const url=URL.createObjectURL(format==='csv'?csv(rows):workbook(rows)),a=document.createElement('a');a.href=url;a.download='双人学习档案-'+today()+'.'+format;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
 }
 root.addEventListener('click',e=>{
   const b=e.target.closest('[data-act]');if(!b||busy)return;const a=b.dataset.act;
   if(a==='tab'){importing=false;tab=b.dataset.tab;msg='';}
   if(a==='period')period=b.dataset.period;
   if(a==='prev'&&date>'2000-01-01')date=shift(date,-1);
   if(a==='next'&&date<today())date=shift(date,1);
   if(a==='pick'||a==='heat'){date=b.dataset.date;if(a==='heat')tab='历史';}
   if(a==='csv'||a==='xlsx')return download(a);
   if(a==='reload')return perform(async()=>'档案已读取');
   if(a==='photo')importing=true;
   paint();
 });
 root.addEventListener('change',async e=>{
   if(e.target.id==='photo-file'){
     const file=e.target.files[0];if(!file||busy)return;const turn=version;
     URL.revokeObjectURL(picture);picture=URL.createObjectURL(file);draft=null;busy=true;msg='正在识别今日数据…';paint();
     let values={minutes:'',total:''},notice='已识别，请核对日期和数字。';
     try{values=await readPhoto(file);}catch{notice='无法可靠识别，请对照原图填写数字。';}
     if(turn===version){busy=false;draft={...values,day:today()};msg=notice;paint();}return;
   }
   if(e.target.id==='date'&&e.target.value>='2000-01-01'&&e.target.value<=today())date=e.target.value;
   if(e.target.id==='metric')metric=Number(e.target.value);
   if(e.target.id==='kind')kind=e.target.value;
   if(['date','metric','kind'].includes(e.target.id))paint();
 });
 root.addEventListener('submit',e=>{
   e.preventDefault();const f=e.target,v=Object.fromEntries(new FormData(f));
   if(f.matches('#nick'))return perform(async()=>{await api('nickname',v);return '昵称已保存';});
   if(f.matches('#photo-confirm')){
     draft={day:v.day,total:v.total,minutes:v.minutes};
     return perform(async()=>{
       const {error}=await client.rpc('save_archive_photo',{day_key:v.day,words:Number(v.total),duration:Number(v.minutes)});
       if(error)throw Error('保存失败，请重试：'+error.message);
       date=v.day;draft=null;importing=false;tab='首页';URL.revokeObjectURL(picture);picture='';return '已保存 '+date+' 的截图统计';
     });
   }
 });
}
