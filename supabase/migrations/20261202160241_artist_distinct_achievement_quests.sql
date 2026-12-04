
alter table doodly.party_results add column if not exists achievement_keys text[] not null default '{}';
create index if not exists party_results_badges_wallet_idx on doodly.party_results(wallet_hash);
create or replace function doodly.badge_contexts() returns table(mode text,band int,visibility text,label text) language sql immutable set search_path='' as $f$ values ('classic',1,'public','Truyền thống · 2–3 người · Công khai'),
('classic',1,'private','Truyền thống · 2–3 người · Riêng tư'),
('classic',2,'public','Truyền thống · 4–5 người · Công khai'),
('classic',2,'private','Truyền thống · 4–5 người · Riêng tư'),
('classic',3,'public','Truyền thống · 6–8 người · Công khai'),
('classic',3,'private','Truyền thống · 6–8 người · Riêng tư'),
('speed',1,'public','Siêu tốc · 2–3 người · Công khai'),
('speed',1,'private','Siêu tốc · 2–3 người · Riêng tư'),
('speed',2,'public','Siêu tốc · 4–5 người · Công khai'),
('speed',2,'private','Siêu tốc · 4–5 người · Riêng tư'),
('speed',3,'public','Siêu tốc · 6–8 người · Công khai'),
('speed',3,'private','Siêu tốc · 6–8 người · Riêng tư'),
('chaos',1,'public','Hỗn loạn · 2–3 người · Công khai'),
('chaos',1,'private','Hỗn loạn · 2–3 người · Riêng tư'),
('chaos',2,'public','Hỗn loạn · 4–5 người · Công khai'),
('chaos',2,'private','Hỗn loạn · 4–5 người · Riêng tư'),
('chaos',3,'public','Hỗn loạn · 6–8 người · Công khai'),
('chaos',3,'private','Hỗn loạn · 6–8 người · Riêng tư'),
('team',1,'public','Đấu đội · 4 người · Công khai'),
('team',1,'private','Đấu đội · 4 người · Riêng tư'),
('team',2,'public','Đấu đội · 6 người · Công khai'),
('team',2,'private','Đấu đội · 6 người · Riêng tư'),
('team',3,'public','Đấu đội · 8 người · Công khai'),
('team',3,'private','Đấu đội · 8 người · Riêng tư'),
('survival',1,'public','Sinh tồn · 2–3 người · Công khai'),
('survival',1,'private','Sinh tồn · 2–3 người · Riêng tư'),
('survival',2,'public','Sinh tồn · 4–5 người · Công khai'),
('survival',2,'private','Sinh tồn · 4–5 người · Riêng tư'),
('survival',3,'public','Sinh tồn · 6–8 người · Công khai'),
('survival',3,'private','Sinh tồn · 6–8 người · Riêng tư') $f$;
create or replace function doodly.badge_rules() returns table(rule_id text,label text,description text,category text) language sql immutable set search_path='' as $f$ values ('finish','Khai phá xưởng vẽ','Hoàn thành một trận.','adventure'),
('win','Ngôi sao sân đấu','Chiến thắng trận.','victory'),
('loss','Không bỏ cuộc','Hoàn thành trận dù không thắng.','victory'),
('guess','Bắt được ý tưởng','Đoán đúng ít nhất một từ.','guess'),
('clean','Mắt tinh không sai','Đoán đúng và không gửi đáp án sai trong trận.','guess'),
('mixed','Học từ sai lầm','Có cả đáp án đúng và sai trong trận.','guess'),
('draw','Nét cọ biết nói','Kiếm điểm nhờ người khác đoán đúng tranh của bạn.','drawing'),
('duo','Hai tài một cọ','Vừa đoán đúng vừa kiếm điểm vẽ.','drawing'),
('draw_only','Họa sĩ thầm lặng','Có điểm vẽ nhưng không đoán đúng từ nào.','drawing'),
('artist_win','Cọ vàng chiến thắng','Thắng trận và có điểm vẽ.','victory'),
('artist_loss','Nét đẹp dù thua','Không thắng nhưng vẫn có điểm vẽ.','drawing'),
('fast','Tia chớp ý tưởng','Đoán đúng trong tối đa 5 giây.','speed'),
('fast_clean','Phản xạ chuẩn xác','Đoán đúng trong tối đa 10 giây và không đoán sai cả trận.','speed'),
('fast_win','Tốc độ đăng quang','Thắng trận với một đáp án đúng trong tối đa 8 giây.','speed'),
('ink','Bảng màu rực rỡ','Kiếm tổng cộng ít nhất 300 điểm từ vẽ trong trận.','drawing'),
('score','Bức tranh điểm cao','Đạt ít nhất 500 điểm trong một trận.','adventure'),
('detective','Thám tử kiêm họa sĩ','Có điểm vẽ, nhưng điểm đoán cao hơn điểm vẽ.','guess'),
('artist_focus','Cọ vẽ dẫn lối','Có đáp án đúng, nhưng điểm vẽ cao hơn điểm đoán.','drawing'),
('assist','Bạn đồng hành phép màu','Dùng trợ lực và đoán đúng ít nhất một từ trong cùng trận.','assist'),
('solo','Tự lực giải đố','Đoán đúng mà không sử dụng trợ lực.','assist'),
('no_items','Xưởng vẽ thuần khiết','Đoán đúng trong phòng tắt vật phẩm.','assist'),
('vi_win','Sắc màu tiếng Việt','Chiến thắng trận dùng bộ từ tiếng Việt.','victory'),
('en_win','Sắc màu quốc tế','Chiến thắng trận dùng bộ từ tiếng Anh.','victory'),
('long_win','Bền bỉ đến đích','Thắng trận có thiết lập từ hai vòng trở lên.','victory') $f$;
create or replace function doodly.badge_words() returns table(word_id text,lang text,word text,topic text) language sql immutable set search_path='' as $f$ values ('vi_1','vi','con mèo','Động vật'),
('vi_2','vi','con chó','Động vật'),
('vi_3','vi','voi','Động vật'),
('vi_4','vi','phở bò','Đồ ăn Việt Nam'),
('vi_5','vi','bánh mì','Đồ ăn Việt Nam'),
('vi_6','vi','bún bò Huế','Đồ ăn Việt Nam'),
('vi_7','vi','pizza','Đồ ăn thế giới'),
('vi_8','vi','hamburger','Đồ ăn thế giới'),
('vi_9','vi','khoai tây chiên','Đồ ăn thế giới'),
('vi_10','vi','trà sữa','Đồ uống và trái cây'),
('vi_11','vi','cà phê sữa','Đồ uống và trái cây'),
('vi_12','vi','nước cam','Đồ uống và trái cây'),
('vi_13','vi','bàn chải đánh răng','Đồ vật hằng ngày'),
('vi_14','vi','bình nước','Đồ vật hằng ngày'),
('vi_15','vi','chiếc ô','Đồ vật hằng ngày'),
('vi_16','vi','xe đạp','Phương tiện'),
('vi_17','vi','xe máy','Phương tiện'),
('vi_18','vi','ô tô','Phương tiện'),
('vi_19','vi','núi lửa','Thiên nhiên'),
('vi_20','vi','thác nước','Thiên nhiên'),
('vi_21','vi','cầu vồng','Thiên nhiên'),
('vi_22','vi','bóng đá','Thể thao'),
('vi_23','vi','bóng rổ','Thể thao'),
('vi_24','vi','cầu lông','Thể thao'),
('vi_25','vi','bảng đen','Trường học'),
('vi_26','vi','phấn trắng','Trường học'),
('vi_27','vi','thước kẻ','Trường học'),
('vi_28','vi','bác sĩ','Nghề nghiệp'),
('vi_29','vi','y tá','Nghề nghiệp'),
('vi_30','vi','lính cứu hỏa','Nghề nghiệp'),
('vi_31','vi','Minecraft','Game và nhân vật game'),
('vi_32','vi','Roblox','Game và nhân vật game'),
('vi_33','vi','Among Us','Game và nhân vật game'),
('vi_34','vi','Doraemon','Phim và hoạt hình'),
('vi_35','vi','Nobita','Phim và hoạt hình'),
('vi_36','vi','Shizuka','Phim và hoạt hình'),
('vi_37','vi','báo thủ','Meme Việt Nam'),
('vi_38','vi','cột sống bất ổn','Meme Việt Nam'),
('vi_39','vi','gấu trúc ôm đầu','Meme Việt Nam'),
('vi_40','vi','Doge','Meme quốc tế'),
('vi_41','vi','Cheems','Meme quốc tế'),
('vi_42','vi','Pepe the Frog','Meme quốc tế'),
('vi_43','vi','điện thoại thông minh','Công nghệ'),
('vi_44','vi','máy tính xách tay','Công nghệ'),
('vi_45','vi','màn hình máy tính','Công nghệ'),
('vi_46','vi','đàn guitar','Âm nhạc'),
('vi_47','vi','đàn piano','Âm nhạc'),
('vi_48','vi','đàn violin','Âm nhạc'),
('en_1','en','cat','Animals'),
('en_2','en','dog','Animals'),
('en_3','en','elephant','Animals'),
('en_4','en','pizza','Food'),
('en_5','en','hamburger','Food'),
('en_6','en','french fries','Food'),
('en_7','en','bubble tea','Fruit and drinks'),
('en_8','en','coffee','Fruit and drinks'),
('en_9','en','orange juice','Fruit and drinks'),
('en_10','en','toothbrush','Everyday objects'),
('en_11','en','water bottle','Everyday objects'),
('en_12','en','umbrella','Everyday objects') $f$;
create or replace function doodly.badge_word_event(s jsonb,guesser text,artist text,first_guess boolean) returns jsonb language plpgsql set search_path='' as $f$
declare k text; m jsonb:=coalesce(s->'badge_word_keys','{}'::jsonb);
begin
 select word_id into k from doodly.badge_words() w where w.lang=s->>'language' and doodly.norm(w.word)=doodly.norm(s->>'word') limit 1;
 if k is null then return s;end if;
 if guesser is not null then m:=jsonb_set(m,array[guesser],coalesce(m->guesser,'[]'::jsonb)||jsonb_build_array('word_guess_'||k)||(case when first_guess then jsonb_build_array('word_first_'||k) else '[]'::jsonb end),true);end if;
 if artist is not null then m:=jsonb_set(m,array[artist],coalesce(m->artist,'[]'::jsonb)||jsonb_build_array('word_draw_'||k),true);end if;
 return s||jsonb_build_object('badge_word_keys',m);
