-- Guest seats use random browser credentials. Only their hashes stay in the private schema.
create table doodly.city_rooms (
  code text primary key,
  keys text[] not null,
  state jsonb not null,
  revision integer not null default 0,
  changed_at timestamptz not null default now()
);
alter table doodly.city_rooms enable row level security;
revoke all on doodly.city_rooms from public, anon, authenticated;
create index city_room_expiry on doodly.city_rooms (changed_at);

create function doodly.city_action(op text, room text, token text, args jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  r doodly.city_rooms;
  s jsonb;
  seat_key text := encode(sha256(convert_to(token,'UTF8')), 'hex');
  nickname text := btrim(args->>'name');
  me int;
  current_seat int;
  participant jsonb;
  event_text text;
  city text;
  special int[];
  pos int;
  price int;
  owner_id int;
  shops int;
  cash int;
  delta int;
  die int;
  chance int;
  active int;
  advance boolean := false;
  phase text;
  tile_path text[];
  n int;
  idx int;
begin
  if token is null or token !~ '^[a-f0-9]{64}$' or op is null or args is null then
    raise exception 'Phiên chơi không hợp lệ.';
  end if;
  if op in ('create','join') and (coalesce(length(nickname),0) not between 1 and 16 or nickname ~ '[[:cntrl:]]') then
    raise exception 'Tên người chơi cần từ 1 đến 16 ký tự.';
  end if;
  if op='create' then
    if coalesce(args->>'city','') not in ('sg','hn') or coalesce(args->>'limit','') not in ('12','20','30') then
      raise exception 'Thiết lập phòng không hợp lệ.';
    end if;
    delete from doodly.city_rooms where changed_at < now()-interval '24 hours';
    r.code := upper(left(replace(gen_random_uuid()::text,'-',''),8));
    r.keys := array[]::text[];
    r.state := jsonb_build_object('city',args->>'city','limit',(args->>'limit')::int,
      'players','[]'::jsonb,'turn',0,'round',1,'phase','lobby','die',0,
      'lots','{}'::jsonb,'log','[]'::jsonb,'message','Chờ bắt đầu');
    insert into doodly.city_rooms(code,keys,state) values(r.code,r.keys,r.state) returning * into r;
  else
    select * into r from doodly.city_rooms where code=room and changed_at>now()-interval '24 hours' for update;
    if not found then raise exception 'Phòng không tồn tại hoặc đã hết hạn.'; end if;
  end if;
  s := r.state;
  me := array_position(r.keys,seat_key)-1;
  current_seat := (s->>'turn')::int;
  phase := s->>'phase';
  city := s->>'city';
  n := jsonb_array_length(s->'players');
  if op in ('create','join') and me is null then
    if phase <> 'lobby' then raise exception 'Ván đã bắt đầu.'; end if;
    if n>=4 then raise exception 'Phòng đã đủ 4 người.'; end if;
    if exists(select from jsonb_array_elements(s->'players') p where lower(p->>'name')=lower(nickname)) then
      raise exception 'Tên đã có trong phòng. Hãy chọn tên khác.';
    end if;
    me := n;
    r.keys := array_append(r.keys,seat_key);
    participant := jsonb_build_object('name',nickname,'pos',0,'cash',1000,'out',false);
    s := jsonb_set(s,'{players}',(s->'players') || jsonb_build_array(participant));
  elsif me is null then
    raise exception 'Bạn chưa tham gia phòng này.';
  elsif op in ('sync','join') then
    if op='sync' and (args->>'revision')::int=r.revision and
       (phase in ('lobby','over') or now()<r.changed_at+interval '90 seconds') then
      return jsonb_build_object('unchanged',true);
    end if;
  elsif op='leave' then
    if phase='lobby' then
      r.keys := array_remove(r.keys,seat_key);
      s := jsonb_set(s,'{players}',(s->'players') - me);
      if n=1 then
        delete from doodly.city_rooms where code=r.code;
        return '{}'::jsonb;
      end if;
    elsif phase<>'over' and not (s->'players'->me->>'out')::boolean then
      s := jsonb_set(s,array['players',me::text,'out'],'true');
      r.keys[me+1] := null;
      event_text := (s->'players'->me->>'name') || ' đã rời ván';
      advance := me=current_seat;
    end if;
  else
    if (args->>'revision')::int is distinct from r.revision then
      raise exception 'Phòng vừa thay đổi. Hãy thử lại.';
    end if;
    if op='start' then
      if phase<>'lobby' or me<>0 or n<2 then raise exception 'Chỉ chủ phòng được bắt đầu khi đủ người.'; end if;
      s := s || '{"phase":"roll","message":"Đến lượt tung xúc xắc"}';
    elsif phase in ('lobby','over') then
      raise exception 'Ván chưa bắt đầu hoặc đã kết thúc.';
    elsif op='skip' and now()>=r.changed_at+interval '90 seconds' then
      advance := true;
      event_text := (s->'players'->current_seat->>'name') || ' quá giờ';
    elsif me<>current_seat then
      raise exception 'Chưa đến lượt bạn.';
    elsif op='next' and phase in ('end','offer') then
      advance := true;
    elsif (op='roll' and phase='roll') or (op='buy' and phase='offer') then
      participant := s->'players'->me;
      pos := (participant->>'pos')::int;
      cash := (participant->>'cash')::int;
      special := case city when 'sg' then array[0,3,6,12,15,18] else array[0,4,6,9,12,18] end;
      if op='roll' then
        die := 1+floor(random()*6)::int;
        pos := pos+die;
        if pos>=24 then cash:=cash+240; pos:=pos-24; end if;
        s := s || jsonb_build_object('die',die);
      end if;
      tile_path := array['lots',pos::text];
      owner_id := (s#>tile_path->>'owner')::int;
      shops := coalesce((s#>tile_path->>'shops')::int,0);
      select 100+20*((pos-count(*)::int)/2) into price from unnest(special) x where x<pos;
      phase := 'end';
      if op='buy' then
        if owner_id is not null then price:=price/2; shops:=shops+1; end if;
        if pos=any(special) or cash<price or owner_id<>me or shops>2 then raise exception 'Không thể đầu tư.'; end if;
        cash:=cash-price;
        s:=jsonb_set(s,tile_path,jsonb_build_object('owner',me,'shops',shops));
        event_text:=(case when shops=0 then 'Mua đất' else 'Xây quán' end)||' · −'||price||' xu';
      elsif pos=0 then
        event_text:='Xuất phát · +240 xu';
      elsif pos=any(special) then
        if pos=(case city when 'sg' then 6 else 18 end) then
          delta:=120;
          event_text:=case city when 'sg' then 'Chợ đêm' else 'Hội làng' end;
        elsif pos=(case city when 'sg' then 15 else 9 end) then
          delta:=-80;
          event_text:=case city when 'sg' then 'Vé buýt sông' else 'Vé tàu điện' end;
        else
          chance:=1+floor(random()*4)::int;
          if city='sg' then
            delta:=(array[160,-60,100,-100])[chance];
            event_text:=(array['Hội chợ Bến Thành','Kẹt xe giờ cao điểm','Đơn hàng từ Chợ Lớn','Sửa quán sau mưa'])[chance];
          else
            delta:=(array[140,-120,180,-40])[chance];
            event_text:=(array['Bán hàng phố đi bộ','Sửa mái nhà cổ','Mùa sen Hồ Tây','Phí gửi xe'])[chance];
          end if;
        end if;
        cash:=cash+delta;
        event_text:=event_text||' · '||delta||' xu';
      elsif owner_id is null or owner_id=me then
        if shops<2 and cash>=(case when owner_id is null then price else price/2 end) then
          phase:='offer';
          event_text:='Có thể đầu tư';
        else
          event_text:='Không thể đầu tư thêm';
        end if;
      else
        delta:=price*(1+shops)/4;
        s:=jsonb_set(s,array['players',owner_id::text,'cash'],
          to_jsonb((s->'players'->owner_id->>'cash')::int+least(delta,cash)));
        cash:=cash-delta;
        event_text:='Trả '||delta||' xu cho '||(s->'players'->owner_id->>'name');
      end if;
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
  if advance or op='leave' then
    for idx in select key::int from jsonb_each(s->'lots')
      where (s->'players'->((value->>'owner')::int)->>'out')::boolean loop
      s:=s #- array['lots',idx::text];
    end loop;
    select count(*) into active from jsonb_array_elements(s->'players') p where not (p->>'out')::boolean;
    if active<=1 and s->>'phase'<>'lobby' then
      s:=s||'{"phase":"over"}';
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
        s:=s||jsonb_build_object('turn',current_seat,'phase','roll','die',0,'message','Đến lượt tung xúc xắc');
      end if;
    end if;
  end if;
  if s is distinct from r.state then
    update doodly.city_rooms set state=s, keys=r.keys, revision=r.revision+1, changed_at=clock_timestamp()
      where code=r.code returning * into r;
  end if;
  if op='leave' then return '{}'::jsonb; end if;
  return jsonb_build_object('code',r.code,'me',me,'state',s,'revision',r.revision,
    'expired',now()>=r.changed_at+interval '90 seconds');
end;
$$;
revoke all on function doodly.city_action(text,text,text,jsonb) from public;

grant execute on function doodly.city_action(text,text,text,jsonb) to anon, authenticated;

create function public.doodly_city_action(op text, room text, token text, args jsonb)
returns jsonb language sql security invoker set search_path = '' as $$
  select doodly.city_action(op,room,token,args)
$$;
revoke all on function public.doodly_city_action(text,text,text,jsonb) from public;
grant execute on function public.doodly_city_action(text,text,text,jsonb) to anon, authenticated;
