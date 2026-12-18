-- City Tour. Private relations, no player-writable game state.
create table doodly.city_presence(code text references doodly.city40_rooms(code) on delete cascade, k text, seen timestamptz, primary key(code,k));
create table doodly.city_history(match uuid, uid uuid, city text, mode text, won boolean, score int, xp int, coins int, ended timestamptz default now(),primary key(match,uid));
create index city_history_uid on doodly.city_history(uid,ended desc);
create table doodly.city_invites(sender uuid, receiver uuid, room text references doodly.city40_rooms(code) on delete cascade, sent timestamptz,primary key(sender,receiver));
alter table doodly.city_presence enable row level security;
alter table doodly.city_history enable row level security;
alter table doodly.city_invites enable row level security;
revoke all on doodly.city_presence,doodly.city_history,doodly.city_invites from public,anon,authenticated;
create function doodly.city_cost(lot int,rich boolean) returns int language sql immutable set search_path='' as $$
 select (case when lot%10=3 then 200 else 100+40*(lot/5) end)*case when rich then 2 else 1 end
$$;
create function doodly.city_score(s jsonb,i int) returns int language sql immutable set search_path='' as $$
 select case when (s->'players'->i->>'out')::boolean then -1 else
 (s->'players'->i->>'cash')::int+coalesce(sum(doodly.city_cost(key::int,s->>'mode'='rich')*
 (20+10*(value->>'shops')::int-case when (value->>'pledged')::boolean then 11 else 0 end)/20),0) end::int
 from jsonb_each(s->'lots') where (value->>'owner')::int=i
$$;
create function doodly.city_finish(s jsonb,keys text[]) returns void language plpgsql set search_path='' as $$
declare a record; points int[]:='{}'; peak int; winner boolean; eligible boolean; bonus int; gain int; paid int; n int:=cardinality(keys);
begin
 if s->>'match' is null then return;end if;
 for i in 0..n-1 loop points:=points||doodly.city_score(s,i); end loop;
 if s->>'mode'='team' then
   points:=array[greatest(0,points[1])+greatest(0,points[3]),greatest(0,points[2])+greatest(0,points[4]),greatest(0,points[1])+greatest(0,points[3]),greatest(0,points[2])+greatest(0,points[4])];
 end if;
 select max(v) into peak from unnest(points) v;
 eligible:=(select count(*) from unnest(keys) k where k like 'u:%')>=2 and (s->>'round')::int>=3
    and (extract(epoch from now())*1000-(s->>'started')::bigint)>=120000 and (s->>'mode'<>'team' or n=4);
 for a in select w.user_id,w.wallet_hash,k.ord::int as seat from unnest(keys) with ordinality k(id,ord)
    join doodly.account_wallets w on k.id='u:'||encode(sha256(convert_to(w.user_id::text,'UTF8')),'hex') order by w.user_id loop
   perform 1 from doodly.wallets where hash=a.wallet_hash for update;
   winner:=points[a.seat]=peak;
   select count(*) into paid from doodly.city_history h where h.uid=a.user_id and h.xp>0 and (h.ended at time zone 'Asia/Ho_Chi_Minh')::date=(now() at time zone 'Asia/Ho_Chi_Minh')::date;
   gain:=0;bonus:=0;
   if eligible and paid<5 and coalesce((s->'players'->(a.seat-1)->>'moves')::int,0)>=2 then
     gain:=case when winner then 40 else 20 end;
     bonus:=(case when winner then 10 else 5 end)+case when paid=0 then 10 else 0 end;
   end if;
   insert into doodly.city_history(match,uid,city,mode,won,score,xp,coins) values((s->>'match')::uuid,a.user_id,s->>'city',s->>'mode',winner,points[a.seat],gain,bonus) on conflict do nothing;
   if found and gain>0 then update doodly.wallets set xp=xp+gain,coins=greatest(coins,least(1000000,coins+bonus)) where hash=a.wallet_hash;end if;
 end loop;
end;$$;
create function doodly.city_deal(s jsonb,op text,a jsonb,me int) returns jsonb language plpgsql set search_path='' as $$
declare m jsonb:=s->'market'; origin int:=(s->>'turn')::int; target int; cash int; x int; giver int; receiver int; k text; msg text;
begin
 if op in ('propose','counter') then
  if op='propose' then
   if me<>origin or s->>'phase' not in ('roll','end') then raise exception 'Chưa thể giao dịch';end if;
   target:=(a->>'actor')::int;
   m:=jsonb_build_object('resume',s->'phase','rounds',0);
  else
   if s->>'phase'<>'trade' or me is distinct from (m->>'actor')::int or coalesce((m->>'rounds')::int,0)>=4 then raise exception 'Không thể trả giá';end if;
   target:=(m->>'sender')::int;
   m:=m||jsonb_build_object('rounds',(m->>'rounds')::int+1);
  end if;
  if target is null or target=me or target<0 or target>=jsonb_array_length(s->'players') or (s->'players'->target->>'out')::boolean then raise exception 'Đối tác không hợp lệ';end if;
  m:=m||jsonb_build_object('actor',target,'sender',me,'cash',(a->>'cash')::int);
  foreach k in array array['give','take'] loop
   m:=m||jsonb_build_object(k,case when jsonb_typeof(a->k)='array' then a->k when a->>k is null then '[]'::jsonb else jsonb_build_array((a->>k)::int) end);
  end loop;
 else
  if s->>'phase'<>'trade' or not ((op in ('accept','reject') and me=(m->>'actor')::int) or (op='cancel' and me=(m->>'sender')::int) or op='skip') then raise exception 'Không đúng người phản hồi';end if;
 end if;
 giver:=(m->>'sender')::int;receiver:=(m->>'actor')::int;cash:=(m->>'cash')::int;
 if op in ('propose','counter','accept') then
  if cash is null or cash>(s->'players'->giver->>'cash')::int or -cash>(s->'players'->receiver->>'cash')::int or (m->'give'='[]' and cash<=0) or (m->'take'='[]' and cash>=0) then raise exception 'Kiểm tra xu và tài sản hai bên';end if;
  foreach k in array array['give','take'] loop
   if jsonb_array_length(m->k)>28 or (select count(distinct v::int) from jsonb_array_elements_text(m->k) v)<>jsonb_array_length(m->k) then raise exception 'Danh sách đất không hợp lệ';end if;
   for x in select v::int from jsonb_array_elements_text(m->k) v loop
    if (s->'lots'->x::text->>'owner')::int is distinct from (case when k='give' then giver else receiver end) or (s->'lots'->x::text->>'pledged')::boolean then raise exception 'Sai chủ hoặc đã thế chấp';end if;
   end loop;
  end loop;
 end if;
 if op in ('propose','counter') then
  s:=s||jsonb_build_object('market',m,'phase','trade');msg:=case when op='counter' then 'Đã trả giá' else 'Đã gửi đề nghị' end;
 else
  if op='accept' then
   foreach k in array array['give','take'] loop
    for x in select v::int from jsonb_array_elements_text(m->k) v loop
      s:=jsonb_set(s,array['lots',x::text,'owner'],to_jsonb(case when k='give' then receiver else giver end));
    end loop;
   end loop;
   s:=jsonb_set(s,array['players',giver::text,'cash'],to_jsonb((s->'players'->giver->>'cash')::int-cash));
   s:=jsonb_set(s,array['players',receiver::text,'cash'],to_jsonb((s->'players'->receiver->>'cash')::int+cash));
  end if;
  s:=(s-'market')||jsonb_build_object('phase',m->>'resume');msg:=case when op='accept' then 'Giao dịch thành công' else 'Đã đóng đề nghị' end;
 end if;
 return s||jsonb_build_object('message',msg,'log',(jsonb_build_array(msg)||(s->'log'))-8);
