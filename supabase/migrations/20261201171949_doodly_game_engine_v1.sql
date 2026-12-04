-- Doodly authoritative game engine. No direct client table access.
create schema if not exists doodly;
revoke all on schema doodly from public;
grant usage on schema doodly to anon, authenticated;
create table doodly.sessions (hash text primary key, created_at timestamptz not null default now(), creates int not null default 0);
create table doodly.rooms (code text primary key, state jsonb not null, updated_at timestamptz not null default now());
create table doodly.events (id bigint generated always as identity primary key, code text not null references doodly.rooms on delete cascade, turn int not null, data jsonb not null);
create index events_room_turn on doodly.events(code,turn,id);
alter table doodly.sessions enable row level security;
alter table doodly.rooms enable row level security;
alter table doodly.events enable row level security;
revoke all on all tables in schema doodly from public, anon, authenticated;
create function doodly.norm(t text) returns text language sql immutable set search_path='' as $$ select lower(regexp_replace(translate(normalize(trim(t),NFD),'đĐ','dD'), U&'[\0300-\036f]', '', 'g')) $$;
create function doodly.choices(lang text, custom jsonb) returns jsonb language sql volatile set search_path='' as $$
select jsonb_agg(word) from (select value word from jsonb_array_elements_text(case when jsonb_array_length(custom)>=3 then custom when lang='en' then '["cat","dog","elephant","butterfly","shark","penguin","giraffe","rabbit","turtle","octopus","pizza","ice cream","watermelon","banana","birthday cake","coffee","hamburger","carrot","sunflower","rainbow","snowman","volcano","mountain","island","moon","sun","star","cloud","tornado","umbrella","airplane","bicycle","train","rocket","sailboat","helicopter","castle","lighthouse","bridge","windmill","guitar","piano","camera","robot","astronaut","pirate","wizard","mermaid","dinosaur","treasure","backpack","headphones","glasses","toothbrush","alarm clock","candle","balloon","basketball","football","skateboard"]'::jsonb else '["con mèo","con chó","con voi","con bướm","cá mập","chim cánh cụt","hươu cao cổ","con thỏ","con rùa","bạch tuộc","bánh pizza","cây kem","dưa hấu","quả chuối","bánh sinh nhật","cà phê","bánh mì","củ cà rốt","hoa hướng dương","cầu vồng","người tuyết","núi lửa","ngọn núi","hòn đảo","mặt trăng","mặt trời","ngôi sao","đám mây","cơn lốc","cái ô","máy bay","xe đạp","tàu hỏa","tên lửa","thuyền buồm","trực thăng","lâu đài","hải đăng","cây cầu","cối xay gió","đàn ghi ta","đàn piano","máy ảnh","người máy","phi hành gia","cướp biển","phù thủy","nàng tiên cá","khủng long","kho báu","ba lô","tai nghe","kính mắt","bàn chải","đồng hồ","ngọn nến","bóng bay","bóng rổ","bóng đá","ván trượt"]'::jsonb end) order by random() limit 3) q $$;
create function doodly.next_turn(s jsonb) returns jsonb language plpgsql volatile set search_path='' as $$
declare n int:=jsonb_array_length(s->'order'); t int:=(s->>'turn')::int+1; d text;
begin
 if n<2 then return s||jsonb_build_object('phase','lobby','word',null,'choices','[]'::jsonb); end if;
 if t>=n*(s->>'rounds')::int then return s||jsonb_build_object('phase','finished','word',null,'choices','[]'::jsonb,'deadline',null); end if;
 while t<n*(s->>'rounds')::int and not exists(select 1 from jsonb_array_elements(s->'players') x where x->>'id'=s->'order'->>(t%n)) loop t:=t+1; end loop;
 if t>=n*(s->>'rounds')::int then return s||jsonb_build_object('phase','finished','word',null,'choices','[]'::jsonb,'deadline',null); end if;
 d:=s->'order'->>(t%n);
 return s||jsonb_build_object('turn',t,'round',t/n+1,'drawer',d,'phase','choosing','word',null,'guessed','[]'::jsonb,'epoch',0,'choices',doodly.choices(s->>'language',s->'custom'),'deadline',extract(epoch from clock_timestamp())+15);
