create table doodly.party_rooms (like doodly.rooms including defaults including constraints including indexes);
create table doodly.party_sessions (like doodly.sessions including defaults including constraints including indexes);
create table doodly.party_events (id bigint generated always as identity primary key,code text not null references doodly.party_rooms(code) on delete cascade,turn int not null,data jsonb not null);
create index party_events_code_turn_idx on doodly.party_events(code,turn,id);
create table doodly.party_results(match_id uuid not null,wallet_hash text not null references doodly.wallets(hash) on delete cascade,name text not null,avatar int not null,score int not null,won boolean not null,public_rank boolean not null,finished_at timestamptz not null default now(),primary key(match_id,wallet_hash));
create index party_results_finished_idx on doodly.party_results(finished_at);
create table doodly.party_claims(wallet_hash text not null references doodly.wallets(hash) on delete cascade,day date not null,kind text not null check(kind in ('checkin','match')),primary key(wallet_hash,day,kind));
alter table doodly.party_rooms enable row level security;alter table doodly.party_sessions enable row level security;alter table doodly.party_events enable row level security;alter table doodly.party_results enable row level security;alter table doodly.party_claims enable row level security;
revoke all on doodly.party_rooms,doodly.party_sessions,doodly.party_events,doodly.party_results,doodly.party_claims from public,anon,authenticated;
create function doodly.party_next_turn(s jsonb) returns jsonb language plpgsql set search_path='' as $f$ declare r jsonb; begin r:=doodly.next_turn(s);return r||jsonb_build_object('skip_votes','[]'::jsonb,'start_at',null,'challenge',case when r->>'party_mode'='chaos' and r->>'phase'='choosing' then (array['one_color','lines','no_eraser'])[1+floor(random()*3)::int] else null end);end $f$;
revoke all on function doodly.party_next_turn(jsonb) from public,anon,authenticated;
CREATE OR REPLACE FUNCTION doodly.handle_party(a text, token text, code text DEFAULT ''::text, payload jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare h text; s jsonb; ps jsonb; p jsonb; me jsonb; pid text; idx int; i int; ct int; v jsonb; e jsonb; msg text; sec numeric; nowsec numeric:=extract(epoch from clock_timestamp()); c text:=upper(trim(code)); pts int; correct boolean:=false; cursor_id bigint; event_list jsonb; choices jsonb; original_phase text; original_turn int; original_drawer text; old_host text; target text; feedback jsonb; breakdown jsonb; base_pts int; speed_pts int; first_pts int; drawer_pts int; got int; eligible int; mode text; joined boolean:=false; stroke_key text; new_epoch int; custom_topics jsonb; wh text; requested_avatar int; assist jsonb; assist_item text; hint_data jsonb; assist_at numeric; used_count int; reward int:=0; wallet_data jsonb; penalty int:=0; uid uuid:=auth.uid(); guest_hash text; owner_uid uuid; profile_name text; winner_score int; match_entry jsonb; party_mode text; day_utc date:=(now() at time zone 'Asia/Ho_Chi_Minh')::date; team_a bigint; team_b bigint; win_flag boolean; votes jsonb; bonus int;
begin
 if token is null or token !~ '^[a-f0-9]{64}$' then raise exception 'Phiên không hợp lệ'; end if;
 if payload is null or jsonb_typeof(payload)<>'object' or octet_length(payload::text)>65000 then raise exception 'Dữ liệu không hợp lệ'; end if;
 h:=encode(extensions.digest(token,'sha256'),'hex');
 if payload ? 'wallet' then
  if payload->>'wallet' is null or payload->>'wallet' !~ '^[a-f0-9]{64}$' then raise exception 'Ví không hợp lệ'; end if;
  guest_hash:=encode(extensions.digest(payload->>'wallet','sha256'),'hex');
 end if;
 if a in ('wallet_profile','wallet_buy','wallet_equip','profile_save') or a in ('create','join') then
  wh:=doodly.resolve_wallet(guest_hash,uid, a='wallet_profile' and coalesce((payload->>'claim_guest')::boolean,false));
 end if;
 if a='public_rooms' then
  return jsonb_build_object('rooms',(select coalesce(jsonb_agg(jsonb_build_object('code',r.code,'mode',coalesce(r.state->>'party_mode','classic'),'players',jsonb_array_length(r.state->'players'),'rounds',r.state->'rounds','duration',r.state->'duration','host',(select x->>'name' from jsonb_array_elements(r.state->'players') x where x->>'id'=r.state->>'host'))),'[]'::jsonb) from (select * from doodly.party_rooms r where r.updated_at>now()-interval '90 seconds' and r.state->>'phase'='lobby' and r.state->>'visibility'='public' and jsonb_array_length(r.state->'players') between 1 and 7 order by r.updated_at desc limit 30) r));
 end if;
 if a='leaderboard' then
  mode:=coalesce(payload->>'period','week');if mode not in ('week','month','season') then raise exception 'Kỳ xếp hạng không hợp lệ';end if;
  return jsonb_build_object('period',mode,'leaders',(select coalesce(jsonb_agg(to_jsonb(t) order by t.points desc,t.wins desc,t.name),'[]'::jsonb) from (select (array_agg(r.name order by r.finished_at desc))[1] name,(array_agg(r.avatar order by r.finished_at desc))[1] avatar,sum(r.score) points,count(*) matches,count(*) filter(where r.won) wins from doodly.party_results r where r.public_rank and r.finished_at>=case mode when 'week' then date_trunc('week',now()) when 'month' then date_trunc('month',now()) else date_trunc('quarter',now()) end group by r.wallet_hash order by points desc,wins desc,name limit 50) t));
 end if;
 if a in ('daily_status','daily_claim') then
  if uid is null then raise exception 'Đăng nhập để nhận nhiệm vụ và điểm danh';end if;
  wh:=doodly.resolve_wallet(null,uid,false);
  perform 1 from doodly.wallets where hash=wh for update;
  if a='daily_claim' then
   mode:=payload->>'kind'; if mode not in ('checkin','match') or mode is null then raise exception 'Phần thưởng không hợp lệ';end if;
   if mode='match' and not exists(select 1 from doodly.party_results r where r.wallet_hash=wh and (r.finished_at at time zone 'Asia/Ho_Chi_Minh')::date=day_utc) then raise exception 'Hoàn thành một trận trước khi nhận thưởng';end if;
   insert into doodly.party_claims(wallet_hash,day,kind) values(wh,day_utc,mode) on conflict do nothing;
   if not found then raise exception 'Đã nhận phần thưởng hôm nay';end if;
   bonus:=case when mode='checkin' then 20 else 30 end;
   update doodly.wallets set coins=least(1000000,coins+bonus) where hash=wh;
  end if;
  return jsonb_build_object('wallet',doodly.wallet_view(wh),'day',day_utc,'checkin_claimed',exists(select 1 from doodly.party_claims d where d.wallet_hash=wh and d.day=day_utc and d.kind='checkin'),'match_claimed',exists(select 1 from doodly.party_claims d where d.wallet_hash=wh and d.day=day_utc and d.kind='match'),'match_done',exists(select 1 from doodly.party_results r where r.wallet_hash=wh and (r.finished_at at time zone 'Asia/Ho_Chi_Minh')::date=day_utc));
 end if;
 if a='profile_save' then
  if wh is null then raise exception 'Ví không hợp lệ'; end if;
  perform doodly.shop_action(wh,'wallet_profile','{}');
  profile_name:=trim(coalesce(payload->>'name','')); requested_avatar:=coalesce((payload->>'avatar')::int,0);
  if length(profile_name) not between 1 and 24 or profile_name ~ '[[:cntrl:]]' or requested_avatar not between 0 and 11 then raise exception 'Hồ sơ không hợp lệ'; end if;
  if requested_avatar>7 and not exists(select 1 from doodly.wallets w where w.hash=wh and w.owned ? ('skin'||requested_avatar)) then raise exception 'Chưa sở hữu hình đại diện'; end if;
  update doodly.wallets set display_name=profile_name,avatar=requested_avatar where hash=wh;
  return jsonb_build_object('wallet',doodly.wallet_view(wh));
 end if;
 if a in ('wallet_profile','wallet_buy','wallet_equip') then
  if wh is null then raise exception 'Ví không hợp lệ'; end if;
  return jsonb_build_object('wallet',doodly.shop_action(wh,a,payload),'guest_linked',guest_hash is not null and exists(select 1 from doodly.account_wallets aw where aw.wallet_hash=guest_hash));
 end if;
 if a='create' then
  party_mode:=coalesce(payload->>'party_mode','classic');if party_mode not in ('classic','speed','chaos','team') then raise exception 'Chế độ không hợp lệ';end if;
  -- A finite free-tier safety ceiling and per-session room creation limit.
  if (select count(*) from doodly.party_rooms)>100 then raise exception 'Máy chủ đang đầy, thử lại sau'; end if;
  insert into doodly.party_sessions(hash) values(h) on conflict do nothing;
  update doodly.party_sessions set creates=creates+1 where hash=h and creates<10;
  if not found then raise exception 'Đã đạt giới hạn tạo phòng của phiên'; end if;
  loop c:=upper(encode(extensions.gen_random_bytes(4),'hex')); exit when not exists(select 1 from doodly.party_rooms r where r.code=c); end loop;
  if payload->>'language' not in ('vi','en') then payload:=payload||'{"language":"vi"}'; end if;
  choices:=coalesce(payload->'custom','[]'::jsonb);
  if jsonb_typeof(choices)<>'array' or jsonb_array_length(choices)>100 then raise exception 'Tối đa 100 từ riêng'; end if;
  if exists(select 1 from jsonb_array_elements(choices) x where jsonb_typeof(x)<>'string' or length(trim(x#>>'{}')) not between 2 and 40) then raise exception 'Mỗi từ dài 2–40 ký tự'; end if;
  custom_topics:=coalesce(payload->'custom_topics','{}'::jsonb);
  if jsonb_typeof(custom_topics) is distinct from 'object' then raise exception 'Chủ đề không hợp lệ'; end if;
  if (select count(*) from jsonb_object_keys(custom_topics))>100 then raise exception 'Tối đa 100 từ có chủ đề'; end if;
  if exists(select 1 from jsonb_each(custom_topics) m where not (choices ? m.key) or jsonb_typeof(m.value)<>'string' or length(trim(m.value#>>'{}')) not between 1 and 60 or (m.value#>>'{}') ~ '[[:cntrl:]]') then raise exception 'Chủ đề không hợp lệ'; end if;
  s:=jsonb_build_object('phase','lobby','host',null,'players','[]'::jsonb,'turn',-1,'round',0,'rounds',greatest(1,least(5,coalesce((payload->>'rounds')::int,3))),'duration',greatest(30,least(120,coalesce((payload->>'duration')::int,60))),'language',coalesce(payload->>'language','vi'),'scoring','speed','custom',choices,'custom_topics',custom_topics,'items_enabled',coalesce((payload->>'items_enabled')::boolean,true),'assists','{}'::jsonb,'rewarded','{}'::jsonb,'messages','[]'::jsonb,'order','[]'::jsonb,'guessed','[]'::jsonb,'epoch',0,'word',null,'drawer',null,'choices','[]'::jsonb);
  s:=s||jsonb_build_object('party_mode',party_mode,'visibility',case when payload->>'visibility'='public' then 'public' else 'private' end,'ready','[]'::jsonb,'skip_votes','[]'::jsonb,'challenge',null,'start_at',null);
 if party_mode='speed' then s:=s||'{"duration":30}'::jsonb;end if;
 insert into doodly.party_rooms(code,state) values(c,s);
 end if;
 select r.state into s from doodly.party_rooms r where r.code=c and r.updated_at>now()-interval '4 hours' for update;
 if not found then raise exception 'Không tìm thấy phòng hoặc phòng đã hết hạn'; end if;
 ps:=s->'players';
 select value into me from jsonb_array_elements(ps) where value->>'hash'=h;
 if a in ('create','join') and me is null then
  if s->>'phase'<>'lobby' then raise exception 'Phòng đã bắt đầu trận';end if;
  if s->'banned' ? h then raise exception 'Bạn đã bị mời ra khỏi phòng'; end if;
  if jsonb_array_length(ps)>=8 then raise exception 'Phòng đã đủ 8 người'; end if;
  msg:=trim(coalesce(payload->>'name',''));
  if length(msg) not between 1 and 24 then raise exception 'Tên cần từ 1 đến 24 ký tự'; end if;
  pid:=gen_random_uuid()::text;
  requested_avatar:=greatest(0,least(11,coalesce((payload->>'avatar')::int,0)));
  if wh is not null then
   if exists(select 1 from jsonb_array_elements(ps) x where x->>'wallet_hash'=wh and (x->>'seen')::numeric>nowsec-90) then raise exception 'Ví này đang chơi trong phòng'; end if;
   wallet_data:=doodly.shop_action(wh,'wallet_profile','{}');
  end if;
  if requested_avatar>7 and not coalesce(wallet_data->'owned' ? ('skin'||requested_avatar),false) then requested_avatar:=0; end if;
  if wh is not null then update doodly.wallets set display_name=msg,avatar=requested_avatar where hash=wh; end if;
  me:=jsonb_build_object('wallet_hash',wh,'id',pid,'hash',h,'name',msg,'score',0,'seen',nowsec,'last_chat',0,'last_guess',0,'last_draw',0,'avatar',requested_avatar);
  ps:=ps||jsonb_build_array(me);joined:=true;
  if s->>'host' is null then s:=s||jsonb_build_object('host',pid); end if;
 end if;
 if me is null then raise exception 'Bạn chưa tham gia phòng này'; end if;
 wh:=me->>'wallet_hash';
 if wh is not null then
  if a in ('guess','use_item') then perform 1 from doodly.wallets where hash=wh for update; end if;
  select a.user_id into owner_uid from doodly.account_wallets a where a.wallet_hash=wh;
  if owner_uid is not null and owner_uid is distinct from uid then raise exception 'Bạn chưa tham gia phòng này bằng tài khoản hiện tại'; end if;
 end if;
 pid:=me->>'id'; original_phase:=s->>'phase'; original_turn:=(s->>'turn')::int; original_drawer:=s->>'drawer'; old_host:=s->>'host';
 if joined then s:=doodly.emit(s,jsonb_build_object('kind','join','player_id',pid,'name',me->>'name','text',(me->>'name')||' đã vào phòng.')); end if;
 -- Remove stale players, elect an active host, retain reconnects for 90 seconds.
 ps:=(select coalesce(jsonb_agg(case when x->>'id'=pid then x||jsonb_build_object('seen',nowsec) else x end),'[]'::jsonb) from jsonb_array_elements(ps) x where x->>'id'=pid or (x->>'seen')::numeric>nowsec-90);
 s:=s||jsonb_build_object('players',ps);
 if not exists(select 1 from jsonb_array_elements(ps) x where x->>'id'=s->>'host') then s:=s||jsonb_build_object('host',ps->0->>'id'); end if;
 if s->>'phase' in ('choosing','drawing','reveal') then
  if jsonb_array_length(ps)<2 then s:=s||'{"phase":"lobby","word":null,"choices":[],"drawer":null}';
  elsif s->>'phase'<>'reveal' and not exists(select 1 from jsonb_array_elements(ps) x where x->>'id'=s->>'drawer') then s:=s||jsonb_build_object('phase','reveal','deadline',nowsec+3);
  elsif nowsec>=(s->>'deadline')::numeric then
   if s->>'phase'='choosing' then s:=doodly.begin_drawing(s,s->'choices'->>0,nowsec);
   elsif s->>'phase'='drawing' then s:=s||jsonb_build_object('phase','reveal','deadline',nowsec+5);
   else s:=doodly.party_next_turn(s); end if;
  end if;
 end if;
 party_mode:=coalesce(s->>'party_mode','classic');
 if a='ready' then
  if s->>'phase'<>'lobby' then raise exception 'Chỉ sẵn sàng trong phòng chờ';end if;
  votes:=coalesce(s->'ready','[]'::jsonb)-pid;
  if coalesce((payload->>'ready')::boolean,true) then votes:=votes||to_jsonb(pid);end if;
  s:=s||jsonb_build_object('ready',votes);
 elsif a='transfer_host' then
  if s->>'phase' not in ('lobby','finished') or pid<>s->>'host' then raise exception 'Chỉ chủ phòng được chuyển quyền';end if;
  target:=payload->>'id';
  if target=pid or not exists(select 1 from jsonb_array_elements(ps) x where x->>'id'=target) then raise exception 'Thành viên không hợp lệ';end if;
  s:=s||jsonb_build_object('host',target);
 elsif a='settings' then
  if s->>'phase'<>'lobby' or pid<>s->>'host' then raise exception 'Chỉ chủ phòng chỉnh cài đặt trong phòng chờ';end if;
  party_mode:=coalesce(payload->>'party_mode',party_mode);if party_mode not in ('classic','speed','chaos','team') then raise exception 'Chế độ không hợp lệ';end if;
  choices:=coalesce(payload->'custom',s->'custom');custom_topics:=coalesce(payload->'custom_topics',s->'custom_topics');
  if jsonb_typeof(choices)<>'array' or jsonb_array_length(choices) not between 3 and 100 then raise exception 'Chọn 3–100 từ';end if;
  if exists(select 1 from jsonb_array_elements(choices) x where jsonb_typeof(x)<>'string' or length(trim(x#>>'{}')) not between 2 and 40) then raise exception 'Mỗi từ dài 2–40 ký tự';end if;
  if jsonb_typeof(custom_topics) is distinct from 'object' or exists(select 1 from jsonb_each(custom_topics) m where not (choices ? m.key) or jsonb_typeof(m.value)<>'string' or length(trim(m.value#>>'{}')) not between 1 and 60 or (m.value#>>'{}') ~ '[[:cntrl:]]') then raise exception 'Chủ đề không hợp lệ';end if;
  s:=s||jsonb_build_object('party_mode',party_mode,'visibility',case when coalesce(payload->>'visibility',s->>'visibility')='public' then 'public' else 'private' end,'rounds',greatest(1,least(5,coalesce((payload->>'rounds')::int,(s->>'rounds')::int))),'duration',case when party_mode='speed' then 30 else greatest(30,least(120,coalesce((payload->>'duration')::int,(s->>'duration')::int))) end,'custom',choices,'custom_topics',custom_topics,'language',case when payload->>'language' in ('vi','en') then payload->>'language' else s->>'language' end,'items_enabled',coalesce((payload->>'items_enabled')::boolean,(s->>'items_enabled')::boolean,true),'ready','[]'::jsonb);
 elsif a='return_lobby' then
  if pid<>s->>'host' or s->>'phase'<>'finished' then raise exception 'Chỉ chủ phòng được mở phòng chờ sau trận';end if;
  s:=s||jsonb_build_object('phase','lobby','ready','[]'::jsonb,'drawer',null,'word',null,'deadline',null,'round',0,'choices','[]'::jsonb,'guessed','[]'::jsonb);
 elsif a='skip_vote' then
  if s->>'phase'<>'drawing' then raise exception 'Chỉ bỏ qua trong lượt vẽ';end if;
  votes:=coalesce(s->'skip_votes','[]'::jsonb);if not(votes ? pid) then votes:=votes||to_jsonb(pid);end if;
  s:=s||jsonb_build_object('skip_votes',votes);
  if (select count(*) from jsonb_array_elements(ps) x where votes ? (x->>'id'))>=floor(jsonb_array_length(ps)/2.0)+1 then s:=s||jsonb_build_object('phase','reveal','deadline',nowsec+5);end if;
 elsif a='start' then
  if pid<>s->>'host' then raise exception 'Chỉ chủ phòng được bắt đầu'; end if;
  if s->>'phase' not in ('lobby','finished') then raise exception 'Ván đang diễn ra'; end if;
  if jsonb_array_length(ps)<2 then raise exception 'Cần ít nhất 2 người chơi'; end if;
  if s->>'phase'='lobby' and exists(select 1 from jsonb_array_elements(ps) x where x->>'id'<>pid and not(coalesce(s->'ready','[]'::jsonb) ? (x->>'id'))) then raise exception 'Chờ các thành viên sẵn sàng';end if;
  if party_mode='team' and jsonb_array_length(ps)<4 then raise exception 'Đấu đội cần ít nhất 4 người';end if;
  ps:=(select jsonb_agg(x||jsonb_build_object('score',0,'team',case when party_mode='team' then case when n%2=1 then 'mint' else 'violet' end else null end) order by n) from jsonb_array_elements(ps) with ordinality t(x,n));
  s:=s||jsonb_build_object('players',ps,'order',(select jsonb_agg(x->>'id') from jsonb_array_elements(ps) x),'turn',-1,'messages','[]'::jsonb,'assists','{}'::jsonb,'rewarded','{}'::jsonb,'profile_match',gen_random_uuid()::text,'profile_recorded',false);
  s:=doodly.party_next_turn(s)||jsonb_build_object('start_at',nowsec+3);
  s:=s||jsonb_build_object('deadline',(s->>'deadline')::numeric+3);
 elsif a='choose' then
  if pid<>s->>'drawer' or s->>'phase'<>'choosing' then raise exception 'Không phải lượt chọn từ của bạn'; end if;
  if coalesce((s->>'start_at')::numeric,0)>nowsec then raise exception 'Đợi đếm ngược kết thúc';end if;
  msg:=payload->>'word'; if msg is null or not (s->'choices' ? msg) then raise exception 'Từ không hợp lệ'; end if;
  s:=doodly.begin_drawing(s,msg,nowsec);
 elsif a='draw' then
  if pid<>s->>'drawer' or s->>'phase'<>'drawing' then raise exception 'Bạn không có quyền vẽ lúc này'; end if;
  if nowsec-(me->>'last_draw')::numeric<0.08 then raise exception 'Vẽ quá nhanh'; end if;
  stroke_key:=payload->>'stroke';
  if stroke_key is not null and stroke_key !~ '^[a-f0-9-]{36}$' then raise exception 'Mã nét vẽ không hợp lệ'; end if;
  v:=payload->'segments';
  if jsonb_typeof(v) is distinct from 'array' then raise exception 'Nét vẽ không hợp lệ'; end if;
  if jsonb_array_length(v) not between 1 and 100 then raise exception 'Nét vẽ không hợp lệ'; end if;
  if (payload->>'turn')::int is distinct from (s->>'turn')::int or (payload->>'epoch')::int is distinct from (s->>'epoch')::int then raise exception 'Nét vẽ của lượt cũ'; end if;
  for e in select value from jsonb_array_elements(v) loop
   if party_mode='chaos' then
    if s->>'challenge'='one_color' and lower(e->>'c')<>'#242238' then raise exception 'Thử thách: chỉ dùng bút tím than';end if;
    if s->>'challenge'='lines' and coalesce(e->>'kind','round')<>'line' then raise exception 'Thử thách: chỉ dùng đường thẳng';end if;
    if s->>'challenge'='no_eraser' and lower(e->>'c')='#ffffff' then raise exception 'Thử thách: không dùng tẩy hoặc màu trắng';end if;
   end if;
   if jsonb_typeof(e)<>'object' or not coalesce((e->>'c') ~ '^#[0-9a-fA-F]{6}$',false) or not coalesce((e->>'w')::numeric between 1 and 40,false) then raise exception 'Bút không hợp lệ'; end if;
   if coalesce(e->>'kind','round') not in ('round','pencil','marker','line','rect','ellipse','fill') then raise exception 'Công cụ không hợp lệ'; end if;
   foreach msg in array array['x','y','a','b'] loop
    if not coalesce((e->>msg)::numeric between 0 and 1,false) then raise exception 'Tọa độ không hợp lệ'; end if;
   end loop;
  end loop;
  if (select coalesce(sum(jsonb_array_length(ev.data->'segments')),0) from doodly.party_events ev where ev.code=c and ev.turn=(s->>'turn')::int)+jsonb_array_length(v)>6000 then raise exception 'Đã đạt giới hạn nét vẽ của lượt'; end if;
  if exists(select 1 from jsonb_array_elements(v) item where item->>'kind'='fill') then
   if (select count(*) from doodly.party_events ev cross join lateral jsonb_array_elements(ev.data->'segments') item where ev.code=c and ev.turn=(s->>'turn')::int and item->>'kind'='fill')+(select count(*) from jsonb_array_elements(v) item where item->>'kind'='fill')>60 then raise exception 'Đã đạt giới hạn tô vùng của lượt'; end if;
  end if;
  delete from doodly.party_events ev where ev.code=c and ev.turn=(s->>'turn')::int and (ev.data->>'epoch')::int=(s->>'epoch')::int and ev.data->>'undone'='true';
  insert into doodly.party_events(code,turn,data) values(c,(s->>'turn')::int,jsonb_build_object('epoch',(s->>'epoch')::int,'segments',v,'stroke',stroke_key));
  me:=me||jsonb_build_object('last_draw',nowsec);
 elsif a in ('undo','redo') then
  if party_mode='chaos' and s->>'challenge'='no_eraser' then raise exception 'Thử thách: không hoàn tác';end if;
  if pid<>s->>'drawer' or s->>'phase'<>'drawing' then raise exception 'Bạn không có quyền sửa tranh'; end if;
  if (payload->>'turn')::int is distinct from (s->>'turn')::int or (payload->>'epoch')::int is distinct from (s->>'epoch')::int then raise exception 'Nét vẽ của lượt cũ'; end if;
  select coalesce(ev.data->>'stroke','legacy:'||ev.id) into stroke_key from doodly.party_events ev
   where ev.code=c and ev.turn=(s->>'turn')::int and (ev.data->>'epoch')::int=(s->>'epoch')::int
   and coalesce(ev.data->>'undone','false')=case when a='undo' then 'false' else 'true' end
   order by case when a='undo' then ev.id end desc, case when a='redo' then ev.id end asc limit 1;
  if stroke_key is not null then
   new_epoch:=(s->>'epoch')::int+1;
   update doodly.party_events ev set data=ev.data||jsonb_build_object('epoch',new_epoch,'undone',case when coalesce(ev.data->>'stroke','legacy:'||ev.id)=stroke_key then a='undo' else coalesce((ev.data->>'undone')::boolean,false) end)
    where ev.code=c and ev.turn=(s->>'turn')::int and (ev.data->>'epoch')::int=(s->>'epoch')::int;
   s:=s||jsonb_build_object('epoch',new_epoch);
  end if;
 elsif a='use_item' then
  if wh is null or s->>'phase'<>'drawing' or pid=s->>'drawer' or s->'guessed' ? pid or not coalesce((s->>'items_enabled')::boolean,true) then raise exception 'Chưa thể dùng vật phẩm'; end if;
  if exists(select 1 from jsonb_array_elements(ps) x where x->>'id'=s->>'drawer' and x->>'wallet_hash'=wh) then raise exception 'Không thể dùng vật phẩm trong lượt của mình'; end if;
  if (payload->>'turn')::int is distinct from (s->>'turn')::int then raise exception 'Lượt chơi đã đổi'; end if;
  assist:=coalesce(s->'assists'->wh,'{}'::jsonb);used_count:=coalesce((assist->>'count')::int,0);
  if used_count>=2 or (assist->>'turn')::int=(s->>'turn')::int then raise exception 'Đã đạt giới hạn vật phẩm'; end if;
  assist_item:=payload->>'item';if assist_item is null or assist_item not in ('letter','topic') then raise exception 'Vật phẩm không hợp lệ'; end if;
  hint_data:=doodly.timed_hints(s->>'word',s->>'language',(s->>'duration')::int,(s->>'deadline')::numeric,nowsec,c||':'||(s->>'turn')||':'||(s->>'word'));
  assist_at:=(hint_data->>(case when assist_item='letter' then 'hint_next_at' else 'topic_next_at' end))::numeric;
  if assist_at is null or assist_at-nowsec>8 or assist_at<=nowsec then raise exception 'Chỉ mở sớm khi còn tối đa 8 giây đến gợi ý'; end if;
  if assist_item='topic' and coalesce(s->'custom_topics'->>(s->>'word'),doodly.word_topic(s->>'word',s->>'language')) in ('Từ riêng / chưa phân loại','Custom / uncategorized') then raise exception 'Từ này chưa có chủ đề'; end if;
  update doodly.wallets set inventory=jsonb_set(inventory,array[assist_item],to_jsonb((inventory->>assist_item)::int-1)) where hash=wh and coalesce((inventory->>assist_item)::int,0)>0;
  if not found then raise exception 'Bạn không có vật phẩm này'; end if;
  s:=jsonb_set(s,array['assists'],coalesce(s->'assists','{}'::jsonb)||jsonb_build_object(wh,jsonb_build_object('count',used_count+1,'turn',(s->>'turn')::int,'item',assist_item,'at',assist_at)),true);
 elsif a='clear' then
  if party_mode='chaos' and s->>'challenge'='no_eraser' then raise exception 'Thử thách: không xóa bảng';end if;
  if pid<>s->>'drawer' or s->>'phase'<>'drawing' then raise exception 'Không có quyền xóa'; end if;
  if payload ? 'turn' and ((payload->>'turn')::int is distinct from (s->>'turn')::int or (payload->>'epoch')::int is distinct from (s->>'epoch')::int) then raise exception 'Nét vẽ của lượt cũ'; end if;
  s:=s||jsonb_build_object('epoch',(s->>'epoch')::int+1);
 elsif a in ('guess','chat') then
  msg:=trim(coalesce(payload->>'text',''));
  if length(msg) not between 1 and 160 then raise exception 'Nội dung cần từ 1–160 ký tự'; end if;
  if a='chat' then
   if nowsec-coalesce((me->>'last_chat')::numeric,0)<0.7 then raise exception 'Chờ một chút trước khi gửi trò chuyện tiếp'; end if;
   me:=me||jsonb_build_object('last_chat',nowsec);
   if s->>'phase'='drawing' and position(doodly.norm(s->>'word') in doodly.norm(msg))>0 then
    feedback:=jsonb_build_object('kind','info','title','Giữ bí mật đáp án nhé!','text','Tin nhắn chưa được gửi vì có thể tiết lộ từ đang vẽ. Dùng ô Gửi đáp án nếu bạn muốn đoán.');
   else
    s:=doodly.emit(s,jsonb_build_object('kind','chat','player_id',pid,'name',me->>'name','text',msg));
    feedback:=jsonb_build_object('kind','sent','title','Đã gửi trò chuyện','text','Trò chuyện không tính điểm.');
   end if;
  else
   if nowsec-coalesce((me->>'last_guess')::numeric,0)<0.7 then raise exception 'Chờ một chút trước khi gửi đáp án tiếp'; end if;
   me:=me||jsonb_build_object('last_guess',nowsec);
   if s->>'phase'<>'drawing' or pid=s->>'drawer' or s->'guessed' ? pid then
    feedback:=jsonb_build_object('kind','info','title','Chưa thể gửi đáp án','text',case when s->'guessed' ? pid then 'Bạn đã đoán đúng lượt này. Có thể trò chuyện với hội bạn!' when pid=s->>'drawer' then 'Bạn đang vẽ. Hãy dùng hình ảnh để gợi ý cho hội bạn.' else 'Chờ người vẽ chọn từ và bắt đầu lượt nhé.' end);
   elsif payload ? 'turn' and (payload->>'turn')::int is distinct from (s->>'turn')::int then
    feedback:=jsonb_build_object('kind','info','title','Lượt chơi đã đổi','text','Đáp án này chưa được tính. Hãy nhìn bức vẽ của lượt mới.');
   elsif doodly.norm(msg)=doodly.norm(s->>'word') then
    correct:=true;got:=jsonb_array_length(s->'guessed');eligible:=greatest(1,coalesce((s->>'eligible_count')::int,jsonb_array_length(ps)-1));
    base_pts:=100;
    speed_pts:=greatest(0,least(400,round(400*((s->>'deadline')::numeric-nowsec)/(s->>'duration')::int)::int));
    first_pts:=case when got=0 then 50 else 0 end;
    if wh is not null and (s->'assists'->wh->>'turn')::int=(s->>'turn')::int then
     penalty:=ceil((base_pts+speed_pts+first_pts)*0.2)::int;
    end if;
    pts:=base_pts+speed_pts+first_pts-penalty;
    if wh is not null and (s->'rewarded'->>wh)::int is distinct from (s->>'turn')::int and not exists(select 1 from jsonb_array_elements(ps) x where x->>'id'=s->>'drawer' and x->>'wallet_hash'=wh) then
     s:=jsonb_set(s,array['rewarded'],coalesce(s->'rewarded','{}'::jsonb)||jsonb_build_object(wh,(s->>'turn')::int),true);
     update doodly.wallets set coins=least(1000000,coins+10),earned=case when reward_day=current_date then earned+10 else 10 end,reward_day=current_date
      where hash=wh and (reward_day<>current_date or earned<=90) and coins<=999990 returning 10 into reward;
     reward:=coalesce(reward,0);
     update doodly.wallets set xp=xp+10,correct_count=correct_count+1 where hash=wh;
    end if;
    drawer_pts:=greatest(0,least(300-coalesce((s->>'drawing_awarded')::int,0),floor(300.0*(got+1)/eligible)::int-floor(300.0*got/eligible)::int));
    breakdown:=jsonb_build_object('base',base_pts,'speed',speed_pts,'first',first_pts,'total',pts,'drawer',drawer_pts,'assist_penalty',penalty);
    ps:=(select jsonb_agg(case when x->>'id'=pid then x||jsonb_build_object('score',(x->>'score')::int+pts) when x->>'id'=s->>'drawer' then x||jsonb_build_object('score',(x->>'score')::int+drawer_pts) else x end) from jsonb_array_elements(ps) x);
    s:=s||jsonb_build_object('guessed',s->'guessed'||to_jsonb(pid),'drawing_awarded',coalesce((s->>'drawing_awarded')::int,0)+drawer_pts);
    s:=doodly.emit(s,jsonb_build_object('kind','correct','player_id',pid,'name',me->>'name','text',(me->>'name')||' đã đoán đúng!','correct',true,'points',pts,'drawer_points',drawer_pts,'breakdown',breakdown));
    feedback:=jsonb_build_object('kind','correct','title','Đúng rồi! +'||pts||' điểm','text','Đáp án của bạn đã được tính điểm.','points',pts,'breakdown',breakdown,'coins',reward);
    if jsonb_array_length(s->'guessed')>=jsonb_array_length(ps)-1 then s:=s||jsonb_build_object('phase','reveal','deadline',nowsec+5); end if;
   else
    s:=doodly.emit(s,jsonb_build_object('kind','guess','player_id',pid,'name',me->>'name','text',msg,'correct',false));
    feedback:=jsonb_build_object('kind','wrong','title','Chưa đúng rồi!','text','Không trừ điểm. Nhìn thêm một chút và thử lại nhé.','points',0);
   end if;
  end if;
  if feedback is not null then feedback:=feedback||jsonb_build_object('id',gen_random_uuid()::text,'channel',case when a='chat' then 'chat' else 'answer' end); end if;
 elsif a='kick' then
  target:=payload->>'id';
  if pid<>s->>'host' or target=pid then raise exception 'Không có quyền mời người này ra'; end if;
  select x->>'hash' into msg from jsonb_array_elements(ps) x where x->>'id'=target;
  if msg is null then raise exception 'Người chơi này đã rời phòng'; end if;
  select x->>'name' into target from jsonb_array_elements(ps) x where x->>'id'=payload->>'id';
  s:=doodly.emit(s,jsonb_build_object('kind','leave','text',target||' đã được chủ phòng mời ra.'));target:=payload->>'id';
  s:=s||jsonb_build_object('banned',coalesce(s->'banned','[]'::jsonb)||to_jsonb(msg));
  ps:=(select coalesce(jsonb_agg(x),'[]'::jsonb) from jsonb_array_elements(ps) x where x->>'id'<>target);
 elsif a='leave' then
  s:=doodly.emit(s,jsonb_build_object('kind','leave','player_id',pid,'name',me->>'name','text',(me->>'name')||' đã rời phòng.'));
  ps:=(select coalesce(jsonb_agg(x),'[]'::jsonb) from jsonb_array_elements(ps) x where x->>'id'<>pid);
 elsif a not in ('poll','create','join') then raise exception 'Thao tác không hợp lệ';
 end if;
 ps:=(select coalesce(jsonb_agg(case when x->>'id'=pid then x||jsonb_build_object('last_chat',me->'last_chat','last_guess',coalesce(me->'last_guess','0'::jsonb),'last_draw',me->'last_draw') else x end),'[]'::jsonb) from jsonb_array_elements(ps) x);
 s:=s||jsonb_build_object('players',ps);
 if not exists(select 1 from jsonb_array_elements(ps) x where x->>'id'=s->>'host') then s:=s||jsonb_build_object('host',ps->0->>'id'); end if;
 if s->>'host' is distinct from old_host and old_host is not null and s->>'host' is not null then
  select x->>'name' into msg from jsonb_array_elements(ps) x where x->>'id'=s->>'host';
  s:=doodly.emit(s,jsonb_build_object('kind','system','text',msg||' là chủ phòng mới.'));
 end if;
 if s->>'phase' is distinct from original_phase or (s->>'turn')::int is distinct from original_turn or s->>'drawer' is distinct from original_drawer then
  select x->>'name' into msg from jsonb_array_elements(ps) x where x->>'id'=s->>'drawer';
  if s->>'phase'='choosing' then s:=doodly.emit(s,jsonb_build_object('kind','turn','player_id',s->>'drawer','text','Tới lượt '||coalesce(msg,'họa sĩ')||' chọn từ và vẽ.'));
  elsif s->>'phase'='drawing' then s:=doodly.emit(s,jsonb_build_object('kind','drawing','player_id',s->>'drawer','text',coalesce(msg,'Họa sĩ')||' đang vẽ. Hội bạn gửi đáp án nhé!'));
  elsif s->>'phase'='reveal' then s:=doodly.emit(s,jsonb_build_object('kind','reveal','text','Hết lượt! Đáp án: '||coalesce(s->>'word','không có từ được chọn')||'. Chuẩn bị đổi người vẽ.'));
  elsif s->>'phase'='finished' then s:=doodly.emit(s,jsonb_build_object('kind','finished','text','Ván chơi kết thúc! Xem bảng tổng kết và chơi ván nữa nhé.'));
  elsif s->>'phase'='lobby' then s:=doodly.emit(s,jsonb_build_object('kind','system','text','Ván tạm dừng. Cần ít nhất 2 người để bắt đầu lại.'));
  end if;
 end if;
 if s->>'phase'='finished' and s->>'profile_match' is not null and not coalesce((s->>'profile_recorded')::boolean,false) then
  s:=s||jsonb_build_object('profile_recorded',true);
  select max((x->>'score')::int) into winner_score from jsonb_array_elements(ps) x;
  select coalesce(sum((x->>'score')::int) filter(where x->>'team'='mint'),0),coalesce(sum((x->>'score')::int) filter(where x->>'team'='violet'),0) into team_a,team_b from jsonb_array_elements(ps) x;
  for p in select distinct on (x->>'wallet_hash') x from jsonb_array_elements(ps) x where x->>'wallet_hash' is not null and s->'order' ? (x->>'id') order by x->>'wallet_hash',(x->>'score')::int desc loop
   win_flag:=case when party_mode='team' then case when p->>'team'='mint' then team_a>=team_b else team_b>=team_a end else (p->>'score')::int=winner_score end;
   insert into doodly.party_results(match_id,wallet_hash,name,avatar,score,won,public_rank) values((s->>'profile_match')::uuid,p->>'wallet_hash',p->>'name',(p->>'avatar')::int,(p->>'score')::int,win_flag,s->>'visibility'='public') on conflict do nothing;
   match_entry:=jsonb_build_object('id',s->>'profile_match','at',nowsec,'score',(p->>'score')::int,'won',win_flag,'players',jsonb_array_length(ps),'rounds',(s->>'rounds')::int);
   update doodly.wallets w set matches=w.matches+1,wins=w.wins+case when win_flag then 1 else 0 end,
    xp=w.xp+30+case when win_flag then 20 else 0 end,
    match_history=(select coalesce(jsonb_agg(z order by n),'[]') from jsonb_array_elements(jsonb_build_array(match_entry)||w.match_history) with ordinality t(z,n) where n<=20)
    where w.hash=p->>'wallet_hash';
  end loop;
 end if;
 update doodly.party_rooms r set state=s,updated_at=now() where r.code=c;
 if random()<0.005 then delete from doodly.party_rooms r where r.updated_at<now()-interval '4 hours'; delete from doodly.party_sessions where created_at<now()-interval '1 day'; end if;
 delete from doodly.party_events ev where ev.code=c and ev.turn<>(s->>'turn')::int;
 cursor_id:=greatest(0,coalesce((payload->>'cursor')::bigint,0));
 if (payload->>'paint_turn')::int is distinct from (s->>'turn')::int or (payload->>'paint_epoch')::int is distinct from (s->>'epoch')::int then
  if payload ? 'paint_turn' or a in ('undo','redo') then cursor_id:=0; end if;
 end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',ev.id,'data',ev.data) order by ev.id),'[]'::jsonb) into event_list from doodly.party_events ev where ev.code=c and ev.turn=(s->>'turn')::int and (ev.data->>'epoch')::int=(s->>'epoch')::int and coalesce(ev.data->>'undone','false')='false' and ev.id>cursor_id;
 ps:=(select coalesce(jsonb_agg(x-'wallet_hash'-'hash'-'last_chat'-'last_guess'-'last_draw'-'seen'),'[]'::jsonb) from jsonb_array_elements(ps) x);
 v:=jsonb_build_object('code',c,'me',pid,'players',ps,'host',s->>'host','phase',s->>'phase','turn',s->'turn','round',s->'round','rounds',s->'rounds','duration',s->'duration','scoring','speed','drawing_awarded',coalesce((s->>'drawing_awarded')::int,0),'language',s->'language','drawer',s->>'drawer','deadline',s->'deadline','server_time',nowsec,'epoch',s->'epoch','guessed',s->'guessed','messages',(select coalesce(jsonb_agg(x order by (x->>'at')::numeric),'[]'::jsonb) from jsonb_array_elements(s->'messages') x),'events',event_list);
 if pid=s->>'drawer' and s->>'phase'='drawing' then
  v:=v||jsonb_build_object('can_undo',exists(select 1 from doodly.party_events ev where ev.code=c and ev.turn=(s->>'turn')::int and (ev.data->>'epoch')::int=(s->>'epoch')::int and coalesce(ev.data->>'undone','false')='false'),'can_redo',exists(select 1 from doodly.party_events ev where ev.code=c and ev.turn=(s->>'turn')::int and (ev.data->>'epoch')::int=(s->>'epoch')::int and ev.data->>'undone'='true'));
 end if;
 if s->>'phase'='reveal' or (pid=s->>'drawer' and s->>'phase'='drawing') then v:=v||jsonb_build_object('word',s->>'word'); end if;
 if s->>'phase'='choosing' and pid=s->>'drawer' then v:=v||jsonb_build_object('choices',s->'choices'); end if;
 if s->>'phase'='drawing' then
  v:=v||doodly.timed_hints(s->>'word',s->>'language',(s->>'duration')::int,(s->>'deadline')::numeric,nowsec,c||':'||(s->>'turn')||':'||(s->>'word'));
  if v ? 'topic' and s->'custom_topics'->>(s->>'word') is not null then
   v:=v||jsonb_build_object('topic',s->'custom_topics'->>(s->>'word'));
  end if;
 end if;
 v:=v||jsonb_build_object('items_enabled',coalesce((s->>'items_enabled')::boolean,true));
 if wh is not null then
  assist:=coalesce(s->'assists'->wh,'{}'::jsonb);
  v:=v||jsonb_build_object('wallet',doodly.wallet_view(wh),'assist_count',coalesce((assist->>'count')::int,0),'assist_used',coalesce((assist->>'turn')::int=(s->>'turn')::int,false));
  if s->>'phase'='drawing' and pid<>s->>'drawer' and (assist->>'turn')::int=(s->>'turn')::int then
   if assist->>'item'='letter' and (assist->>'at')::numeric>nowsec then
    hint_data:=doodly.timed_hints(s->>'word',s->>'language',(s->>'duration')::int,(s->>'deadline')::numeric,(assist->>'at')::numeric,c||':'||(s->>'turn')||':'||(s->>'word'));
    v:=v||jsonb_build_object('hint',hint_data->'hint','hint_revealed',hint_data->'hint_revealed','hint_next_at',hint_data->'hint_next_at');
   elsif assist->>'item'='topic' then
    v:=v||jsonb_build_object('topic',coalesce(s->'custom_topics'->>(s->>'word'),doodly.word_topic(s->>'word',s->>'language')),'topic_next_at',null);
   end if;
  end if;
 end if;
 v:=v||jsonb_build_object('party_mode',party_mode,'visibility',s->>'visibility','ready',coalesce(s->'ready','[]'::jsonb),'skip_votes',coalesce(s->'skip_votes','[]'::jsonb),'challenge',s->'challenge','start_at',s->'start_at','custom_count',jsonb_array_length(s->'custom'));
 if s->>'phase'='lobby' and pid=s->>'host' then v:=v||jsonb_build_object('room_custom',s->'custom','room_topics',s->'custom_topics');end if;
 if feedback is not null then v:=v||jsonb_build_object('feedback',feedback); end if;
 return v||jsonb_build_object('version','2.4.0');
end $function$
;
revoke all on function doodly.handle_party(text,text,text,jsonb) from public,anon,authenticated;
grant execute on function doodly.handle_party(text,text,text,jsonb) to anon,authenticated;
create function public.doodly_party_action(a text,token text,code text default '',payload jsonb default '{}'::jsonb) returns jsonb language sql set search_path='' as $f$ select doodly.handle_party(a,token,code,payload) $f$;
revoke all on function public.doodly_party_action(text,text,text,jsonb) from public;
grant execute on function public.doodly_party_action(text,text,text,jsonb) to anon,authenticated;