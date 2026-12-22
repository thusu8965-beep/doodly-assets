-- New online rooms only. Keep legacy saves and active v1 rooms unchanged.
create schema her_lobby;
revoke all on schema her_lobby from public,anon,authenticated;
grant usage on schema her_lobby to anon,authenticated;
create table her_lobby.rooms (
 like her_preview.rooms including all,
 owner_id text not null, title text not null, listed boolean not null default false,
 locked boolean not null default false, listing uuid unique not null default gen_random_uuid()
);
create table her_lobby.seats(like her_preview.seats including all,
 foreign key(code) references her_lobby.rooms on delete cascade,
 arrived timestamptz not null default clock_timestamp());
create table her_lobby.events(like her_preview.events including all,
 foreign key(code) references her_lobby.rooms on delete cascade);
alter table her_lobby.rooms enable row level security;
alter table her_lobby.seats enable row level security;
alter table her_lobby.events enable row level security;
revoke all on all tables in schema her_lobby from public,anon,authenticated;

create function her_lobby.prune() returns void language plpgsql set search_path='' as $$
declare k text;
begin
 for k in select code from her_lobby.rooms r where not exists
  (select from her_lobby.seats s where s.code=r.code and seen>=now()-interval '90 seconds')
  for update skip locked
 loop
  delete from her_lobby.rooms where code=k and not exists
    (select from her_lobby.seats where code=k and seen>=now()-interval '90 seconds');
 end loop;
end;$$;
revoke all on function her_lobby.prune() from public,anon,authenticated;
create extension if not exists pg_cron;
select cron.schedule('her-lobby-expire','* * * * *','select her_lobby.prune()');