end $$;
create function doodly.handle(a text, token text, code text default '', payload jsonb default '{}'::jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare h text; s jsonb; ps jsonb; p jsonb; me jsonb; pid text; idx int; i int; ct int; v jsonb; e jsonb; msg text; sec numeric; nowsec numeric:=extract(epoch from clock_timestamp()); c text:=upper(trim(code)); pts int; correct boolean:=false; cursor_id bigint; event_list jsonb; choices jsonb; original_phase text; target text;
begin
 if token is null or token !~ '^[a-f0-9]{64}$' then raise exception 'Phiên không hợp lệ'; end if;
 if payload is null or jsonb_typeof(payload)<>'object' or octet_length(payload::text)>65000 then raise exception 'Dữ liệu không hợp lệ'; end if;
 h:=encode(extensions.digest(token,'sha256'),'hex');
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
  s:=jsonb_build_object('phase','lobby','host',null,'players','[]'::jsonb,'turn',-1,'round',0,'rounds',greatest(1,least(5,coalesce((payload->>'rounds')::int,3))),'duration',greatest(30,least(120,coalesce((payload->>'duration')::int,60))),'language',coalesce(payload->>'language','vi'),'custom',choices,'messages','[]'::jsonb,'order','[]'::jsonb,'guessed','[]'::jsonb,'epoch',0,'word',null,'drawer',null,'choices','[]'::jsonb);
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
  me:=jsonb_build_object('id',pid,'hash',h,'name',msg,'score',0,'seen',nowsec,'last_chat',0,'last_draw',0,'avatar',greatest(0,least(7,coalesce((payload->>'avatar')::int,0))));
  ps:=ps||jsonb_build_array(me);
  if s->>'host' is null then s:=s||jsonb_build_object('host',pid); end if;
 end if;
 if me is null then raise exception 'Bạn chưa tham gia phòng này'; end if;
 pid:=me->>'id'; original_phase:=s->>'phase';
 -- Remove stale players, elect an active host, retain reconnects for 90 seconds.
 ps:=(select coalesce(jsonb_agg(case when x->>'id'=pid then x||jsonb_build_object('seen',nowsec) else x end),'[]'::jsonb) from jsonb_array_elements(ps) x where x->>'id'=pid or (x->>'seen')::numeric>nowsec-90);
 s:=s||jsonb_build_object('players',ps);
 if not exists(select 1 from jsonb_array_elements(ps) x where x->>'id'=s->>'host') then s:=s||jsonb_build_object('host',ps->0->>'id'); end if;
 if s->>'phase' in ('choosing','drawing','reveal') then
  if jsonb_array_length(ps)<2 then s:=s||'{"phase":"lobby","word":null,"choices":[],"drawer":null}';
  elsif s->>'phase'<>'reveal' and not exists(select 1 from jsonb_array_elements(ps) x where x->>'id'=s->>'drawer') then s:=s||jsonb_build_object('phase','reveal','deadline',nowsec+3);
  elsif nowsec>=(s->>'deadline')::numeric then
   if s->>'phase'='choosing' then s:=s||jsonb_build_object('phase','drawing','word',s->'choices'->>0,'choices','[]'::jsonb,'deadline',nowsec+(s->>'duration')::int);
   elsif s->>'phase'='drawing' then s:=s||jsonb_build_object('phase','reveal','deadline',nowsec+5);
   else s:=doodly.next_turn(s); end if;
  end if;
 end if;
 if a='start' then
  if pid<>s->>'host' then raise exception 'Chỉ chủ phòng được bắt đầu'; end if;
  if s->>'phase' not in ('lobby','finished') then raise exception 'Ván đang diễn ra'; end if;
  if jsonb_array_length(ps)<2 then raise exception 'Cần ít nhất 2 người chơi'; end if;
  ps:=(select jsonb_agg(x||'{"score":0}') from jsonb_array_elements(ps) x);
  s:=s||jsonb_build_object('players',ps,'order',(select jsonb_agg(x->>'id') from jsonb_array_elements(ps) x),'turn',-1,'messages','[]'::jsonb);
  s:=doodly.next_turn(s);
 elsif a='choose' then
  if pid<>s->>'drawer' or s->>'phase'<>'choosing' then raise exception 'Không phải lượt chọn từ của bạn'; end if;
  msg:=payload->>'word'; if not (s->'choices' ? msg) then raise exception 'Từ không hợp lệ'; end if;
  s:=s||jsonb_build_object('phase','drawing','word',msg,'choices','[]'::jsonb,'deadline',nowsec+(s->>'duration')::int);
 elsif a='draw' then
  if pid<>s->>'drawer' or s->>'phase'<>'drawing' then raise exception 'Bạn không có quyền vẽ lúc này'; end if;
  if nowsec-(me->>'last_draw')::numeric<0.08 then raise exception 'Vẽ quá nhanh'; end if;
  v:=payload->'segments';
  if jsonb_typeof(v)<>'array' or jsonb_array_length(v) not between 1 and 100 then raise exception 'Nét vẽ không hợp lệ'; end if;
  if (payload->>'turn')::int is distinct from (s->>'turn')::int or (payload->>'epoch')::int is distinct from (s->>'epoch')::int then raise exception 'Nét vẽ của lượt cũ'; end if;
  for e in select value from jsonb_array_elements(v) loop
   if jsonb_typeof(e)<>'object' or not coalesce((e->>'c') ~ '^#[0-9a-fA-F]{6}$',false) or not coalesce((e->>'w')::numeric between 1 and 40,false) then raise exception 'Bút không hợp lệ'; end if;
   foreach msg in array array['x','y','a','b'] loop
    if not coalesce((e->>msg)::numeric between 0 and 1,false) then raise exception 'Tọa độ không hợp lệ'; end if;
   end loop;
  end loop;
  if (select coalesce(sum(jsonb_array_length(ev.data->'segments')),0) from doodly.events ev where ev.code=c and ev.turn=(s->>'turn')::int)+jsonb_array_length(v)>6000 then raise exception 'Đã đạt giới hạn nét vẽ của lượt'; end if;
  insert into doodly.events(code,turn,data) values(c,(s->>'turn')::int,jsonb_build_object('epoch',(s->>'epoch')::int,'segments',v));
  me:=me||jsonb_build_object('last_draw',nowsec);
 elsif a='clear' then
  if pid<>s->>'drawer' or s->>'phase'<>'drawing' then raise exception 'Không có quyền xóa'; end if;
  s:=s||jsonb_build_object('epoch',(s->>'epoch')::int+1);
 elsif a='guess' then
  msg:=trim(payload->>'text');
  if length(msg) not between 1 and 160 then raise exception 'Tin nhắn cần từ 1–160 ký tự'; end if;
  if nowsec-(me->>'last_chat')::numeric<0.7 then raise exception 'Chờ một chút trước khi gửi tiếp'; end if;
  me:=me||jsonb_build_object('last_chat',nowsec);
  if s->>'phase'='drawing' and (pid=s->>'drawer' or s->'guessed' ? pid) then raise exception 'Đợi hết lượt để trò chuyện'; end if;
  if s->>'phase'='drawing' and doodly.norm(msg)=doodly.norm(s->>'word') then
   correct:=true; pts:=100+greatest(0,least(400,round(400*((s->>'deadline')::numeric-nowsec)/(s->>'duration')::int)::int));
   ps:=(select jsonb_agg(case when x->>'id'=pid then x||jsonb_build_object('score',(x->>'score')::int+pts) when x->>'id'=s->>'drawer' then x||jsonb_build_object('score',(x->>'score')::int+100) else x end) from jsonb_array_elements(ps) x);
   s:=s||jsonb_build_object('guessed',s->'guessed'||to_jsonb(pid)); msg:=(me->>'name')||' đã đoán đúng! +'||pts;
   if jsonb_array_length(s->'guessed')>=jsonb_array_length(ps)-1 then s:=s||jsonb_build_object('phase','reveal','deadline',nowsec+5); end if;
  end if;
  v:=jsonb_build_object('name',me->>'name','text',msg,'correct',correct,'at',nowsec);
  s:=jsonb_set(s,'{messages}',(select coalesce(jsonb_agg(x),'[]'::jsonb) from (select x from jsonb_array_elements(s->'messages'||jsonb_build_array(v)) with ordinality as t(x,n) order by (x->>'at')::numeric desc limit 50) q));
  -- messages stored newest first consistently below in response via timestamp.
 elsif a='kick' then
  target:=payload->>'id';
  if pid<>s->>'host' or target=pid then raise exception 'Không có quyền mời người này ra'; end if;
  select x->>'hash' into msg from jsonb_array_elements(ps) x where x->>'id'=target;
  s:=s||jsonb_build_object('banned',coalesce(s->'banned','[]'::jsonb)||to_jsonb(msg));
  ps:=(select coalesce(jsonb_agg(x),'[]'::jsonb) from jsonb_array_elements(ps) x where x->>'id'<>target);
 elsif a='leave' then
  ps:=(select coalesce(jsonb_agg(x),'[]'::jsonb) from jsonb_array_elements(ps) x where x->>'id'<>pid);
 elsif a not in ('poll','create','join') then raise exception 'Thao tác không hợp lệ';
 end if;
 ps:=(select coalesce(jsonb_agg(case when x->>'id'=pid then x||jsonb_build_object('last_chat',me->'last_chat','last_draw',me->'last_draw') else x end),'[]'::jsonb) from jsonb_array_elements(ps) x);
 s:=s||jsonb_build_object('players',ps);
 if not exists(select 1 from jsonb_array_elements(ps) x where x->>'id'=s->>'host') then s:=s||jsonb_build_object('host',ps->0->>'id'); end if;
 update doodly.rooms r set state=s,updated_at=now() where r.code=c;
 if random()<0.005 then delete from doodly.rooms r where r.updated_at<now()-interval '4 hours'; delete from doodly.sessions where created_at<now()-interval '1 day'; end if;
 delete from doodly.events ev where ev.code=c and ev.turn<>(s->>'turn')::int;
 cursor_id:=greatest(0,coalesce((payload->>'cursor')::bigint,0));
 select coalesce(jsonb_agg(jsonb_build_object('id',ev.id,'data',ev.data) order by ev.id),'[]'::jsonb) into event_list from doodly.events ev where ev.code=c and ev.turn=(s->>'turn')::int and (ev.data->>'epoch')::int=(s->>'epoch')::int and ev.id>cursor_id;
 ps:=(select coalesce(jsonb_agg(x-'hash'-'last_chat'-'last_draw'),'[]'::jsonb) from jsonb_array_elements(ps) x);
 v:=jsonb_build_object('code',c,'me',pid,'players',ps,'host',s->>'host','phase',s->>'phase','turn',s->'turn','round',s->'round','rounds',s->'rounds','duration',s->'duration','language',s->'language','drawer',s->>'drawer','deadline',s->'deadline','server_time',nowsec,'epoch',s->'epoch','guessed',s->'guessed','messages',(select coalesce(jsonb_agg(x order by (x->>'at')::numeric),'[]'::jsonb) from jsonb_array_elements(s->'messages') x),'events',event_list);
 if s->>'phase'='reveal' or (pid=s->>'drawer' and s->>'phase'='drawing') then v:=v||jsonb_build_object('word',s->>'word'); end if;
 if s->>'phase'='choosing' and pid=s->>'drawer' then v:=v||jsonb_build_object('choices',s->'choices'); end if;
 if s->>'phase'='drawing' then
  msg:=s->>'word'; sec:=1-((s->>'deadline')::numeric-nowsec)/(s->>'duration')::int;
  v:=v||jsonb_build_object('hint',(select string_agg(case when ch=' ' then '  ' when sec>0.5 and n=1 then ch else '_' end,' ') from regexp_split_to_table(msg,'') with ordinality as t(ch,n)));
 end if;
 return v;
end $$;
revoke all on all functions in schema doodly from public,anon,authenticated;
grant execute on function doodly.handle(text,text,text,jsonb) to anon,authenticated;
create function public.doodly_action(a text, token text, code text default '', payload jsonb default '{}'::jsonb) returns jsonb language sql security invoker set search_path='' as $$ select doodly.handle(a,token,code,payload) $$;
revoke all on function public.doodly_action(text,text,text,jsonb) from public;
grant execute on function public.doodly_action(text,text,text,jsonb) to anon,authenticated;
