const {test}=require('node:test');
const assert=require('node:assert/strict'),vm=require('node:vm'),path=require('node:path');
const sync=require('../web/sync.cts'),dir=require('../web/directory.cts');
const profiles=require('../web/profile.cts');

test('unchanged views are omitted, changes and explicit refreshes are transmitted',()=>{
  const s:any={online:true,key:'643'};
  const packet=(n:number):any=>({coop:{},views:{
    shell:{playerKey:s.key,day:0,wars:[{id:'0001'}]},
    'player.control':{countryKey:s.key,partyId:'ER'},
    'globe.visual':new Uint8Array([0,n])
  }});
  const one=packet(1);sync.filterViews(s,one,true);
  const two=packet(1);sync.filterViews(s,two);
  assert.deepEqual(two.views,{});assert.equal(two.coop.stamp,one.coop.stamp);
  const three=packet(2);sync.filterViews(s,three);
  assert.deepEqual(Object.keys(three.views),['globe.visual']);
  const refresh=packet(2);sync.filterViews(s,refresh,true);
  assert.deepEqual(refresh.views,packet(2).views);
  assert.notEqual(refresh.coop.stamp,two.coop.stamp);
  const old={day:0,stamp:one.coop.stamp,proof:'bad'};
  assert.ok(!sync.check(s,old,0).repair&&!sync.check(s,old,0).repair);
  const bad={...old,stamp:refresh.coop.stamp};
  assert.ok(!sync.check(s,bad,0).repair&&sync.check(s,bad,0).repair);
  assert.ok(!sync.check(s,{...bad,proof:s.signature},0).repair);
  assert.ok(!sync.check(s,old,3).critical);
  assert.ok(sync.check(s,old,3).repair);
  assert.ok(sync.check(s,old,3).critical);
  assert.ok(!sync.check(s,old,0).critical);
  assert.ok(sync.check(s,old,7).critical);
});

test('guest self-test hosts the same active Workshop content as the game',async(t:any)=>{
  const mods=[{id:'sample-content',status:'active',version:'1',fingerprint:'test'}];
  const stop=Error('room created');
  let hostMods:any[]=[];
  t.mock.method(require('node:child_process'),'spawn',()=>({}));
  t.mock.method(require('../web/room.cts'),'createRoom',(_game:any,_send:any,_read:any,options:any)=>{
    hostMods=options?.mods||[];
    throw stop; // Stop before opening a socket or starting the game.
  });
  const guest=require.resolve('./guest.cts');
  try{
    await assert.rejects(require(guest).check({},'',mods),(e:any)=>e===stop);
    assert.equal(dir.signature(hostMods),dir.signature(mods));
  }finally{delete require.cache[guest]}
});

test('direct codes, mod signatures and player history',()=>{
  const token='F'.repeat(32);
  for(const address of ['127.0.0.1:41941','steam:76561198000000001']){
    assert.deepEqual(dir.parseInvite(dir.invitation(address,token)),{address,code:token});
  }
  assert.equal(dir.parseInvite(dir.invitation('bad',token)),null);
  assert.notEqual(dir.key(token,''),dir.key(token,'тест'));
  assert.throws(()=>dir.key('broken',''));
  const a={id:'a',status:'active',version:'1'},b={id:'b',status:'active',version:'2'};
  assert.equal(dir.signature([a,b]),dir.signature([b,a,{id:'c',status:'disabled'}]));
  assert.notEqual(dir.signature([a,b]),dir.signature([{...a,version:'2'},b]));
  const p=profiles.profile();
  for(let i=0;i<8;i++)p.joined({address:String(i),ticket:'private',code:token});
  assert.equal(p.history().length,6);
  assert.equal(p.history()[0].address,'7');
  assert.ok(!JSON.stringify(p.history()).includes(token));
  p.leave('7');assert.ok(!p.history()[0].resume);
  const meta={campaignId:'x',inGameDay:2,realDate:0};
  const u={identity:p.identity,key:'643',party:'ER',name:'Один'};
  p.save(meta,[u]);p.save({...meta,realDate:1},[{...u,party:'KPRF'}]);
  assert.equal(p.restore(meta)[0].party,'ER');
  assert.equal(p.restore({...meta,inGameDay:4}).length,0);
  p.clear();assert.deepEqual(p.history(),[]);
  assert.equal(p.restore(meta).length,1);
});

