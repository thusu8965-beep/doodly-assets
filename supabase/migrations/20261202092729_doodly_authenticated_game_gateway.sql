create or replace function public.doodly_account_action(a text,token text,code text default '',payload jsonb default '{}'::jsonb) returns jsonb language plpgsql set search_path='' as $f$ begin
if auth.uid() is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,false) then raise exception 'Bạn cần đăng nhập tài khoản Doodly';end if;
return doodly.handle_party(a,token,code,payload);
end $f$;
revoke all on function public.doodly_account_action(text,text,text,jsonb) from public,anon;
grant execute on function public.doodly_account_action(text,text,text,jsonb) to authenticated;