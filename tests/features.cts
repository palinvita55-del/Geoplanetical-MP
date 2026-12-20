// Real Rust transport including a fixed, loopback-only relay.
const assert=require('node:assert/strict');
const {relay}=require('../web/server.cts');
async function check({client,until,log,wait}:any){
    const a=client('A'),b=client('B'),c=client('C'),d=client('D');
    let server:any;
    const run=relay({ip:'127.0.0.2',target:'127.0.0.1',allow:['127.0.0.1']},(s:any)=>server=s);
    const mark=(user:any,key:string,party:string)=>{
        const choice={key,party};user.lobby('pick',choice);user.lobby('ready',{choice,value:true});
    };
    try{
        a.room.input({kind:'host',name:'A',ip:'127.0.0.1'});
        await until(()=>server&&a.state.catalog?.length>100,'catalog');
        const code=a.state.room.invite.code;
        const join=(p:any)=>p.room.input({kind:'join',name:p.name,code,address:'127.0.0.2:41941'});
        a.lobby('rules',{value:{approval:true,country:2,delay:1,viewers:0,closed:true}});
        join(b);await until(()=>b.state.room?.board?.waiting,'approval');
        b.lobby('pick',{key:'643',party:'ER'});
        await until(()=>b.state.note?.includes('допуска'),'wait');
        a.lobby('admit',{id:b.state.room.self});
        a.lobby('rules',{value:{approval:false}});
        await until(()=>b.state.room?.board?.rules?.country===2,'admitted');
        join(c);await until(()=>c.state.room?.people?.length===3,'third player');
        a.lobby('reserve',{key:'804',id:c.state.room.self});
        b.lobby('pick',{key:'804',party:'SN'});
        await until(()=>b.state.note?.includes('забронирована'),'reserve');
        b.lobby('pick',{observer:true});
        await until(()=>b.state.note?.includes('наблюдателей'),'viewer cap');
        mark(a,'643','ER');mark(b,'643','ER');mark(c,'804','SN');
        await until(()=>a.state.room.canStart,'ready');
        b.lobby('chat',{channel:'party',text:'red'});
        await until(()=>a.state.chat.length===1,'party chat');
        assert.equal(c.state.chat.length,0);
        a.lobby('start');await a.boot('643','ER');await b.boot('643','ER');await c.boot('804','SN');
        b.lobby('marker',{channel:'party',points:[[20,10,2]],type:'pin'});
        await until(()=>a.state.marker?.type==='pin','private marker');assert.equal(c.state.marker,undefined);
        join(d);await until(()=>d.state.note?.includes('закрыт'),'closed');
        a.lobby('role',{id:b.state.room.self,rights:['party']});
        await assert.rejects(b.call('setDebtRollover',[false]),/доступа/);
        a.lobby('consent',{treaty:true});
        await assert.rejects(a.call('proposePeace',['804',[]]),/согласовании/);
        await until(()=>b.state.room.board.votes.length===1,'vote');
        const id=b.state.room.board.votes[0].id;
        assert.equal(c.state.room.board.votes.length,0);
        b.lobby('vote',{id,yes:true});
        await until(()=>a.state.room.board.votes[0]?.yes.length===2,'accepted');
        const offer=await a.call('proposePeace',['804',[]]);assert.ok(offer.pending);
        const decision=await c.request('coop.answer',{offer:offer.id,decision:'accept'});
        assert.ok(decision.result.accepted);
        for(const user of [a,b,c])assert.equal((await user.request('view.snapshot',{viewId:'shell'})).wars.length,0);
        log('PASS private relay, approval, country reservation, quotas, private marker, vote and peace');
    }finally{
        for(const p of [a,b,c,d])p.close();
        if(server)server.close();await run;
    }
}
module.exports={check};
