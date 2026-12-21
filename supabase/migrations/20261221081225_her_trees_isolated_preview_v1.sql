create schema if not exists her_preview;
revoke all on schema her_preview from public,anon,authenticated;
create table her_preview.saves(
 who uuid primary key references auth.users(id) on delete cascade,
 solo jsonb, party jsonb, room text, updated timestamptz not null default now()
);
create table her_preview.rooms(
 code text primary key, channel uuid not null default gen_random_uuid(), seed jsonb not null default '{}',
 created timestamptz not null default now(), updated timestamptz not null default now(), rev int not null default 0
);
create table her_preview.seats(
 code text references her_preview.rooms on delete cascade,
 seat smallint check (seat between 0 and 5), actor text not null, nickname text not null,
 seen timestamptz not null, primary key(code,seat),unique(code,actor)
);
create table her_preview.events(
 code text references her_preview.rooms on delete cascade, seq int, nonce uuid not null, payload jsonb not null,
 primary key(code,seq),unique(code,nonce)
);
alter table her_preview.rooms enable row level security;
alter table her_preview.seats enable row level security;
alter table her_preview.saves enable row level security;
alter table her_preview.events enable row level security;
revoke all on all tables in schema her_preview from public,anon,authenticated;
create or replace function public.her_preview_v1(a jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 u uuid:=auth.uid(); op text:=a->>'op'; c text:=upper(a->>'code'); token text:=a->>'token';
 actor_id text; nick text; s int; r her_preview.rooms; obj jsonb; counter int; t timestamptz:=clock_timestamp();
 payload jsonb:=a->'event'; n uuid; ms bigint; account her_preview.saves;
begin
 if octet_length(a::text)>12500 then raise exception 'Dữ liệu quá lớn';end if;
 if u is not null then
   select nullif(trim(w.display_name),'') into nick from doodly.account_wallets l join doodly.wallets w on w.hash=l.wallet_hash where l.user_id=u;
 end if;
 if op in ('profile','save') then
   if u is null then raise exception 'Cần đăng nhập Doodly'; end if;
   if op='save' then
     if jsonb_typeof(a->'value') is distinct from 'object' or a->>'slot' not in ('solo','party') then raise exception 'Dữ liệu không hợp lệ';end if;
     insert into her_preview.saves as old(who,solo,party) values(u,case when a->>'slot'='solo' then a->'value' end,case when a->>'slot'='party' then a->'value' end)
     on conflict(who) do update set solo=coalesce(excluded.solo,old.solo),party=coalesce(excluded.party,old.party),updated=t;
     return '{"ok":true}';
   end if;
   select * into account from her_preview.saves where who=u;
   return jsonb_build_object('id',u,'name',coalesce(nick,'Doodly'),'solo',account.solo,'party',account.party,'recent',account.room);
 end if;
 if token is null or token !~ '^[a-f0-9]{64}$' then raise exception 'Phiên không hợp lệ';end if;
 actor_id:=coalesce(u::text,encode(sha256(convert_to(token,'UTF8')),'hex'));
 nick:=left(coalesce(nick,nullif(trim(a->>'name'),''),'Khách'),20);
 if op='create' then
   delete from her_preview.rooms where updated<t-interval '2 days';
   c:=upper(left(replace(gen_random_uuid()::text,'-',''),12));
   insert into her_preview.rooms(code,seed) values(c,case when jsonb_typeof(a->'seed')='object' then a->'seed' else '{}'::jsonb end);
 end if;
 select * into r from her_preview.rooms where code=c and updated>t-interval '2 days' for update;
 if not found then raise exception 'Phòng không tồn tại hoặc đã hết hạn';end if;
 select seat,nickname into s,nick from her_preview.seats where code=c and actor=actor_id;
 if op='leave' then
  delete from her_preview.seats where code=c and actor=actor_id;return '{"left":true}';
 end if;
 if s is null then
  if op not in ('join','create') or op is null then raise exception 'Hãy vào lại phòng';end if;
  delete from her_preview.seats where code=c and seen<t-interval '65 seconds';
  select i into s from generate_series(0,5) i where not exists(select from her_preview.seats where code=c and seat=i) order by i limit 1;
  if s is null then raise exception 'Phòng đã đủ 6 người';end if;
  nick:=left(coalesce(nullif(trim(a->>'name'),''),'Khách'),20);
  if u is not null then
   select coalesce(nullif(trim(w.display_name),''),'Doodly') into nick from doodly.account_wallets l join doodly.wallets w on w.hash=l.wallet_hash where l.user_id=u;
   nick:=left(coalesce(nick,'Doodly'),20);
  end if;
  insert into her_preview.seats values(c,s,actor_id,nick,t);
 else
  update her_preview.seats set seen=t where code=c and actor=actor_id and seen<t-interval '10 seconds';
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
  if not exists(select from her_preview.events where code=c and nonce=n) then
    r.rev:=r.rev+1;
    insert into her_preview.events values(c,r.rev,n,obj||jsonb_build_object('ms',ms,'seat',s,'seq',r.rev));
    update her_preview.rooms set rev=r.rev,updated=t where code=c;
  end if;
 end if;
 counter:=greatest(0,coalesce((a->>'since')::int,0));
 return jsonb_build_object('code',c,'me',s,'ms',ms,'channel',r.channel,'rev',r.rev,
  'seed',case when op in ('join','create') then r.seed end,
  'members',(select jsonb_agg(jsonb_build_array(seat,nickname) order by seat) from her_preview.seats where code=c and seen>t-interval '65 seconds'),
  'events',coalesce((select jsonb_agg(payload order by seq) from her_preview.events where code=c and seq>counter),'[]'::jsonb));
end;$$;
revoke all on function public.her_preview_v1(jsonb) from public;
grant execute on function public.her_preview_v1(jsonb) to anon,authenticated;
notify pgrst,'reload schema';