end $f$;
create or replace function doodly.badge_match_keys(s jsonb,p jsonb,won boolean) returns text[] language plpgsql set search_path='' as $f$
declare mode text:=coalesce(s->>'party_mode','classic'); n int:=coalesce((s->>'badge_player_count')::int,jsonb_array_length(s->'order')); band int; vis text:=coalesce(s->>'visibility','private'); g int:=coalesce((p->>'correct_total')::int,0); bad int:=coalesce((p->>'wrong_total')::int,0); d int:=coalesce((p->>'draw_total')::int,0); score int:=coalesce((p->>'score')::int,0); ms int:=coalesce((p->>'best_guess_ms')::int,2147483647); used int:=coalesce((s->'assists'->(p->>'wallet_hash')->>'count')::int,0); items boolean:=coalesce((s->>'items_enabled')::boolean,true); lang text:=s->>'language'; rounds int:=coalesce((s->>'rounds')::int,1); outkeys text[];
begin
 band:=case when mode='team' then case n when 4 then 1 when 6 then 2 when 8 then 3 end else case when n between 2 and 3 then 1 when n between 4 and 5 then 2 when n between 6 and 8 then 3 end end;
 if band is null or mode not in ('classic','speed','chaos','team','survival') or vis not in ('public','private') then return '{}'::text[];end if;
 select coalesce(array_agg('quest_'||mode||'_'||band||'_'||vis||'_'||v.k),'{}'::text[]) into outkeys from (values ('finish',true),
('win',won),
('loss',not won),
('guess',g>0),
('clean',g>0 and bad=0),
('mixed',g>0 and bad>0),
('draw',d>0),
('duo',d>0 and g>0),
('draw_only',d>0 and g=0),
('artist_win',won and d>0),
('artist_loss',not won and d>0),
('fast',g>0 and ms<=5000),
('fast_clean',g>0 and ms<=10000 and bad=0),
('fast_win',won and g>0 and ms<=8000),
('ink',d>=300),
('score',score>=500),
('detective',d>0 and score-d>d),
('artist_focus',g>0 and d>score-d),
('assist',used>0 and g>0),
('solo',used=0 and g>0),
('no_items',not items and g>0),
('vi_win',lang='vi' and won),
('en_win',lang='en' and won),
('long_win',rounds>=2 and won)) v(k,ok) where v.ok;
 return outkeys||array(select distinct jsonb_array_elements_text(coalesce(s->'badge_word_keys'->(p->>'wallet_hash'),'[]'::jsonb)));
