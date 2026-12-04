-- Cumulative upgrade from backend 1.2.0 or 1.3.1. REVIEW ONLY. No new tables or access grants.

-- Private hint helpers. No answer or future reveal positions are returned to guessing clients.
create or replace function doodly.word_topic(word text, lang text) returns text language sql immutable set search_path='' as $$
 select case
  when lower(normalize(trim(word),NFC)) in ('con mèo','con chó','con voi','con bướm','cá mập','chim cánh cụt','hươu cao cổ','con thỏ','con rùa','bạch tuộc','cat','dog','elephant','butterfly','shark','penguin','giraffe','rabbit','turtle','octopus') then case when lang='en' then 'Animals' else 'Động vật' end
  when lower(normalize(trim(word),NFC)) in ('bánh pizza','cây kem','dưa hấu','quả chuối','bánh sinh nhật','cà phê','bánh mì','củ cà rốt','pizza','ice cream','watermelon','banana','birthday cake','coffee','hamburger','carrot') then case when lang='en' then 'Food & drink' else 'Đồ ăn & thức uống' end
  when lower(normalize(trim(word),NFC)) in ('hoa hướng dương','cầu vồng','người tuyết','núi lửa','ngọn núi','hòn đảo','mặt trăng','mặt trời','ngôi sao','đám mây','cơn lốc','sunflower','rainbow','snowman','volcano','mountain','island','moon','sun','star','cloud','tornado') then case when lang='en' then 'Nature' else 'Thiên nhiên' end
  when lower(normalize(trim(word),NFC)) in ('máy bay','xe đạp','tàu hỏa','tên lửa','thuyền buồm','trực thăng','airplane','bicycle','train','rocket','sailboat','helicopter') then case when lang='en' then 'Transport' else 'Phương tiện' end
  when lower(normalize(trim(word),NFC)) in ('lâu đài','hải đăng','cây cầu','cối xay gió','castle','lighthouse','bridge','windmill') then case when lang='en' then 'Buildings & structures' else 'Công trình' end
  when lower(normalize(trim(word),NFC)) in ('đàn ghi ta','đàn piano','guitar','piano') then case when lang='en' then 'Music' else 'Âm nhạc' end
  when lower(normalize(trim(word),NFC)) in ('người máy','phi hành gia','cướp biển','phù thủy','nàng tiên cá','khủng long','kho báu','robot','astronaut','pirate','wizard','mermaid','dinosaur','treasure') then case when lang='en' then 'Characters & fantasy' else 'Nhân vật & tưởng tượng' end
  when lower(normalize(trim(word),NFC)) in ('cái ô','máy ảnh','ba lô','tai nghe','kính mắt','bàn chải','đồng hồ','ngọn nến','bóng bay','umbrella','camera','backpack','headphones','glasses','toothbrush','alarm clock','candle','balloon') then case when lang='en' then 'Objects' else 'Đồ vật' end
  when lower(normalize(trim(word),NFC)) in ('bóng rổ','bóng đá','ván trượt','basketball','football','skateboard') then case when lang='en' then 'Sports' else 'Thể thao' end
  else case when lang='en' then 'Custom / uncategorized' else 'Từ riêng / chưa phân loại' end
 end
$$;
create or replace function doodly.timed_hints(word text, lang text, duration int, deadline numeric, nowsec numeric, salt text) returns jsonb language sql immutable set search_path='' as $$
 with settings as (
  select greatest(1,ceil(duration/4.0))::int as step,
         deadline-duration as started,
         deadline-duration+ceil(duration/3.0) as topic_at
 ), chars as (
  select ch,n, ch ~ '[[:alnum:]]' as eligible
  from regexp_split_to_table(normalize(trim(word),NFC),'') with ordinality t(ch,n)
 ), ranked as (
  select n,row_number() over(order by md5(salt||':'||n::text),n) as rank from chars where eligible
 ), counts as (
  select count(*)::int as total from ranked
 ), timing as (
  select *,least(3,greatest(0,total-1),total/2) as cap,
         greatest(0,floor((nowsec-started)/step))::int as elapsed_steps
  from settings cross join counts
 ), progress as (
  select *,least(cap,elapsed_steps) as shown from timing
 )
 select jsonb_build_object(
  'hint',coalesce((select string_agg(case when c.eligible and r.rank>p.shown then '_' else c.ch end,'' order by c.n) from chars c left join ranked r using(n)),''),
  'hint_total',p.total,'hint_revealed',p.shown,
  'hint_next_at',case when p.shown<p.cap and p.started+(p.shown+1)*p.step<deadline then p.started+(p.shown+1)*p.step end,
  'topic_next_at',case when nowsec<p.topic_at then p.topic_at end
 ) || case when nowsec>=p.topic_at then jsonb_build_object('topic',doodly.word_topic(word,lang)) else '{}'::jsonb end
 from progress p
