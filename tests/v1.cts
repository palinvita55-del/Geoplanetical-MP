const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {council}=require('../web/council.cts'),{createLobby}=require('../web/lobby.cts');
const {vault}=require('../web/vault.cts');
const sync=require('../web/sync.cts');
const signature=require('../web/state.js');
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
    assert.equal(v.received.length,0);assert.equal(r.received.length,0);
    for(let i=0;i<1010;i++)b.result(q,'demo',i,0,true,'');
    assert.equal(b.log(a).length,1000);assert.equal(b.log(r).length,0);
});
test('voice and camera skip their source but keep the exact private audience',()=>{
    const {b,people:[a,p,q,r,v]}=setup();
    b.setLive(true);
    b.transmit(p,{action:'voice',channel:'party',audio:'AA=='});
    assert.deepEqual(a.received,[{kind:'voice',id:p.id,audio:'AA=='}]);
    const marker={action:'marker',channel:'party',points:[[20,10,2]],audience:[a.id,p.id]};
    b.transmit(p,{...marker,type:'camera'});
    assert.equal(a.received.at(-1).marker.type,'camera');
    assert.deepEqual([p,q,r,v].map(s=>s.received.length),[0,0,0,0]);
    b.transmit(p,{...marker,type:'cursor'});
    b.transmit(p,{...marker,type:'pin'});
    assert.deepEqual(p.received.map((row:any)=>row.marker.type),['cursor','pin']);
    assert.equal(a.received.length,4);
    assert.deepEqual([q,r,v].map(s=>s.received.length),[0,0,0]);
    q.key=q.party='';q.observer=true;
    b.transmit(v,{action:'voice',channel:'watch',audio:'AA=='});
    assert.deepEqual(q.received,[{kind:'voice',id:v.id,audio:'AA=='}]);
    assert.equal(v.received.length,0);assert.equal(r.received.length,0);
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
test('incremental host signatures match a full client calculation across mixed view updates',()=>{
    const seat:any={online:true,key:'643'},current:any={};
    const apply=(views:any,full=false)=>{
        Object.assign(current,views);
        sync.filterViews(seat,{views,coop:{}},full);
        const expected=signature.parts((id:string)=>current[id]);
        assert.deepEqual(seat.parts,expected);
        assert.equal(seat.fingerprint,JSON.stringify(expected));
        return Object.keys(views);
    };
    const shell={day:1,playerKey:seat.key,countries:[{key:seat.key,pop:11,gdp:100}],wars:[]};
    // Both deliveries cross the worker's structured clone boundary.
    const structure=structuredClone({provinces:[{id:3,countryKey:seat.key,polityKey:'A'}]});
    const visual=structuredClone({provincePopulationM:new Float32Array([1.25,NaN]),bases:[{id:1}]});
    const controls={countryKey:seat.key,partyId:'ER'};
    apply({shell,'player.control':controls,'globe.structure':structure,'globe.visual':visual,
        'military.country':{units:new Uint16Array([2,4])},'diplomacy.country':{id:5n}},true);
    const before=seat.parts,stamp=seat.stamp;
    assert.deepEqual(apply({'globe.structure':structuredClone(structure),'globe.visual':structuredClone(visual)}),[]);
    assert.equal(seat.stamp,stamp);
    apply({hud:{treasuryCashBn:11}});
    assert.notEqual(seat.parts['экономика'].hash,before['экономика'].hash);
    for(const group of ['территории','базы','население','military.country','diplomacy.country']){
        assert.equal(seat.parts[group],before[group]);
    }
    apply({shell:{...shell,day:2,countries:[{key:seat.key,pop:12,gdp:100}]}});
    const population=seat.parts['население'].hash;
    assert.notEqual(population,before['население'].hash);
    visual.provincePopulationM[0]=1.5;
    apply({'globe.visual':visual});
    assert.notEqual(seat.parts['население'].hash,population);
    structure.provinces[0].countryKey='804';
    apply({'globe.structure':structure});
    assert.notEqual(seat.parts['территории'].hash,before['территории'].hash);
    apply({'globe.structure':null,'globe.visual':null,'military.country':null});
    apply({'military.orders':[{order:1}]});
    apply({'globe.visual':visual,'globe.structure':structure});
    const refreshed=seat.stamp;
    assert.deepEqual(apply({'globe.structure':structure},true),['globe.structure']);
    assert.notEqual(seat.stamp,refreshed);
});
test('unhashable snapshots bypass reuse and resetting a seat discards all old groups',()=>{
    const seat:any={online:true,key:'643'};
    const layer={provinces:[{id:1,countryKey:'643'}],unserializable:()=>{}};
    sync.filterViews(seat,{views:{'globe.structure':layer},coop:{}});
    const before=seat.parts['территории'].hash;
    layer.provinces[0].countryKey='804';
    const views={'globe.structure':layer};
    sync.filterViews(seat,{views,coop:{}});
    assert.equal(views['globe.structure'],layer);
    assert.notEqual(seat.parts['территории'].hash,before);
    sync.resetView(seat);
    sync.filterViews(seat,{views:{hud:{treasuryCashBn:42}},coop:{}});
    assert.deepEqual(seat.parts,{});
});
test('checkpoint reassembly, missing chunk, incremental reuse, pin, export, corruption',t=>{
    const temp=fs.mkdtempSync(path.join(os.tmpdir(),'coop-unit-'));
    t.after(()=>fs.rmSync(temp,{force:true,recursive:true}));
    const a=vault(path.join(temp,'a')),b=vault(path.join(temp,'b'));
    const snapshot={meta:{saveVersion:'1.2.8',campaignId:'test',inGameDay:0},artifact:{parts:['core','countries','construction','cgetrade','people','finance','transport','statistics'].map((id,i)=>({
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

test('upgrading a campaign retains its old checkpoints and original bytes for rollback',t=>{
    const temp=fs.mkdtempSync(path.join(os.tmpdir(),'coop-upgrade-'));
    t.after(()=>fs.rmSync(temp,{force:true,recursive:true}));
    const before=vault(path.join(temp,'before')),after=vault(path.join(temp,'after'));
    const snapshot=(saveVersion:string,inGameDay:number)=>({
        meta:{saveVersion,campaignId:'same-campaign',inGameDay},
        artifact:{parts:['core','countries','construction','cgetrade','people','finance','transport','statistics'].map(id=>{
            // Some parts are shared across versions, but the core is unique per save.
            const bytes=Buffer.from(id==='core'?saveVersion+'/'+inGameDay:id);
            return {id,compression:'identity',rawBytes:bytes.length,bytes};
        })}
    });
    const old=before.capture(snapshot('1.2.7',3),[],'auto',{},[]);
    assert.equal(after.importFile(before.archive(old)),old);
    const oldManifest=before.read(old);
    assert.equal(after.receive(oldManifest).next().done,old);
    const versions=['1.2.8','1.2.9','1.3.0'];
    for(const [index,version] of versions.entries()){
        for(let day=4;day<=12;day++){
            const id=after.capture(snapshot(version,day+index*9),[],'auto',{},[]);
            assert.equal(after.load(id).meta.saveVersion,version);
        }
    }
    const rows=after.list();
    for(const version of versions){
        const kept=rows.filter((row:any)=>after.read(row.id).meta.saveVersion===version);
        assert.equal(kept.length,6);
        for(const row of kept)assert.equal(after.load(row.id).meta.saveVersion,version);
    }
    assert.equal(rows.length,1+6*versions.length);
    assert.deepEqual(after.read(old),oldManifest);
    const restored=after.load(old);
    assert.equal(restored.formatVersion,3);
    assert.equal(restored.meta.saveVersion,'1.2.7');
    assert.equal(Buffer.from(restored.parts[0].bytes).toString(),'1.2.7/3');
    assert.throws(()=>after.capture(snapshot('1.3.1',31),[],'auto',{},[]));
    assert.throws(()=>after.receive({...oldManifest,meta:{...oldManifest.meta,saveVersion:'1.2'}}));
    assert.deepEqual(after.list(),rows);
});

test('a live preview grants no access, and a changed audience blocks pending coordinates',()=>{
    const {b,l,people:[a,p,q,r]}=setup();
    b.setLive(true);
    delete r.key;delete r.party;
    r.choice={key:'643',party:'ER'};
    assert.ok(b.chat(r,{channel:'party',text:'not seated'},l));
    const audience=[a.id,p.id];
    const marker={type:'pin',channel:'party',points:[[30,22,4]],audience};
    b.transmit(a,marker);
    assert.equal(p.received.length,1);
    assert.equal(r.received.length,0);
    q.party='ER';
    b.transmit(a,{...marker,type:'cursor'});
    assert.equal(q.received.length,0);
    assert.ok(b.chat(a,{channel:'party',text:'location',audience,point:[30,22,4]},l));
    assert.equal(l.history().length,0);
    assert.equal(b.chat(a,{channel:'party',text:'updated',audience:[...audience,q.id]},l),undefined);
    assert.equal(q.received.at(-1).row.teamKey,'643');
    assert.equal(q.received.at(-1).row.partyId,'ER');
});

test('a new campaign clears standby consent, in-flight copies, votes and shared pins',()=>{
    const {b,l,people:[a,p]}=setup();
    b.setLive(true);
    b.rules.standby=p.id;
    Object.assign(p,{trusted:true,confirmed:2,confirmedId:'a'.repeat(64),replica:{id:'b'}});
    b.transmit(a,{channel:'country',type:'pin',points:[[30,22,4]]});
    assert.equal(b.state(p).markers.length,1);
    b.action(a,{action:'consent',treaty:true},l);
    const grant=b.begin(a,'domain.call',{methodId:'proposePeace',args:['804',[]]});
    assert.ok(grant.voting);
    assert.equal(b.state(p).votes.length,1);
    b.clearRound();
    assert.equal(b.state(p).markers.length,0);
    assert.equal(b.state(p).votes.length,0);
    assert.equal(b.rules.standby,'');
    assert.equal(p.trusted,false);
    assert.equal(p.confirmedId,undefined);
    assert.equal(p.replica,null);
});

test('a stale sample cannot clear a confirmed map mismatch across different days',()=>{
    const seat:any={online:true,key:'643'};
    const frame=(day:number,owner='643')=>{
        const packet:any={coop:{},views:{
            shell:{day,playerKey:seat.key,wars:[]},
            'player.control':{countryKey:seat.key,partyId:'ER'},
            'globe.structure':{provinces:[{id:1,countryKey:owner}]}
        }};
        sync.filterViews(seat,packet);
        return packet.coop.stamp;
    };
    const mismatch=(day:number,stamp:number)=>({day,stamp,parts:{
        'территории':{hash:(seat.parts['территории'].hash^1)>>>0}
    }});
    const old=frame(1);
    assert.equal(sync.check(seat,mismatch(1,old),1).repair,false);
    const revision=frame(2);
    assert.notEqual(revision,old);
    assert.equal(sync.check(seat,{day:1,stamp:old,parts:seat.parts},2).repair,false);
    const repair=sync.check(seat,mismatch(2,revision),2);
    assert.deepEqual(repair.views,['globe.structure']);
    sync.repaired(seat,repair.views);
    assert.deepEqual(seat.errors,[]);
    assert.equal(sync.check(seat,mismatch(2,revision),2).repair,false);
    const changed=frame(3,'804');
    assert.equal(sync.check(seat,mismatch(3,changed),3).repair,false);
});