end $f$;
create or replace function doodly.party_achievements(h text) returns jsonb language sql stable set search_path='' as $f$
with w as (select owned from doodly.wallets where hash=h), done as (select distinct unnest(r.achievement_keys) as id from doodly.party_results r where r.wallet_hash=h),
catalog as (
select 'quest_'||c.mode||'_'||c.band||'_'||c.visibility||'_'||r.rule_id id,r.label||' — '||c.label name,r.description||' Điều kiện: '||c.label||'.' description,r.category,(d.id is not null) unlocked
from doodly.badge_contexts() c cross join doodly.badge_rules() r left join done d on d.id='quest_'||c.mode||'_'||c.band||'_'||c.visibility||'_'||r.rule_id
union all
select 'word_'||t.k||'_'||b.word_id,t.label||' «'||b.word||'» · '||upper(b.lang),t.description||' «'||b.word||'» ('||b.topic||'). Hoàn thành trận để lưu thành tựu.',t.category,d.id is not null from doodly.badge_words() b cross join (values ('guess','Giải mã','Đoán đúng từ','word_guess'),('first','Nhanh tay','Là người đầu tiên đoán đúng từ','word_first'),('draw','Họa sĩ của','Có người đoán đúng khi bạn vẽ từ','word_draw')) t(k,label,description,category) left join done d on d.id='word_'||t.k||'_'||b.word_id
union all
select 'collect_'||o.id,'Bảo vật: '||o.label,'Sở hữu '||o.label||' trong cửa hàng.','collection',coalesce(w.owned ? o.id,false) from (values ('skin8','Mèo Hoàng kim'),
('skin9','Panda Thiên hà'),
('skin10','Cáo Hỏa diệm'),
('skin11','Thỏ Ánh trăng'),
('skin12','Mèo Phù thủy màu'),
('skin13','Ếch Thủy mặc'),
('skin14','Panda Họa sĩ sao'),
('skin15','Cáo Cọ lửa'),
('skin16','Koala Vườn hoa'),
('skin17','Cánh cụt Băng mực'),
('skin18','Gấu Mật ong'),
('skin19','Thỏ Bút phấn'),
('correct_stars','Mưa sao'),
('correct_burst','Bùng sáng'),
('wrong_cloud','Mây nhỏ'),
('wrong_bounce','Nảy nhẹ'),
('win_confetti','Lễ hội'),
('win_crown','Vương miện'),
('lose_spark','Thử lại nhé'),
('lose_comet','Sao băng'),
('correct_bloom','Hoa nở'),
('correct_ink','Mực bung'),
('wrong_rain','Mưa buồn'),
('wrong_glitch','Nhiễu màu'),
('win_firework','Pháo hoa'),
('win_ribbon','Dải lụa'),
('lose_moon','Ánh trăng'),
('lose_feather','Lông vũ'),
('frame_rainbow','Khung cầu vồng'),
('frame_fire','Khung lửa'),
('frame_aurora','Cực quang'),
('frame_ink','Viền mực'),
('frame_petals','Cánh hoa'),
('frame_stardust','Bụi sao'),
('chat_mint','Chat Mint'),
('pen_star','Bút ngôi sao'),
('emote_party','Biểu cảm lễ hội'),
('entry_pop','Hiệu ứng vào phòng'),
('sound_chime','Âm thanh chuông'),
('title_artist','Danh hiệu họa sĩ'),
('sticker9','Mèo họa sĩ'),
('sticker10','Mèo ăn mừng'),
('sticker11','Mèo bối rối'),
('sticker12','Mèo ngủ gật'),
('sticker13','Mèo cổ vũ'),
('sticker14','Mèo vẽ hỏng')) o(id,label) cross join w
union all
select 'pair_'||o.a||'_'||o.b,o.label,'Sở hữu đồng thời cả hai món trong bộ sưu tập.','collection',coalesce(w.owned ?& array[o.a,o.b],false) from (values ('correct_stars','wrong_cloud','Bộ đôi Mưa sao & Mây nhỏ'),
('correct_stars','wrong_bounce','Bộ đôi Mưa sao & Nảy nhẹ'),
('correct_stars','wrong_rain','Bộ đôi Mưa sao & Mưa buồn'),
('correct_stars','wrong_glitch','Bộ đôi Mưa sao & Nhiễu màu'),
('correct_burst','wrong_cloud','Bộ đôi Bùng sáng & Mây nhỏ'),
('correct_burst','wrong_bounce','Bộ đôi Bùng sáng & Nảy nhẹ'),
('correct_burst','wrong_rain','Bộ đôi Bùng sáng & Mưa buồn'),
('correct_burst','wrong_glitch','Bộ đôi Bùng sáng & Nhiễu màu'),
('correct_bloom','wrong_cloud','Bộ đôi Hoa nở & Mây nhỏ'),
('correct_bloom','wrong_bounce','Bộ đôi Hoa nở & Nảy nhẹ'),
('correct_bloom','wrong_rain','Bộ đôi Hoa nở & Mưa buồn'),
('correct_bloom','wrong_glitch','Bộ đôi Hoa nở & Nhiễu màu'),
('correct_ink','wrong_cloud','Bộ đôi Mực bung & Mây nhỏ'),
('correct_ink','wrong_bounce','Bộ đôi Mực bung & Nảy nhẹ'),
('correct_ink','wrong_rain','Bộ đôi Mực bung & Mưa buồn'),
('correct_ink','wrong_glitch','Bộ đôi Mực bung & Nhiễu màu'),
('win_confetti','lose_spark','Bộ đôi Lễ hội & Thử lại nhé'),
('win_confetti','lose_comet','Bộ đôi Lễ hội & Sao băng'),
('win_confetti','lose_moon','Bộ đôi Lễ hội & Ánh trăng'),
('win_confetti','lose_feather','Bộ đôi Lễ hội & Lông vũ'),
('win_crown','lose_spark','Bộ đôi Vương miện & Thử lại nhé'),
('win_crown','lose_comet','Bộ đôi Vương miện & Sao băng'),
('win_crown','lose_moon','Bộ đôi Vương miện & Ánh trăng'),
('win_crown','lose_feather','Bộ đôi Vương miện & Lông vũ'),
('win_firework','lose_spark','Bộ đôi Pháo hoa & Thử lại nhé'),
('win_firework','lose_comet','Bộ đôi Pháo hoa & Sao băng'),
('win_firework','lose_moon','Bộ đôi Pháo hoa & Ánh trăng'),
('win_firework','lose_feather','Bộ đôi Pháo hoa & Lông vũ'),
('win_ribbon','lose_spark','Bộ đôi Dải lụa & Thử lại nhé'),
('win_ribbon','lose_comet','Bộ đôi Dải lụa & Sao băng'),
('win_ribbon','lose_moon','Bộ đôi Dải lụa & Ánh trăng'),
('win_ribbon','lose_feather','Bộ đôi Dải lụa & Lông vũ'),
('sticker9','sticker10','Cặp sticker Mèo họa sĩ & Mèo ăn mừng'),
('sticker10','sticker11','Cặp sticker Mèo ăn mừng & Mèo bối rối'),
('sticker11','sticker12','Cặp sticker Mèo bối rối & Mèo ngủ gật'),
('sticker12','sticker13','Cặp sticker Mèo ngủ gật & Mèo cổ vũ'),
('sticker13','sticker14','Cặp sticker Mèo cổ vũ & Mèo vẽ hỏng'),
('sticker14','sticker9','Cặp sticker Mèo vẽ hỏng & Mèo họa sĩ'),
('skin12','frame_stardust','Bộ trang phục Mèo Phù thủy màu & Bụi sao'),
('skin13','frame_ink','Bộ trang phục Ếch Thủy mặc & Viền mực'),
('skin16','frame_petals','Bộ trang phục Koala Vườn hoa & Cánh hoa'),
('skin17','frame_aurora','Bộ trang phục Cánh cụt Băng mực & Cực quang')) o(a,b,label) cross join w
union all
select 'daily_'||t.kind,t.label,t.description,'daily',exists(select 1 from doodly.party_claims d where d.wallet_hash=h and d.kind=t.kind) from (values ('checkin','Lời chào buổi sáng','Nhận thưởng điểm danh một lần.'),('match','Ngày sáng tạo','Nhận thưởng hoàn thành trận trong ngày một lần.')) t(kind,label,description)
)
select doodly.party_achievements_core(h)||coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'description',description,'category',category,'goal',1,'progress',case when unlocked then 1 else 0 end,'unlocked',unlocked) order by category,name,id),'[]'::jsonb) from catalog
$f$;
revoke all on function doodly.badge_contexts(),doodly.badge_rules(),doodly.badge_words(),doodly.badge_word_event(jsonb,text,text,boolean),doodly.badge_match_keys(jsonb,jsonb,boolean) from public,anon,authenticated;