$$;
revoke all on function doodly.word_topic(text,text) from public,anon,authenticated;
revoke all on function doodly.timed_hints(text,text,int,numeric,numeric,text) from public,anon,authenticated;
create or replace function doodly.handle(a text, token text, code text default '', payload jsonb default '{}'::jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare h text; s jsonb; ps jsonb; p jsonb; me jsonb; pid text; idx int; i int; ct int; v jsonb; e jsonb; msg text; sec numeric; nowsec numeric:=extract(epoch from clock_timestamp()); c text:=upper(trim(code)); pts int; correct boolean:=false; cursor_id bigint; event_list jsonb; choices jsonb; original_phase text; original_turn int; original_drawer text; old_host text; target text; feedback jsonb; breakdown jsonb; base_pts int; speed_pts int; first_pts int; drawer_pts int; got int; eligible int; mode text; joined boolean:=false; stroke_key text; new_epoch int; custom_topics jsonb;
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
  custom_topics:=coalesce(payload->'custom_topics','{}'::jsonb);
  if jsonb_typeof(custom_topics) is distinct from 'object' then raise exception 'Chủ đề không hợp lệ'; end if;
  if (select count(*) from jsonb_object_keys(custom_topics))>100 then raise exception 'Tối đa 100 từ có chủ đề'; end if;
  if exists(select 1 from jsonb_each(custom_topics) m where not (choices ? m.key) or jsonb_typeof(m.value)<>'string' or length(trim(m.value#>>'{}')) not between 1 and 60 or (m.value#>>'{}') ~ '[[:cntrl:]]') then raise exception 'Chủ đề không hợp lệ'; end if;
  s:=jsonb_build_object('phase','lobby','host',null,'players','[]'::jsonb,'turn',-1,'round',0,'rounds',greatest(1,least(5,coalesce((payload->>'rounds')::int,3))),'duration',greatest(30,least(120,coalesce((payload->>'duration')::int,60))),'language',coalesce(payload->>'language','vi'),'scoring','speed','custom',choices,'custom_topics',custom_topics,'messages','[]'::jsonb,'order','[]'::jsonb,'guessed','[]'::jsonb,'epoch',0,'word',null,'drawer',null,'choices','[]'::jsonb);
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
  me:=jsonb_build_object('id',pid,'hash',h,'name',msg,'score',0,'seen',nowsec,'last_chat',0,'last_guess',0,'last_draw',0,'avatar',greatest(0,least(7,coalesce((payload->>'avatar')::int,0))));
  ps:=ps||jsonb_build_array(me);joined:=true;
  if s->>'host' is null then s:=s||jsonb_build_object('host',pid); end if;
 end if;
 if me is null then raise exception 'Bạn chưa tham gia phòng này'; end if;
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
  s:=s||jsonb_build_object('players',ps,'order',(select jsonb_agg(x->>'id') from jsonb_array_elements(ps) x),'turn',-1,'messages','[]'::jsonb);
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
    pts:=base_pts+speed_pts+first_pts;
    drawer_pts:=greatest(0,least(300-coalesce((s->>'drawing_awarded')::int,0),floor(300.0*(got+1)/eligible)::int-floor(300.0*got/eligible)::int));
    breakdown:=jsonb_build_object('base',base_pts,'speed',speed_pts,'first',first_pts,'total',pts,'drawer',drawer_pts);
    ps:=(select jsonb_agg(case when x->>'id'=pid then x||jsonb_build_object('score',(x->>'score')::int+pts) when x->>'id'=s->>'drawer' then x||jsonb_build_object('score',(x->>'score')::int+drawer_pts) else x end) from jsonb_array_elements(ps) x);
    s:=s||jsonb_build_object('guessed',s->'guessed'||to_jsonb(pid),'drawing_awarded',coalesce((s->>'drawing_awarded')::int,0)+drawer_pts);
    s:=doodly.emit(s,jsonb_build_object('kind','correct','player_id',pid,'name',me->>'name','text',(me->>'name')||' đã đoán đúng!','correct',true,'points',pts,'drawer_points',drawer_pts,'breakdown',breakdown));
    feedback:=jsonb_build_object('kind','correct','title','Đúng rồi! +'||pts||' điểm','text','Đáp án của bạn đã được tính điểm.','points',pts,'breakdown',breakdown);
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
 update doodly.rooms r set state=s,updated_at=now() where r.code=c;
 if random()<0.005 then delete from doodly.rooms r where r.updated_at<now()-interval '4 hours'; delete from doodly.sessions where created_at<now()-interval '1 day'; end if;
 delete from doodly.events ev where ev.code=c and ev.turn<>(s->>'turn')::int;
 cursor_id:=greatest(0,coalesce((payload->>'cursor')::bigint,0));
 if (payload->>'paint_turn')::int is distinct from (s->>'turn')::int or (payload->>'paint_epoch')::int is distinct from (s->>'epoch')::int then
  if payload ? 'paint_turn' or a in ('undo','redo') then cursor_id:=0; end if;
 end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',ev.id,'data',ev.data) order by ev.id),'[]'::jsonb) into event_list from doodly.events ev where ev.code=c and ev.turn=(s->>'turn')::int and (ev.data->>'epoch')::int=(s->>'epoch')::int and coalesce(ev.data->>'undone','false')='false' and ev.id>cursor_id;
 ps:=(select coalesce(jsonb_agg(x-'hash'-'last_chat'-'last_guess'-'last_draw'-'seen'),'[]'::jsonb) from jsonb_array_elements(ps) x);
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
 if feedback is not null then v:=v||jsonb_build_object('feedback',feedback); end if;
 return v||jsonb_build_object('version','1.3.2');
end $$;
