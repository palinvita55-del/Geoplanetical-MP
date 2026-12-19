const {strict: assert} = require('node:assert');
const {zstdDecompressSync} = require('node:zlib');

function reopenSave(snapshot:any) {
  const decoded = [];
  for (const part of snapshot.artifact.parts) {
    if (part.compression !== 'zstd') {
      decoded.push(part);
      continue;
    }
    const input = Buffer.from(part.bytes);
    const inflated = zstdDecompressSync(input);
    assert.equal(inflated.byteLength, part.rawBytes);
    const copy = Uint8Array.from(inflated);
    decoded.push({bytes:copy.buffer, rawBytes:copy.byteLength, compression:'identity', id:part.id});
  }
  return {meta:snapshot.meta, parts:decoded, formatVersion:3};
}

const directory=require('../web/directory.cts');
const profiles=require('../web/profile.cts');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
async function check({client,until,subs,log,wait}:any){
  const host=client('A'),password='Локальный тест 57';
  const ip='127.0.0.1';
  const folder=fs.mkdtempSync(path.join(os.tmpdir(),'coop-session-'));
  try{
    host.room.input({kind:'host',ip,name:'A',limit:3,password,title:'Кампания',visible:true});
    await until(()=>host.state.room?.invite && host.state.catalog?.length>100,'host');
    const {address,combined,code}=host.state.room.invite;
    const listed:any=await new Promise(resolve=>directory.discover(resolve,ip));
    assert.equal(listed.length,1);
    assert.deepEqual(directory.parseInvite(combined),{address,code});
    assert.ok(listed[0].locked && listed[0].limit===3 && listed[0].title==='Кампания' && listed[0].code===code);
    assert.ok(!JSON.stringify(listed).includes(password));
    const join=(c:any,extra:any={})=>c.room.input({kind:'join',name:c.name,address:combined,password,...extra});
    const fail=async (c:any,pattern:RegExp,extra:any={})=>{
      join(c,extra);await until(()=>!!c.state.note,'reject '+c.name);
      assert.match(c.state.note,pattern);assert.ok(!c.state.room?.link);c.close();
    };
    await fail(client('wrong'),/пароль|код/,{password:'invalid'});
    await fail(client('mods',undefined,[{id:'xyz',status:'active',version:'1'}]),/модов/);
    let b=client('B',profiles.profile(folder));
    const c=client('C');
    join(b);join(c,{address,code});
    const me=(u:any)=>u.state.room?.people?.find((p:any)=>p.id===u.state.room.self);
    await until(()=>me(b)&&me(c),'join');
    assert.equal(host.state.room.people.length,3);
    await fail(client('overflow'),/мест/);
    log('PASS discovery, invitation, password, mods, capacity');
    const mark=(user:any,key:string,party:string,observer=false)=>{
      const choice={key,party,observer};
      user.lobby('pick',choice);user.lobby('ready',{choice,value:true});
    };
    const watch=()=>{
      c.lobby('pick',{observer:true});
      c.lobby('ready',{choice:{observer:true},value:true});
    };
    mark(host,'643','ER');mark(b,'643','KPRF');watch();
    await until(()=>host.state.room.canStart,'ready');host.lobby('start');
    await host.boot('643','ER');await until(()=>b.state.room.live && c.state.room.live,'start');
    const first=await b.boot('643','KPRF');
    await until(()=>c.state.world?.countries?.length>100,'global view');
    assert.deepEqual(me(c).choice,{observer:true});
    assert.ok(me(c).inGame && me(c).observer && !me(c).key && !me(c).party);
    assert.ok(c.state.world.wars.some((pair:string[])=>pair.includes('643')&&pair.includes('804')));
    assert.ok(c.state.world.owners instanceof Uint16Array && c.state.world.owners.length>100);
    assert.equal((await host.request('coop.info')).players.length,2);
    assert.equal(c.state.world.playerKey,undefined);
    assert.equal(c.state.world.playerControl,undefined);
    log('public world',c.state.world.day,c.state.world.countries.length,c.state.world.owners.length,c.state.world.wars.length);
    await assert.rejects(c.request('session.boot',{playerKey:'643',playerControl:{partyId:'ER'}}),/Наблюдатель/);
    await assert.rejects(c.request('view.snapshot',{viewId:'player.control'}),/Наблюдатель/);
    await assert.rejects(c.call('setPartyAutoFundraise',[false]),/Наблюдатель/);
    await assert.rejects(c.request('save.snapshot'),/Наблюдатель/);
    await assert.rejects(c.request('coop.answer',{}),/Наблюдатель/);
    await assert.rejects(c.request('clock.setSpeed',{speedIdx:0,manual:true}),/Наблюдатель/);
    c.lobby('chat',{text:'Смотрю'});
    await until(()=>host.state.chat[0]?.text==='Смотрю','observer chat');
    await until(()=>host.state.metrics?.length===2 && host.state.metrics.every((p:any)=>p.ms>0),'ping');
    const n=c.state.frames;
    c.room.input({kind:'resync'});
    await until(()=>c.state.frames>n,'spectator refresh');
    const beforeWatchDrop=await host.request('coop.info');
    const frames=c.state.frames;
    c.room.drop();
    await until(()=>c.state.reconnected && me(c)?.inGame && c.state.frames>frames,'spectator reconnect');
    assert.deepEqual(await host.request('coop.info'),beforeWatchDrop);
    log('PASS independent spectator, ping and reconnect');
    const bad={kind:'telemetry',value:{day:0,stamp:first.status.coop.stamp,proof:'deliberate mismatch'}};
    b.room.input(bad);
    const beat=setInterval(()=>b.room.input(bad),650);
    try{await until(()=>b.state.refreshes>=1,'detect divergence')}finally{clearInterval(beat)}
    const fresh=await b.request('clock.pulse',{dtSeconds:0});
    assert.ok(fresh.views.shell && fresh.views['globe.structure']);
    b.room.input({kind:'resync'});
    await until(()=>b.state.refreshes>=2,'manual resync');
    assert.equal((await b.request('clock.pulse',{dtSeconds:0})).views['player.control'].partyId,'KPRF');
    log('PASS automatic and manual resync');
    assert.equal((await b.call('setPartyAutoFundraise',[false])).partyId,'KPRF');
    const id=me(b).id;
    b.close();
    await until(()=>host.state.room.people.some((p:any)=>p.id===id&&!p.online),'offline after closed process');
    assert.ok(!fs.readFileSync(path.join(folder,'network-v5.json'),'utf8').includes(password));
    b=client('B2',profiles.profile(folder));
    assert.ok(b.room.history()[0].resume);
    join(b,{address,recent:true});
    await until(()=>me(b)?.returning,'reopened');
    assert.equal(me(b).id,id);
    await b.boot('643','KPRF');
    assert.equal((await b.call('setPartyAutoFundraise',[true])).partyId,'KPRF');
    log('PASS new client and transport, restored same seat and KPRF');
    const preparing=b.request('save.snapshot');
    await wait(180);
    assert.deepEqual(b.state.progress,[0]);
    b.room.drop();
    const standalone=await preparing;
    assert.equal(standalone.meta.playerKey,'643');
    assert.ok(b.state.reconnected && b.state.progress.at(-1)===100);
    log('PASS interrupted before first save block');
    const snap=await host.request('save.snapshot');
    const roles=host.profile.restore(snap.meta);
    assert.equal(roles.length,3);
    assert.ok(roles.some((p:any)=>!p.key&&!p.party&&p.observer));
    await host.request('session.shutdown');
    await until(()=>!b.state.room.live&&!c.state.room.live,'shutdown');
    mark(b,'643','ER');mark(c,'643','ER');
    await until(()=>host.state.room.people.filter((p:any)=>p.ready).length===2,'second lobby');
    await host.request('session.boot',{playerKey:'643',viewSubscriptions:subs,savePayload:reopenSave(snap)});
    await until(()=>b.state.room.live&&c.state.room.live,'load campaign');
    assert.equal(b.state.room.previous.length,3);assert.ok(!me(b).ready&&!me(c).ready);
    assert.equal(me(b).choice.party,'KPRF');
    assert.deepEqual(me(c).choice,{observer:true});
    const oldFrames=c.state.frames;
    mark(b,'643','KPRF');watch();
    b.state.holdDay=true;
    const restored=(await b.boot('643','KPRF')).status;
    await until(()=>c.state.frames>oldFrames && me(c).inGame,'return to public world');
    log('PASS roster and roles after loading campaign');
    const step=async(day:number,advanced:number)=>{
       const result=await host.request('clock.advanceDays',{days:1});
       assert.equal(result.advanced,advanced);
       assert.equal(result.status.day,day+advanced);
    };
    const acknowledge=async(guest:any,day:number,tick:string)=>{
       guest.room.input({kind:'day-ready',day,tick});
       await guest.request('coop.info');
    };
    const initial=restored.day;
    assert.equal(initial,first.status.day);
    assert.notEqual(restored.coop.syncTick,first.status.coop.syncTick);
    await step(initial,0);
    await acknowledge(b,initial,first.status.coop.syncTick);
    await step(initial,0);
    await acknowledge(b,initial,restored.coop.syncTick);
    // Both requests enter the worker queue before the first day is published.
    await Promise.all([step(initial,1),step(initial+1,0)]);
    const day=initial+1;
    const slow=await b.readDay(day);
    assert.notEqual(slow.coop.syncTick,restored.coop.syncTick);
    b.room.input({kind:'telemetry',value:{day}});
    await acknowledge(b,day+1,slow.coop.syncTick);
    await acknowledge(b,initial,restored.coop.syncTick);
    await acknowledge(b,day,restored.coop.syncTick);
    await step(day,0);
    await step(day,0);
    const speed=async(player:any,speedIdx:number,manual:boolean,expected:number)=>{
       const status=await player.request('clock.setSpeed',{speedIdx,manual});
       assert.equal(status.speedIdx,expected);
       const actual=await host.request('clock.pulse',{dtSeconds:0});
       assert.equal(actual.speedIdx,expected);assert.equal(actual.day,day);
    };
    await speed(host,2,true,2);
    await speed(b,0,false,2);
    await speed(b,3,true,2);
    await speed(b,0,true,0);
    await speed(b,1,false,0);
    await speed(b,1,true,2);
    // Withhold the actual application receipt for three seconds while the
    // host keeps supplying elapsed time and the guest still answers probes.
    for(let i=0;i<12;i++){
       await wait(250);
       const status=await host.request('clock.pulse',{dtSeconds:.25});
       assert.equal(status.day,day);
       if(i>=6)assert.equal(status.coop.waitingFor,me(b).name);
    }
    log('PASS 3 s late receipt, no drift and queued steps cannot skip days');
    await speed(host,0,true,0);
    await step(day,0);
    log('PASS shared manual pause and resume, host speed, stale ACKs and blocked pulses');
    await acknowledge(b,day,slow.coop.syncTick);
    assert.equal((await host.request('clock.pulse',{dtSeconds:0})).coop.waitingFor,undefined);
    b.state.holdDay=false;
    const activeDay=initial+7;
    let latest=slow;
    for(let next=day+1;next<=activeDay;next++){
       await step(next-1,1);
       latest=await b.readDay(next);
    }
    await until(()=>c.state.world?.day===activeDay,'public timeline');
    assert.equal((await host.request('coop.info')).players.length,2);
    c.lobby('unwatch');
    await until(()=>!me(c).inGame&&!me(c).ready,'return to lobby');
    mark(c,'804','SN');
    c.state.holdDay=true;
    const promoted=(await c.boot('804','SN')).status;
    assert.equal((await host.request('coop.info')).players.length,3);
    assert.equal(promoted.day,activeDay);
    await acknowledge(c,activeDay,latest.coop.syncTick);
    await step(activeDay,0);
    await acknowledge(c,activeDay,promoted.coop.syncTick);
    c.state.holdDay=false;
    await step(activeDay,1);
    await Promise.all([b.readDay(activeDay+1),c.readDay(activeDay+1)]);
    log('PASS all players share each day, spectators count only after taking a seat');
    await host.request('session.shutdown');
    log('PASS v6');
  }finally{
     // The isolated profile now contains checkpoints as well.
     fs.rmSync(folder,{recursive:true,force:true,maxRetries:3});
  }
}
module.exports={check};
