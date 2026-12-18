// Preview only. In-memory data and one simulated account. Run from the repository root with @electric-sql/pglite installed.
import {PGlite} from '@electric-sql/pglite'
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
const db=new PGlite()
try {
await db.exec("create role anon; create role authenticated; create schema doodly; grant usage on schema doodly to anon,authenticated;")
await db.exec(`
 create schema auth;
 create function auth.uid() returns uuid language sql as $$select nullif(current_setting('demo.uid',true),'')::uuid$$;
 create function auth.jwt() returns jsonb language sql as $$select '{}'::jsonb$$;
 create table doodly.account_wallets(user_id uuid,wallet_hash text);
 create table doodly.wallets(hash text,display_name text,avatar int);
 insert into doodly.account_wallets values('00000000-0000-0000-0000-000000000001','one');
 insert into doodly.wallets values('one','Doodly Demo',5);
`)
await db.exec(fs.readFileSync('supabase/migrations/20261217090000_city40.sql','utf8'))
await db.exec(fs.readFileSync('supabase/migrations/20261217120000_city_market.sql','utf8'))
await db.exec(fs.readFileSync('supabase/migrations/20261217120001_city_hotels_chat.sql','utf8'))
await db.exec(fs.readFileSync('supabase/migrations/20261217120002_city_fortune.sql','utf8'))
await db.exec(fs.readFileSync('supabase/migrations/20261217120003_city_room_settings.sql','utf8'))
await db.exec(`alter table doodly.wallets add xp bigint default 0,add coins integer default 100;
create table doodly.party_friend_codes(uid uuid,code uuid);
create table doodly.party_friends_links(sender uuid,receiver uuid,accepted boolean);`)
await db.exec(fs.readFileSync('supabase/migrations/20261218090749_city_tour.sql','utf8'))
setInterval(()=>db.exec('select doodly.city_tick()').catch(e=>console.error(e.message)),2000)
} catch(e){console.error(e.message,e.position,e.where);process.exit(1)}
const streams=new Map()
await db.exec(`create function doodly.preview_signal() returns trigger language plpgsql as $$
begin perform pg_notify('city_updates',new.state->>'channel');return new;end;$$;
create trigger preview_signal after update of state,chat on doodly.city40_rooms for each row execute function doodly.preview_signal()`)
await db.listen('city_updates',channel=>{for(const r of streams.get(channel)||[])r.write('data: refresh\n\n')})
const root=path.resolve('public')
const handler=async(req,res)=>{
 try {
 const file=new URL(req.url,'http://localhost').pathname
 if(file.startsWith('/updates/')){
  const id=file.slice(9),set=streams.get(id)||new Set()
  streams.set(id,set);set.add(res)
  res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-store'});res.write(': ready\n\n')
  res.on('close',()=>{set.delete(res);if(!set.size)streams.delete(id)})
  return
 }
 if(file==='/rest/v1/rpc/doodly_city40_action'){
  let body=''
  for await (const chunk of req) {
    body+=chunk
    if(body.length>4096) { res.writeHead(413);return res.end() }
  }
  const {op,room,token,args}=JSON.parse(body)
  const r=await db.transaction(async tx=>{
    await tx.exec('set local role anon');await tx.query("select set_config('demo.uid',$1,true)",[req.headers.authorization==='Bearer local-demo'?'00000000-0000-0000-0000-000000000001':''])
    return tx.query('select public.doodly_city40_action($1,$2,$3,$4) as data',[op,room,token,args])
  })
  res.setHeader('Content-Type','application/json')
  return res.end(JSON.stringify(r.rows[0].data))
 }
 const target=path.resolve(root,'.'+(file==='/'?'/index.html':file))
 if(!target.startsWith(root+path.sep)||!fs.existsSync(target)||!fs.statSync(target).isFile()){res.writeHead(404);return res.end()}
 res.setHeader('Content-Type',({'.jpg':'image/jpeg','.js':'text/javascript','.html':'text/html','.css':'text/css','.webp':'image/webp','.svg':'image/svg+xml'})[path.extname(target)]||'application/octet-stream')
 if(file==='/config.js')return res.end("window.DOODLY_CONFIG={url:location.origin,key:'test'};window.DOODLY_OFFLINE=true")
 res.end(fs.readFileSync(target))
 }catch(e){console.log(e.message,e.where);res.writeHead(400);res.end(JSON.stringify({message:e.message,code:e.code}))}
}
for(const address of ['127.0.0.1']) {
  http.createServer(handler).listen(3308,address,()=>console.log('Ready',address))
}

