const assert=require('node:assert/strict'),path=require('node:path');
const {spawn}=require('node:child_process'),{createInterface}=require('node:readline');
const {interfaces}=require('../web/room.cts');
const {managedRoom}=require('../web/steam.cts');
const wire=require('../web/wire.js');
const game=require('../web/desktop.cts').locate();
const log=(...s:any[])=>console.log('TEST',...s);
const seats:any[]=[];
const adapter=process.argv[2]||'Этот компьютер';
const mock=adapter==='SteamMock';
const full=process.argv.includes('--full');
const queues=new Map<string,any[]>();
function steamId(name:string){return '76561198'+String(name.charCodeAt(0)).padStart(9,'0')}
function steamStub(name:string){
  if(!mock)throw Error('LAN initialized Steam');
  const me=steamId(name),inbox:any[]=[];queues.set(me,inbox);
  return {
    localplayer:{getSteamId:()=>({steamId64:BigInt(me)})},
    callback:{SteamCallback:{},register:()=>({disconnect(){}})},runCallbacks(){},
    networking:{
      SendType:{Reliable:2},acceptP2PSession(){},
      sendP2PPacket(dest:bigint,t:number,data:Buffer){
        assert.equal(t,2);const q=queues.get(String(dest));if(!q)return false;
        q.push({data:Buffer.from(data),steamId:{steamId64:BigInt(me)}});return true
      },
      isP2PPacketAvailable:()=>inbox[0]?.data.length||0,readP2PPacket:()=>inbox.shift()
    }
  }
}
const wait=(n:number)=>new Promise(resolve=>setTimeout(resolve,n));
const until=async(test:()=>boolean,what:string)=>{for(let i=0;i<1000;i++){if(test())return;await wait(30)}throw Error('timeout '+what)};
const subs=['shell','hud','player.control','sitroom','globe.structure','globe.visual','globe.effects','globe.climateReference','identity.flags'].map(viewId=>({viewId}));
function client(name:string,profile=require('../web/profile.cts').profile(),mods:any[]=[]){
 let closed=false;
 const child=spawn(path.join(__dirname,'..','Geoplanetical-Coop.exe'),['--transport'],{stdio:['pipe','pipe','inherit'],windowsHide:true});
 const waits=new Map<number,any>();
 let n=0;
 const state:any={chat:[]};
 const room=managedRoom(game,(v:any)=>{
   if(v.cmd==='send'&&v.body.length>250000)log('payload',v.body.length);
   if(v.cmd==='send'&&v.body.startsWith('{"kind":"request"'))state.sent={...v};
   child.stdin.write(JSON.stringify(v)+'\n');
 },(msg:any)=>{
    if(msg.kind==='game'&&msg.msg.type==='response'){
      const m=msg.msg,q=waits.get(m.requestId);if(!q)return;
      clearTimeout(q.timeout);waits.delete(m.requestId);
      if(!m.ok)q.no(Error(JSON.stringify(m.error)));else q.ok(m.payload);
    }else if(msg.kind==='room'){state.room=msg;if(msg.back)state.reconnected=true}
    else if(msg.kind==='catalog')state.catalog=msg.items;
    else if(msg.kind==='history')state.chat=msg.rows;
    else if(msg.kind==='chat')state.chat.push(msg.row);
    else if(msg.kind==='note'){state.note=msg.text;log('notice',msg.text)}
    else if(msg.kind==='offline')state.offline=true;
    else if(msg.kind==='marker')state.marker=msg.marker;
    else if(msg.kind==='world'){state.world=msg.view;state.frames=(state.frames||0)+1}
    else if(msg.kind==='metrics')state.metrics=msg.records;
    else if(msg.kind==='refresh')state.refreshes=(state.refreshes||0)+1;
    else if(msg.kind==='progress')(state.progress??=[]).push(msg.value);
 },()=>steamStub(name),{profile,mods});
 createInterface({input:child.stdout}).on('line',(s:string)=>{
    const event=JSON.parse(s);
    if(event.ev==='close')state.ignoreBlocks=false;
    if(event.ev==='data'&&event.body.length<1000&&event.body.includes('Команда уже обработана'))state.duplicate=true;
    if(state.ignoreBlocks && event.ev==='data')return;
    // Interrupt before delivery of the second logical block. Its first
    // slice carries the file block number even when the payload is compressed.
    let block;
    if(event.ev==='data'&&(state.breakCopy||state.reconnected&&state.resumedAt==null)){
       if(event.body?.startsWith('{"kind":"save-block"'))block=JSON.parse(event.body).index;
       else if(event.body?.startsWith('{"kind":"slice"')){
          const part=JSON.parse(event.body);if(part.index===0)block=part.block;
       }
    }
    if(state.reconnected&&state.blocks===2&&block!=null&&state.resumedAt==null)state.resumedAt=block;
    if(state.breakCopy&&block!=null){
        if(++state.blocks===2){
            state.breakCopy=false;state.ignoreBlocks=true;
            room.drop();
            return;
        }
    }
    if(event.ev!=='data'||event.body.length<300)log('socket',name,event.ev,event.body?JSON.parse(event.body).kind:'');
    room.network(event);
 });
 const request=(command:string,payload:any={}):Promise<any>=>new Promise<any>((ok,no)=>{
   const requestId=++n;
   waits.set(requestId,{ok,no,timeout:setTimeout(()=>no(Error('No response '+command)),120000)});
   room.input({kind:'game',msg:{command,payload,requestId}});
 }).then(body=>{
   const status=body?.status??body;
   if(state.room?.mode==='join'&&(command==='session.boot'||status?.coop)){
     assert.ok(status?.coop,command+' missing coop status');
     assert.ok(Number.isSafeInteger(status.day));
     assert.ok(typeof status.coop.syncTick==='string'&&status.coop.syncTick.length>0,command+' missing syncTick');
     if(!state.holdDay)room.input({kind:'day-ready',day:status.day,tick:status.coop.syncTick});
   }
   return body;
 });
 const c={name,room,state,request,profile,
 readDay:async(day:number)=>{
   const status=await request('clock.pulse',{dtSeconds:0});
   assert.equal(status.day,day,name+' clock');
   // A reply on this guest's ordered connection ensures its ACK reached the host.
   await request('coop.info');
   return status;
 },
 repeat:()=>{assert.equal(state.sent?.cmd,'send');child.stdin.write(JSON.stringify(state.sent)+'\n')},
 lobby:(action:string,fields:any={})=>room.input({kind:'lobby',action,...fields}),boot:async(playerKey:string,partyId:string)=>{
   const r=await request('session.boot',{playerKey,playerControl:{partyId},seed:424242,viewSubscriptions:subs});
   assert.equal(r.status.views['player.control'].partyId,partyId);assert.equal(r.status.views.shell.playerKey,playerKey);
   assert.ok(r.status.views['globe.structure']);log('connected',name,playerKey,partyId);
   return r;
 },call:async(methodId:string,args:any[])=>(await request('domain.call',{methodId,args})).result,
 close:()=>{if(closed)return;closed=true;room.close();child.stdin.end();for(const q of waits.values())clearTimeout(q.timeout)}};
 seats.push(c);return c;
}
async function run(){
 if(process.argv.includes('--features'))return require('./features.cts').check({client,until,log,wait});
 if(process.argv.includes('--transfer'))return require('./transfer.cts').check({client,until,log,wait});
 if(process.argv.includes('--upgrade'))return require('./session.cts').check({client,until,subs,log,wait});
 const bind=mock?{ip:'steam'}:interfaces().find((i:any)=>i.name===adapter);assert.ok(bind);
 const a=client('A');a.room.input({kind:'host',ip:bind.ip,name:'A',allow:[...('BCDEFGH')].map(steamId).join(',')});
 await until(()=>a.state.room?.invite,'host '+adapter);
 const invite=a.state.room.invite;
 await until(()=>a.state.catalog?.length>100,'host country list');
 const join=async(name:string)=>{
   const c=client(name);
   c.room.input({kind:'join',...invite,name});
   await until(()=>c.state.room?.stage==='waiting'&&c.state.catalog?.length>100,'join '+name);
   return c;
 };
 const b=await join('B'),c=await join('C'),d=await join('D');
 if(full)for(const id of ['E','F','G','H'])await join(id);
 const roles:any[]=[['643','ER'],['643','ER'],['643','KPRF'],['804','SN'],['643','KPRF'],['643','KPRF'],['643','ER'],['804','SN']];
 assert.equal(a.state.room.canStart,false);
 a.lobby('start');assert.equal(a.state.room.stage,'waiting');
 await assert.rejects(a.request('session.boot',{playerKey:'643',playerControl:{partyId:'ER'}}),/лобби/);
 b.lobby('chat',{text:'Привет из лобби <div>',author:'0',name:'A'});
 await until(()=>seats.every(s=>s.state.chat.length===1),'chat to all');
 for (const seat of seats){
   assert.equal(seat.state.chat[0].name,'B');
   assert.equal(seat.state.chat[0].author,b.state.room.self);
   assert.equal(seat.state.chat[0].text,'Привет из лобби <div>');
 }
 const mark=(user:any,[key,party]:string[])=>{
   const choice={key,party};
   user.lobby('pick',choice);user.lobby('ready',{choice,value:true});
 };
 for (const [index,seat] of seats.entries())mark(seat,roles[index]);
 await until(()=>a.state.room.canStart,'all ready');
 b.lobby('pick',{key:'643',party:'KPRF'});
 await until(()=>!a.state.room.canStart,'change clears ready');
 assert.equal(a.state.room.people[1].ready,false);
 b.lobby('start');
 await until(()=>b.state.note?.includes('ведущий'),'only host may start');
 mark(b,roles[1]);
 await until(()=>a.state.room.canStart,'ready again');
 a.lobby('start');
 await until(()=>seats.every(s=>s.state.room.stage==='loading'),'start broadcast');
 log('Lobby PASS',seats.length,'players',a.state.catalog.length,'countries');
 await a.boot('643','ER');
 await until(()=>seats.every(s=>s.state.room.live),'all clients see live world');
 for(const [index,user] of seats.entries())if(index)await user.boot(...roles[index]);
 a.lobby('chat',{text:'Начали!'});
 await until(()=>seats.every(s=>s.state.chat.length===2),'in-game chat');
 const interrupt=process.argv.includes('--interrupt-save');
 if(interrupt)assert.equal((await a.request('clock.setSpeed',{speedIdx:2,manual:true})).speedIdx,2);
 let original=await a.request('coop.info'),personal;
 if(interrupt){
    c.state.breakCopy=true;c.state.blocks=0;
    personal=await c.request('save.snapshot');
    await until(()=>c.state.reconnected && c.state.room.people?.some((p:any)=>p.id===c.state.room.self && p.party==='KPRF'),'reconnect after interrupted save');
    assert.ok(c.state.progress.includes(100)&&c.state.progress.some((v:number)=>v>0&&v<100));
    assert.equal(c.state.blocks,2);assert.equal(c.state.resumedAt,1);
    // Dropping a client issues exactly one host clock.setSpeed to pause.
    // Verify that pause, then compare the retry with the resumed session.
    assert.equal((await a.request('clock.pulse',{dtSeconds:0})).speedIdx,0);
    const resumed=await a.request('coop.info');
    assert.deepEqual(resumed,{...original,version:original.version+1});
    original=resumed;
    log('guest resumed save at second block');
 }
 personal??=await c.request('save.snapshot',{playerKey:'804',playerControl:{partyId:'SN'},path:'other'});
 assert.equal(personal.meta.playerKey,'643');
 assert.equal(personal.meta.inGameDay,0);
 assert.match(personal.meta.campaignId,/^solo-[a-f0-9]{32}$/);
 assert.equal(personal.artifact.parts.length,8);
 assert.ok(personal.artifact.parts.every((p:any)=>p.bytes instanceof ArrayBuffer&&p.bytes.byteLength));
 assert.deepEqual(await a.request('coop.info'),original);
 log('personal save received',personal.meta.playerKey,personal.artifact.parts.reduce((n:number,p:any)=>n+p.bytes.byteLength,0));
 await assert.rejects(b.request('session.boot',{savePayload:{}}),/лобби/);
 await assert.rejects(d.request('clock.advanceDays',{days:10}),/ведущему/);
 assert.equal((await a.request('coop.info')).day,0);
 assert.equal((await b.call('setPartyAutoFundraise',[false])).partyId,'ER');
 if(!mock){
   const current=await a.request('coop.info');
   b.repeat();
   await until(()=>b.state.duplicate,'duplicate rejected');
   assert.deepEqual(await a.request('coop.info'),current);
   log('PASS duplicate blocked');
 }
 assert.equal((await c.call('setPartyAutoFundraise',[false])).partyId,'KPRF');
 assert.equal((await a.call('setPartyAutoFundraise',[true])).changed,true);
 assert.equal((await c.call('setDebtRollover',[false])).reason,'player_authority');
 const one=await b.call('proposePeace',['804',[]]);assert.ok(one.pending);log('offer',one);
 assert.equal((await d.request('coop.info')).offers[0].id,one.id);
 d.room.drop();
 await until(()=>d.state.offline,'disconnect');await until(()=>d.state.reconnected,'resume');
 await until(()=>d.state.chat.length===2,'history');
 assert.equal(d.state.chat[1].text,'Начали!');
 const refresh=await d.request('clock.pulse',{dtSeconds:0});
 assert.equal(refresh.views.shell.playerKey,'804');
 assert.equal(refresh.views['player.control'].partyId,'SN');
 assert.ok(refresh.views['globe.structure']);
 assert.equal((await d.request('coop.info')).offers[0].id,one.id);
 const answer=await d.request('coop.answer',{offer:one.id,decision:'accept'});
 assert.ok(answer.result.accepted);log('reconnected, peace accepted');
 for(let i=0;i<2;i++){
   await Promise.all(seats.slice(1).map(guest=>guest.readDay(i)));
   const step=await a.request('clock.advanceDays',{days:1});
   assert.equal(step.advanced,1);assert.equal(step.status.day,i+1);
 }
 for(const p of seats){
    const s=await p.request('clock.pulse',{dtSeconds:0});
    assert.equal(s.day,2);assert.equal(s.coop.players.length,seats.length);assert.equal(s.coop.offers.length,0);
    const v=await p.request('view.snapshot',{viewId:'shell'});
    assert.equal(v.wars.length,0);log(p.name,'day',v.day,v.playerKey,s.coop.party,'wars',v.wars.length);
 }
 await c.request('session.shutdown');
 assert.equal((await a.request('coop.info')).players.length,seats.length-1);
 mark(c,['643','ER']);
 await c.boot('643','ER');
 assert.equal((await a.request('coop.info')).players.length,seats.length);
 await a.request('session.shutdown');
 await until(()=>!b.state.room.live,'session shutdown');
 c.room.input({kind:'leave'});
 await until(()=>c.state.room?.mode==='off' && a.state.room?.people?.length===seats.length-1,'voluntary leave');
 log('voluntary leave freed seat');
 log('PASS',adapter);
}
run().catch((e:any)=>{console.error('FAIL',e.stack);process.exitCode=1}).finally(()=>{for(const c of seats)c.close()});
