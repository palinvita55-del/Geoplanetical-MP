const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {council}=require('../web/council.cts'),{createLobby}=require('../web/lobby.cts');
const {vault}=require('../web/vault.cts');
const sync=require('../web/sync.cts');
function setup(){
    let now=100000;
    const people:any[]=[['0','643','ER'],['1','643','ER'],['2','643','KPRF'],['3','804','SN'],['4','','']].map(([id,key,party])=>({
        id,name:'Player'+id,online:true,key,party,observer:!key,identity:id.repeat(40),received:[]
    }));
    const seats=new Map(people.map(s=>[s.id,s]));
    const b=council(seats,(s:any,msg:any)=>s.received.push(msg),()=>now);
    const l=createLobby(seats,()=>now);
    l.install([{key:'643',government:'ER',parties:['ER','KPRF']},{key:'804',government:'SN',parties:['SN']}]);
    return {b,l,people,advance:(n:number)=>now+=n};
}
test('channel audiences and history never widen after joining or quoting',()=>{
    const {b,l,people:[a,p,q,r,v]}=setup();
    b.chat(a,{text:'one',channel:'party'},l);
    b.chat(a,{text:'two',channel:'country'},l);
    b.chat(r,{text:'three',channel:'dm:0'},l);
    b.chat(v,{text:'four',channel:'watch'},l);
    b.chat(p,{text:'five',reply:1},l);
    assert.deepEqual([a,p,q,r,v].map(s=>b.history(s,l).map((r:any)=>r.number)),[[1,2,3,5],[1,2,5],[2,5],[3,5],[4,5]]);
    assert.equal(r.received.at(-1).row.reply,undefined);
    assert.ok(b.chat(v,{text:'no',channel:'party'},l));
    assert.ok(b.action(q,{action:'pin',number:2},l));
    b.action(a,{action:'pin',number:1},l);
    assert.equal(b.state(p).pins.length,1);assert.equal(b.state(v).pins.length,0);
});
test('mediators see future discussion only and sign independently',()=>{
    const {b,l,people:[a,p,q,r,v]}=setup();
    b.action(a,{action:'group',ids:[r.id],text:'meeting'},l);
    const id=b.state(a).rooms[0].id;
    b.chat(a,{channel:id,text:'private'},l);
    assert.ok(b.action(p,{action:'mediator',group:id,id:q.id},l));
    b.action(a,{action:'mediator',group:id,id:q.id},l);
    assert.equal(b.history(q,l).length,0);
    b.action(q,{action:'pact',channel:id,text:'agreement'},l);
    const pact=b.state(a).pacts[0];
    assert.ok(b.action(v,{action:'sign',id:pact.id},l));
    b.action(r,{action:'sign',id:pact.id},l);
    assert.deepEqual(pact.signed,[q.id,r.id]);
    assert.equal(b.state(p).pacts.length,0);
});
test('department access, same resource lock, veto and exact approval',()=>{
    const {b,l,people:[a,p,q,r]}=setup();
    b.action(a,{action:'role',id:p.id,rights:['finance']},l);
    assert.ok(b.begin(p,'coop.answer',{}).error);
    const f={methodId:'setDebtRollover',args:[false]};
    const lease=b.begin(p,'domain.call',f);
    assert.ok(b.begin(a,'domain.call',f).error);
    lease.finish(true);b.begin(a,'domain.call',f).finish(true);
    b.action(a,{action:'consent',treaty:true},l);
    const args={offer:'actual',decision:'accept'};
    assert.ok(b.begin(a,'coop.answer',args).voting);
    const id=b.state(p).votes[0].id;
    assert.ok(b.action(r,{action:'vote',id,yes:true},l));
    for(const s of [p,q])b.action(s,{action:'vote',id,yes:true},l);
    assert.ok(b.begin(a,'coop.answer',{...args,offer:'different'}).voting);
    assert.ok(b.begin(a,'coop.answer',args).finish);
    assert.ok(b.begin(a,'coop.answer',args).voting);
    assert.ok(b.action(r,{action:'rules',value:{closed:true}},l));
    assert.equal(b.rules.closed,false);
});
test('reservations, spectator quota and time restricted shared data',()=>{
    const {b,l,people:[a,p,q,r,v],advance}=setup();
    assert.match(b.action(a,{action:'reserve',id:p.id,key:'643'},l),/выбрана/);
    assert.equal(b.action(a,{action:'reserve',id:r.id,key:'804'},l),undefined);
    assert.ok(b.check(q,{key:'804'}));assert.ok(!b.check(r,{key:'804'}));
    b.action(a,{action:'rules',value:{viewers:1}},l);
    assert.ok(b.check(r,{observer:true}));
    b.transmit(p,{action:'marker',type:'arrow',points:[[20,10,2],[13,12,2]],channel:'party',seconds:10});
    assert.equal(b.state(a).markers.length,1);
    assert.equal(b.state(q).markers.length,0);
    advance(11000);assert.equal(b.state(a).markers.length,0);
    b.transmit(v,{action:'voice',channel:'watch',audio:'AA=='});
    assert.equal(v.received.at(-1).kind,'voice');assert.equal(r.received.length,0);
    for(let i=0;i<1010;i++)b.result(q,'demo',i,0,true,'');
    assert.equal(b.log(a).length,1000);assert.equal(b.log(r).length,0);
});
test('selective divergence detection ignores unrelated subscriptions',()=>{
    const s:any={online:true,key:'643'},views={shell:{day:3,playerKey:'643',countries:[{key:'643',gdp:5}],wars:[]},hud:{budgetBalancePct:2},'player.control':{partyId:'ER'},'globe.structure':{provinces:[{id:1,countryKey:'643'}]}};
    sync.filterViews(s,{views,coop:{}},true);
    const parts=structuredClone(s.parts);parts['территории'].hash++;
    const report={stamp:s.stamp,proof:s.signature,day:3,parts};
    sync.check(s,report,3);const check=sync.check(s,report,3);
    assert.equal(check.repair,true);assert.deepEqual(check.views,['globe.structure']);
    assert.equal(sync.check(s,{...report,parts:s.parts},3).repair,false);
});
test('checkpoint reassembly, missing chunk, incremental reuse, pin, export, corruption',t=>{
    const temp=fs.mkdtempSync(path.join(os.tmpdir(),'coop-unit-'));
    t.after(()=>fs.rmSync(temp,{force:true,recursive:true}));
    const a=vault(path.join(temp,'a')),b=vault(path.join(temp,'b'));
    const snapshot={meta:{saveVersion:'1.2.7',campaignId:'test',inGameDay:0},artifact:{parts:['core','countries','construction','cgetrade','people','finance','transport','statistics'].map((id,i)=>({
        id,compression:'identity',rawBytes:200000,bytes:Buffer.alloc(200000,i)
    }))}};
    const id=a.capture(snapshot,[],'test',{},[]),m=a.read(id);
    const reader=b.receive(m);
    assert.throws(()=>reader.push({index:0,offset:1024,data:'abc'}));
    let n=reader.next(),count=0;
    while(!n.done){
        count++;n=reader.push({...n,data:a.block(m,n.index,n.offset)});
    }
    assert.equal(count,16);assert.equal(n.done,id);
    assert.equal(b.receive(m).next().done,id);
    assert.equal(b.load(id).parts.length,8);
    assert.equal(b.importFile(a.archive(id)),id);
    b.pin(id,true);assert.ok(b.list()[0].pinned);
    for(let i=1;i<10;i++){snapshot.meta.inGameDay=i;b.capture(snapshot,[],'test',{},[])}
    assert.ok(b.list().some((r:any)=>r.id===id));assert.equal(b.list().length,7);
    fs.writeFileSync(path.join(temp,'b','checkpoints-v1',m.parts[1].hash+'.bin'),'bad');
    assert.throws(()=>b.load(id));assert.throws(()=>b.read('../test'));
});