create function her_lobby.dispatch(a jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 u uuid:=auth.uid(); op text:=a->>'op'; c text:=upper(a->>'code'); token text:=a->>'token';
 actor_id text; nick text; s int; r her_lobby.rooms; obj jsonb; counter int; t timestamptz:=clock_timestamp();
 payload jsonb:=a->'event'; n uuid; ms bigint; next_owner text;
 label_text text:=left(nullif(btrim(regexp_replace(a->>'title','[[:cntrl:]]',' ','g')),''),40);
begin
 if octet_length(a::text)>12500 or op is null or op not in ('list','create','join','post','sync','leave','manage','close') then raise exception 'Yêu cầu không hợp lệ';end if;
 if token is null or token !~ '^[a-f0-9]{64}$' then raise exception 'Phiên không hợp lệ';end if;
 actor_id:=coalesce(u::text,encode(sha256(convert_to(token,'UTF8')),'hex'));
 if op='list' then
  return jsonb_build_object('rooms',coalesce((select jsonb_agg(row_to_json(q)) from (
    select l.listing as id,l.title,count(*) as players,l.locked
    from her_lobby.rooms l join her_lobby.seats x on x.code=l.code
    where l.listed and x.seen>=t-interval '90 seconds'
    group by l.code order by l.locked,count(*)=6,l.created desc limit 60
  ) q),'[]'::jsonb));
 end if;
 if op='create' then
  c:=upper(left(replace(gen_random_uuid()::text,'-',''),12));
  insert into her_lobby.rooms(code,seed,owner_id,title,listed)
   values(c,case when jsonb_typeof(a->'seed')='object' then a->'seed' else '{}'::jsonb end,actor_id,
   coalesce(label_text,'Giấc mơ '||right(c,4)),coalesce((a->>'listed')::boolean,false));
 elsif op='join' and a->>'listing' is not null then
  select code into c from her_lobby.rooms where listing=(a->>'listing')::uuid and listed for update;
 end if;
 select * into r from her_lobby.rooms where code=c for update;
 if not found then
  if op in ('sync','post','leave') then return '{"closed":true}';end if;
  raise exception 'Phòng đã đóng hoặc không tồn tại';
 end if;
 t:=clock_timestamp();
 delete from her_lobby.seats where code=c and seen<t-interval '90 seconds';
 select seat,nickname into s,nick from her_lobby.seats where code=c and actor=actor_id;
 if op='leave' then delete from her_lobby.seats where code=c and actor=actor_id; end if;
 if op<>'create' and not exists(select from her_lobby.seats where code=c and actor=r.owner_id) then
  select actor into next_owner from her_lobby.seats where code=c order by arrived,seat limit 1;
  if next_owner is null then
   delete from her_lobby.rooms where code=c;
   return '{"closed":true}';
  end if;
  update her_lobby.rooms set owner_id=next_owner where code=c returning * into r;
 end if;
 if op='leave' then return '{"left":true}';end if;
 if op in ('manage','close') then
  if s is null or r.owner_id<>actor_id then raise exception 'Chỉ chủ phòng có quyền quản lý';end if;
  if op='close' then
   delete from her_lobby.rooms where code=c;return '{"closed":true}';
  end if;
  if label_text is null then raise exception 'Hãy nhập tên phòng'; end if;
  update her_lobby.rooms set title=label_text,listed=coalesce((a->>'listed')::boolean,listed),
   locked=coalesce((a->>'locked')::boolean,locked) where code=c returning * into r;
 end if;
 if s is null then
  if op not in ('join','create') then return '{"closed":true}';end if;
  if r.locked then raise exception 'Chủ phòng đã khóa phòng';end if;
  select i into s from generate_series(0,5) i where not exists(select from her_lobby.seats where code=c and seat=i) order by i limit 1;
  if s is null then raise exception 'Phòng đã đủ 6 người';end if;
  nick:=left(coalesce(nullif(trim(a->>'name'),''),'Khách'),20);
  if u is not null then
   select coalesce(nullif(trim(w.display_name),''),'Doodly') into nick from doodly.account_wallets l join doodly.wallets w on w.hash=l.wallet_hash where l.user_id=u;
   nick:=left(coalesce(nick,'Doodly'),20);
  end if;
  insert into her_lobby.seats(code,seat,actor,nickname,seen) values(c,s,actor_id,nick,t);
 else
  update her_lobby.seats set seen=t where code=c and actor=actor_id and seen<t-interval '10 seconds';
 end if;
 if op in ('create','join') and u is not null then
  insert into her_preview.saves(who,room) values(u,c) on conflict(who) do update set room=c;
 end if;
 ms:=floor(extract(epoch from (t-r.created))*1000);
 if op='post' then
  n:=(a->>'nonce')::uuid;
  if payload ? 'text' then
    obj:=jsonb_build_object('name',nick,'text',left(payload->>'text',220));
  else
    if jsonb_typeof(payload->'i') is distinct from 'number' or not (payload ?& array['x','y','X','Y']) or octet_length(payload::text)>400 then raise exception 'Thao tác không hợp lệ';end if;
    obj:=jsonb_build_object('i',(payload->>'i')::int,'x',(payload->>'x')::real,'y',(payload->>'y')::real,'X',(payload->>'X')::real,'Y',(payload->>'Y')::real,'drag',coalesce((payload->>'drag')::boolean,false));
  end if;
  if not exists(select from her_lobby.events where code=c and nonce=n) then
    r.rev:=r.rev+1;
    insert into her_lobby.events values(c,r.rev,n,obj||jsonb_build_object('ms',ms,'seat',s,'seq',r.rev));
    update her_lobby.rooms set rev=r.rev,updated=t where code=c;
  end if;
 end if;
 counter:=greatest(0,coalesce((a->>'since')::int,0));
 return jsonb_build_object('code',c,'me',s,'ms',ms,'channel',r.channel,'rev',r.rev,
  'lobby',jsonb_build_object('title',r.title,'listed',r.listed,'locked',r.locked,
    'owner',(select seat from her_lobby.seats where code=c and actor=r.owner_id)),
  'seed',case when op in ('join','create') then r.seed end,
  'members',(select jsonb_agg(jsonb_build_array(seat,nickname) order by seat) from her_lobby.seats where code=c ),
  'events',coalesce((select jsonb_agg(e.payload order by seq) from her_lobby.events e where code=c and seq>counter),'[]'::jsonb));
end;$$;
revoke all on function her_lobby.dispatch(jsonb) from public;
grant execute on function her_lobby.dispatch(jsonb) to anon,authenticated;
create function public.her_room_v2(a jsonb) returns jsonb language sql security invoker set search_path='' as $$
 select her_lobby.dispatch(a);
$$;
revoke all on function public.her_room_v2(jsonb) from public;
grant execute on function public.her_room_v2(jsonb) to anon,authenticated;
notify pgrst,'reload schema';
