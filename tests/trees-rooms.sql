begin;
do $test$
declare
 a jsonb:=jsonb_build_object('token',repeat('a',64));
 b jsonb:=jsonb_build_object('token',repeat('b',64));
 x jsonb; c text;
begin
 x:=public.her_room_v2(a||'{"op":"create","listed":true,"name":"A"}');c:=x->>'code';
 a:=a||jsonb_build_object('code',c);b:=b||jsonb_build_object('code',c);
 assert exists(select from jsonb_array_elements(public.her_room_v2(a||'{"op":"list"}')->'rooms') item where item->>'id'=(select listing::text from her_lobby.rooms where code=c));
 x:=public.her_room_v2(b||'{"op":"join","name":"B"}');assert x->>'me'='1';
 begin
 perform public.her_room_v2(b||'{"op":"close"}');raise exception 'invalid close';
 exception when others then if sqlerrm not like 'Chỉ chủ%' then raise;end if;end;
 perform public.her_room_v2(a||'{"op":"manage","title":"Test","locked":true}');
 begin
 perform public.her_room_v2(jsonb_build_object('op','join','code',c,'token',repeat('c',64)));raise exception 'lock failed';
 exception when others then if sqlerrm not like 'Chủ phòng đã khóa%' then raise;end if;end;
 perform public.her_room_v2(a||'{"op":"leave"}');
 assert public.her_room_v2(b||'{"op":"sync"}')#>>'{lobby,owner}'='1';
 perform public.her_room_v2(b||'{"op":"leave"}');assert not exists(select from her_lobby.rooms where code=c);
 x:=public.her_room_v2(a||'{"op":"create","name":"A"}');c:=x->>'code';
 assert not exists(select from jsonb_array_elements(public.her_room_v2(a||'{"op":"list"}')->'rooms') item where item->>'id'=(select listing::text from her_lobby.rooms where code=c));
 update her_lobby.seats set seen=now()-interval '95 seconds' where code=c;
 perform her_lobby.prune();assert not exists(select from her_lobby.rooms where code=c);
end;$test$;
select 'passed' as checks;
rollback;
