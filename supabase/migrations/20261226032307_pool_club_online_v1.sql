-- Pool tables are private. Only the game engine may commit a simulation.
create schema pool_club;
revoke all on schema pool_club from public,anon,authenticated;
create table pool_club.engine (digest text primary key);
create table pool_club.players(
 actor text primary key, nickname text not null, coins int not null default 450,
 rating int not null default 1000, w int not null default 0,l int not null default 0,
 items text[] not null default array['ash','green','plain'],
 equip jsonb not null default '{"cue":"ash","felt":"green","fx":"plain"}',
 touched timestamptz not null default now()
);
create table pool_club.rooms(
 code text primary key, ids text[] not null, game jsonb not null,
 rev int not null default 1, round_no int not null default 1,
 last_shot jsonb, ready timestamptz not null default now(),
 seen jsonb not null default '{}', touched timestamptz not null default now(),
 messages jsonb not null default '[]', msg_id bigint not null default 0
);
alter table pool_club.players enable row level security;
alter table pool_club.rooms enable row level security;
alter table pool_club.engine enable row level security;
revoke all on all tables in schema pool_club from public,anon,authenticated;
create index pool_idle on pool_club.rooms(touched);
create index pool_rank on pool_club.players(rating desc) where w+l>0;
select cron.schedule('pool-cleanup','*/2 * * * *',$job$
 delete from pool_club.rooms where touched<now()-interval '5 minutes';
 delete from pool_club.players where actor like 'g:%' and touched<now()-interval '30 days' and w+l=0;
$job$);

create function public.pool_club_v1(a jsonb) returns jsonb
language plpgsql security definer set search_path='' as $body$
declare
 op text:=a->>'op'; c text:=a->>'code'; uid uuid:=auth.uid();
 who text; nick text; idx int; t timestamptz:=clock_timestamp();
 r pool_club.rooms; p pool_club.players; msg text; item text; cost int; kind text;
 members jsonb; winner int; n int; data jsonb; delay_ms int;
