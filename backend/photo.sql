begin;
alter table study_archive.days add column if not exists record_source text;
create or replace function public.save_archive_photo(day_key date, words integer, duration integer)
returns void language plpgsql security definer set search_path='' as $$
declare who uuid := auth.uid();
begin
 if not exists(select 1 from study_archive.people p join public.study_members m on m.user_id=p.id where p.id=who) then raise exception '仅限本站成员' using errcode='42501'; end if;
 if day_key is null or day_key<date '2000-01-01' or day_key>((now() at time zone 'Asia/Shanghai')-interval '4 hour')::date or words is null or words not between 0 and 100000 or duration is null or duration not between 0 and 1440 then raise exception '日期、词数或时长无效';end if;
 insert into study_archive.days(person,day,total,minutes,state,record_source) values(who,day_key,words,duration,case when words>0 or duration>0 then 'studied' when day_key=((now() at time zone 'Asia/Shanghai')-interval '4 hour')::date then 'open' else 'rest' end,'screenshot')
 on conflict(person,day) do update set total=excluded.total,minutes=excluded.minutes,state=excluded.state,record_source=excluded.record_source;
end $$;
revoke all on function public.save_archive_photo(date,integer,integer) from public,anon;
grant execute on function public.save_archive_photo(date,integer,integer) to authenticated;
commit;