end;$$;
-- All amounts and ownership checks run on the locked room snapshot.
create or replace function doodly.city_market(s jsonb, op text, args jsonb, me int, expired boolean)
returns jsonb language plpgsql set search_path='' as $$
declare
  origin int:=(s->>'turn')::int;
  n int:=jsonb_array_length(s->'players');
  m jsonb:=s->'market';
  phase text:=s->>'phase';
  actor int:=(m->>'actor')::int;
  lot int;
  item jsonb;
  amount int;
  high int;
  leader int;
  target int;
  offer int;
  wanted int;
  bidder int;
  delta int;
  msg text;
begin
  if op='skip' and expired and phase in ('trade','auction') then
    op:=case when phase='trade' then 'reject' else 'pass' end;
    me:=actor;
  end if;
  if phase='auction' and me=actor and op in ('bid','pass') then
    high:=(m->>'high')::int;
    leader:=(m->>'leader')::int;
    lot:=(m->>'lot')::int;
    if op='pass' then
      m:=jsonb_set(m,'{passed}',(m->'passed')||jsonb_build_array(me));
    else
      if coalesce(args->>'bid','') !~ '^[1-9][0-9]{0,7}$' then raise exception 'Giá không hợp lệ.';end if;
      amount:=(args->>'bid')::int;
      if amount<high+10 or amount>(s->'players'->me->>'cash')::int then raise exception 'Giá quá thấp hoặc không đủ xu.';end if;
      high:=amount;
      leader:=me;
      m:=m||jsonb_build_object('high',high,'leader',leader);
    end if;
    for k in 1..n loop
      bidder:=(actor+k)%n;
      if bidder is distinct from leader and not (s->'players'->bidder->>'out')::boolean
         and not (m->'passed' @> jsonb_build_array(bidder)) then
        return s||jsonb_build_object('market',m||jsonb_build_object('actor',bidder));
      end if;
    end loop;
    if leader is not null then
      if (s->'lots') ? lot::text then raise exception 'Đất đã có chủ.';end if;
      s:=jsonb_set(s,array['players',leader::text,'cash'],to_jsonb((s->'players'->leader->>'cash')::int-high));
      s:=jsonb_set(s,array['lots',lot::text],jsonb_build_object('owner',leader,'shops',0,'district',case when lot%10=3 then 8 else lot/5 end));
      msg:=(s->'players'->leader->>'name')||' trúng ô '||lot||' · '||high||' xu';
    else msg:='Không có người mua';end if;
    s:=(s-'market')||'{"phase":"end"}';
  elsif phase='trade' and ((me=actor and op in ('accept','reject')) or (me=origin and op='cancel')) then
    if op='accept' then
      -- While a proposal is pending no other asset operation can run.
      offer:=(m->>'give')::int;
      wanted:=(m->>'take')::int;
      amount:=(m->>'cash')::int;
      if offer is not null then s:=jsonb_set(s,array['lots',offer::text,'owner'],to_jsonb(actor));end if;
      if wanted is not null then s:=jsonb_set(s,array['lots',wanted::text,'owner'],to_jsonb(origin));end if;
      s:=jsonb_set(s,array['players',origin::text,'cash'],to_jsonb((s->'players'->origin->>'cash')::int-amount));
      s:=jsonb_set(s,array['players',actor::text,'cash'],to_jsonb((s->'players'->actor->>'cash')::int+amount));
      msg:='Đã giao dịch với '||(s->'players'->actor->>'name');
    else msg:='Đã đóng đề nghị';end if;
    s:=(s-'market')||jsonb_build_object('phase',m->>'resume');
  elsif me=origin and phase in ('roll','end') and op='propose' then
    if coalesce(args->>'actor','') !~ '^[0-3]$' or coalesce(args->>'cash','') !~ '^-?[0-9]{1,8}$'
       or coalesce(args->>'give','0') !~ '^[0-9]{1,2}$' or coalesce(args->>'take','0') !~ '^[0-9]{1,2}$'
       then raise exception 'Đề nghị không hợp lệ.';end if;
    target:=(args->>'actor')::int;
    amount:=(args->>'cash')::int;
    offer:=(args->>'give')::int;
    wanted:=(args->>'take')::int;
    if target=me or target>=n or (s->'players'->target->>'out')::boolean
      or amount>(s->'players'->origin->>'cash')::int or -amount>(s->'players'->target->>'cash')::int
      or (offer is null and amount<=0) or (wanted is null and amount>=0)
      or (offer is not null and ((s->'lots'->offer::text->>'owner')::int is distinct from origin or coalesce((s->'lots'->offer::text->>'pledged')::boolean,false)))
      or (wanted is not null and ((s->'lots'->wanted::text->>'owner')::int is distinct from target or coalesce((s->'lots'->wanted::text->>'pledged')::boolean,false)))
      then raise exception 'Kiểm tra lại tài sản, đối tác và số dư.';end if;
    m:=jsonb_build_object('actor',target,'cash',amount,'give',offer,'take',wanted,'resume',phase);
    s:=s||jsonb_build_object('market',m,'phase','trade');
    msg:='Đề nghị giao dịch với '||(s->'players'->target->>'name');
  elsif me=origin and phase in ('roll','offer','end') and op in ('pledge','redeem') then
    if coalesce(args->>'lot','') !~ '^[0-9]{1,2}$' then raise exception 'Ô không hợp lệ.';end if;
    lot:=(args->>'lot')::int;
    item:=s->'lots'->lot::text;
    if (item->>'owner')::int is distinct from me or coalesce((item->>'pledged')::boolean,false)<>(op='redeem')
       then raise exception 'Không thể xử lý tài sản này.';end if;
    amount:=doodly.city_cost(lot,s->>'mode'='rich');
    delta:=case when op='pledge' then amount/2 else -amount*11/20 end;
    amount:=(s->'players'->me->>'cash')::int+delta;
    if amount<0 then raise exception 'Không đủ xu chuộc tài sản.';end if;
    s:=jsonb_set(s,array['players',me::text,'cash'],to_jsonb(amount));
    s:=jsonb_set(s,array['lots',lot::text,'pledged'],to_jsonb(op='pledge'));
    if phase='offer' and lot=(s->'players'->me->>'pos')::int then s:=s||'{"phase":"end"}';end if;
    msg:=(case when op='pledge' then 'Thế chấp ô ' else 'Chuộc ô ' end)||lot||' · '||delta||' xu';
  elsif me=origin and phase='offer' and op in ('auction','next') then
    lot:=(s->'players'->me->>'pos')::int;
    if lot%10 in (0,5,7) or (s->'lots') ? lot::text then raise exception 'Không thể mở đấu giá.';end if;
    m:=jsonb_build_object('actor',me,'high',0,'leader',null,'passed','[]'::jsonb,'lot',lot);
    s:=s||jsonb_build_object('market',m,'phase','auction');
    msg:='Đấu giá ô '||lot;
  else raise exception 'Chưa đến lượt hoặc thao tác không hợp lệ.';end if;
  return s||jsonb_build_object('message',msg,'log',(jsonb_build_array((s->'players'->origin->>'name')||' · '||msg)||(s->'log'))-8);
end;
$$;
create or replace function doodly.city_cover(s jsonb, seat int, balance int)
returns jsonb language plpgsql set search_path='' as $$
declare row_lot record;
begin
  if balance>=0 then return s;end if;
  for row_lot in select key,(value->>'shops')::int as levels,doodly.city_cost(key::int,s->>'mode'='rich')/4 as refund
      from jsonb_each(s->'lots') where (value->>'owner')::int=seat and (value->>'shops')::int>0
      order by refund,key::int loop
    for lv in reverse row_lot.levels..1 loop
      s:=jsonb_set(s,array['lots',row_lot.key,'shops'],to_jsonb(lv-1));
      s:=jsonb_set(s,array['players',seat::text,'cash'],to_jsonb((s->'players'->seat->>'cash')::int+row_lot.refund));
      s:=jsonb_set(s,'{log}',(jsonb_build_array('Tự bán một cấp tại ô '||row_lot.key||' · +'||row_lot.refund||' xu')||(s->'log'))-8);
      balance:=balance+row_lot.refund;
      if balance>=0 then return s;end if;
    end loop;
  end loop;
  for row_lot in select key,doodly.city_cost(key::int,s->>'mode'='rich')/2 as loan
      from jsonb_each(s->'lots') where (value->>'owner')::int=seat and not coalesce((value->>'pledged')::boolean,false)
      order by loan,key::int loop
    s:=jsonb_set(s,array['lots',row_lot.key,'pledged'],'true');
    s:=jsonb_set(s,array['players',seat::text,'cash'],to_jsonb((s->'players'->seat->>'cash')::int+row_lot.loan));
    s:=jsonb_set(s,'{log}',(jsonb_build_array('Tự thế chấp ô '||row_lot.key||' · +'||row_lot.loan||' xu')||(s->'log'))-8);
    balance:=balance+row_lot.loan;
    exit when balance>=0;
  end loop;
  return s;