begin
 if length(a::text)>24000 or coalesce(a->>'token','')!~'^[0-9a-f]{48}$' then raise exception 'Phiên không hợp lệ'; end if;
 who:=coalesce(uid::text,'g:'||encode(sha256(convert_to(a->>'token','UTF8')),'hex'));
 if op in ('create','shot','again') and not exists (
  select from pool_club.engine where digest=encode(sha256(convert_to(a->>'engine','UTF8')),'hex')
 ) then raise exception 'Cần máy chủ bi-a'; end if;
 if op='rank' then
  return coalesce((select jsonb_agg(to_jsonb(q)) from (
    select nickname as name,rating,w,l from pool_club.players where w+l>0 order by rating desc,w desc,nickname limit 30
  ) q),'[]'::jsonb);
 end if;
 if op in ('me','name','equip','create','join') then
  if uid is not null then
   select nullif(trim(w.display_name),'') into nick from doodly.account_wallets l join doodly.wallets w on w.hash=l.wallet_hash where l.user_id=uid;
  else nick:=nullif(trim(a->>'name'),''); end if;
  nick:=left(coalesce(nick,'Cơ thủ'),18);
  insert into pool_club.players(actor,nickname) values(who,nick)
   on conflict(actor) do update set touched=t,nickname=case when uid is not null or op='name' then excluded.nickname else pool_club.players.nickname end
   returning * into p;
  if op='equip' then
   item:=a->>'item';
   select k,v into kind,cost from (values
    ('cue','ash',0),('cue','jade',120),('cue','royal',240),
    ('felt','green',0),('felt','blue',150),('felt','red',200),
    ('fx','plain',0),('fx','gold',90),('fx','ice',130)
   ) shop(k,i,v) where i=item;
   if kind is null then raise exception 'Vật phẩm không tồn tại'; end if;
   if item=any(p.items) then cost:=0; else p.items:=array_append(p.items,item); end if;
   if p.coins<cost then raise exception 'Chưa đủ xu bi-a'; end if;
   update pool_club.players set coins=coins-cost,items=p.items,equip=jsonb_set(equip,array[kind],to_jsonb(item)) where actor=who returning * into p;
  end if;
  if op in ('me','name','equip') then
   return jsonb_build_object('account',uid is not null,'p',(to_jsonb(p)-'actor'-'touched'-'nickname')||jsonb_build_object('name',p.nickname));
  end if;
 end if;
 if op='create' then
  if (select count(*) from pool_club.rooms where ids[1]=who and touched>t-interval '5 minutes')>=5 then raise exception 'Bạn đang có nhiều phòng mở'; end if;
  loop
   c:=(100000+floor(random()*900000)::int)::text;
   insert into pool_club.rooms(code,ids,game) values(c,array[who],a->'g') on conflict do nothing returning * into r;
   exit when found;
  end loop;
 else
  select * into r from pool_club.rooms where code=c and touched>=t-interval '5 minutes' for update;
  if not found then raise exception 'Phòng đã đóng'; end if;
 end if;
 idx:=array_position(r.ids,who);
 if op='join' and idx is null then
  if cardinality(r.ids)>=(r.game->>'size')::int then raise exception 'Phòng đã đủ người'; end if;
  r.ids:=array_append(r.ids,who);idx:=cardinality(r.ids);r.rev:=r.rev+1;
 end if;
 if idx is null then raise exception 'Bạn chưa tham gia'; end if;
 if op='leave' then
  if idx=1 or cardinality(r.ids)=(r.game->>'size')::int then delete from pool_club.rooms where code=c;
  else update pool_club.rooms set ids=array_remove(ids,who),rev=rev+1,seen=seen-who where code=c; end if;
  return '{}';
 elsif op='chat' then
  msg:=trim(regexp_replace(a->>'text','[[:cntrl:]]+',' ','g'));
  if coalesce(length(msg),0) not between 1 and 240 then raise exception 'Tin nhắn cần từ 1 đến 240 ký tự'; end if;
  if exists(select from jsonb_array_elements(r.messages) e where (e->>'seat')::int=idx-1 and (e->>'at')::timestamptz>t-interval '450 milliseconds') then raise exception 'Bạn gửi quá nhanh'; end if;
  select nickname into nick from pool_club.players where actor=who;
  r.msg_id:=r.msg_id+1;
  r.messages:=r.messages||jsonb_build_object('id',r.msg_id,'at',t,'seat',idx-1,'name',nick,'body',msg);
  if jsonb_array_length(r.messages)>50 then r.messages:=r.messages-0;end if;
 elsif op in ('shot','again') then
  if r.rev is distinct from (a->>'rev')::int or r.ready>t then raise exception 'Hãy chờ bàn đồng bộ'; end if;
  if op='again' then
   if idx<>1 or r.game->>'winner' is null then raise exception 'Chỉ chủ phòng được mở ván tiếp';end if;
   r.round_no:=r.round_no+1;r.last_shot:=null;
  else
   if cardinality(r.ids)<>(r.game->>'size')::int or r.game->>'winner' is not null or
     (r.game->'order'->>((r.game->>'turn')::int))::int<>idx-1 then raise exception 'Chưa đến lượt bạn'; end if;
   delay_ms:=least(21000,greatest(260,(a->>'duration')::int));
   r.ready:=t+delay_ms*interval '1 millisecond';
   r.last_shot:=jsonb_build_object('action',a->'action','by',idx-1);
   winner:=(a->'g'->>'winner')::int;
   if winner is not null then
    for n in 1..cardinality(r.ids) loop
     if (n-1)%2=winner then
      update pool_club.players set w=w+1,rating=rating+16,coins=coins+80 where actor=r.ids[n];
     else
      update pool_club.players set l=l+1,rating=greatest(0,rating-16),coins=coins+20 where actor=r.ids[n];
     end if;
    end loop;
   end if;
  end if;
  r.game:=a->'g';r.rev:=r.rev+1;
 elsif op not in ('create','join','state') then raise exception 'Thao tác không hợp lệ';
 end if;
 if op<>'state' or coalesce((r.seen->>who)::timestamptz,t-interval '30 seconds')<t-interval '6 seconds' then
  r.seen:=jsonb_set(r.seen,array[who],to_jsonb(t));
  update pool_club.rooms set ids=r.ids,game=r.game,rev=r.rev,round_no=r.round_no,last_shot=r.last_shot,
    ready=r.ready,seen=r.seen,touched=t,messages=r.messages,msg_id=r.msg_id where code=c;
 end if;
 data:=jsonb_build_object('code',c,'msgId',r.msg_id,'messages',case when (a->>'after')::bigint=r.msg_id then null else r.messages end);
 if op='chat' then return data; end if;
 select jsonb_agg(jsonb_build_object('name',nickname,'equip',equip,'here',coalesce((r.seen->>actor)::timestamptz>t-interval '18 seconds',false)) order by array_position(r.ids,actor))
 into members from pool_club.players where actor=any(r.ids);
 data:=data||jsonb_build_object('rev',r.rev,'me',idx-1,'players',members,'round',r.round_no);
 if op='state' and (a->>'since')::int=r.rev then return data;end if;
 return data||jsonb_build_object('g',r.game,'last',r.last_shot);
end $body$;
revoke all on function public.pool_club_v1(jsonb) from public;
grant execute on function public.pool_club_v1(jsonb) to anon,authenticated;
