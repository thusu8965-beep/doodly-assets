-- Server clocks, room preferences and online bot seats. Only a member can tick a locked room.
create function doodly.city_bot_choice(s jsonb,actor int)
returns jsonb language plpgsql immutable set search_path='' as $$
declare
  p jsonb:=s->'players'->actor;
  m jsonb:=s->'market';
  balance int:=(p->>'cash')::int;
  lot int:=coalesce((m->>'lot')::int,(p->>'pos')::int);
  price int:=case when lot%10=3 then 200 else 100+40*(lot/5) end;
  cap int;
  diff int;
  choice text;
begin
  case s->>'phase'
  when 'roll' then
    choice:=case when coalesce((p->>'jail')::int,0)>0 and coalesce((p->>'pardons')::int,0)>0 then 'pardon' else 'roll' end;
  when 'draw' then choice:='draw';
  when 'offer' then
    if s->'lots' ? lot::text then
      choice:=case when balance>=price/2+100 and doodly.city_can_build(s,actor,lot) then 'buy' else 'next' end;
    else choice:=case when balance>=price+100 then 'buy' else 'auction' end;end if;
  when 'auction' then
    cap:=least(balance-60,price);
    if cap>=(m->>'high')::int+10 then
      return jsonb_build_object('op','bid','bid',least(cap,(m->>'high')::int+30));
    end if;
    choice:='pass';
  when 'trade' then
    select coalesce(sum((case when key=m->>'give' then 1 else -1 end)
      *(case when key::int%10=3 then 200 else 100+40*(key::int/5) end)
      *(2+(value->>'shops')::int)/2),0) into diff
      from jsonb_each(s->'lots') where key in (m->>'give',m->>'take');
    choice:=case when diff+(m->>'cash')::int>=0 then 'accept' else 'reject' end;
  else choice:='next';
  end case;
  return jsonb_build_object('op',choice);
end;
$$;
revoke all on function doodly.city_bot_choice(jsonb,int) from public,anon,authenticated;

