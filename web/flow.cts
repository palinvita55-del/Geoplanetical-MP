// An application-wide send window spans all of the host's ordered TCP links.
// A receipt here releases byte credit only. It never advances the calendar,
// acknowledges a save, or grants authority to execute a game request.
const zlib=require('node:zlib');
const chunk=16*1024, trigger=24*1024, max=32*1024*1024;
const zipOptions={params:{[zlib.constants.ZSTD_c_compressionLevel]:2}};
const invalid=()=>Error('Нарушена последовательность частей сетевого сообщения.');
type Item={buffer:Buffer,partial:boolean,offset:number,id:number,block?:number};
type Receipt={id:number,index:number,at:number,size:number,background:boolean};
type Peer={lanes:Item[][],bytes:number,flight:Receipt[],base:number};
const urgent=new Set(['probe','pong','metrics','voice']);
function scheduler(write:(id:string,body:string)=>void,disconnect:(id:string)=>void,now=()=>performance.now()){
    const peers=new Map<string,Peer>();
    let serial=0,flight=0,window=6*chunk,rotation=0,turn=0;
    let lastSent=-Infinity,nextCut=0,draining=false;
    const train:{peer:string,sent:number,got:number}[]=[];
    let fastStart=true;
    const initial=6*chunk,ceiling=64*chunk;
    function remove(id:string){
        const p=peers.get(id);
        if(!p)return;
        for(const x of p.flight)flight-=x.size;
        peers.delete(id);
        drain();
    }
    function reset(){
        peers.clear();flight=0;window=initial;nextCut=0;lastSent=-Infinity;train.length=0;
    }
    function choose(lane:number){
        const entries=[...peers];
        for(let i=0;i<entries.length;i++){
            const slot=(rotation+i)%entries.length;
            const [id,p]=entries[slot];
            const m=p.lanes[lane][0];if(!m)continue;
            // Keep one initial credit per peer, so a single distant receiver
            // cannot stall the other links. Small, already ordered writes need none.
            if(m.partial&&p.flight.length&&flight>=window)continue;
            rotation=slot+1;
            return {id,p,m,lane};
        }
    }
    function drain(){
        if(draining)return;draining=true;
        try{
            for(;;){
                // Save/standby blocks make progress even during continuous play.
                const prefer=turn%5===4?1:0;
                const task=choose(prefer)??choose(1-prefer);
                if(!task)return;
                const {id,p,m,lane}=task;turn++;
                const start=m.offset,end=m.partial?Math.min(m.buffer.length,start+chunk):m.buffer.length;
                const last=end===m.buffer.length;
                m.offset=end;
                if(last){p.lanes[lane].shift();p.bytes-=m.buffer.length}
                if(!m.partial){write(id,m.buffer.toString());continue}
                const at=now(),index=start/chunk;
                if(!flight&&at-lastSent>150){
                    // Don't carry an old LAN-sized burst across long idle gaps.
                    window=initial;nextCut=at;train.length=0;fastStart=true;
                    for(const q of peers.values())q.base=Infinity;
                }
                const data=m.buffer.subarray(start,end);
                p.flight.push({id:m.id,index,size:data.length,at,background:lane===1});
                flight+=data.length;lastSent=at;
                write(id,JSON.stringify({kind:'slice',id:m.id,index,lane,last,block:m.block,data:data.toString('base64')}));
            }
        }finally{draining=false}
    }
    function put(id:string,kind:string,body:string,block?:number){
        let p=peers.get(id);
        const size=Buffer.byteLength(body);
        if(size>max){disconnect(id);return}
        const lane=kind==='save-block'||kind==='replica'?1:0;
        // A welcome must establish the link before a resumed file can arrive.
        if(kind==='welcome'||kind==='denied'||urgent.has(kind)||size<=trigger&&!p?.lanes[lane].length){
            write(id,body);return;
        }
        if(!p){p={lanes:[[],[]],bytes:0,flight:[],base:Infinity};peers.set(id,p)}
        if(p.lanes[0].length+p.lanes[1].length>=256||p.bytes+size>2*max){
            remove(id);disconnect(id);return;
        }
        const partial=size>trigger;
        const buffer=partial?zlib.zstdCompressSync(body,zipOptions):Buffer.from(body);
        if(buffer.length>max){remove(id);disconnect(id);return}
        p.bytes+=buffer.length;
        p.lanes[lane].push({buffer,partial,offset:0,id:++serial,block});
        drain();
    }
    function ack(id:string,m:any){
        const p=peers.get(id),item=p?.flight[0];
        if(!p||!item||m.id!==item.id||m.index!==item.index)return false;
        p.flight.shift();flight-=item.size;
        const t=now(),elapsed=t-item.at;
        p.base=Math.min(p.base,elapsed);
        // A train of full packets delivered close together justifies a larger
        // window even on a long route. A single fast ACK proves no bandwidth.
        if(fastStart&&item.size===chunk){
            train.push({peer:id,sent:item.at,got:t});
            if(train.length>4)train.shift();
        }
        const fast=fastStart&&train.length===4&&t-train[0].got<=9&&
            train.every(x=>x.peer===id&&Math.abs(item.at-x.sent)<=6);
        if(elapsed>p.base+30&&t>=nextCut){
            // A save already has a two-block upper bound. Keep one block
            // flowing while excess latency is modest. A slower link still
            // backs off below that floor as the measured queue grows.
            const floor=item.background&&elapsed<=p.base+64?initial:3*chunk;
            window=Math.max(Math.min(floor,window),Math.floor(window*.72));nextCut=t+Math.max(30,elapsed);
            train.length=0;fastStart=false;
        }else if(elapsed<=p.base+20&&t>=nextCut){
            const growth=fast?item.size:Math.max(1,Math.floor(item.size*chunk/window));
            window=Math.min(ceiling,Math.max(fast?16*chunk:0,window+growth));
        }
        drain();return true;
    }
    function expire(){
        // A peer may still reply to pings even if it has stopped assembling
        // game frames. Never let it keep the group's credits indefinitely.
        const t=now();
        for(const [id,p] of peers)if(p.flight.length&&t-p.flight[0].at>30000){
            remove(id);disconnect(id);
        }
    }
    function stats(){
        let queued=0;
        for(const p of peers.values())for(const lane of p.lanes)
            queued+=lane.reduce((bytes,m)=>bytes+m.buffer.length-m.offset,0);
        return {flight,window,queued};
    }
    return {put,ack,remove,reset,expire,stats};
}
function receiver(){
    type Frame={id:number,parts:Buffer[],bytes:number};
    const lanes:Array<Frame|null>=[null,null];
    function take(m:any,ack:(id:number,index:number)=>void):string|null{
        const {id,index,lane,last,data}=m;
        if(!Number.isSafeInteger(id)||id<1||(lane!==0&&lane!==1)||typeof last!=='boolean'||
            typeof data!=='string'||!data.length||data.length>4*Math.ceil(chunk/3))throw invalid();
        const f:Frame=lanes[lane]??{id,parts:[],bytes:0};
        const b=Buffer.from(data,'base64');
        if(f.id!==id||index!==f.parts.length||!b.length||b.length>chunk||
            (!last&&b.length!==chunk)||f.bytes+b.length>max||b.toString('base64')!==data)throw invalid();
        f.parts.push(b);f.bytes+=b.length;
        lanes[lane]=last?null:f;
        ack(id,index);
        if(!last)return null;
        return zlib.zstdDecompressSync(Buffer.concat(f.parts,f.bytes),{
            maxOutputLength:max,params:{[zlib.constants.ZSTD_d_windowLogMax]:25}
        }).toString('utf8');
    }
    return {take,reset(){lanes.fill(null)}};
}
module.exports={scheduler,receiver};
