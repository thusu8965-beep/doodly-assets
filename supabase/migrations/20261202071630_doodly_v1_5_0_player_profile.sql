
-- Upgrade from production 1.4.0. Existing wallets, rooms and balances are retained.
alter table doodly.wallets add column if not exists display_name text not null default '';
alter table doodly.wallets add column if not exists avatar int not null default 0;
alter table doodly.wallets add column if not exists xp bigint not null default 0;
alter table doodly.wallets add column if not exists correct_count bigint not null default 0;
alter table doodly.wallets add column if not exists matches bigint not null default 0;
alter table doodly.wallets add column if not exists wins bigint not null default 0;
alter table doodly.wallets add column if not exists match_history jsonb not null default '[]';
create table if not exists doodly.account_wallets (
 user_id uuid primary key, wallet_hash text not null unique references doodly.wallets(hash), linked_at timestamptz not null default now()
);
alter table doodly.account_wallets enable row level security;
revoke all on doodly.account_wallets from public,anon,authenticated;
-- No user-supplied account ID or hash is accepted. The authenticated JWT determines identity.
create or replace function doodly.resolve_wallet(guest_hash text, uid uuid, claim_guest boolean) returns text language plpgsql set search_path='' as $$
declare w text;
begin
 if uid is null then
  if guest_hash is not null then
   insert into doodly.wallets(hash) values(guest_hash) on conflict do nothing;
   perform 1 from doodly.wallets where hash=guest_hash for update;
  end if;
  if guest_hash is not null and exists(select 1 from doodly.account_wallets a where a.wallet_hash=guest_hash) then raise exception 'Ví khách đã liên kết. Hãy đăng nhập lại.'; end if;
  return guest_hash;
 end if;
 perform pg_advisory_xact_lock(hashtextextended(uid::text,150));
 select a.wallet_hash into w from doodly.account_wallets a where a.user_id=uid;
 if w is not null then return w; end if;
 if claim_guest and guest_hash is not null then
  -- Lock the guest wallet before checking ownership, so two accounts cannot claim it.
  insert into doodly.wallets(hash) values(guest_hash) on conflict do nothing;
  perform 1 from doodly.wallets where hash=guest_hash for update;
  if not exists(select 1 from doodly.account_wallets a where a.wallet_hash=guest_hash) then w:=guest_hash; end if;
 end if;
 if w is null then w:=encode(extensions.gen_random_bytes(32),'hex'); end if;
 insert into doodly.wallets(hash) values(w) on conflict do nothing;
 insert into doodly.account_wallets(user_id,wallet_hash) values(uid,w);
 return w;
