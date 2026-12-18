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
