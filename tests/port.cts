// Exercise a campaign switch with delayed replies without starting the game.
const {strict: check} = require('node:assert');
const {test} = require('node:test');
const {once} = require('node:events');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const vm = require('node:vm');

test('stale requests cannot leak into a later campaign using the same native id', {timeout: 5000}, async () => {
    const target = new EventTarget();
    const stopped:string[] = [];
    const panel = {
        desktop:{simulation:{stop:(id:string)=>stopped.push(id)}},
        addEventListener:target.addEventListener.bind(target),
        removeEventListener:target.removeEventListener.bind(target)
    };
    const source = readFileSync(join(__dirname,'..','web','port.js'),'utf8');
    const page = vm.createContext({window:panel,MessageChannel,performance});
    const make = vm.runInContext(source + '\nconnectGamePort', page);
    const origin = vm.runInContext('globalThis',page);
    const sent:any[] = [];
    const maps:any[] = [];
    const io = make({
        room:()=>({mode:'host',link:true,live:true}),
        output:(packet:any)=>sent.push(packet.msg),display:(info:any)=>maps.push(info),notice:()=>{},onResult:()=>{}
    });
    function open(id:string) {
        const channel = new MessageChannel();
        const event:any = new Event('message');
        Object.assign(event,{data:{type:'geo-simulation-port',id},source:origin,ports:[channel.port1]});
        target.dispatchEvent(event);
        channel.port2.close();
        return event.ports[0];
    }
    const waitFor = async (count:number) => {
        for(let i=0;i<100 && sent.length<count;i++)await new Promise(ok=>setTimeout(ok,5));
        check.equal(sent.length,count);
    };
    const emit = (n:number, key:string) => io.receive({
        type:'response',requestId:sent[n].requestId,ok:true,
        payload:{status:{sessionEpoch:1,commitRevision:10,coop:{key}}}
    });

    io.listen(true);
    const old = open('old');
    old.postMessage({command:'session.boot',requestId:1});
    await waitFor(1);
    const current = open('new');
    try {
        current.postMessage({command:'session.boot',requestId:1});
        await waitFor(2);
        check.notEqual(sent[0].requestId,sent[1].requestId);
        const firstReply = once(current, 'message');
        emit(0,'first');
        emit(1,'second');
        const [response]=await firstReply;
        check.equal(response.requestId,1);
        check.equal(response.payload.status.coop.key,'second');
        check.equal(maps.filter(x=>x!=null).length,1);
        check.deepEqual(stopped,['old','new']);
        const closed = once(current,'message');
        current.postMessage({command:'session.shutdown',requestId:2});
        check.equal((await closed)[0].payload.closed,true);
    } finally {
        old.close();current.close();io.listen(false);
    }
});

// Model the 1.2.8 client queue. Receiving a reply and installing the status
// are separate operations, especially during the initial map load.
function clockPort(t:any, mode='join') {
    const target=new EventTarget(), events=new Set<()=>void>(), requests:any[]=[], ready:any[]=[];
    let visible=false,seq=0;
    const client:any={
        on(name:string,fn:()=>void){check.equal(name,'status');events.add(fn);return ()=>events.delete(fn)},
        applyStatus(status:any){sim.status=status;sim.day=status.day;for(const fn of events)fn()},
        request(command:string,payload:any={}){
            const requestId=++seq;
            return new Promise((ok,no)=>{
                pending.set(requestId,{ok,no});
                native.postMessage({command,payload,requestId});
            });
        }
    };
    const sim:any={client};
    const panel={
        __geo:{getSim:()=>visible?sim:null},desktop:{simulation:{stop(){}}},
        addEventListener:target.addEventListener.bind(target),
        removeEventListener:target.removeEventListener.bind(target)
    };
    const page=vm.createContext({window:panel,MessageChannel,performance,setTimeout,clearTimeout,document:{hidden:true}});
    const make=vm.runInContext(readFileSync(join(__dirname,'..','web','port.js'),'utf8')+'\nconnectGamePort',page);
    const room={mode,link:true,live:true};
    const io=make({
        room:()=>room,
        output:(packet:any)=>packet.kind==='game'?requests.push(packet.msg):ready.push({...packet}),
        display(){},notice(){},onResult(){}
    });
    const channel=new MessageChannel(),event:any=new Event('message'),pending=new Map<number,any>();
    Object.assign(event,{data:{type:'geo-simulation-port',id:'map'},source:vm.runInContext('globalThis',page),ports:[channel.port1]});
    io.listen(true);target.dispatchEvent(event);channel.port2.close();
    const native=event.ports[0];
    native.onmessage=({data}:any)=>{
        const request=pending.get(data.requestId);
        pending.delete(data.requestId);
        if(data.ok)request.ok(data.payload);else request.no(Error(data.error.message));
    };
    t.after(()=>{native.close();io.listen(false);});
    async function until(fn:()=>boolean){
        for(let i=0;i<200&&!fn();i++)await new Promise(ok=>setTimeout(ok,5));
        check.ok(fn(),'clock condition timed out');
    }
    const answer=(i:number,day:number,speedIdx:number,tick:string,version=day)=>{
        const req=requests[i],status={sessionEpoch:1,commitRevision:day,day,speedIdx,coop:{syncTick:tick,version}};
        io.receive({type:'response',requestId:req.requestId,ok:true,sessionEpoch:1,
            payload:req.command==='session.boot'?{status}:status});
    };
    const boot=async()=>{
        const response=client.request('session.boot');
        await until(()=>requests.length===1);
        answer(0,5,2,'first');
        const {status}=await response;
        check.equal(ready.length,0);
        client.applyStatus(status);
        check.equal(ready.length,0);
        visible=true;
        if(mode==='join')await until(()=>ready.length===1);
    };
    return {io,room,sim,client,requests,ready,answer,until,boot};
}

