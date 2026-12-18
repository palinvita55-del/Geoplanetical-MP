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
const {start}=require('../web/sim.cts');
const sim=start(process.argv[2],()=>{},(msg:string)=>{throw Error(msg)});
const test=process.argv[3]||'same';
const RU='643',UA='804',FR='250';
const log=(...s:any[])=>console.log('TEST',...s);
const subscriptions=['shell','hud','player.control','sitroom','globe.structure','globe.visual','globe.effects','globe.climateReference','identity.flags'].map(viewId=>({viewId}));
async function call(id:string,cmd:string,p:any={}){
 const m=await sim.send(id,cmd,p);
 if(!m.ok)throw Error(cmd+' '+JSON.stringify(m.error).slice(0,800));
 return m.payload;
}
const command=async(id:string,methodId:string,args:any[])=>{
  const r=await call(id,'domain.call',{methodId,args});
  log(id,methodId,r.result);return r.result;
};
async function boot(id:string,playerKey:string,partyId?:string,savePayload?:any){
 const opts={playerKey,seed:424242,playerControl:partyId?{partyId}:null,viewSubscriptions:id==='0'?subscriptions:subscriptions.slice(0,3),savePayload};
 const r=await call(id,'session.boot',opts);
 const ctrl=r.status.views['player.control'];
 log('seat',id,ctrl.countryKey,ctrl.partyId,ctrl.parliamentaryRole,ctrl.controlsExecutive,'day',r.status.day,'wars',r.status.views.shell.wars.map((w:any)=>w.id));
 assert.equal(ctrl.countryKey,playerKey);
 if(partyId)assert.equal(ctrl.partyId,partyId);
 return ctrl;
}
const view=(id:string,viewId:string,params:any={})=>call(id,'view.snapshot',{viewId,params});
const answer=(id:string,offer:string,decision:string)=>call(id,'coop.answer',{offer,decision}).then(r=>r.result);
async function run(){
 const main=test==='third'||test==='ai'?FR:test==='flip'?UA:RU;
 const base=await boot('0',main,test==='opposition'?'KPRF':undefined);
 let who='0',other='1',ru=base;
 if(main!==RU){ru=await boot('1',RU);who='1';other=main===UA?'0':'2'}
 const alt=(await view(who,'player.controlSelection',{countryKey:RU})).target.parties.find((p:any)=>!p.controlsExecutive);
 log('alternative',alt?.id);
 if(test==='opposition'){
   assert.equal(base.controlsExecutive,false);
   const gov=await boot('1',RU,'ER');assert.equal(gov.controlsExecutive,true);
   await boot('2',RU,'KPRF');
   assert.equal((await command('2','setPartyAutoFundraise',[false])).partyId,'KPRF');
   assert.equal((await command('0','setPartyAutoFundraise',[true])).changed,true);
   assert.equal((await command('0','setDebtRollover',[false])).reason,'player_authority');
   assert.ok((await command('1','setDebtRollover',[false])).ok);
   who='1';other='3';
 }
 if(test==='same'){
  await boot('1',RU,ru.partyId);
  await boot('2',RU,alt.id);
  for(const [id,p] of [['1',ru.partyId],['2',alt.id],['0',ru.partyId]]){
    const c=await view(id,'player.control');assert.equal(c.partyId,p);
    const r=await command(id,'setPartyAutoFundraise',[id==='0']);
    assert.equal(r.partyId,p);assert.equal(r.ok,true);
    if(id==='0')assert.equal(r.changed,true);
  }
  const refusal=await command('2','setDebtRollover',[false]);
  assert.equal(refusal?.ok,false);assert.notEqual(refusal.reason,'coop_scope');
  const accepted=await command('1','setDebtRollover',[false]);assert.ok(accepted?.ok);
  other='3';
 }
 if(test!=='ai'&&main!==UA)await boot(other,UA);
 const peace=await view(who,'military.peace',{enemyKey:UA,demands:[]});assert.ok(peace?.war);
 if(test!=='ai')assert.equal((await view(other,'military.peace',{enemyKey:RU,demands:[]})).war.id,peace.war.id);
 let result=await command(who,'proposePeace',[UA,[]]);
 if(test==='ai')assert.equal(result,true);
 else {
   assert.equal(result.pending,true);
   if(test==='opposition')assert.equal((await call('0','coop.info')).offers.length,0);
   assert.equal((await answer(who,result.id,'accept')).ok,false);
   if(test==='same')assert.equal((await answer('2',result.id,'accept')).ok,false);
   assert.equal((await call(other,'coop.info')).offers[0].received,true);
   if (test === 'counter') {
     await boot('2', UA, 'SN');
     for (const name of ['setGameplayRule','switchPlayerControl','executeDevConsoleCommand','executeModAction','executeModScriptCommand','noSuchOperation']) {
        const denied = await command('2', name, []);
        assert.equal(denied.reason, 'coop_scope');
     }
     const initial = result.id;
     const invalid = await call(other, 'domain.call', {
        methodId:'proposePeace', args:[RU,[{type:'annex',provIds:[-99]}]], replyTo:initial
     });
     assert.equal(invalid.result.ok,false);
     assert.equal((await call(who,'coop.info')).offers[0].id,initial);
     const revised = await call(other, 'domain.call', {
        methodId:'proposePeace', args:[RU,[{type:'truce',years:5}]], replyTo:initial
     });
     assert.ok(revised.result.counter);
     assert.notEqual(initial,revised.result.id);
     const stale = await answer('2', initial, 'accept');
     assert.equal(stale.reasonId,'superseded');
     assert.equal((await view('2','shell')).wars.length,1);
     assert.equal((await call(who,'coop.info')).offers[0].demands[0].years,5);
     const cancel = await answer('2',revised.result.id, 'withdraw');
     assert.equal(cancel.withdrawn,true);
     assert.equal((await answer(who,revised.result.id,'accept')).ok,false);
     result = await command(who,'proposePeace',[UA,[]]);
     const racing = await Promise.all([answer(other,result.id,'accept'), answer('2',result.id,'accept')]);
     assert.equal(racing.filter(event=>event.accepted).length,1);
     assert.equal((await view('2','shell')).wars.length,0);
     log('PASS counter, invalid terms, stale replies, withdraw, two signers');
     return;
   }
   if(test==='refuse'){
     assert.equal((await answer(other,result.id,'refuse')).accepted,false);
     assert.equal((await command(who,'proposePeace',[UA,[]])).reasonId,'cooldown');
     result=await command(other,'proposePeace',[RU,[{type:'truce',years:5}]]);
     [who,other]=[other,who];
   }
   if(test==='personal'){
     const before=await call('0','coop.info');
     const snap=await call(other,'save.snapshot',{playerKey:RU,playerControl:{partyId:'ER'}});
     assert.equal(snap.meta.playerKey,UA);
     assert.equal(snap.meta.nation.key,UA);
     assert.match(snap.meta.campaignId,/^solo-[a-f0-9]{32}$/);
     assert.deepEqual(await call('0','coop.info'),before);
     assert.equal((await view('0','player.control')).partyId,'ER');
     assert.equal((await call(other,'coop.info')).offers[0]?.id,result.id);
     log('personal bytes',snap.artifact.parts.reduce((sum:number,p:any)=>sum+p.bytes.byteLength,0));
     assert.equal((await answer(other,result.id,'accept')).ok,true);
     assert.equal((await view('0','shell')).wars.length,0);
     await call('0','clock.advanceDays',{days:1});
     await boot('0',UA,'SN',reopenSave(snap));
     const loaded=await call('0','coop.info');
     assert.equal(loaded.day,before.day);
     assert.equal(loaded.offers.length,0);
     assert.equal(loaded.players.length,1);
     assert.equal((await view('0','shell')).wars.length,1);
     const negotiation=await view('0','military.peace',{enemyKey:RU,demands:[]});
     assert.equal(negotiation.war.id,peace.war.id);
     await call('0','clock.advanceDays',{days:1});
     assert.equal((await call('0','coop.info')).day,before.day+1);
     log('PASS guest snapshot, host kept its pending offer, separate outcome and calendar');
     return;
   }
   if(test==='save'){
     const snap=await call('0','save.snapshot');
     const save=reopenSave(snap);
     log('save',save.parts.map((x:any)=>[x.id,x.compression,x.bytes.byteLength]));
     await boot('0',main,undefined,save);await boot(other,UA);
     assert.equal((await call(other,'coop.info')).offers[0]?.id,result.id);
   }
   const a=await answer(other,result.id,'accept'); log('accepted',a);assert.ok(a.accepted);
   assert.equal((await answer(other,result.id,'accept')).ok,false);
   assert.equal((await view(other,'shell')).wars.length,0);
 }
 assert.equal((await view(who,'shell')).wars.length,0);
 const days=Number(process.argv[4]||3);
 for(let i=1;i<=days;i++){
   const tick=await call('0','clock.advanceDays',{days:1});
   if(i%5===0||i===days)log('day',tick.status.day);
   assert.equal(tick.status.day,i);
 }
 for(const s of (await call('0','coop.info')).players){
   const report=await call(s.id,'clock.pulse',{dtSeconds:0});
   assert.equal(report.day,days);assert.equal(report.coop.party,s.party);
   assert.equal((await view(s.id,'player.control')).partyId,s.party);
 }
 log('PASS',test);
}
run().catch((e:any)=>{console.error('FAIL',String(e.stack).split('\n').map(l=>l.slice(0,500)).join('\n'));process.exitCode=1}).finally(()=>sim.stop());