create or replace function doodly.city40_action(op text, room text, token text, args jsonb)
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
    if coalesce(args->>'city','') not in ('sg','hn') then
      raise exception 'Thiết lập phòng không hợp lệ.';
    end if;
    delete from doodly.city40_rooms where changed_at < now()-interval '24 hours';
    r.code := upper(left(replace(gen_random_uuid()::text,'-',''),8));
    r.keys := array[]::text[];
    r.state := jsonb_build_object('initialCash',initial_cash,'seconds',duration,'city',args->>'city','limit',(args->>'limit')::int,
      'players','[]'::jsonb,'turn',0,'round',1,'phase','lobby','die',0,'second',0,'doubles',0,
      'lots','{}'::jsonb,'log','[]'::jsonb,'message','Chờ bắt đầu');
    insert into doodly.city40_rooms(code,keys,state) values(r.code,r.keys,r.state) returning * into r;
  else
    select * into r from doodly.city40_rooms where code=room and changed_at>now()-interval '24 hours' for update;
    if not found then raise exception 'Phòng không tồn tại hoặc đã hết hạn.'; end if;
  end if;
  s := r.state;
  me := array_position(r.keys,seat_key)-1;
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
  if me is not null and phase not in ('lobby','over') and op not in ('leave','chat','join','rematch') then
    if expired then
      op:='skip';args:=jsonb_build_object('revision',r.revision);
    elsif op='sync' and coalesce((s->'players'->actor->>'bot')::boolean,false)
      and clock_timestamp()>=r.changed_at+interval '1.5 seconds' and (args->>'revision')::int=r.revision then
      me:=actor;
      args:=doodly.city_bot_choice(s,actor)||jsonb_build_object('revision',r.revision);
      op:=args->>'op';
    end if;
  end if;
  if op in ('create','join') and me is null then
    if phase <> 'lobby' then raise exception 'Ván đã bắt đầu.'; end if;
    if n>=4 then raise exception 'Phòng đã đủ 4 người.'; end if;
    if exists(select from jsonb_array_elements(s->'players') p where lower(p->>'name')=lower(nickname)) then
      raise exception 'Tên đã có trong phòng. Hãy chọn tên khác.';
    end if;
    me := n;
    r.keys := array_append(r.keys,seat_key);
    participant := jsonb_build_object('name',nickname,'avatar',avatar_id,'pos',0,'cash',initial_cash,'tickets',2,'out',false);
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
    select jsonb_agg(jsonb_build_object('name',p->'name','avatar',p->'avatar','bot',coalesce(p->'bot','false'::jsonb),'pos',0,
      'cash',initial_cash,'tickets',2,'out',false) order by ord)
      into participant from jsonb_array_elements(s->'players') with ordinality as roster(p,ord)
      where r.keys[ord::int] is not null;
    r.keys:=array_remove(r.keys,null::text);
    me:=array_position(r.keys,seat_key)-1;
    s:=jsonb_build_object('seconds',duration,'initialCash',initial_cash,'city',city,'limit',s->'limit','players',participant,'turn',0,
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
    if op in ('configure','add_bot','remove_bot') then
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
      s := s || '{"phase":"roll","message":"Đến lượt tung xúc xắc"}';
    elsif phase in ('lobby','over') then
      raise exception 'Ván chưa bắt đầu hoặc đã kết thúc.';
    elsif op in ('build','sell') then
      if me<>current_seat or phase not in ('roll','end') or coalesce(args->>'lot','') !~ '^[1-9][0-9]?$'
         then raise exception 'Chưa thể quản lý công trình.';end if;
      pos:=(args->>'lot')::int;
      tile_path:=array['lots',pos::text];
      shops:=(s#>tile_path->>'shops')::int;
      price:=(100+40*(pos/5))/2;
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
      s:=doodly.city_cover(s,current_seat,(participant->>'cash')::int+delta);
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
      price:=case when pos%10=3 then 200 else 100+40*(pos/5) end;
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
      price := case when district=8 then 200 else 100+40*district end;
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
        s:=doodly.city_cover(s,me,cash-100);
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
        s:=doodly.city_cover(s,me,cash-delta);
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

  if event_text is not null then
    s:=jsonb_set(s,'{log}',(jsonb_build_array(event_text)||(s->'log')) - 8);
  end if;
  if advance or (op='leave' and phase<>'over') then
    for idx in select key::int from jsonb_each(s->'lots')
      where (s->'players'->((value->>'owner')::int)->>'out')::boolean loop
      s:=s #- array['lots',idx::text];
    end loop;
    select count(*) into active from jsonb_array_elements(s->'players') p where not (p->>'out')::boolean;
    if active<=1 and s->>'phase'<>'lobby' then
      s:=s||'{"phase":"over"}';
    elsif advance and op in ('next','decline') and (s->>'doubles')::int>0 then
      s:=s||'{"phase":"roll","die":0,"second":0,"message":"Đổ đôi · Tung thêm một lần"}';
    elsif advance then
      loop
        current_seat:=(current_seat+1)%n;
        if current_seat=0 then
          if (s->>'round')::int >= (s->>'limit')::int then
            s:=s||'{"phase":"over"}';
            exit;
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
  elsif op='start' or advance then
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
  if s is distinct from r.state or op='leave' then
    update doodly.city40_rooms set state=s, keys=r.keys, chat=r.chat, revision=r.revision+1, changed_at=clock_timestamp()
      where code=r.code returning * into r;
  end if;
  if op='leave' then return '{}'::jsonb; end if;
  return jsonb_build_object('code',r.code,'me',array_position(r.keys,seat_key)-1,'serverNow',tick,'state',s,'chat',r.chat,'seq',r.chat_seq,'revision',r.revision,
    'expired',false);
end;
$$;