test('the first day waits for the real client and hidden windows acknowledge applied ticks once',async(t:any)=>{
    const {io,client,requests,ready,answer,until,boot,sim}=clockPort(t);
    await boot();
    check.deepEqual(ready,[{kind:'day-ready',day:5,tick:'first'}]);
    client.applyStatus(sim.status);
    check.equal(ready.length,1);
    const pending=client.request('clock.pulse',{dtSeconds:.1});
    await until(()=>requests.length===2);
    io.pullClock();io.pullClock();
    check.equal(requests.length,2);
    answer(1,6,2,'second');
    const received=await pending;
    check.equal(ready.length,1);
    client.applyStatus(received);
    check.deepEqual(ready[1],{kind:'day-ready',day:6,tick:'second'});
    await until(()=>requests.length===3);
    check.deepEqual({...requests[2].payload},{dtSeconds:0});
    answer(2,6,0,'second',7);
    await until(()=>sim.status.speedIdx===0);
    check.equal(ready.length,2);
    io.pullClock(true);
    await until(()=>requests.length===4);
    check.deepEqual(ready[2],ready[1]);
    answer(3,6,0,'reconnected',7);
    await until(()=>ready.length===4);
    check.deepEqual(ready[3],{kind:'day-ready',day:6,tick:'reconnected'});
    check.equal(requests.length,4);
});

test('guest forwards player pauses and resume but never a dialog pause or a stale day',async(t:any)=>{
    const {io,client,requests,ready,answer,until,boot,sim}=clockPort(t);
    await boot();
    const auto=await client.request('clock.setSpeed',{speedIdx:0,manual:false});
    check.equal(auto.speedIdx,2);check.equal(requests.length,1);
    io.pullClock();
    await until(()=>requests.length===2);
    const pause=client.request('clock.setSpeed',{speedIdx:0,manual:true});
    await until(()=>requests.length===3);
    check.deepEqual({...requests[2].payload},{speedIdx:0,manual:true});
    answer(2,6,0,'next');
    client.applyStatus(await pause);
    answer(1,5,2,'first');
    const resume=client.request('clock.setSpeed',{speedIdx:1,manual:true});
    await until(()=>requests.length===4);
    check.equal(sim.day,6);check.equal(sim.status.speedIdx,0);
    check.deepEqual({...requests[3].payload},{speedIdx:1,manual:true});
    answer(3,6,2,'next',7);
    client.applyStatus(await resume);
    check.equal(sim.status.speedIdx,2);
    check.equal(ready.length,2);
});

test('a clock notification supplies a host pause without feeding simulation time',async(t:any)=>{
    const {io,requests,ready,answer,until,boot,sim}=clockPort(t,'host');
    await boot();
    io.pullClock();
    await until(()=>requests.length===2);
    check.equal(requests[1].command,'clock.pulse');
    check.deepEqual({...requests[1].payload},{dtSeconds:0});
    answer(1,5,0,'first',6);
    await until(()=>sim.status.speedIdx===0);
    check.equal(ready.length,0);
});

test('a reconnect refreshes a hidden guest even on the same day and never acknowledges a fault',async(t:any)=>{
    const {io,room,requests,ready,answer,until,boot,client}=clockPort(t);
    await boot();
    room.link=false;
    check.equal((await client.request('clock.setSpeed',{speedIdx:0,manual:true})).speedIdx,2);
    check.equal(requests.length,1);
    room.link=true;
    io.resume();
    await until(()=>requests.length===2);
    check.deepEqual({...requests[1].payload},{dtSeconds:0});
    answer(1,5,0,'restored',6);
    await until(()=>ready.length===2);
    check.deepEqual(ready[1],{kind:'day-ready',day:5,tick:'restored'});
    const pending=client.request('clock.setSpeed',{speedIdx:1,manual:true});
    await until(()=>requests.length===3);
    answer(2,6,0,'failed');
    client.applyStatus({...await pending,fault:{message:'unavailable'}});
    check.equal(ready.length,2);
});
