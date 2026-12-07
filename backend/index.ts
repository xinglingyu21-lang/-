// @ts-nocheck
import { getSource } from './source.mjs';
const base = Deno.env.get('SUPABASE_URL'), key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
const headers = {'access-control-allow-origin':'https://xlygnn.icu','access-control-allow-headers':'authorization, apikey, content-type, x-client-info','access-control-allow-methods':'POST, OPTIONS','cache-control':'no-store','content-type':'application/json','vary':'Origin'};
function reply(value,status=200) { return new Response(JSON.stringify(value),{status,headers}); }
Deno.serve(async req=>{
  if (req.method==='OPTIONS') return new Response(null,{status:204,headers});
  if(req.method!=='POST') return reply({error:'仅支持手动请求'},405);
  const token=req.headers.get('authorization');
  if(!token?.startsWith('Bearer ')) return reply({error:'请先登录原网站'},401);
  try {
    const auth=await fetch(base+'/auth/v1/user',{headers:{apikey:key,Authorization:token}});
    if(!auth.ok) return reply({error:'登录已失效'},401);
    const {id:actor}=await auth.json();
    async function rpc(op,payload={}) {
      const res=await fetch(base+'/rest/v1/rpc/study_archive_rpc',{method:'POST',headers:{apikey:key,Authorization:'Bearer '+key,'content-type':'application/json'},body:JSON.stringify({actor,op,payload})});
      if(!res.ok) {
        const e=await res.json().catch(()=>({}));
        if(e.code==='42501') throw Error('仅限本站两位成员');
        if(e.code==='23505') throw Error('此 ID 已被绑定');
        if(e.message==='already bound') throw Error('该账号已有绑定，无法合并不同来源');
        throw Error('数据库请求失败，请重试');
      }
      return res.json();
    }
    const {action,id,name,person,checkDay,minutes,learned,reviewed}=await req.json();
    const view=await rpc('view');
    if(action==='view') return reply(view);
    if(action==='nickname') {
      if(typeof name!=='string'||!name.trim()||[...name.trim()].length>64||/[\u0000-\u001f\u007f]/u.test(name)) return reply({error:'昵称须为 1 至 64 个字符'},400);
      return reply(await rpc('nickname',{name}));
    }
    if(action==='preview'||action==='bind') {
      const rows=await getSource(id);
      if(action==='preview') return reply({rows});
      const match=rows.find(r=>r.date===checkDay);
      if(!match || match.state!=='studied' || [match.minutes,match.learned,match.reviewed].some(v=>v==null) || match.minutes!==minutes || match.learned!==learned || match.reviewed!==reviewed) return reply({error:'核对日的时长、新学或复习与来源不一致，绑定未保存'},400);
      return reply(await rpc('bind',{id}));
    }
    if(action!=='sync') return reply({error:'未知请求'},400);
    const targets=view.people.filter(p=>person==null||p.id===person);
    if(!targets.length) return reply({error:'未知成员'},400);
    async function sync(p) {
      const target={person:p.id};
      const job=await rpc('begin',target);
      if(job.busy)return {...target,status:'busy',reason:'同步正在进行'};
      const args={...target,job:job.job};
      try {
        if(!job.source)throw Error('尚未绑定不背 ID');
        const rows=await getSource(job.source);
        const result=await rpc('finish',{...args,rows});
        return {...target,status:'ok',...result};
      } catch(e) {
        await rpc('fail',{...args,reason:e.message});
        return {...target,status:'failed',reason:e.message};
      }
    }
    return reply({results:await Promise.all(targets.map(p=>sync(p).catch(()=>({person:p.id,status:'failed',reason:'保存失败，请重试'}))))});
  }catch(e){return reply({error:e.message||'请求失败'},e.message==='仅限本站两位成员'?403:400);}
});
