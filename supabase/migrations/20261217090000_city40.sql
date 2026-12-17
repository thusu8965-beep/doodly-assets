-- Isolate expanded games from the old 24-space rooms and clients.
-- Guest seats use random browser credentials. Only their hashes stay in the private schema.
create table doodly.city40_rooms (
  code text primary key,
  keys text[] not null,
  state jsonb not null,
  revision integer not null default 0,
  changed_at timestamptz not null default now()
);
alter table doodly.city40_rooms enable row level security;
revoke all on doodly.city40_rooms from public, anon, authenticated;
create index city40_room_expiry on doodly.city40_rooms (changed_at);

create index city40_membership on doodly.city40_rooms using gin(keys);

create function doodly.city40_action(op text, room text, token text, args jsonb)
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
  if op='create' then
    if coalesce(args->>'city','') not in ('sg','hn') or coalesce(args->>'limit','') not in ('12','20','30','50') then
      raise exception 'Thiết lập phòng không hợp lệ.';
    end if;
    delete from doodly.city40_rooms where changed_at < now()-interval '24 hours';
    r.code := upper(left(replace(gen_random_uuid()::text,'-',''),8));
    r.keys := array[]::text[];
    r.state := jsonb_build_object('city',args->>'city','limit',(args->>'limit')::int,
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
  if op in ('create','join') and me is null then
    if phase <> 'lobby' then raise exception 'Ván đã bắt đầu.'; end if;
    if n>=4 then raise exception 'Phòng đã đủ 4 người.'; end if;
    if exists(select from jsonb_array_elements(s->'players') p where lower(p->>'name')=lower(nickname)) then
      raise exception 'Tên đã có trong phòng. Hãy chọn tên khác.';
    end if;
    me := n;
    r.keys := array_append(r.keys,seat_key);
    participant := jsonb_build_object('name',nickname,'avatar',avatar_id,'pos',0,'cash',1500,'tickets',2,'out',false);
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
        delete from doodly.city40_rooms where code=r.code;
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
    elsif phase='draw' and ((op='draw' and me=current_seat) or
        (op='skip' and now()>=r.changed_at+interval '90 seconds')) then
      -- Resolve once under the room lock, including timed-out draws.
      participant:=s->'players'->current_seat;
      chance:=1+floor(random()*4)::int;
      delta:=(array[160,-100,100,-60])[chance];
      cash:=(participant->>'cash')::int+delta;
      advance:=cash<0 or op='skip';
      event_text:=(array['Đơn hàng lớn','Sửa mặt tiền','Hội chợ','Phí vận chuyển'])[chance]
        ||' · '||delta||' xu'||case when cash<0 then ' · Phá sản' else '' end;
      participant:=participant||jsonb_build_object('cash',greatest(0,cash),'out',cash<0);
      s:=jsonb_set(s,array['players',current_seat::text],participant)
        ||jsonb_build_object('phase','end','message',event_text,'cards',
          (jsonb_build_array(jsonb_build_object('id',r.revision+1,'kind',chance-1,
           'seat',current_seat,'round',s->'round','pos',participant->'pos'))||coalesce(s->'cards','[]'::jsonb))-8);
      event_text:=(participant->>'name')||' · '||event_text;
    elsif op='skip' and now()>=r.changed_at+interval '90 seconds' then
      advance := true;
      event_text := (s->'players'->current_seat->>'name') || ' quá giờ';
    elsif me<>current_seat then
      raise exception 'Chưa đến lượt bạn.';
    elsif op='next' and phase in ('end','offer') then
      advance := true;
    elsif (op in ('roll','travel') and phase='roll') or (op='buy' and phase='offer') then
      participant := s->'players'->me;
      pos := (participant->>'pos')::int;
      cash := (participant->>'cash')::int;
      doubles := (s->>'doubles')::int;
      if op in ('roll','travel') then
        if op='travel' then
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
        s:=s||jsonb_build_object('motion',jsonb_build_object('id',r.revision+1,
          'seat',me,'from',pos,'die',die,'second',second_die,
          'steps',case when doubles=3 then 0 when op='travel' then (args->>'steps')::int else die+second_die end));
        if doubles=3 then
          pos:=10;
          doubles:=0;
          event_text:='Ba đôi liên tiếp · Về trạm nghỉ';
        else
          pos:=pos+case when op='travel' then (args->>'steps')::int else die+second_die end;
          if pos>=40 then cash:=cash+200; pos:=pos-40; passed:=true; end if;
          if pos=30 then
            pos:=10;
            doubles:=0;
            event_text:='Kẹt xe · Về trạm nghỉ, mất lượt tung thêm';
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
        where (value->>'owner')::int=owner_id and (value->>'district')::int=district;
      capacity := case when district=8 then 0 when count_owned=3 then 3 else 1 end;
      phase := 'end';
      if op='buy' then
        if owner_id is not null then price:=price/2; shops:=shops+1; end if;
        if pos%10 in (0,5,7) or cash<price or owner_id<>me or shops>capacity then
          raise exception 'Không thể đầu tư.';
        end if;
        cash:=cash-price;
        s:=jsonb_set(s,tile_path,jsonb_build_object('owner',me,'shops',shops,'district',district));
        event_text:=(case when shops=0 then 'Mua tài sản' else 'Xây quán' end)||' · −'||price||' xu';
      elsif pos=0 then
        event_text:='Xuất phát · +200 xu';
      elsif pos=10 then
        event_text:=coalesce(event_text,'Trạm nghỉ · An toàn');
      elsif pos=20 then
        cash:=cash+150;
        participant:=participant||jsonb_build_object('tickets',(participant->>'tickets')::int+1);
        event_text:='Lễ hội · +1 vé · +150 xu';
      elsif pos in (7,27) then
        cash:=cash-100;
        event_text:=(case when pos=7 then 'Thuế đất' else 'Phí đô thị' end)||' · −100 xu';
      elsif pos%10 in (5,7) then
        phase:='draw';
        event_text:='Cơ hội · Rút một lá bài';
      elsif owner_id is null or owner_id=me then
        if (owner_id is null or shops<capacity) and cash>=(case when owner_id is null then price else price/2 end) then
          phase:='offer';
          event_text:='Có thể đầu tư';
        else
          event_text:='Không thể đầu tư thêm';
        end if;
      else
        delta:=case when district=8 then 30*(1<<(count_owned-1))
          else price/5*((case when count_owned=3 then 2 else 1 end)+2*shops) end;
        s:=jsonb_set(s,array['players',owner_id::text,'cash'],
          to_jsonb((s->'players'->owner_id->>'cash')::int+least(delta,cash)));
        cash:=cash-delta;
        event_text:='Trả '||delta||' xu cho '||(s->'players'->owner_id->>'name');
      end if;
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
  if advance or op='leave' then
    for idx in select key::int from jsonb_each(s->'lots')
      where (s->'players'->((value->>'owner')::int)->>'out')::boolean loop
      s:=s #- array['lots',idx::text];
    end loop;
    select count(*) into active from jsonb_array_elements(s->'players') p where not (p->>'out')::boolean;
    if active<=1 and s->>'phase'<>'lobby' then
      s:=s||'{"phase":"over"}';
    elsif advance and op='next' and (s->>'doubles')::int>0 then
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
  if s is distinct from r.state then
    update doodly.city40_rooms set state=s, keys=r.keys, revision=r.revision+1, changed_at=clock_timestamp()
      where code=r.code returning * into r;
  end if;
  if op='leave' then return '{}'::jsonb; end if;
  return jsonb_build_object('code',r.code,'me',me,'state',s,'revision',r.revision,
    'expired',now()>=r.changed_at+interval '90 seconds');
end;
$$;
revoke all on function doodly.city40_action(text,text,text,jsonb) from public;

grant execute on function doodly.city40_action(text,text,text,jsonb) to anon, authenticated;

create function public.doodly_city40_action(op text, room text, token text, args jsonb)
returns jsonb language sql security invoker set search_path = '' as $$
  select doodly.city40_action(op,room,token,args)
$$;
revoke all on function public.doodly_city40_action(text,text,text,jsonb) from public;
grant execute on function public.doodly_city40_action(text,text,text,jsonb) to anon, authenticated;
