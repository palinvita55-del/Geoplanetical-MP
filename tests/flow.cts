const test=require('node:test'),assert=require('node:assert/strict');
const {scheduler,receiver}=require('../web/flow.cts');
const wire=require('../web/wire.js');
const chunk=16384;
function payload(n=400000,kind='game'){
    const a=Buffer.alloc(n);let r=42;
    for(let i=0;i<n;i++){r^=r<<13;r^=r>>>17;r^=r<<5;a[i]=r}
    return JSON.stringify({kind,data:a.toString('base64'),name:'Страна 🌍'});
}
function setup(){
    let now=0;
    const port:any[]=[],lost:string[]=[];
    const tx=scheduler((peer:string,text:string)=>port.push({peer,text,m:JSON.parse(text)}),(peer:string)=>lost.push(peer),()=>now);
    return {tx,port,lost,time:(t:number)=>now=t};
}
test('interleaved save and game, small ordered messages, fast probes and exact reconstruction',()=>{
    const {tx,port,lost}=setup(),recv=receiver();
    const game=payload(),save=payload(250000,'save-block'),small='{"kind":"game","done":true}';
    tx.put('a','save-block',save,7);
    assert.equal(port.length,6);assert(port.every(x=>x.m.block===7));
    tx.put('a','game',game);tx.put('a','game',small);
    assert.equal(port.length,6);
    tx.put('a','probe','{"kind":"probe"}');
    assert.equal(port.pop().m.kind,'probe');
    const order:any[]=[],merged:any[]=[];
    while(port.length){
        const {m,text}=port.shift();
        if(m.kind!=='slice'){order.push(text);continue}
        merged.push(m.lane);
        const body=recv.take(m,(id:number,index:number)=>assert(tx.ack('a',{id,index})));
        if(body)order.push(body);
    }
    assert(merged.slice(6,13).includes(1)&&merged.slice(6,13).includes(0));
    assert.deepEqual(order.filter(m=>m!==save),[game,small]);
    assert(order.includes(save));assert.equal(order.length,3);
    assert.equal(tx.stats().flight,0);assert.equal(tx.stats().queued,0);assert.deepEqual(lost,[]);
});
test('peer isolation, invalid and stale receipts, expiry and reset',()=>{
    const {tx,port,time,lost}=setup();
    tx.put('one','game',payload());const stale=port[0].m;
    const initial=tx.stats();assert(initial.queued>0);assert.equal(initial.flight,6*chunk);
    assert(!tx.ack('one',port[1].m));assert(!tx.ack('two',stale));assert.deepEqual(tx.stats(),initial);
    time(1000);tx.put('two','game',payload());assert.equal(port.at(-1).peer,'two');
    time(30001);tx.expire();assert.deepEqual(lost,['one']);assert(!tx.ack('one',stale));
    assert(port.filter(v=>v.peer==='two').length>1);
    tx.reset();assert.equal(tx.stats().flight,0);assert.equal(tx.stats().queued,0);
    tx.put('one','game',payload());assert(!tx.ack('one',stale));tx.remove('one');
    assert.equal(tx.stats().flight,0);
});
test('quick packet trains open the window, sustained delay cuts it, idle restart is bounded',()=>{
    const {tx,port,time}=setup();
    tx.put('a','game',payload(1200000));
    for(let i=0;i<4;i++){time(90+i);assert(tx.ack('a',port.shift().m))}
    const high=tx.stats().window;assert(high>=16*chunk);
    time(187);assert(tx.ack('a',port.shift().m));
    assert(tx.stats().window<high);
    while(port.length)assert(tx.ack('a',port.shift().m));
    time(500);tx.put('a','game',payload());
    assert.equal(tx.stats().flight,6*chunk);
    for(let i=0;i<5;i++){time(600+i*14);assert(tx.ack('a',port.shift().m))}
    assert(tx.stats().window<10*chunk);
});
test('receiver rejects malformed, mixed, repeated and corrupt parts and forgets a previous connection',()=>{
    const {tx,port}=setup(),rx=receiver(),ack=()=>{};
    tx.put('a','game',payload());
    const m=port[0].m;
    for(const bad of [{index:1},{id:0},{lane:2},{last:0},{data:'AB=='},{data:'%%%'}])
        assert.throws(()=>rx.take({...m,...bad},ack));
    assert.equal(rx.take(m,ack),null);assert.throws(()=>rx.take(m,ack));
    assert.throws(()=>rx.take({...port[1].m,id:55},ack));
    rx.reset();assert.throws(()=>rx.take(port[1].m,ack));
    assert.throws(()=>rx.take({...m,last:true,data:'AA=='},ack));
});
test('plain JSON fast path preserves supported types, nested tags and escaped keys',()=>{
    const data={bytes:new Uint16Array([1,65000]),rows:new Map([['A',new Set([2n,Infinity])]]),day:new Date(1000)};
    assert.deepEqual(wire.unpack(wire.pack(data)),data);
    assert.equal(wire.unpack('{"\\u005f_gc":"bigint","v":"12"}'),12n);
    assert.throws(()=>wire.unpack('{"__gc":"constructor","v":""}'));
    assert.deepEqual(wire.unpack('{"done":true}'),{done:true});
});
