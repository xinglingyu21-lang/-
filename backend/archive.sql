begin;
create schema study_archive;
revoke all on schema study_archive from public,anon,authenticated;
grant usage on schema study_archive to service_role;
create table study_archive.people (
  id uuid primary key references auth.users(id), slot smallint unique not null check(slot in (1,2)),
  nickname text not null check(char_length(nickname) between 1 and 64),
  source_id text unique check(source_id ~ '^[1-9][0-9]{0,18}$')
);
insert into study_archive.people(id,slot,nickname)
select user_id, case user_name when '小钰' then 1 else 2 end,user_name from public.study_members where user_name in ('小钰','小娜');
do $$begin if (select count(*) from study_archive.people)<>2 then raise exception 'Expected both existing members'; end if;end$$;
create table study_archive.runs (
 id bigint generated always as identity primary key, person uuid not null references study_archive.people,
 started timestamptz not null default clock_timestamp(), finished timestamptz,
 status text not null default 'running', reason text, changed integer not null default 0,
 first_day date, last_day date, attempt_day date not null default (((now() at time zone 'Asia/Shanghai')-interval '4 hour')::date)
);
create index on study_archive.runs(person,id desc);
create table study_archive.days (
 person uuid not null references study_archive.people, day date not null, minutes integer check(minutes>=0),
 total integer check(total>=0), learned integer check(learned>=0), reviewed integer check(reviewed>=0),
 state text not null check(state in ('studied','rest','open','partial')), primary key(person,day)
);
alter table study_archive.people enable row level security;
alter table study_archive.days enable row level security;
alter table study_archive.runs enable row level security;
grant select,insert,update on all tables in schema study_archive to service_role;
grant usage on all sequences in schema study_archive to service_role;

create function public.study_archive_rpc(actor uuid, op text, payload jsonb default '{}')
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 p study_archive.people; job study_archive.runs; target uuid; n integer; j bigint; result jsonb; items jsonb;
begin
 if not exists(select 1 from study_archive.people a join public.study_members m on m.user_id=a.id where a.id=actor) then raise exception 'not allowed' using errcode='42501'; end if;
 if op='view' then
 return jsonb_build_object('me',actor,'people',(select jsonb_agg(jsonb_build_object('id',id,'slot',slot,'nickname',nickname,'bound',source_id is not null) order by slot) from study_archive.people),
   'days',coalesce((select jsonb_agg(to_jsonb(d) order by day) from study_archive.days d),'[]'),
   'logs',coalesce((select jsonb_agg(to_jsonb(r) order by id desc) from (select * from study_archive.runs order by id desc limit 100) r),'[]'),
   'failedDays',coalesce((select jsonb_agg(jsonb_build_object('person',person,'day',attempt_day)) from (select distinct person,attempt_day from study_archive.runs where status='failed') f),'[]'));
 end if;
 if op='nickname' then
 update study_archive.people set nickname=trim(payload->>'name') where id=actor; return '{}'; end if;
 if op='bind' then
 update study_archive.people set source_id=payload->>'id' where id=actor and (source_id is null or source_id=payload->>'id');
 if not found then raise exception 'already bound';end if; return '{}'; end if;
 target=(payload->>'person')::uuid;
 select * into strict p from study_archive.people where id=target for update;
 if op='begin' then
 update study_archive.runs set status='failed',finished=now(),reason='上次同步中断，请重试' where person=target and status='running' and started<now()-interval '90 seconds';
 if exists(select 1 from study_archive.runs where person=target and status='running') then return jsonb_build_object('busy',true);end if;
 insert into study_archive.runs(person) values(target) returning id into j;
 return jsonb_build_object('job',j,'source',p.source_id);
 end if;
 select * into strict job from study_archive.runs where person=target and id=(payload->>'job')::bigint and status='running' for update;
 if op='fail' then update study_archive.runs set status='failed',reason=left(payload->>'reason',180),finished=now() where id=job.id;return '{}'; end if;
 if op<>'finish' or p.source_id is null then raise exception 'invalid action';end if;
 items=payload->'rows';
 with incoming as (
   select * from jsonb_to_recordset(items) as r(date date,minutes integer,total integer,learned integer,reviewed integer,state text)
 ), merged as (
   select r.date,coalesce(r.minutes,old.minutes) minutes,coalesce(r.total,old.total) total,
          coalesce(r.learned,old.learned) learned,coalesce(r.reviewed,old.reviewed) reviewed,r.state
   from incoming r left join study_archive.days old on old.person=target and old.day=r.date
 )
 insert into study_archive.days as d(person,day,minutes,total,learned,reviewed,state)
 select target,m.date,m.minutes,m.total,m.learned,m.reviewed,
   case when greatest(m.minutes,m.total,m.learned,m.reviewed)>0 then 'studied'
        when m.minutes=0 and m.learned=0 and m.reviewed=0 then
          case when m.date<job.attempt_day then 'rest' else 'open' end
        else m.state end
 from merged m
 on conflict(person,day) do update set minutes=excluded.minutes,total=excluded.total,learned=excluded.learned,reviewed=excluded.reviewed,state=excluded.state
 where (d.minutes,d.total,d.learned,d.reviewed,d.state) is distinct from (excluded.minutes,excluded.total,excluded.learned,excluded.reviewed,excluded.state);
 get diagnostics n=row_count;
 update study_archive.runs set finished=now(),status='ok',changed=n,first_day=(select min((x->>'date')::date) from jsonb_array_elements(items) x),
 last_day=(select max((x->>'date')::date) from jsonb_array_elements(items) x) where id=job.id;
 return jsonb_build_object('changed',n);
end $$;
revoke all on function public.study_archive_rpc(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.study_archive_rpc(uuid,text,jsonb) to service_role;
commit;