end;
$$;
create function doodly.city_social(u uuid,op text,a jsonb,c text) returns jsonb language plpgsql set search_path='' as $$
declare t uuid; report jsonb;
begin
 if u is null then raise exception 'Hãy đăng nhập Doodly';end if;
 if op='invite' then
  select uid into t from doodly.party_friend_codes where code=(a->>'friend')::uuid;
  if not exists(select from doodly.party_friends_links where accepted and ((sender=u and receiver=t) or (sender=t and receiver=u)))
    or not exists(select from doodly.city40_rooms where code=c and state->>'phase'='lobby' and 'u:'||encode(sha256(convert_to(u::text,'UTF8')),'hex')=any(keys)) then raise exception 'Hãy mời bạn bè từ phòng chờ';end if;
  insert into doodly.city_invites values(u,t,c,now()) on conflict(sender,receiver) do update set room=excluded.room,sent=excluded.sent where doodly.city_invites.sent<now()-interval '20 seconds';
  if not found then raise exception 'Bạn vừa gửi lời mời';end if;
  return '{"ok":true}';
 end if;
 select jsonb_build_object('matches',count(*),'wins',count(*) filter(where won),'earned',coalesce(sum(xp),0),
  'daily',count(*) filter(where xp>0 and (ended at time zone 'Asia/Ho_Chi_Minh')::date=(now() at time zone 'Asia/Ho_Chi_Minh')::date),
  'maps',count(distinct city) filter(where xp>0)) into report from doodly.city_history where uid=u;
 return report||jsonb_build_object(
 'recent',(select jsonb_agg(h) from (select city,mode,won,score,xp,coins,ended from doodly.city_history where uid=u order by ended desc limit 12) h),
 'leaders',(select jsonb_agg(h) from (select w.display_name as name,sum(h.xp) as score from doodly.city_history h join doodly.account_wallets aw on aw.user_id=h.uid join doodly.wallets w on w.hash=aw.wallet_hash where h.xp>0 group by h.uid,w.display_name order by score desc limit 10) h),
 'friends',(select jsonb_agg(jsonb_build_object('name',w.display_name,'code',fc.code)) from doodly.party_friends_links f join doodly.party_friend_codes fc on fc.uid=case when f.sender=u then f.receiver else f.sender end join doodly.account_wallets aw on aw.user_id=fc.uid join doodly.wallets w on w.hash=aw.wallet_hash where f.accepted and (f.sender=u or f.receiver=u)),
 'invites',(select jsonb_agg(jsonb_build_object('name',w.display_name,'code',i.room)) from doodly.city_invites i join doodly.city40_rooms r on r.code=i.room join doodly.account_wallets aw on aw.user_id=i.sender join doodly.wallets w on w.hash=aw.wallet_hash where i.receiver=u and i.sent>now()-interval '15 minutes' and r.state->>'phase'='lobby'));
end;$$;

create function doodly.city_rescue(s jsonb,seat int,balance int,auto_sale boolean) returns jsonb language plpgsql set search_path='' as $$
begin
 if balance>=0 then return s;end if;
 if auto_sale or not coalesce((s->>'tour')::boolean,false) or coalesce((s->'players'->seat->>'bot')::boolean,false) or
 not exists(select from jsonb_each(s->'lots') where (value->>'owner')::int=seat and not coalesce((value->>'pledged')::boolean,false)) then
   return doodly.city_cover(s,seat,balance);
 end if;
 return s||jsonb_build_object('debt',-balance);
end;$$;
revoke all on function doodly.city_rescue(jsonb,int,int,boolean),doodly.city_deal(jsonb,text,jsonb,int),doodly.city_finish(jsonb,text[]),doodly.city_social(uuid,text,jsonb,text),doodly.city_cost(int,boolean),doodly.city_score(jsonb,int) from public,anon,authenticated;
-- Server clocks, room preferences and online bot seats. Only a member can tick a locked room.
create or replace function doodly.city_bot_choice(s jsonb,actor int)
returns jsonb language plpgsql immutable set search_path='' as $$
declare
  p jsonb:=s->'players'->actor;
  m jsonb:=s->'market';
  balance int:=(p->>'cash')::int;
  lot int:=coalesce((m->>'lot')::int,(p->>'pos')::int);
  price int:=case when lot%10=3 then 200 else 100+40*(lot/5) end;
  cap int;
  diff int;
  skill text:=coalesce(s->>'skill','normal');
  priority boolean:=false;
  choice text;
begin
  price:=doodly.city_cost(lot,s->>'mode'='rich');
  select count(*) filter(where (value->>'owner')::int=actor)>0 or count(*)>=2 into priority from jsonb_each(s->'lots') where (value->>'district')::int=lot/5;
  case s->>'phase'
  when 'debt' then choice:='liquidate';
  when 'roll' then
    if skill='hard' and balance>350 and not coalesce((s->>'built')::boolean,false) then
      select key::int into lot from jsonb_each(s->'lots')
      where (value->>'owner')::int=actor and key::int%10<>3
        and doodly.city_cost(key::int,s->>'mode'='rich')/2<=balance-180
        and doodly.city_can_build(s,actor,key::int)
      order by (value->>'shops')::int desc,key::int limit 1;
      if found then return jsonb_build_object('op','build','lot',lot);end if;
    end if;
    choice:=case when coalesce((p->>'jail')::int,0)>0 and coalesce((p->>'pardons')::int,0)>0 then 'pardon' else 'roll' end;
  when 'draw' then choice:='draw';
  when 'offer' then
    if s->'lots' ? lot::text then
      choice:=case when balance>=price/2+100 and doodly.city_can_build(s,actor,lot) then 'buy' else 'next' end;
    else choice:=case when balance>=price+case when skill='easy' then 260 when skill='hard' and priority then 0 when skill='hard' then 180 else 100 end then 'buy' else 'auction' end;end if;
  when 'auction' then
    cap:=least(balance-60,case when skill='easy' then price/2 when skill='hard' and priority then price*3/2 else price end);
    if cap>=(m->>'high')::int+10 then
      return jsonb_build_object('op','bid','bid',least(cap,(m->>'high')::int+30));
    end if;
    choice:='pass';
  when 'trade' then
    if not (m ? 'sender') then return jsonb_build_object('op','reject');end if;
    select coalesce(sum((case when (m->'give') @> jsonb_build_array(key::int) then 1 else -1 end)
      *(case when key::int%10=3 then 200 else 100+40*(key::int/5) end)
      *(2+(value->>'shops')::int)/2),0) into diff
      from jsonb_each(s->'lots') where (m->'give') @> jsonb_build_array(key::int) or (m->'take') @> jsonb_build_array(key::int);
    choice:=case when diff*(case when s->>'mode'='rich' then 2 else 1 end)+(m->>'cash')::int>=case when skill='hard' then 20 when skill='easy' then -40 else 0 end then 'accept' else 'reject' end;
  else choice:='next';
  end case;
  return jsonb_build_object('op',choice);
end;
$$;
revoke all on function doodly.city_bot_choice(jsonb,int) from public,anon,authenticated;