end $$;
revoke all on function doodly.resolve_wallet(text,uuid,boolean) from public,anon,authenticated;
create or replace function doodly.wallet_view(h text) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('coins',coins,'inventory',inventory,'owned',owned,'equipped',equipped,'earned_today',case when reward_day=current_date then earned else 0 end,'profile',jsonb_build_object('name',display_name,'avatar',avatar,'xp',xp,'level',1+xp/100,'correct',correct_count,'matches',matches,'wins',wins,'history',match_history)) from doodly.wallets where hash=h
$$;
create or replace function doodly.handle(a text, token text, code text default '', payload jsonb default '{}'::jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare h text; s jsonb; ps jsonb; p jsonb; me jsonb; pid text; idx int; i int; ct int; v jsonb; e jsonb; msg text; sec numeric; nowsec numeric:=extract(epoch from clock_timestamp()); c text:=upper(trim(code)); pts int; correct boolean:=false; cursor_id bigint; event_list jsonb; choices jsonb; original_phase text; original_turn int; original_drawer text; old_host text; target text; feedback jsonb; breakdown jsonb; base_pts int; speed_pts int; first_pts int; drawer_pts int; got int; eligible int; mode text; joined boolean:=false; stroke_key text; new_epoch int; custom_topics jsonb; wh text; requested_avatar int; assist jsonb; assist_item text; hint_data jsonb; assist_at numeric; used_count int; reward int:=0; wallet_data jsonb; penalty int:=0; uid uuid:=auth.uid(); guest_hash text; owner_uid uuid; profile_name text; winner_score int; match_entry jsonb;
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
  -- A finite free-tier safety ceiling and per-session room creation limit.
  if (select count(*) from doodly.rooms)>100 then raise exception 'Máy chủ đang đầy, thử lại sau'; end if;
  insert into doodly.sessions(hash) values(h) on conflict do nothing;
  update doodly.sessions set creates=creates+1 where hash=h and creates<10;
  if not found then raise exception 'Đã đạt giới hạn tạo phòng của phiên'; end if;
  loop c:=upper(encode(extensions.gen_random_bytes(4),'hex')); exit when not exists(select 1 from doodly.rooms r where r.code=c); end loop;
  if payload->>'language' not in ('vi','en') then payload:=payload||'{"language":"vi"}'; end if;
  choices:=coalesce(payload->'custom','[]'::jsonb);
  if jsonb_typeof(choices)<>'array' or jsonb_array_length(choices)>100 then raise exception 'Tối đa 100 từ riêng'; end if;
  if exists(select 1 from jsonb_array_elements(choices) x where jsonb_typeof(x)<>'string' or length(trim(x#>>'{}')) not between 2 and 40) then raise exception 'Mỗi từ dài 2–40 ký tự'; end if;
  custom_topics:=coalesce(payload->'custom_topics','{}'::jsonb);
  if jsonb_typeof(custom_topics) is distinct from 'object' then raise exception 'Chủ đề không hợp lệ'; end if;
  if (select count(*) from jsonb_object_keys(custom_topics))>100 then raise exception 'Tối đa 100 từ có chủ đề'; end if;
  if exists(select 1 from jsonb_each(custom_topics) m where not (choices ? m.key) or jsonb_typeof(m.value)<>'string' or length(trim(m.value#>>'{}')) not between 1 and 60 or (m.value#>>'{}') ~ '[[:cntrl:]]') then raise exception 'Chủ đề không hợp lệ'; end if;
  s:=jsonb_build_object('phase','lobby','host',null,'players','[]'::jsonb,'turn',-1,'round',0,'rounds',greatest(1,least(5,coalesce((payload->>'rounds')::int,3))),'duration',greatest(30,least(120,coalesce((payload->>'duration')::int,60))),'language',coalesce(payload->>'language','vi'),'scoring','speed','custom',choices,'custom_topics',custom_topics,'items_enabled',coalesce((payload->>'items_enabled')::boolean,true),'assists','{}'::jsonb,'rewarded','{}'::jsonb,'messages','[]'::jsonb,'order','[]'::jsonb,'guessed','[]'::jsonb,'epoch',0,'word',null,'drawer',null,'choices','[]'::jsonb);
  insert into doodly.rooms(code,state) values(c,s);
 end if;
 select r.state into s from doodly.rooms r where r.code=c and r.updated_at>now()-interval '4 hours' for update;
 if not found then raise exception 'Không tìm thấy phòng hoặc phòng đã hết hạn'; end if;
 ps:=s->'players';
 select value into me from jsonb_array_elements(ps) where value->>'hash'=h;
 if a in ('create','join') and me is null then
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
   else s:=doodly.next_turn(s); end if;
  end if;
 end if;
 if a='start' then
  if pid<>s->>'host' then raise exception 'Chỉ chủ phòng được bắt đầu'; end if;
  if s->>'phase' not in ('lobby','finished') then raise exception 'Ván đang diễn ra'; end if;
  if jsonb_array_length(ps)<2 then raise exception 'Cần ít nhất 2 người chơi'; end if;
  ps:=(select jsonb_agg(x||'{"score":0}') from jsonb_array_elements(ps) x);
  s:=s||jsonb_build_object('players',ps,'order',(select jsonb_agg(x->>'id') from jsonb_array_elements(ps) x),'turn',-1,'messages','[]'::jsonb,'assists','{}'::jsonb,'rewarded','{}'::jsonb,'profile_match',gen_random_uuid()::text,'profile_recorded',false);
  s:=doodly.next_turn(s);
 elsif a='choose' then
  if pid<>s->>'drawer' or s->>'phase'<>'choosing' then raise exception 'Không phải lượt chọn từ của bạn'; end if;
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
   if jsonb_typeof(e)<>'object' or not coalesce((e->>'c') ~ '^#[0-9a-fA-F]{6}$',false) or not coalesce((e->>'w')::numeric between 1 and 40,false) then raise exception 'Bút không hợp lệ'; end if;
   if coalesce(e->>'kind','round') not in ('round','pencil','marker','line','rect','ellipse','fill') then raise exception 'Công cụ không hợp lệ'; end if;
   foreach msg in array array['x','y','a','b'] loop
    if not coalesce((e->>msg)::numeric between 0 and 1,false) then raise exception 'Tọa độ không hợp lệ'; end if;
   end loop;
  end loop;
  if (select coalesce(sum(jsonb_array_length(ev.data->'segments')),0) from doodly.events ev where ev.code=c and ev.turn=(s->>'turn')::int)+jsonb_array_length(v)>6000 then raise exception 'Đã đạt giới hạn nét vẽ của lượt'; end if;
  if exists(select 1 from jsonb_array_elements(v) item where item->>'kind'='fill') then
   if (select count(*) from doodly.events ev cross join lateral jsonb_array_elements(ev.data->'segments') item where ev.code=c and ev.turn=(s->>'turn')::int and item->>'kind'='fill')+(select count(*) from jsonb_array_elements(v) item where item->>'kind'='fill')>60 then raise exception 'Đã đạt giới hạn tô vùng của lượt'; end if;
  end if;
  delete from doodly.events ev where ev.code=c and ev.turn=(s->>'turn')::int and (ev.data->>'epoch')::int=(s->>'epoch')::int and ev.data->>'undone'='true';
  insert into doodly.events(code,turn,data) values(c,(s->>'turn')::int,jsonb_build_object('epoch',(s->>'epoch')::int,'segments',v,'stroke',stroke_key));
  me:=me||jsonb_build_object('last_draw',nowsec);
 elsif a in ('undo','redo') then
  if pid<>s->>'drawer' or s->>'phase'<>'drawing' then raise exception 'Bạn không có quyền sửa tranh'; end if;
  if (payload->>'turn')::int is distinct from (s->>'turn')::int or (payload->>'epoch')::int is distinct from (s->>'epoch')::int then raise exception 'Nét vẽ của lượt cũ'; end if;
  select coalesce(ev.data->>'stroke','legacy:'||ev.id) into stroke_key from doodly.events ev
   where ev.code=c and ev.turn=(s->>'turn')::int and (ev.data->>'epoch')::int=(s->>'epoch')::int
   and coalesce(ev.data->>'undone','false')=case when a='undo' then 'false' else 'true' end
   order by case when a='undo' then ev.id end desc, case when a='redo' then ev.id end asc limit 1;
  if stroke_key is not null then
   new_epoch:=(s->>'epoch')::int+1;
   update doodly.events ev set data=ev.data||jsonb_build_object('epoch',new_epoch,'undone',case when coalesce(ev.data->>'stroke','legacy:'||ev.id)=stroke_key then a='undo' else coalesce((ev.data->>'undone')::boolean,false) end)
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
  for p in select distinct on (x->>'wallet_hash') x from jsonb_array_elements(ps) x where x->>'wallet_hash' is not null and s->'order' ? (x->>'id') order by x->>'wallet_hash',(x->>'score')::int desc loop
   match_entry:=jsonb_build_object('id',s->>'profile_match','at',nowsec,'score',(p->>'score')::int,'won',(p->>'score')::int=winner_score,'players',jsonb_array_length(ps),'rounds',(s->>'rounds')::int);
   update doodly.wallets w set matches=w.matches+1,wins=w.wins+case when (p->>'score')::int=winner_score then 1 else 0 end,
    xp=w.xp+30+case when (p->>'score')::int=winner_score then 20 else 0 end,
    match_history=(select coalesce(jsonb_agg(z order by n),'[]') from jsonb_array_elements(jsonb_build_array(match_entry)||w.match_history) with ordinality t(z,n) where n<=20)
    where w.hash=p->>'wallet_hash';
  end loop;
 end if;
 update doodly.rooms r set state=s,updated_at=now() where r.code=c;
 if random()<0.005 then delete from doodly.rooms r where r.updated_at<now()-interval '4 hours'; delete from doodly.sessions where created_at<now()-interval '1 day'; end if;
 delete from doodly.events ev where ev.code=c and ev.turn<>(s->>'turn')::int;
 cursor_id:=greatest(0,coalesce((payload->>'cursor')::bigint,0));
 if (payload->>'paint_turn')::int is distinct from (s->>'turn')::int or (payload->>'paint_epoch')::int is distinct from (s->>'epoch')::int then
  if payload ? 'paint_turn' or a in ('undo','redo') then cursor_id:=0; end if;
 end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',ev.id,'data',ev.data) order by ev.id),'[]'::jsonb) into event_list from doodly.events ev where ev.code=c and ev.turn=(s->>'turn')::int and (ev.data->>'epoch')::int=(s->>'epoch')::int and coalesce(ev.data->>'undone','false')='false' and ev.id>cursor_id;
 ps:=(select coalesce(jsonb_agg(x-'wallet_hash'-'hash'-'last_chat'-'last_guess'-'last_draw'-'seen'),'[]'::jsonb) from jsonb_array_elements(ps) x);
 v:=jsonb_build_object('code',c,'me',pid,'players',ps,'host',s->>'host','phase',s->>'phase','turn',s->'turn','round',s->'round','rounds',s->'rounds','duration',s->'duration','scoring','speed','drawing_awarded',coalesce((s->>'drawing_awarded')::int,0),'language',s->'language','drawer',s->>'drawer','deadline',s->'deadline','server_time',nowsec,'epoch',s->'epoch','guessed',s->'guessed','messages',(select coalesce(jsonb_agg(x order by (x->>'at')::numeric),'[]'::jsonb) from jsonb_array_elements(s->'messages') x),'events',event_list);
 if pid=s->>'drawer' and s->>'phase'='drawing' then
  v:=v||jsonb_build_object('can_undo',exists(select 1 from doodly.events ev where ev.code=c and ev.turn=(s->>'turn')::int and (ev.data->>'epoch')::int=(s->>'epoch')::int and coalesce(ev.data->>'undone','false')='false'),'can_redo',exists(select 1 from doodly.events ev where ev.code=c and ev.turn=(s->>'turn')::int and (ev.data->>'epoch')::int=(s->>'epoch')::int and ev.data->>'undone'='true'));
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
 if feedback is not null then v:=v||jsonb_build_object('feedback',feedback); end if;
 return v||jsonb_build_object('version','1.5.0');
end $$;


