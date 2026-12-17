import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const source=readFileSync(new URL('../public/city-online.js',import.meta.url),'utf8');
const send=source.slice(source.indexOf('async function sendAction'),source.indexOf('function enterRoom'));
function room(change=false) {
  let finish;
  const calls=[], notices=[];
  const sync=new Promise(resolve=>{finish=resolve;});
  const context=vm.createContext({
    onlineRoom:{revision:12,code:'12345678'},busy:false,pendingSync:null,credential:'test',
    chatSeq:0,clearTimeout,polling:null,scheduleSync(){},lockButtons(){},returnToSetup(){},
    showNetwork(message){if(message)notices.push(message);},
    requestRoom(op){calls.push(op);return op==='sync'?sync:Promise.resolve({});},
    async applyRoom(){if(change)context.onlineRoom.revision++;}
  });
  vm.runInContext(send,context);
  return {send:context.sendAction,calls,finish,notices};
}
for(const op of ['travel','draw','roll','buy','build','sell','leave']){
  test('queue '+op+' until sync releases the lock',async()=>{
    const r=room();
    const sync=r.send('sync');
    const action=r.send(op);
    assert.deepEqual(r.calls,['sync']);
    r.finish({unchanged:true});
    await Promise.all([sync,action]);
    assert.deepEqual(r.calls,['sync',op]);
  });
}
test('stale actions do not affect a new turn',async()=>{
  const r=room(true);
  const sync=r.send('sync');
  const roll=r.send('roll');
  r.finish({});
  await Promise.all([sync,roll]);
  assert.deepEqual(r.calls,['sync']);
  assert.equal(r.notices.length,1);
});
test('leave is still valid after another player acts in the same room',async()=>{
  const r=room(true);
  const sync=r.send('sync');
  const leave=r.send('leave');
  r.finish({});
  await Promise.all([sync,leave]);
  assert.deepEqual(r.calls,['sync','leave']);
});
