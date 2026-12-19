// Real native save -> incremental standby -> original room stopped ->
// restore with the former guest as host. The game installation is read only.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {profile}=require('../web/profile.cts');
const {vault}=require('../web/vault.cts');
async function check({client,until,log,wait}:any){
    const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'coop-transfer-'));
    const ha=path.join(tmp,'host'),gb=path.join(tmp,'guest');
    const a=client('A',profile(ha)),b=client('B',profile(gb));
    const host=(c:any)=>c.room.input({kind:'host',name:c.name,ip:'127.0.0.1'});
    const assign=(c:any,key:string,party:string)=>{
        const choice={key,party};c.lobby('pick',choice);c.lobby('ready',{choice,value:true});
    };
    try{
        host(a);
        await until(()=>a.state.catalog?.length>100,'catalog');
        b.room.input({kind:'join',name:'B',...a.state.room.invite});
        await until(()=>b.state.room?.people?.length===2,'second seat');
        assign(a,'643','ER');assign(b,'804','SN');
        await until(()=>a.state.room?.canStart,'ready');
        a.lobby('start');await a.boot('643','ER');await b.boot('804','SN');
        const proposal=await a.call('proposePeace',['804',[]]);
        assert.ok(proposal.pending);
        const decision=await b.request('coop.answer',{offer:proposal.id,decision:'accept'});
        assert.ok(decision.result.accepted);
        await b.readDay(0);
        const step=await a.request('clock.advanceDays',{days:1});
        assert.equal(step.advanced,1);assert.equal(step.status.day,1);
        await b.readDay(step.status.day);
        b.room.input({kind:'vault',action:'trust',value:true});
        await until(()=>a.state.room.people[1].trusted,'trust');
        a.room.input({kind:'vault',action:'transfer',id:b.state.room.self,handoff:true});
        for(let i=0;i<120&&!a.state.room.people[1].confirmed;i++)await wait(500);
        const day=a.state.room.people[1].confirmed;
        assert.ok(day>=1,'replica confirmation');
        const row=vault(gb).list()[0];
        assert.equal(row.day,day);assert.equal(row.players.length,2);
        log('standby day',day);
        a.close();b.close();await wait(400);
        const c=client('B',profile(gb));host(c);
        await until(()=>c.state.catalog?.length>100,'restart');
        c.room.input({kind:'vault',action:'select',id:row.id});
        assign(c,'804','SN');c.lobby('start');
        await c.boot('804','SN');
        const view=await c.request('view.snapshot',{viewId:'shell'});
        assert.equal(view.playerKey,'804');assert.equal(view.day,day);assert.equal(view.wars.length,0);
        const info=await c.request('coop.info');
        assert.equal(info.party,'SN');assert.equal(info.key,'804');
        assert.equal(info.signed.length,1);assert.equal(info.signed[0].outcome,'signed');
        log('PASS transfer, recovery, Ukraine now host, war ended',day);
        c.close();
    }finally{a.close();b.close();fs.rmSync(tmp,{force:true,recursive:true})}
}
module.exports={check};
