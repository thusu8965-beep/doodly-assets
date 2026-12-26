-- Preserve v1 for tabs still open during rollout. Only room members get the
-- random notification topic. Realtime is advisory; v1 still validates each write.
alter table pool_club.rooms
 add column channel uuid not null default gen_random_uuid(),
 add column previous_game jsonb,
 add column motion_rev int,
 add column started_ms bigint;
create function public.pool_club_v2(a jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 op text:=a->>'op'; old_row pool_club.rooms; r pool_club.rooms;
 data jsonb; t bigint; start_ms bigint; deadline bigint; topic text;
begin
 if op in ('shot','leave') then
  select * into old_row from pool_club.rooms where code=a->>'code' for update;
 end if;
 data:=public.pool_club_v1(a);
 if op not in ('create','join','leave','chat','state','again','shot') then return data; end if;
 if op='leave' then
  topic:=old_row.channel::text;
 else
  select * into strict r from pool_club.rooms where code=data->>'code';
  topic:=r.channel::text;
  t:=floor(extract(epoch from clock_timestamp())*1000);
  if op='shot' then
   -- Count time already spent on the server toward shot animation.
   start_ms:=greatest(t-3000,least(t,coalesce((a->>'started')::bigint,t)),
                     floor(extract(epoch from old_row.ready)*1000)::bigint);
   deadline:=start_ms+least(21000,greatest(260,(a->>'duration')::int));
   update pool_club.rooms set previous_game=old_row.game,started_ms=start_ms,
       motion_rev=rev,ready=to_timestamp(deadline/1000.0)
     where code=r.code returning * into r;
  end if;
  data:=data||jsonb_build_object('channel',topic,'serverMs',t,'readyMs',floor(extract(epoch from r.ready)*1000));
  if r.motion_rev=r.rev and data ? 'g' then
   data:=data||jsonb_build_object('startedMs',r.started_ms);
   if (a->>'since') is null and r.ready>clock_timestamp() then
    data:=data||jsonb_build_object('previous',r.previous_game);
   end if;
  end if;
 end if;
 if op in ('join','shot','again','leave','chat') then
  begin
   perform realtime.send(jsonb_build_object('kind','refresh','rev',r.rev,'msgId',r.msg_id),'signal','pool-'||topic,false);
  exception when others then null; -- periodic state reads also repair missed notifications
  end;
 end if;
 return data;
end $$;
revoke all on function public.pool_club_v2(jsonb) from public;
grant execute on function public.pool_club_v2(jsonb) to anon,authenticated;