CREATE OR REPLACE FUNCTION doodly.handle_party(a text, token text, code text DEFAULT ''::text, payload jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare h text; s jsonb; ps jsonb; p jsonb; me jsonb; pid text; idx int; i int; ct int; v jsonb; e jsonb; msg text; sec numeric; nowsec numeric:=extract(epoch from clock_timestamp()); c text:=upper(trim(code)); pts int; correct boolean:=false; cursor_id bigint; event_list jsonb; choices jsonb; original_phase text; original_turn int; original_drawer text; old_host text; target text; feedback jsonb; breakdown jsonb; base_pts int; speed_pts int; first_pts int; drawer_pts int; got int; eligible int; mode text; joined boolean:=false; stroke_key text; new_epoch int; custom_topics jsonb; wh text; requested_avatar int; assist jsonb; assist_item text; hint_data jsonb; assist_at numeric; used_count int; reward int:=0; wallet_data jsonb; penalty int:=0; uid uuid:=auth.uid(); guest_hash text; owner_uid uuid; profile_name text; winner_score int; match_entry jsonb; party_mode text; day_utc date:=(now() at time zone 'Asia/Ho_Chi_Minh')::date; team_a bigint; team_b bigint; win_flag boolean; votes jsonb; bonus int; relay_actor text; relay_step int; relay_text text; relay_gallery jsonb; survivors int; max_lives int; alive_score int;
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
 if a='achievements' then
  wh:=doodly.resolve_wallet(guest_hash,uid,false);
  if wh is null then raise exception 'Ví không hợp lệ';end if;
  return jsonb_build_object('achievements',doodly.party_achievements(wh));
 end if;
 if a='gallery' then
  select r.state into s from doodly.party_rooms r where r.code=c and r.updated_at>now()-interval '4 hours' and r.state->>'phase'='finished';
  if not found or not exists(select 1 from jsonb_array_elements(s->'players') x where x->>'hash'=h and (x->>'wallet_hash' is null or not exists(select 1 from doodly.account_wallets aw where aw.wallet_hash=x->>'wallet_hash' and aw.user_id is distinct from uid))) then raise exception 'Chỉ thành viên sau trận được xem tranh';end if;
  return jsonb_build_object('segments',coalesce((select g.segments from doodly.party_gallery g where g.code=c and g.step=(payload->>'step')::int),'[]'::jsonb));
 end if;
 if a='watch' then
  select r.state into s from doodly.party_rooms r where r.code=c and r.updated_at>now()-interval '90 seconds' and r.state->>'visibility'='public';
  if not found then raise exception 'Phòng công khai không còn hoạt động';end if;
  if s->>'party_mode'='telephone' then raise exception 'Tam sao thất bản không mở khán giả để giữ bí mật';end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',ev.id,'data',ev.data) order by ev.id),'[]'::jsonb) into event_list from doodly.party_events ev where ev.code=c and ev.turn=(s->>'turn')::int and (ev.data->>'epoch')::int=(s->>'epoch')::int and coalesce(ev.data->>'undone','false')='false';
  return jsonb_build_object('code',c,'phase',s->>'phase','turn',s->'turn','epoch',s->'epoch','drawer',s->>'drawer','players',(select coalesce(jsonb_agg(jsonb_build_object('id',x->>'id','name',x->>'name','avatar',x->'avatar','score',x->'score','lives',x->'lives','team',x->'team')),'[]'::jsonb) from jsonb_array_elements(s->'players') x),'events',event_list,'deadline',s->'deadline','server_time',nowsec);
 end if;
 if a in ('friend_status','friend_request','friend_accept','friend_remove','friend_invite','friend_dismiss') then
  if uid is null then raise exception 'Đăng nhập để dùng tính năng bạn bè';end if;
  wh:=doodly.resolve_wallet(null,uid,false);
  return doodly.party_friends(uid,a,payload,c);
 end if;
 if a='public_rooms' then
  return jsonb_build_object('rooms',(select coalesce(jsonb_agg(jsonb_build_object('code',r.code,'room_name',coalesce(nullif(r.state->>'room_name',''),'Phòng '||r.code),'mode',coalesce(r.state->>'party_mode','classic'),'phase',r.state->>'phase','players',jsonb_array_length(r.state->'players'),'rounds',r.state->'rounds','duration',r.state->'duration','host',(select x->>'name' from jsonb_array_elements(r.state->'players') x where x->>'id'=r.state->>'host'))),'[]'::jsonb) from (select * from doodly.party_rooms r where r.updated_at>now()-interval '90 seconds' and r.state->>'phase' in ('lobby','choosing','drawing','reveal') and r.state->>'visibility'='public' and jsonb_array_length(r.state->'players') between 1 and 8 order by r.updated_at desc limit 30) r));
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
  perform doodly.party_shop_action(wh,'wallet_profile','{}');
  profile_name:=trim(coalesce(payload->>'name','')); requested_avatar:=coalesce((payload->>'avatar')::int,0);
  if length(profile_name) not between 1 and 24 or profile_name ~ '[[:cntrl:]]' or requested_avatar not between 0 and 19 then raise exception 'Hồ sơ không hợp lệ'; end if;
  if requested_avatar>7 and not exists(select 1 from doodly.wallets w where w.hash=wh and w.owned ? ('skin'||requested_avatar)) then raise exception 'Chưa sở hữu hình đại diện'; end if;
  update doodly.wallets set display_name=profile_name,avatar=requested_avatar where hash=wh;
  return jsonb_build_object('wallet',doodly.wallet_view(wh));
 end if;
 if a in ('wallet_profile','wallet_buy','wallet_equip') then
  if wh is null then raise exception 'Ví không hợp lệ'; end if;
  return jsonb_build_object('wallet',doodly.party_shop_action(wh,a,payload),'guest_linked',guest_hash is not null and exists(select 1 from doodly.account_wallets aw where aw.wallet_hash=guest_hash));
 end if;
 if a='create' then
  if payload ? 'room_name' and (length(trim(coalesce(payload->>'room_name',''))) not between 1 and 40 or payload->>'room_name' ~ '[[:cntrl:]]') then raise exception 'Tên phòng cần 1–40 ký tự';end if;
  party_mode:=coalesce(payload->>'party_mode','classic');if party_mode not in ('classic','speed','chaos','team','survival','telephone') then raise exception 'Chế độ không hợp lệ';end if;
  -- A finite free-tier safety ceiling and per-session room creation limit.
  if (select count(*) from doodly.party_rooms)>100 then raise exception 'Máy chủ đang đầy, thử lại sau'; end if;
  insert into doodly.party_sessions(hash) values(h) on conflict do nothing;
  update doodly.party_sessions set creates=creates+1 where hash=h and creates<10;
  if not found then raise exception 'Đã đạt giới hạn tạo phòng của phiên'; end if;
  loop c:=upper(encode(extensions.gen_random_bytes(4),'hex')); exit when not exists(select 1 from doodly.party_rooms r where r.code=c); end loop;
  if payload->>'language' not in ('vi','en') then payload:=payload||'{"language":"vi"}'; end if;
  choices:=coalesce(payload->'custom','[]'::jsonb);
  if jsonb_typeof(choices)<>'array' or pg_column_size(choices)>1048576 then raise exception 'Bộ từ không hợp lệ hoặc vượt dung lượng 1 MB'; end if;
  if exists(select 1 from jsonb_array_elements(choices) x where jsonb_typeof(x)<>'string' or length(trim(x#>>'{}')) not between 2 and 40) then raise exception 'Mỗi từ dài 2–40 ký tự'; end if;
  custom_topics:=coalesce(payload->'custom_topics','{}'::jsonb);
  if jsonb_typeof(custom_topics) is distinct from 'object' then raise exception 'Chủ đề không hợp lệ'; end if;
  if pg_column_size(custom_topics)>1048576 then raise exception 'Dữ liệu chủ đề vượt dung lượng 1 MB'; end if;
  if exists(select 1 from jsonb_each(custom_topics) m where not (choices ? m.key) or jsonb_typeof(m.value)<>'string' or length(trim(m.value#>>'{}')) not between 1 and 60 or (m.value#>>'{}') ~ '[[:cntrl:]]') then raise exception 'Chủ đề không hợp lệ'; end if;
  s:=jsonb_build_object('phase','lobby','host',null,'players','[]'::jsonb,'turn',-1,'round',0,'rounds',greatest(1,least(5,coalesce((payload->>'rounds')::int,3))),'duration',greatest(30,least(120,coalesce((payload->>'duration')::int,60))),'language',coalesce(payload->>'language','vi'),'scoring','speed','custom',choices,'custom_topics',custom_topics,'items_enabled',coalesce((payload->>'items_enabled')::boolean,true),'assists','{}'::jsonb,'rewarded','{}'::jsonb,'messages','[]'::jsonb,'order','[]'::jsonb,'guessed','[]'::jsonb,'epoch',0,'word',null,'drawer',null,'choices','[]'::jsonb);
  s:=s||jsonb_build_object('room_name',coalesce(nullif(trim(payload->>'room_name'),''),'Phòng '||c),'party_mode',party_mode,'visibility',case when payload->>'visibility'='public' then 'public' else 'private' end,'ready','[]'::jsonb,'skip_votes','[]'::jsonb,'challenge',null,'start_at',null);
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
  requested_avatar:=greatest(0,least(19,coalesce((payload->>'avatar')::int,0)));
  if wh is not null then
   if exists(select 1 from jsonb_array_elements(ps) x where x->>'wallet_hash'=wh and (x->>'seen')::numeric>nowsec-90) then raise exception 'Ví này đang chơi trong phòng'; end if;
   wallet_data:=doodly.party_shop_action(wh,'wallet_profile','{}');
  end if;
  if requested_avatar>7 and not coalesce(wallet_data->'owned' ? ('skin'||requested_avatar),false) then requested_avatar:=0; end if;
  if wh is not null then update doodly.wallets set display_name=msg,avatar=requested_avatar where hash=wh; end if;
  me:=jsonb_build_object('cosmetics',coalesce(wallet_data->'equipped','{}'::jsonb)-'correct'-'wrong'-'win'-'lose','wallet_hash',wh,'id',pid,'hash',h,'name',msg,'score',0,'seen',nowsec,'last_chat',0,'last_guess',0,'last_draw',0,'avatar',requested_avatar);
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
 party_mode:=coalesce(s->>'party_mode','classic');
 if party_mode='telephone' and s->>'phase' in ('telephone_prompt','drawing','telephone_guess') then
  relay_step:=coalesce((s->>'relay_step')::int,0);relay_actor:=s->'order'->>relay_step;
  if not exists(select 1 from jsonb_array_elements(ps) x where x->>'id'=relay_actor) or nowsec>=coalesce((s->>'deadline')::numeric,0) then
   s:=doodly.relay_advance(s,c,nowsec,null);
  end if;
 elsif s->>'phase' in ('choosing','drawing','reveal') then
  if jsonb_array_length(ps)<2 then s:=s||'{"phase":"lobby","word":null,"choices":[],"drawer":null}';
  elsif s->>'phase'<>'reveal' and not exists(select 1 from jsonb_array_elements(ps) x where x->>'id'=s->>'drawer') then s:=s||jsonb_build_object('phase','reveal','deadline',nowsec+3);
  elsif nowsec>=(s->>'deadline')::numeric then
   if s->>'phase'='choosing' then s:=doodly.party_begin_drawing(s,s->'choices'->>0,nowsec);
   elsif s->>'phase'='drawing' then s:=s||jsonb_build_object('phase','reveal','deadline',nowsec+5);
   else s:=doodly.party_next_turn(s);ps:=s->'players'; end if;
  end if;
 end if;
 party_mode:=coalesce(s->>'party_mode','classic');
 if a='emote' then
  if party_mode='telephone' and s->>'phase' not in ('lobby','finished') then raise exception 'Chờ kết thúc lượt truyền';end if;
  if wh is null or not exists(select 1 from doodly.wallets w where w.hash=wh and w.equipped->>'emote'='emote_party') then raise exception 'Chưa trang bị biểu cảm';end if;
  if nowsec-coalesce((me->>'last_chat')::numeric,0)<2 then raise exception 'Chờ 2 giây';end if;
  me:=me||jsonb_build_object('last_chat',nowsec);s:=doodly.emit(s,jsonb_build_object('kind','chat','player_id',pid,'name',me->>'name','text','🎉 Quẩy lên!'));
 elsif a in ('relay_text','relay_done') then
  if party_mode<>'telephone' then raise exception 'Không phải Tam sao thất bản';end if;
  relay_actor:=s->'order'->>coalesce((s->>'relay_step')::int,0);
  if pid is distinct from relay_actor then raise exception 'Chưa tới lượt bạn';end if;
  if coalesce((s->>'start_at')::numeric,0)>nowsec then raise exception 'Đợi đếm ngược';end if;
  if a='relay_text' then
   if s->>'phase' not in ('telephone_prompt','telephone_guess') then raise exception 'Chưa đến lượt viết';end if;
   relay_text:=trim(coalesce(payload->>'text',''));if length(relay_text) not between 2 and 120 or relay_text ~ '[[:cntrl:]]' then raise exception 'Nhập câu 2–120 ký tự';end if;
   s:=doodly.relay_advance(s,c,nowsec,relay_text);
  else
   if s->>'phase'<>'drawing' then raise exception 'Chưa đến lượt vẽ';end if;
   s:=doodly.relay_advance(s,c,nowsec,null);
  end if;
 elsif a='ready' then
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
  if payload ? 'room_name' then
   if length(trim(coalesce(payload->>'room_name',''))) not between 1 and 40 or payload->>'room_name' ~ '[[:cntrl:]]' then raise exception 'Tên phòng cần 1–40 ký tự';end if;
   s:=s||jsonb_build_object('room_name',trim(payload->>'room_name'));
  end if;
  party_mode:=coalesce(payload->>'party_mode',party_mode);if party_mode not in ('classic','speed','chaos','team','survival','telephone') then raise exception 'Chế độ không hợp lệ';end if;
  choices:=coalesce(payload->'custom',s->'custom');custom_topics:=coalesce(payload->'custom_topics',s->'custom_topics');
  if jsonb_typeof(choices)<>'array' or jsonb_array_length(choices)<3 or pg_column_size(choices)>1048576 then raise exception 'Chọn ít nhất 3 từ, dung lượng tối đa 1 MB';end if;
  if pg_column_size(custom_topics)>1048576 then raise exception 'Dữ liệu chủ đề vượt dung lượng 1 MB';end if;
  if exists(select 1 from jsonb_array_elements(choices) x where jsonb_typeof(x)<>'string' or length(trim(x#>>'{}')) not between 2 and 40) then raise exception 'Mỗi từ dài 2–40 ký tự';end if;
  if jsonb_typeof(custom_topics) is distinct from 'object' or exists(select 1 from jsonb_each(custom_topics) m where not (choices ? m.key) or jsonb_typeof(m.value)<>'string' or length(trim(m.value#>>'{}')) not between 1 and 60 or (m.value#>>'{}') ~ '[[:cntrl:]]') then raise exception 'Chủ đề không hợp lệ';end if;
  s:=s||jsonb_build_object('party_mode',party_mode,'visibility',case when coalesce(payload->>'visibility',s->>'visibility')='public' then 'public' else 'private' end,'rounds',greatest(1,least(5,coalesce((payload->>'rounds')::int,(s->>'rounds')::int))),'duration',case when party_mode='speed' then 30 else greatest(30,least(120,coalesce((payload->>'duration')::int,(s->>'duration')::int))) end,'custom',choices,'custom_topics',custom_topics,'language',case when payload->>'language' in ('vi','en') then payload->>'language' else s->>'language' end,'items_enabled',coalesce((payload->>'items_enabled')::boolean,(s->>'items_enabled')::boolean,true),'ready','[]'::jsonb);
 elsif a='return_lobby' then
  if pid<>s->>'host' or s->>'phase'<>'finished' then raise exception 'Chỉ chủ phòng được mở phòng chờ sau trận';end if;
  s:=s||jsonb_build_object('phase','lobby','ready','[]'::jsonb,'drawer',null,'word',null,'deadline',null,'round',0,'choices','[]'::jsonb,'guessed','[]'::jsonb);
 elsif a='skip_vote' then
  if party_mode='telephone' or s->>'phase'<>'drawing' then raise exception 'Chỉ bỏ qua trong lượt vẽ thường';end if;
  votes:=coalesce(s->'skip_votes','[]'::jsonb);if not(votes ? pid) then votes:=votes||to_jsonb(pid);end if;
  s:=s||jsonb_build_object('skip_votes',votes);
  if (select count(*) from jsonb_array_elements(ps) x where votes ? (x->>'id'))>=floor(jsonb_array_length(ps)/2.0)+1 then s:=s||jsonb_build_object('phase','reveal','deadline',nowsec+5);end if;
 elsif a='start' then
  if pid<>s->>'host' then raise exception 'Chỉ chủ phòng được bắt đầu'; end if;
  if s->>'phase' not in ('lobby','finished') then raise exception 'Ván đang diễn ra'; end if;
  if jsonb_array_length(ps)<2 then raise exception 'Cần ít nhất 2 người chơi'; end if;
  if s->>'phase'='lobby' and exists(select 1 from jsonb_array_elements(ps) x where x->>'id'<>pid and not(coalesce(s->'ready','[]'::jsonb) ? (x->>'id'))) then raise exception 'Chờ các thành viên sẵn sàng';end if;
  if party_mode='telephone' and jsonb_array_length(ps)<3 then raise exception 'Tam sao thất bản cần ít nhất 3 người';end if;
  if party_mode='team' and (jsonb_array_length(ps)<4 or jsonb_array_length(ps)%2<>0) then raise exception 'Đấu đội cần ít nhất 4 người';end if;
  ps:=(select jsonb_agg(x||jsonb_build_object('score',0,'lives',case when party_mode='survival' then 3 else null end,'correct_total',0,'wrong_total',0,'draw_total',0,'best_guess_ms',null,'team',case when party_mode='team' then case when n%2=1 then 'mint' else 'violet' end else null end) order by n) from jsonb_array_elements(ps) with ordinality t(x,n));
  s:=s||jsonb_build_object('players',ps,'order',(select jsonb_agg(x->>'id') from jsonb_array_elements(ps) x),'turn',-1,'messages','[]'::jsonb,'assists','{}'::jsonb,'rewarded','{}'::jsonb,'profile_match',gen_random_uuid()::text,'profile_recorded',false,'badge_player_count',jsonb_array_length(ps),'badge_word_keys','{}'::jsonb);
  delete from doodly.party_events ev where ev.code=c;
  delete from doodly.party_gallery g where g.code=c;
  if party_mode='telephone' then
   s:=s||jsonb_build_object('phase','telephone_prompt','relay_step',0,'relay_text',null,'relay_gallery','[]'::jsonb,'turn',0,'round',1,'drawer',null,'word',null,'guessed','[]'::jsonb,'epoch',0,'deadline',nowsec+63,'start_at',nowsec+3,'items_enabled',false);
  else
   s:=doodly.party_next_turn(s)||jsonb_build_object('start_at',nowsec+3);
   s:=s||jsonb_build_object('deadline',(s->>'deadline')::numeric+3);
  end if;
 elsif a='choose' then
  if pid<>s->>'drawer' or s->>'phase'<>'choosing' then raise exception 'Không phải lượt chọn từ của bạn'; end if;
  if coalesce((s->>'start_at')::numeric,0)>nowsec then raise exception 'Đợi đếm ngược kết thúc';end if;
  msg:=payload->>'word'; if msg is null or not (s->'choices' ? msg) then raise exception 'Từ không hợp lệ'; end if;
  s:=doodly.party_begin_drawing(s,msg,nowsec);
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
  if party_mode='telephone' or (party_mode='survival' and coalesce((me->>'lives')::int,0)<=0) or wh is null or s->>'phase'<>'drawing' or pid=s->>'drawer' or s->'guessed' ? pid or not coalesce((s->>'items_enabled')::boolean,true) then raise exception 'Chưa thể dùng vật phẩm'; end if;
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
   if msg in ('⟦🐾09⟧','⟦🐾10⟧','⟦🐾11⟧','⟦🐾12⟧','⟦🐾13⟧','⟦🐾14⟧') and (wh is null or not exists(select 1 from doodly.wallets w where w.hash=wh and w.owned ? ('sticker'||substring(msg from '[0-9]+')::int))) then raise exception 'Bạn chưa sở hữu sticker này';end if;
   if nowsec-coalesce((me->>'last_chat')::numeric,0)<0.7 then raise exception 'Chờ một chút trước khi gửi trò chuyện tiếp'; end if;
   me:=me||jsonb_build_object('last_chat',nowsec);
   if party_mode='telephone' and s->>'phase' in ('telephone_prompt','drawing','telephone_guess') then raise exception 'Chat tạm khóa trong lượt truyền để giữ bí mật';end if;
   if s->>'phase'='drawing' and position(doodly.norm(s->>'word') in doodly.norm(msg))>0 then
    feedback:=jsonb_build_object('kind','info','title','Giữ bí mật đáp án nhé!','text','Tin nhắn chưa được gửi vì có thể tiết lộ từ đang vẽ. Dùng ô Gửi đáp án nếu bạn muốn đoán.');
   else
    s:=doodly.emit(s,jsonb_build_object('kind','chat','player_id',pid,'name',me->>'name','text',msg));
    feedback:=jsonb_build_object('kind','sent','title','Đã gửi trò chuyện','text','Trò chuyện không tính điểm.');
   end if;
  else
   if nowsec-coalesce((me->>'last_guess')::numeric,0)<0.7 then raise exception 'Chờ một chút trước khi gửi đáp án tiếp'; end if;
   me:=me||jsonb_build_object('last_guess',nowsec);
   if party_mode='telephone' or (party_mode='survival' and coalesce((me->>'lives')::int,0)<=0) or s->>'phase'<>'drawing' or pid=s->>'drawer' or s->'guessed' ? pid then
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
    ps:=(select jsonb_agg(case when x->>'id'=pid then x||jsonb_build_object('score',(x->>'score')::int+pts,'correct_total',coalesce((x->>'correct_total')::int,0)+1,'best_guess_ms',least(coalesce((x->>'best_guess_ms')::int,2147483647),greatest(0,round(1000*((s->>'duration')::int-(s->>'deadline')::numeric+nowsec))::int))) when x->>'id'=s->>'drawer' then x||jsonb_build_object('score',(x->>'score')::int+drawer_pts,'draw_total',coalesce((x->>'draw_total')::int,0)+drawer_pts) else x end) from jsonb_array_elements(ps) x);
    s:=s||jsonb_build_object('guessed',s->'guessed'||to_jsonb(pid),'drawing_awarded',coalesce((s->>'drawing_awarded')::int,0)+drawer_pts);
    s:=doodly.badge_word_event(s,wh,(select x->>'wallet_hash' from jsonb_array_elements(ps) x where x->>'id'=s->>'drawer' limit 1),got=0);
    s:=doodly.emit(s,jsonb_build_object('kind','correct','player_id',pid,'name',me->>'name','text',(me->>'name')||' đã đoán đúng!','correct',true,'points',pts,'drawer_points',drawer_pts,'breakdown',breakdown));
    feedback:=jsonb_build_object('kind','correct','title','Đúng rồi! +'||pts||' điểm','text','Đáp án của bạn đã được tính điểm.','points',pts,'breakdown',breakdown,'coins',reward);
    if jsonb_array_length(s->'guessed')>=(select count(*) from jsonb_array_elements(ps) x where x->>'id'<>s->>'drawer' and (party_mode<>'survival' or coalesce((x->>'lives')::int,0)>0)) then s:=s||jsonb_build_object('phase','reveal','deadline',nowsec+5); end if;
   else
    ps:=(select jsonb_agg(case when x->>'id'=pid then x||jsonb_build_object('wrong_total',coalesce((x->>'wrong_total')::int,0)+1) else x end) from jsonb_array_elements(ps) x);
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
 if s->>'phase'='finished' and party_mode<>'telephone' and s->>'profile_match' is not null and not coalesce((s->>'profile_recorded')::boolean,false) then
  s:=s||jsonb_build_object('profile_recorded',true);
  select max(coalesce((x->>'lives')::int,0)) into max_lives from jsonb_array_elements(ps) x;
  select max((x->>'score')::int) into winner_score from jsonb_array_elements(ps) x where party_mode<>'survival' or coalesce((x->>'lives')::int,0)=max_lives;
  select coalesce(sum((x->>'score')::int) filter(where x->>'team'='mint'),0),coalesce(sum((x->>'score')::int) filter(where x->>'team'='violet'),0) into team_a,team_b from jsonb_array_elements(ps) x;
  for p in select distinct on (x->>'wallet_hash') x from jsonb_array_elements(ps) x where x->>'wallet_hash' is not null and s->'order' ? (x->>'id') order by x->>'wallet_hash',(x->>'score')::int desc loop
   win_flag:=case when party_mode='team' then case when p->>'team'='mint' then team_a>=team_b else team_b>=team_a end when party_mode='survival' then coalesce((p->>'lives')::int,0)=max_lives and (p->>'score')::int=winner_score else (p->>'score')::int=winner_score end;
   insert into doodly.party_results(match_id,wallet_hash,name,avatar,score,won,public_rank,achievement_keys) values((s->>'profile_match')::uuid,p->>'wallet_hash',p->>'name',(p->>'avatar')::int,(p->>'score')::int,win_flag,s->>'visibility'='public',doodly.badge_match_keys(s,p,win_flag)) on conflict do nothing;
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
 if s->>'phase'='drawing' and party_mode<>'telephone' then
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
 v:=v||jsonb_build_object('room_name',coalesce(nullif(s->>'room_name',''),'Phòng '||c),'party_mode',party_mode,'visibility',s->>'visibility','ready',coalesce(s->'ready','[]'::jsonb),'skip_votes',coalesce(s->'skip_votes','[]'::jsonb),'challenge',s->'challenge','start_at',s->'start_at','custom_count',jsonb_array_length(s->'custom'));
 if party_mode='telephone' then
  relay_actor:=s->'order'->>coalesce((s->>'relay_step')::int,0);
  v:=v||jsonb_build_object('relay_actor',relay_actor,'relay_step',s->'relay_step','relay_total',jsonb_array_length(s->'order'),'items_enabled',false);
  if s->>'phase'='finished' then v:=v||jsonb_build_object('relay_gallery',s->'relay_gallery');end if;
  if s->>'phase'='drawing' and pid<>relay_actor then v:=v-'events';v:=v||jsonb_build_object('events','[]'::jsonb);end if;
  if s->>'phase'='telephone_guess' and pid<>relay_actor then v:=v||jsonb_build_object('events','[]'::jsonb);end if;
 end if;
 if s->>'phase'='lobby' and pid=s->>'host' then v:=v||jsonb_build_object('room_custom',s->'custom','room_topics',s->'custom_topics');end if;
 if wh is not null then v:=v||jsonb_build_object('achievements',doodly.party_achievements_core(wh));end if;
 if feedback is not null then v:=v||jsonb_build_object('feedback',feedback); end if;
 return v||jsonb_build_object('version','2.4.0');
end $function$
;