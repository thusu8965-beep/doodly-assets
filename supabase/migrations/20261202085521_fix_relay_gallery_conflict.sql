CREATE OR REPLACE FUNCTION doodly.relay_advance(s jsonb, c text, nowsec numeric, input_text text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare step int:=coalesce((s->>'relay_step')::int,0); actor text:=s->'order'->>step; next_actor text; g jsonb:=coalesce(s->'relay_gallery','[]'::jsonb); player_name text; seg jsonb; t text;
begin
 select x->>'name' into player_name from jsonb_array_elements(s->'players') x where x->>'id'=actor;
 if s->>'phase'='drawing' then
  select coalesce(jsonb_agg(z order by ev.id,n),'[]'::jsonb) into seg from doodly.party_events ev cross join lateral jsonb_array_elements(ev.data->'segments') with ordinality a(z,n) where ev.code=c and ev.turn=(s->>'turn')::int and (ev.data->>'epoch')::int=(s->>'epoch')::int and coalesce(ev.data->>'undone','false')='false';
  insert into doodly.party_gallery(code,step,segments) values(c,step,seg) on conflict on constraint party_gallery_pkey do update set segments=excluded.segments;
  g:=g||jsonb_build_array(jsonb_build_object('step',step,'kind','drawing','name',coalesce(player_name,'Người đã rời')));
 else
  t:=coalesce(input_text,case when s->>'phase'='telephone_prompt' then 'Một con mèo đang nhảy múa' else 'Không đoán được' end);
  g:=g||jsonb_build_array(jsonb_build_object('step',step,'kind','text','name',coalesce(player_name,'Người đã rời'),'text',t));
 end if;
 step:=step+1;
 if step>=jsonb_array_length(s->'order') then return s||jsonb_build_object('phase','finished','relay_gallery',g,'deadline',null,'word',null,'start_at',null);end if;
 next_actor:=s->'order'->>step;
 if s->>'phase'='drawing' then return s||jsonb_build_object('phase','telephone_guess','relay_step',step,'relay_gallery',g,'deadline',nowsec+60,'word',null,'start_at',null);end if;
 return s||jsonb_build_object('phase','drawing','relay_step',step,'relay_gallery',g,'drawer',next_actor,'turn',(s->>'turn')::int+1,'epoch',0,'word',t,'guessed','[]'::jsonb,'deadline',nowsec+(s->>'duration')::int,'start_at',null);
end $function$