test('host backup interval, manual mode and protected rotation across campaigns',async()=>{
  let day=0,now=1,campaign='x',isHost=true,n=0;
  let slots:any[]=[{id:'Моя игра',bytes:100,campaignId:campaign,mtime:4}];
  const store=new Map(),notes:string[]=[],removed:string[]=[];
  const api={
    write:async(id:string,artifact:any,meta:any,options:any)=>{
      assert.equal(options.overwrite,false);assert.equal(options.collisionPolicy,'unique-name');
      assert.ok(!slots.some(x=>x.id===id));
      slots.push({...meta,id,mtime:now,bytes:100});
      return {id,ok:true};
    },
    list:async()=>({ok:true,saves:slots}),
    remove:async(id:string,expected:any)=>{
      const old=slots.find(x=>x.id===id);
      assert.equal(expected.mtime,old.mtime);assert.equal(expected.bytes,old.bytes);
      slots=slots.filter(x=>x.id!==id);removed.push(id);
      return {ok:true};
    }
  };
  const sim={saveSnapshot:async()=>({meta:{inGameDay:day,campaignId:campaign},artifact:{}})};
  const factory=vm.runInNewContext(require('node:fs').readFileSync(path.join(__dirname,'..','web','backup.js'),'utf8')+'\ncoopBackups',{
    window:{__geo:{getSim:()=>sim},desktop:{saves:api}},Date:{now:()=>now},crypto:{randomUUID:()=>String(++n).padStart(8,'0')},
    localStorage:{getItem:(k:string)=>store.get(k),setItem:(k:string,v:string)=>store.set(k,v)}
  });
  const start=()=>factory({room:()=>({mode:isHost?'host':'join',link:true,live:true}),announce:(s:string)=>notes.push(s)});
  let instance=start();
  const advance=async(newDay:number,elapsed=1)=>{
    day=newDay;now+=elapsed;instance.tick({day});
    while(instance.busy())await new Promise(r=>setImmediate(r));
  };
  await advance(0);await advance(29);assert.equal(slots.length,1);
  await advance(30);assert.equal(slots.length,2);
  await advance(30,610000);assert.equal(slots.length,2);
  const protectedId=slots[1].id;slots[1].mtime++;
  await advance(31);assert.equal(slots.length,3);
  const renamed=slots[2];renamed.id='Оставить';
  instance.configure(7);await advance(38);const auto=slots.at(-1).id;
  await advance(45);await advance(52);await advance(59);
  assert.deepEqual(removed,[auto]);assert.equal(slots.length,6);
  assert.ok(slots.some(x=>x.id===protectedId)&&slots.includes(renamed));
  instance.configure(0);instance=start();
  assert.equal(instance.interval(),0);
  await advance(100);await advance(500,700000);assert.equal(slots.length,6);
  isHost=false;await instance.capture();assert.equal(slots.length,6);
  isHost=true;campaign='y';await instance.capture();
  assert.equal(slots.length,7);
  assert.ok(notes.length===7 && notes.every(x=>x.includes('готова')));
});


test('one button shows the local ping or the highest measured ping of connected guests',()=>{
  const read=vm.runInNewContext(require('node:fs').readFileSync(path.join(__dirname,'..','web','button.js'),'utf8')+'\nmultiplayerConnection');
  const a={id:'0',online:true},b={id:'1',online:true,ping:35},c={id:'2',online:true,ping:285};
  const host={mode:'host',link:true,self:'0',people:[a,b,c]};
  const guest={...host,mode:'join',self:'1'};
  assert.equal(read({mode:'off'}).text,'');
  assert.equal(read({...host,people:[a]}).text,'');
  assert.equal(read(host).text,'285 мс');
  assert.equal(read(host).status,'slow');
  assert.equal(read(guest).text,'35 мс');
  assert.equal(read(guest).status,'good');
  assert.equal(read({...guest,link:false}).text,'— мс');
  assert.equal(read({...guest,link:false}).status,'lost');
  assert.equal(read({...guest,people:[a,{...b,ping:undefined}]}).text,'… мс');
  assert.equal(read({...guest,people:[a,{...b,lag:3}]}).status,'slow');
  c.online=false;
  assert.equal(read(host).text,'35 мс');
  assert.equal(read(host).status,'lost');
  b.online=false;
  assert.equal(read(host).text,'— мс');
});