create function doodly.city_run(op text, room text, token text, args jsonb, worker boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  r doodly.city40_rooms;
  s jsonb;
  uid uuid := auth.uid();
  seat_key text;
  account_name text;
  avatar_id int;
  latest text;
  nickname text := btrim(args->>'name');
  me int;
  current_seat int;
  participant jsonb;
  event_text text;
  city text;
  district int;
  second_die int;
  doubles int;
  count_owned int;
  capacity int;
  passed boolean := false;
  pos int;
  price int;
  owner_id int;
  shops int;
  cash int;
  delta int;
  die int;
  chance int;
  attempts int;
  recipient int;
  stopped boolean:=false;
  release_note text:='';
  active int;
  advance boolean := false;
  phase text;
  tile_path text[];
  n int;
  idx int;
  actor int;
  initial_cash int;
  duration int;
  tick bigint;
  deadline bigint;
  expired boolean;
  human int;
  bot_name text;
  rich boolean;
  proxy boolean:=false;
  mode text;
  skill text;
  end_now boolean:=false;
  perk int:=0;
begin
  if token is null or token !~ '^[a-f0-9]{64}$' or op is null or args is null then
    raise exception 'Phiên chơi không hợp lệ.';
  end if;
  -- Separate namespaces prevent a guest credential from claiming a member seat.
  if uid is not null and not coalesce((auth.jwt()->>'is_anonymous')::boolean,false) then
    seat_key := 'u:'||encode(sha256(convert_to(uid::text,'UTF8')),'hex');
    if op in ('profile','create','join') then
      select nullif(btrim(w.display_name),''), w.avatar into account_name,avatar_id
        from doodly.account_wallets a join doodly.wallets w on w.hash=a.wallet_hash
        where a.user_id=uid;
      nickname := coalesce(account_name,nickname);
      avatar_id := coalesce(avatar_id,0);
    end if;
    if op='profile' then
      select c.code into latest from doodly.city40_rooms c
        where c.keys @> array[seat_key] and c.state->>'phase'<>'over'
          and c.changed_at>now()-interval '24 hours'
        order by c.changed_at desc limit 1;
      return jsonb_build_object('name',account_name,'avatar',avatar_id,'room',latest);
    end if;
  else
    if op='profile' then raise exception 'Hãy đăng nhập Doodly.'; end if;
    seat_key := 'g:'||encode(sha256(convert_to(token,'UTF8')), 'hex');
  end if;
  if op in ('career','invite') and seat_key not like 'u:%' then raise exception 'Hãy đăng nhập Doodly';end if;
  if op in ('career','invite') then return doodly.city_social(uid,op,args,room);end if;
  if op in ('create','join') and (coalesce(length(nickname),0) not between 1 and 24 or nickname ~ '[[:cntrl:]]') then
    raise exception 'Tên người chơi cần từ 1 đến 24 ký tự.';
  end if;
  if op in ('create','configure') then
    if coalesce(args->>'limit','') !~ '^[1-9][0-9]{0,2}$' or coalesce(args->>'initialCash','1500') !~ '^[1-9][0-9]{2,4}$'
        or coalesce(args->>'seconds','90') !~ '^[1-9][0-9]{1,2}$' then raise exception 'Thiết lập phòng không hợp lệ.';end if;
    initial_cash:=coalesce((args->>'initialCash')::int,1500);
    duration:=coalesce((args->>'seconds')::int,90);
    if initial_cash not between 100 and 10000 or duration not between 15 and 300 or (args->>'limit')::int>100
      then raise exception 'Chọn 100–10.000 xu, 1–100 vòng và 15–300 giây.';end if;
  end if;
  if op='create' then
    if coalesce(args->>'city','') not in ('sg','hn','dn','dl','ha','pq','vn') then
      raise exception 'Thiết lập phòng không hợp lệ.';
    end if;
    mode:=coalesce(args->>'mode','standard');skill:=coalesce(args->>'skill','normal');
    if mode not in ('standard','classic','rush','rich','chaos','team') or skill not in ('easy','normal','hard') then raise exception 'Sai chế độ';end if;
    delete from doodly.city40_rooms where changed_at < now()-interval '24 hours';
    r.code := upper(left(replace(gen_random_uuid()::text,'-',''),8));
    r.keys := array[]::text[];
    r.state := jsonb_build_object('mode',mode,'skill',skill,'tour',coalesce((args->>'tour')::boolean,false),'channel',gen_random_uuid(),'initialCash',initial_cash,'seconds',duration,'city',args->>'city','limit',(args->>'limit')::int,
      'players','[]'::jsonb,'turn',0,'round',1,'phase','lobby','die',0,'second',0,'doubles',0,
      'lots','{}'::jsonb,'log','[]'::jsonb,'message','Chờ bắt đầu');
    insert into doodly.city40_rooms(code,keys,state) values(r.code,r.keys,r.state) returning * into r;
  else
    select * into r from doodly.city40_rooms where code=room and changed_at>now()-interval '24 hours' for update;
    if not found then raise exception 'Phòng không tồn tại hoặc đã hết hạn.'; end if;
  end if;
  s := r.state;
  me := array_position(r.keys,seat_key)-1;
  mode:=coalesce(s->>'mode','standard');rich:=mode='rich';
  if worker then
    me:=0;args:=jsonb_build_object('revision',r.revision);
  elsif op in ('sync','join','start','roll','travel') and me is not null then
    insert into doodly.city_presence values(r.code,seat_key,clock_timestamp()) on conflict(code,k) do update set seen=excluded.seen;
  end if;
  current_seat := (s->>'turn')::int;
  phase := s->>'phase';
  city := s->>'city';
  n := jsonb_array_length(s->'players');
  tick:=floor(extract(epoch from clock_timestamp())*1000)::bigint;
  if op<>'configure' then
    initial_cash:=coalesce((s->>'initialCash')::int,1500);
    duration:=coalesce((s->>'seconds')::int,90);
  end if;
  actor:=coalesce((s#>>'{market,actor}')::int,current_seat);
  deadline:=coalesce((s->>'deadline')::bigint,floor(extract(epoch from r.changed_at)*1000)::bigint+duration*1000);
  expired:=phase not in ('lobby','over') and tick>=deadline;
  -- No client can supply the bot's instructions or play as its seat.
  if phase not in ('lobby','over') then
    end_now:=mode='rush' and (s->>'until')::bigint<=tick;
    proxy:=not coalesce((s->'players'->actor->>'bot')::boolean,false)
      and r.changed_at<clock_timestamp()-interval '2 seconds'
      and not exists(select from doodly.city_presence z where z.code=r.code and z.k=r.keys[actor+1] and seen>clock_timestamp()-interval '18 seconds')
      and (s->>'tour')::boolean;
  end if;
  if me is not null and phase not in ('lobby','over') and op not in ('leave','chat','join','rematch') then
    if end_now then op:='finish';args:=jsonb_build_object('revision',r.revision);
    elsif expired then
      op:='skip';args:=jsonb_build_object('revision',r.revision);
    elsif op='sync' and (proxy or coalesce((s->'players'->actor->>'bot')::boolean,false))
      and clock_timestamp()>=r.changed_at+interval '1.5 seconds' and (args->>'revision')::int=r.revision then
      me:=actor;
      if proxy then s:=s||jsonb_build_object('assisted',actor,'assistAt',tick);end if;
      args:=doodly.city_bot_choice(s,actor)||jsonb_build_object('revision',r.revision);
      op:=args->>'op';
      if op='build' then s:=s||'{"built":true}'::jsonb;end if;
    end if;
  end if;
  if op in ('create','join') and me is null then
    if phase <> 'lobby' then raise exception 'Ván đã bắt đầu.'; end if;
    if n>=4 then raise exception 'Phòng đã đủ 4 người.'; end if;
    if exists(select from jsonb_array_elements(s->'players') p where lower(p->>'name')=lower(nickname)) then
      raise exception 'Tên đã có trong phòng. Hãy chọn tên khác.';
    end if;
    me := n;
    if uid is not null then select coalesce(sum(xp),0) into perk from doodly.city_history where city_history.uid=auth.uid();end if;
    insert into doodly.city_presence values(r.code,seat_key,clock_timestamp()) on conflict(code,k) do update set seen=excluded.seen;
    r.keys := array_append(r.keys,seat_key);
    participant := jsonb_build_object('perk',perk,'name',nickname,'avatar',avatar_id,'pos',0,'cash',initial_cash,'tickets',2,'out',false);
    s := jsonb_set(s,'{players}',(s->'players') || jsonb_build_array(participant));
  elsif me is null then
    raise exception 'Bạn chưa tham gia phòng này.';
  elsif op='chat' then
    event_text:=btrim(args->>'text');
    if phase='over' or jsonb_typeof(args->'text') is distinct from 'string'
       or length(event_text) not between 1 and 180 or event_text ~ '[[:cntrl:]]'
       then raise exception 'Tin nhắn cần từ 1 đến 180 ký tự trong ván.';end if;
    if exists(select from jsonb_array_elements(r.chat) m where (m->>'seat')::int=me
       and (m->>'ts')::timestamptz>clock_timestamp()-interval '1 second') then
       raise exception 'Vui lòng đợi một giây trước khi gửi tiếp.';end if;
    update doodly.city40_rooms set chat_seq=r.chat_seq+1,
      chat=(jsonb_build_array(jsonb_build_object('id',r.chat_seq+1,'ts',clock_timestamp(),'seat',me,
        'name',s->'players'->me->>'name','text',event_text))||r.chat)-40
      where code=r.code returning * into r;
    return jsonb_build_object('chat',r.chat,'seq',r.chat_seq);
  elsif phase='over' and op in ('sync','rematch','join') and
      (op='rematch' or now()>=r.changed_at+interval '8 seconds') then
    -- Re-seat members under the same lock. Null credentials belong to players who left.
    select jsonb_agg(jsonb_build_object('name',p->'name','perk',p->'perk','avatar',p->'avatar','bot',coalesce(p->'bot','false'::jsonb),'pos',0,
      'cash',initial_cash,'tickets',2,'out',false) order by ord)
      into participant from jsonb_array_elements(s->'players') with ordinality as roster(p,ord)
      where r.keys[ord::int] is not null;
    r.keys:=array_remove(r.keys,null::text);
    me:=array_position(r.keys,seat_key)-1;
    s:=jsonb_build_object('mode',mode,'skill',s->'skill','tour',s->'tour','channel',s->'channel','seconds',duration,'initialCash',initial_cash,'city',city,'limit',s->'limit','players',participant,'turn',0,
      'round',1,'phase','lobby','die',0,'second',0,'doubles',0,'lots','{}'::jsonb,
      'log','[]'::jsonb,'message','Chờ bắt đầu','matchId',r.revision+1);
    r.chat:='[]'::jsonb;
  elsif op in ('sync','join','rematch') then
    if op='sync' and (args->>'revision')::int=r.revision and
       (phase in ('lobby','over') or not expired) then
      return jsonb_build_object('unchanged',true,'serverNow',tick,'seq',r.chat_seq,'chat',case when r.chat_seq is distinct from (args->>'seq')::bigint then r.chat end);
    end if;
  elsif op='leave' then
    if phase='lobby' then
      r.keys := array_remove(r.keys,seat_key);
      s := jsonb_set(s,'{players}',(s->'players') - me);
      if n=1 then
        delete from doodly.city40_rooms where code=r.code;
        return '{}'::jsonb;
      end if;
    elsif phase='over' or (s->'players'->me->>'out')::boolean then
      r.keys[me+1]:=null;
      if cardinality(array_remove(r.keys,null::text))=0 then
        delete from doodly.city40_rooms where code=r.code;
        return '{}'::jsonb;
      end if;
    else
      s := jsonb_set(s,array['players',me::text,'out'],'true');
      r.keys[me+1] := null;
      event_text := (s->'players'->me->>'name') || ' đã rời ván';
      advance := me=current_seat;
      if phase='auction' or (phase='trade' and me in (current_seat,(s->'market'->>'actor')::int)) then
        s:=(s-'market')||jsonb_build_object('phase',coalesce(s->'market'->>'resume','end'),'message','Đã hủy giao dịch do có người rời phòng');
      end if;
    end if;
  else
    if (args->>'revision')::int is distinct from r.revision then
      raise exception 'Phòng vừa thay đổi. Hãy thử lại.';
    end if;
    if end_now then
      s:=(s-'market'-'debt')||'{"phase":"over","message":"Hết giờ tốc chiến"}';
    elsif op in ('configure','add_bot','remove_bot') then
      if me<>0 or phase<>'lobby' then raise exception 'Chỉ chủ phòng được chỉnh trong phòng chờ.';end if;
      if op='configure' then
        s:=s||jsonb_build_object('seconds',duration,'initialCash',initial_cash,'limit',(args->>'limit')::int);
        for j in 0..n-1 loop
          s:=jsonb_set(s,array['players',j::text,'cash'],to_jsonb(initial_cash));
        end loop;
      elsif op='add_bot' then
        if n>=4 then raise exception 'Phòng đã đủ 4 người.';end if;
        for j in 1..4 loop
          bot_name:='Bot '||j;
          exit when not exists(select from jsonb_array_elements(s->'players') p where lower(p->>'name')=lower(bot_name));
        end loop;
        r.keys:=array_append(r.keys,'bot:'||gen_random_uuid()::text);
        participant:=jsonb_build_object('name',bot_name,'bot',true,'pos',0,'cash',initial_cash,'tickets',2,'out',false);
        s:=jsonb_set(s,'{players}',(s->'players')||jsonb_build_array(participant));
      else
        idx:=(args->>'seat')::int;
        if idx is null or idx<1 or idx>=n or not coalesce((s->'players'->idx->>'bot')::boolean,false)
          then raise exception 'Ghế này không phải bot.';end if;
        r.keys:=array_remove(r.keys,r.keys[idx+1]);
        s:=jsonb_set(s,'{players}',(s->'players')-idx);
      end if;
    elsif op='start' then
      if phase<>'lobby' or me<>0 or n<2 then raise exception 'Chỉ chủ phòng được bắt đầu khi đủ người.'; end if;
      if mode='team' and n<>4 then raise exception 'Đồng đội cần đủ 4 ghế';end if;
      s:=s||jsonb_build_object('started',tick,'match',gen_random_uuid(),'until',tick+720000,'factor',100);
      s := s || '{"phase":"roll","message":"Đến lượt tung xúc xắc"}';
    elsif phase in ('lobby','over') then
      raise exception 'Ván chưa bắt đầu hoặc đã kết thúc.';
    elsif phase='debt' then
      if op='skip' and expired then me:=current_seat;op:='liquidate';end if;
      if me<>current_seat or op not in ('liquidate','sell','pledge','pay') then raise exception 'Cần giải quyết nợ';end if;
      price:=(s->>'debt')::int;
      cash:=(s->'players'->me->>'cash')::int;
      if op='liquidate' then
        s:=doodly.city_cover(s,me,cash-price);
        cash:=(s->'players'->me->>'cash')::int;
      elsif op='pay' then
        if cash<price then raise exception 'Chưa đủ xu';end if;
      else
        pos:=(args->>'lot')::int;
        shops:=(s->'lots'->pos::text->>'shops')::int;
        if (s->'lots'->pos::text->>'owner')::int is distinct from me or (s->'lots'->pos::text->>'pledged')::boolean
          or (op='sell' and shops<1) or (op='pledge' and shops<>0) then raise exception 'Tài sản không phù hợp';end if;
        if op='sell' then
          s:=jsonb_set(s,array['lots',pos::text,'shops'],to_jsonb(shops-1));
        else s:=jsonb_set(s,array['lots',pos::text,'pledged'],'true');end if;
        cash:=cash+doodly.city_cost(pos,rich)/case when op='sell' then 4 else 2 end;
      end if;
      if cash>=price or op='liquidate' then
        recipient:=(s->>'creditor')::int;
        if recipient>=0 and not (s->'players'->recipient->>'out')::boolean then
          s:=jsonb_set(s,array['players',recipient::text,'cash'],to_jsonb((s->'players'->recipient->>'cash')::int+least(price,cash)));
        end if;
        s:=s||jsonb_build_object('payment',jsonb_build_object('id',r.revision+1,'from',me,'to',coalesce(recipient,-1),'amount',least(price,cash)));
        advance:=expired or cash<price;
        if cash<price then s:=jsonb_set(s,array['players',me::text,'out'],'true');end if;
        s:=(s-'debt'-'creditor')||jsonb_build_object('phase','end','message',case when cash<price then 'Phá sản' else 'Đã trả nợ' end);
        cash:=greatest(0,cash-price);
      end if;
      s:=jsonb_set(s,array['players',me::text,'cash'],to_jsonb(cash));
    elsif op='support' then
      idx:=(me+2)%4;
      if s->>'mode' is distinct from 'team' or me<>current_seat or phase not in ('roll','end') or (s->'players'->idx->>'out')::boolean or (s->'players'->me->>'cash')::int<100 then raise exception 'Không thể hỗ trợ';end if;
      s:=jsonb_set(s,array['players',me::text,'cash'],to_jsonb((s->'players'->me->>'cash')::int-100));
      s:=jsonb_set(s,array['players',idx::text,'cash'],to_jsonb((s->'players'->idx->>'cash')::int+100));
      event_text:='Hỗ trợ đồng đội 100 xu';
    elsif op='propose' or (phase='trade' and s->'market' ? 'sender') then
      if op='skip' and not expired then raise exception 'Chưa hết giờ';end if;
      s:=doodly.city_deal(s,op,args,me);
    elsif op in ('build','sell') then
      if me<>current_seat or phase not in ('roll','end') or coalesce(args->>'lot','') !~ '^[1-9][0-9]?$'
         then raise exception 'Chưa thể quản lý công trình.';end if;
      pos:=(args->>'lot')::int;
      tile_path:=array['lots',pos::text];
      shops:=(s#>tile_path->>'shops')::int;
      price:=doodly.city_cost(pos,rich)/2;
      cash:=(s->'players'->me->>'cash')::int;
      if (s#>tile_path->>'owner')::int is distinct from me or pos%10=3 or coalesce((s#>tile_path->>'pledged')::boolean,false)
        or (op='build' and (not coalesce(doodly.city_can_build(s,me,pos),false) or cash<price)) or (op='sell' and shops<1)
        then raise exception 'Kiểm tra số dư và cấp công trình.';end if;
      delta:=case when op='build' then -price else price/2 end;
      s:=jsonb_set(s,tile_path||array['shops'],to_jsonb(shops+case when op='build' then 1 else -1 end));
      s:=jsonb_set(s,array['players',me::text,'cash'],to_jsonb(cash+delta));
      event_text:=(s->'players'->me->>'name')||' · '||(case when op='build' then case when shops=4 then 'Xây khách sạn' else 'Xây nhà' end
        else case when shops=5 then 'Hạ khách sạn' else 'Bán nhà' end end)||' ô '||pos||' · '||delta||' xu';
      s:=jsonb_set(s,'{message}',to_jsonb(event_text));
    elsif op='pledge' and coalesce((s->'lots'->((args->>'lot')::int)::text->>'shops')::int,0)>0 then
      raise exception 'Hãy bán hết nhà trước khi thế chấp.';
    elsif phase in ('auction','trade') or op in ('auction','propose','pledge','redeem','accept','reject','cancel','pass','bid')
      or (phase='offer' and op='next' and not ((s->'lots') ? (s->'players'->current_seat->>'pos'))) then
      s:=doodly.city_market(s,op,args,me,expired);
    elsif phase='draw' and ((op='draw' and me=current_seat) or
        (op='skip' and expired)) then
      -- Resolve once under the room lock, including timed-out draws.
      participant:=s->'players'->current_seat;
      pos:=(participant->>'pos')::int;
      chance:=floor(random()*10)::int+case when pos in (15,17,35) then 10 else 0 end;
      delta:=(array[160,-100,100,-60,0,0,0,200,50,50,120,-80,0,-120,0,0,0,-50,40,200])[chance+1];
      if chance=8 then
        select delta+30*count(*) into delta from jsonb_each(s->'lots') where (value->>'owner')::int=current_seat;
      elsif chance=12 then
        select 50*count(*) into delta from jsonb_array_elements(s->'players') q where not (q->>'out')::boolean;
      elsif chance=14 then
        select -20*coalesce(sum((value->>'shops')::int),0) into delta from jsonb_each(s->'lots') where (value->>'owner')::int=current_seat;
      elsif chance=18 then
        select delta+75*count(*) into delta from jsonb_each(s->'lots') where (value->>'owner')::int=current_seat and key::int%10=3;
      end if;
      s:=doodly.city_rescue(s,current_seat,(participant->>'cash')::int+delta,expired or proxy);
      participant:=s->'players'->current_seat;
      cash:=(participant->>'cash')::int+delta;
      if chance=4 then
        participant:=participant||'{"jail":3,"pos":10}';
        s:=s||'{"doubles":0}';
      elsif chance in (5,15) then
        participant:=participant||jsonb_build_object('pardons',coalesce((participant->>'pardons')::int,0)+1);
      elsif chance in (6,9,16) then
        participant:=participant||jsonb_build_object('tickets',(participant->>'tickets')::int+case when chance=6 then 2 else 1 end);
      elsif chance=7 then
        participant:=participant||'{"pos":0}';
      elsif chance=17 then
        recipient:=current_seat;
        for j in 1..n loop
          recipient:=(recipient+1)%n;
          exit when not (s->'players'->recipient->>'out')::boolean;
        end loop;
        delta:=-least(50,(participant->>'cash')::int);
        s:=s||jsonb_build_object('payment',jsonb_build_object('id',r.revision+1,'from',current_seat,'to',recipient,'amount',-delta));
        s:=jsonb_set(s,array['players',recipient::text,'cash'],to_jsonb((s->'players'->recipient->>'cash')::int-delta));
      end if;
      if delta<0 and recipient is null then
        s:=s||jsonb_build_object('payment',jsonb_build_object('id',r.revision+1,'from',current_seat,'to',-1,'amount',least(-delta,(participant->>'cash')::int)));
      end if;
      advance:=cash<0 or op='skip';
      event_text:=(array['Đơn hàng lớn','Sửa mặt tiền','Hội chợ','Phí vận chuyển','Lệnh tạm giam','Giấy ân xá','Cặp vé tốc hành','Chuyến xe về nhà','Phố lên giá','Vé vàng','Trúng vé số','Viện phí','Đêm nhạc từ thiện','Vỡ đường nước','Sơn sửa khu phố','Luật sư hỗ trợ','Ngày hội xe buýt','Quà tân gia','Mùa du lịch','Thừa kế bất ngờ'])[chance+1]
        ||case when delta=0 then '' else ' · '||delta||' xu' end||case when cash<0 then ' · Phá sản' else '' end;
      participant:=participant||jsonb_build_object('cash',greatest(0,cash),'out',cash<0);
      s:=jsonb_set(s,array['players',current_seat::text],participant)
        ||jsonb_build_object('phase','end','message',event_text,'cards',
          (jsonb_build_array(jsonb_build_object('id',r.revision+1,'kind',chance,'amount',delta,'to',recipient,
           'seat',current_seat,'round',s->'round','pos',pos))||coalesce(s->'cards','[]'::jsonb))-8);
      event_text:=(participant->>'name')||' · '||event_text;
    elsif op='skip' and expired then
      advance := true;
      event_text := (s->'players'->current_seat->>'name') || ' quá giờ';
    elsif me<>current_seat then
      raise exception 'Chưa đến lượt bạn.';
    elsif op in ('bail','pardon') and phase='roll' then
      participant:=s->'players'->me;
      if coalesce((participant->>'jail')::int,0)=0 then raise exception 'Bạn không bị giam.';end if;
      if op='bail' and (participant->>'cash')::int>=50 then
        participant:=participant||jsonb_build_object('cash',(participant->>'cash')::int-50);
        event_text:='Ra tù · −50 xu';
      elsif op='pardon' and coalesce((participant->>'pardons')::int,0)>0 then
        participant:=participant||jsonb_build_object('pardons',(participant->>'pardons')::int-1);
        event_text:='Ra tù bằng thẻ';
      else raise exception 'Không đủ xu hoặc thẻ ra tù.';end if;
      s:=jsonb_set(s,array['players',me::text],participant||'{"jail":0}')||jsonb_build_object('message',event_text);
      event_text:=(participant->>'name')||' · '||event_text;
    elsif op='decline' and phase='offer' then
      pos:=(s->'players'->me->>'pos')::int;
      price:=doodly.city_cost(pos,rich);
      if (s->'lots') ? pos::text or (s->'players'->me->>'cash')::int>=price then
        raise exception 'Chỉ được bỏ qua đất trống khi không đủ xu.';
      end if;
      advance:=true;
      event_text:=(s->'players'->me->>'name')||' bỏ qua ô '||pos;
    elsif op='next' and phase in ('end','offer') then
      advance := true;
    elsif (op in ('roll','travel') and phase='roll') or (op='buy' and phase='offer') then
      participant := s->'players'->me;
      pos := (participant->>'pos')::int;
      cash := (participant->>'cash')::int;
      doubles := (s->>'doubles')::int;
      if op in ('roll','travel') then
        if not worker and not proxy and not coalesce((participant->>'bot')::boolean,false) then
          participant:=participant||jsonb_build_object('moves',coalesce((participant->>'moves')::int,0)+1);
        end if;
        attempts:=coalesce((participant->>'jail')::int,0);
        if op='travel' then
          if attempts>0 then raise exception 'Không dùng vé khi đang bị giam.';end if;
          if coalesce((participant->>'tickets')::int,0)<1 or coalesce(args->>'steps','') !~ '^[1-6]$' then
            raise exception 'Vé hoặc số bước không hợp lệ.';
          end if;
          participant:=participant||jsonb_build_object('tickets',(participant->>'tickets')::int-1);
          die:=0; second_die:=0; doubles:=0;
        else
          die := 1+floor(random()*6)::int;
          second_die := 1+floor(random()*6)::int;
          doubles := case when die=second_die then doubles+1 else 0 end;
        end if;
        if attempts>0 then
          doubles:=0;
          if die<>second_die and attempts>1 then
            stopped:=true;
            participant:=participant||jsonb_build_object('jail',attempts-1);
            event_text:='Chưa đổ đôi · Còn '||(attempts-1)||' lần thử';
          else
            if die<>second_die then
              s:=doodly.city_cover(s,me,cash-50);
              participant:=s->'players'->me;
              cash:=(participant->>'cash')::int-50;
              stopped:=cash<0;
              s:=s||jsonb_build_object('payment',jsonb_build_object('id',r.revision+1,'from',me,'to',-1,'amount',least(50,(participant->>'cash')::int)));
              release_note:='Nộp 50 xu ra tù · ';
            else release_note:='Đổ đôi ra tù · ';end if;
            participant:=participant||'{"jail":0}';
          end if;
        end if;
        s:=s||jsonb_build_object('motion',jsonb_build_object('id',r.revision+1,
          'seat',me,'from',pos,'die',die,'second',second_die,
          'steps',case when stopped or doubles=3 then 0 when op='travel' then (args->>'steps')::int else die+second_die end));
        if stopped then
          event_text:=coalesce(event_text,'Không đủ xu ra tù');
        elsif doubles=3 then
          pos:=10;
          doubles:=0;
          participant:=participant||'{"jail":3}';event_text:='Ba đôi liên tiếp · Vào tù';
        else
          pos:=pos+case when op='travel' then (args->>'steps')::int else die+second_die end;
          if pos>=40 then cash:=cash+200; pos:=pos-40; passed:=true; end if;
          if pos=30 then
            pos:=10;
            doubles:=0;
            participant:=participant||'{"jail":3}';event_text:='Vào tù · Mất lượt tung thêm';
          end if;
        end if;
        if pos%10=(array[4,8,2,6,9,1])[1+(((s->>'round')::int-1+pos/10+case when city='hn' then 2 else 0 end)%6)] then
          cash:=cash+120;
          s:=jsonb_set(s,'{log}',(jsonb_build_array((participant->>'name')||' · ★ Săn sao +120 xu')||(s->'log')) - 8);
        end if;
        s := s || jsonb_build_object('die',die,'second',second_die,'doubles',doubles);
      end if;
      tile_path := array['lots',pos::text];
      owner_id := (s#>tile_path->>'owner')::int;
      shops := coalesce((s#>tile_path->>'shops')::int,0);
      district := case when pos%10=3 then 8 else pos/5 end;
      price:=doodly.city_cost(pos,rich);
      select count(*) into count_owned from jsonb_each(s->'lots')
        where not coalesce((value->>'pledged')::boolean,false) and (value->>'owner')::int=owner_id and (value->>'district')::int=district;
      capacity := case when owner_id=me and doodly.city_can_build(s,me,pos) then 5 else 0 end;
      phase := 'end';
      if coalesce((s#>tile_path->>'pledged')::boolean,false) then
        if op='buy' then raise exception 'Tài sản đang thế chấp.';end if;
        event_text:='Đang thế chấp · Miễn tiền thuê';
      elsif op='buy' then
        if owner_id is not null then price:=price/2; shops:=shops+1; end if;
        if pos%10 in (0,5,7) or cash<price or owner_id<>me or shops>capacity then
          raise exception 'Không thể đầu tư.';
        end if;
        cash:=cash-price;
        s:=jsonb_set(s,tile_path,jsonb_build_object('owner',me,'shops',shops,'district',district));
        event_text:=(case when shops=0 then 'Mua tài sản' when shops=5 then 'Xây khách sạn' else 'Xây nhà' end)||' · −'||price||' xu';
      elsif pos=0 then
        event_text:='Xuất phát · +200 xu';
      elsif pos=10 then
        event_text:=coalesce(event_text,'Thăm tù · An toàn');
      elsif pos=20 then
        cash:=cash+150;
        participant:=participant||jsonb_build_object('tickets',(participant->>'tickets')::int+1);
        event_text:='Lễ hội · +1 vé · +150 xu';
      elsif pos in (7,27) then
        s:=doodly.city_rescue(s,me,cash-100,proxy);
        cash:=cash-100+(s->'players'->me->>'cash')::int-(participant->>'cash')::int;
        s:=s||jsonb_build_object('payment',jsonb_build_object('id',r.revision+1,'from',me,'to',-1,'amount',least(100,cash+100)));
        event_text:=(case when pos=7 then 'Thuế đất' else 'Phí đô thị' end)||' · −100 xu';
      elsif pos%10 in (5,7) then
        phase:='draw';
        event_text:=(case when pos in (15,17,35) then 'Khí vận' else 'Cơ hội' end)||' · Rút một lá bài';
      elsif owner_id is null or owner_id=me then
        if owner_id is null or (shops<capacity and cash>=price/2) then
          phase:='offer';
          event_text:='Có thể đầu tư';
        else
          event_text:=case when district=8 then 'Không xây trên ga hoặc bến'
            when shops>=5 then 'Đã có khách sạn'
            when count_owned<3 then 'Cần đủ 3 đất cùng màu chưa thế chấp'
            when shops>=capacity then 'Hãy xây trên ô ít nhà nhất trong nhóm'
            else 'Chưa đủ xu xây nhà' end;
        end if;
      else
        delta:=case when district=8 then 30*(1<<(count_owned-1))
          else price/5*((case when count_owned=3 then 2 else 1 end)+case when shops=5 then 14 else 2*shops end) end;
        if district=8 and rich then delta:=delta*2;end if;
        delta:=delta*coalesce((s->>'factor')::int,100)/100;
        if mode='team' and owner_id%2=me%2 then delta:=0;end if;
        s:=doodly.city_rescue(s,me,cash-delta,proxy);
        cash:=cash+(s->'players'->me->>'cash')::int-(participant->>'cash')::int;
        s:=jsonb_set(s,array['players',owner_id::text,'cash'],
          to_jsonb((s->'players'->owner_id->>'cash')::int+least(delta,cash)));
        s:=s||jsonb_build_object('payment',jsonb_build_object('id',r.revision+1,'from',me,'to',owner_id,'amount',least(delta,cash)));
        cash:=cash-delta;
        event_text:='Trả '||delta||' xu cho '||(s->'players'->owner_id->>'name');
      end if;
      event_text:=release_note||event_text;
      if passed and pos<>0 then event_text:='Qua Xuất phát +200 · '||event_text; end if;
      if cash<0 then event_text:=event_text||' · Phá sản'; advance:=true; end if;
      participant:=participant||jsonb_build_object('pos',pos,'cash',greatest(cash,0),'out',cash<0);
      s:=jsonb_set(s,array['players',me::text],participant)||jsonb_build_object('phase',phase,'message',event_text);
      event_text:=(participant->>'name')||' · '||event_text;
    else
      raise exception 'Thao tác không hợp lệ.';
    end if;
  end if;

  if s ? 'debt' and phase<>'debt' and s->>'phase'<>'debt' and not end_now then
    advance:=false;
    event_text:='Còn nợ '||(s->>'debt')||' xu · Chọn tài sản để thanh toán';
    s:=jsonb_set(s,array['players',current_seat::text,'out'],'false')||jsonb_build_object('phase','debt','creditor',s#>'{payment,to}','message',event_text);
  end if;
  if op='leave' and me=current_seat then s:=s-'debt'-'creditor';end if;
  if event_text is not null then
    s:=jsonb_set(s,'{log}',(jsonb_build_array(event_text)||(s->'log')) - 8);
  end if;
  if advance or (op='leave' and phase<>'over') then
    for idx in select key::int from jsonb_each(s->'lots')
      where (s->'players'->((value->>'owner')::int)->>'out')::boolean loop
      s:=s #- array['lots',idx::text];
    end loop;
    select count(*) into active from jsonb_array_elements(s->'players') p where not (p->>'out')::boolean;
    if mode='team' and s->>'phase'<>'lobby' and (select count(distinct (ord%2)) from jsonb_array_elements(s->'players') with ordinality x(p,ord) where not (p->>'out')::boolean)<2 then
      s:=s||'{"phase":"over"}';
    elsif active<=1 and s->>'phase'<>'lobby' then
      s:=s||'{"phase":"over"}';
    elsif advance and op in ('next','decline') and (s->>'doubles')::int>0 then
      s:=s-'built';
      s:=s||'{"phase":"roll","die":0,"second":0,"message":"Đổ đôi · Tung thêm một lần"}';
    elsif advance then
      s:=s-'built';
      loop
        current_seat:=(current_seat+1)%n;
        if current_seat=0 then
          if mode not in ('classic','rush') and (s->>'round')::int >= (s->>'limit')::int then
            s:=s||'{"phase":"over"}';
            exit;
          end if;
          if mode='chaos' then
            idx:=(array[50,75,125,150,200])[1+floor(random()*5)::int];
            s:=s||jsonb_build_object('factor',idx,'log',(jsonb_build_array('Biến động · Thuê '||idx||'%')||(s->'log'))-8);
          end if;
          s:=jsonb_set(s,'{round}',to_jsonb((s->>'round')::int+1));
        end if;
        exit when not (s->'players'->current_seat->>'out')::boolean;
      end loop;
      if s->>'phase'<>'over' then
        s:=s||jsonb_build_object('turn',current_seat,'phase','roll','die',0,'second',0,'doubles',0,'message','Đến lượt tung xúc xắc');
      end if;
    end if;
  end if;
  if op='leave' and not exists(select from unnest(r.keys) k where k not like 'bot:%') then
    delete from doodly.city40_rooms where code=r.code;
    return '{}'::jsonb;
  end if;
  if s->>'phase'='lobby' and r.keys[1] like 'bot:%' then
    -- Transfer hosting to the first remaining human, keeping keys aligned with seats.
    select ord::int into human from unnest(r.keys) with ordinality as k(id,ord)
      where id not like 'bot:%' order by ord limit 1;
    if human is not null then
      participant:=s->'players'->(human-1);
      s:=jsonb_set(s,'{players}',jsonb_build_array(participant)||((s->'players')-(human-1)));
      r.keys:=array_prepend(r.keys[human],array_remove(r.keys,r.keys[human]));
    end if;
  end if;
  if s->>'phase' in ('lobby','over') then
    s:=s-'deadline'-'remaining';
  elsif op='start' or advance or (s->>'phase'='debt' and r.state->>'phase'<>'debt') then
    deadline:=tick+duration*1000;
    s:=(s-'remaining')||jsonb_build_object('deadline',deadline);
  elsif s ? 'market' and (not (r.state ? 'market') or actor<>(s#>>'{market,actor}')::int) then
    if not (r.state ? 'market') then s:=s||jsonb_build_object('remaining',greatest(0,deadline-tick));end if;
    deadline:=tick+duration*1000;
    s:=s||jsonb_build_object('deadline',deadline);
  elsif r.state ? 'market' and not (s ? 'market') then
    deadline:=tick+coalesce((r.state->>'remaining')::bigint,duration*1000);
    s:=(s-'remaining')||jsonb_build_object('deadline',deadline);
  elsif not (s ? 'deadline') then
    s:=s||jsonb_build_object('deadline',deadline);
  end if;
  if s->>'phase'='over' and r.state->>'phase'<>'over' then
    perform doodly.city_finish(s,r.keys);
  end if;
  if s is distinct from r.state or op='leave' then
    update doodly.city40_rooms set state=s, keys=r.keys, chat=r.chat, revision=r.revision+1, changed_at=clock_timestamp()
      where code=r.code returning * into r;
  end if;
  if op='leave' then return '{}'::jsonb; end if;
  return jsonb_build_object('code',r.code,'me',array_position(r.keys,seat_key)-1,'serverNow',tick,'state',s,'chat',r.chat,'seq',r.chat_seq,'revision',r.revision,
    'expired',false);
end;
$$;
revoke all on function doodly.city_run(text,text,text,jsonb,boolean) from public,anon,authenticated;
create or replace function doodly.city40_action(op text, room text, token text, args jsonb)
returns jsonb language sql security definer set search_path='' as $$
 select doodly.city_run(op,room,token,args,false)
$$;

create function doodly.city_tick() returns void language plpgsql security definer set search_path='' as $$
declare item record;
begin
 for item in select code from doodly.city40_rooms where state->>'phase' not in ('lobby','over')
  and changed_at>now()-interval '24 hours' and changed_at<clock_timestamp()-interval '1 second'
  order by changed_at for update skip locked loop
   begin
    perform doodly.city_run('sync',item.code,repeat('0',64),'{}',true);
   exception when others then raise warning 'City worker %',sqlstate;
   end;
 end loop;
end;$$;
revoke all on function doodly.city_tick() from public,anon,authenticated;
-- The event carries no game state. Members fetch the authoritative snapshot.
create function doodly.city_notify() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.state ? 'channel' and to_regprocedure('realtime.send(jsonb,text,text,boolean)') is not null then
   perform realtime.send('{}'::jsonb,'refresh','city:'||(new.state->>'channel'),false);
 end if;
 return new;
exception when others then return new;
end;$$;
revoke all on function doodly.city_notify() from public,anon,authenticated;
create trigger city_push after update of state,chat on doodly.city40_rooms for each row execute function doodly.city_notify();
do $$
begin
 if exists(select from pg_available_extensions where name='pg_cron') then
   create extension if not exists pg_cron;
   perform cron.schedule('doodly-city-tick','2 seconds','select doodly.city_tick()');
 end if;
end;$$;
