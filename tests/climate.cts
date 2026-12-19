const test=require('node:test');
const assert=require('node:assert/strict');
const z=require('node:zlib');
const wire=require('../web/wire.js');
const {climate}=require('../web/climate.cts');

function frame(day:number,nested=false,reference=false,width=64,height=32){
    const n=width*height;
    // Include nonzero offsets and deliberately different high/low bytes.
    function values(T:any,count:number,seed=day){
        const arr=new T(count+5).subarray(3,count+3);
        for(let i=0;i<count;i++)arr[i]=(i*257+(i%13===0?seed:0))&65535;
        return arr;
    }
    const views:any={
        shell:{day,playerKey:'643'},
        'globe.effects':{day,disasters:[{id:'a'}],nuclearFlights:[{seq:day}],climate:{
            thermal:{width,height,current:values(Uint16Array,n),weather:values(Uint8Array,n*3)},
            surface:{current:values(Uint8Array,n*4)},wind:{current:values(Uint8Array,n*2)},
            weather:{activePhenomena:['rain']},regions:[{id:2}]
        }}
    };
    if(reference)views['globe.climateReference']={width,height,months:12,schemaVersion:2,
        monthlyNormal:values(Uint16Array,n*12,5),monthlyNormalSoil:values(Uint8Array,n*12,7),
        monthlyTmaxP95:values(Uint16Array,n*12,9),landFraction:values(Uint8Array,n,11)};
    const status={day,coop:{syncTick:'tick-'+day},views};
    return {kind:'game',msg:{type:'response',requestId:day,ok:true,
        payload:nested?{result:{ok:true},status}:status}};
}
const copy=(p:any)=>wire.unpack(wire.pack(p));
const views=(p:any)=>(p.msg.payload.status??p.msg.payload).views;
const layers=(p:any)=>views(p)['globe.effects'].climate;

test('native grid, nested boot and daily updates preserve types, bytes, events and inputs',()=>{
    const send=climate(),receive=climate();
    for(let i=0;i<4;i++){
        const original=frame(i,i%2===0,!i,256,128),before=wire.pack(original);
        Object.freeze(views(original));Object.freeze(layers(original).thermal);
        const encoded=send.encode(original);
        const text=wire.pack(encoded);
        assert.equal(wire.pack(original),before);
        assert.ok(z.deflateSync(text).length<z.deflateSync(before).length);
        if(!i)assert.equal(views(encoded)['globe.climateReference'].monthlyNormal.gcClimate,1);
        assert.equal(layers(encoded).thermal.current.base.length,i?43:0);
        const packet=wire.unpack(text),result=receive.decode(packet);
        assert.deepEqual(result,original);
        assert.equal(wire.pack(packet),text);
        layers(result).thermal.current.fill(65535);
        layers(original).thermal.current.fill(0);
    }
});

test('one stream can skip a layer, reset, change dimensions and send key frames',()=>{
    const sender=climate(),receiver=climate();
    const round=(packet:any,force=false)=>{
        const packed=sender.encode(packet,force);
        assert.deepEqual(receiver.decode(copy(packed)),packet);
        return packed;
    };
    round(frame(1));
    const partial=frame(2);
    delete layers(partial).surface;
    round(partial);
    assert.ok(layers(round(frame(3))).surface.current.base);
    receiver.reset();
    assert.equal(layers(round(frame(4),true)).thermal.current.base,'');
    assert.equal(layers(round(frame(5,false,false,32,32))).thermal.current.base,'');
    sender.reset();
    assert.equal(layers(round(frame(6))).thermal.current.base,'');
    for(let i=7;i<=70;i++)assert.equal(!!layers(round(frame(i))).wind.current.base,i<70);
});

test('independent history per connection and direction with the same public baseline',()=>{
    const a=climate(),b=climate();
    for(let i=0;i<5;i++){
        const data=frame(i,i===0,i===0);
        const back=frame(i+8);
        const x=copy(a.encode(data)),y=copy(b.encode(back));
        assert.deepEqual(b.decode(x),data);
        assert.deepEqual(a.decode(y),back);
        const standalone=climate();
        assert.deepEqual(standalone.decode(copy(standalone.encode(data))),data);
    }
});

test('missing or wrong history, damaged or oversized data and wrong field types fail atomically',()=>{
    const tx=climate(),rx=climate();
    rx.decode(copy(tx.encode(frame(1))));
    const packet=copy(tx.encode(frame(2)));
    assert.throws(()=>climate().decode(packet));
    const unrelated=climate();
    unrelated.decode(copy(climate().encode(frame(3))));
    assert.throws(()=>unrelated.decode(packet));
    for(const bad of [
        (v:any)=>v.base='wrong',
        (v:any)=>v.key='weather',
        (v:any)=>v.id='x'.repeat(43),
        (v:any)=>v.bytes=1e9,
        (v:any)=>v.gcClimate=2,
        (v:any)=>v.data+='?',
        (v:any)=>v.data=v.data.slice(0,-8),
        (v:any)=>v.data=z.zstdCompressSync(Buffer.alloc(1024*1024)).toString('base64'),
        (v:any)=>v.data='A'.repeat(8000)
    ]){
        const broken=copy(packet);
        bad(layers(broken).wind.current);
        assert.throws(()=>rx.decode(broken));
    }
    const broken=copy(packet);layers(broken).thermal.width=Number.MAX_SAFE_INTEGER;
    assert.throws(()=>rx.decode(broken));
    assert.deepEqual(rx.decode(packet),frame(2));
});

test('unrelated packets pass through, plain arrays and thermal-only fallback round trip',()=>{
    const send=climate(),receive=climate();
    for(const p of [{kind:'world',view:frame(1)}, {kind:'game',msg:{type:'event',payload:frame(2).msg.payload}},
       {kind:'game',msg:{type:'response',payload:{views:{shell:{}}}}}, {kind:'game',msg:{payload:{snapshot:{}}}}]){
        assert.equal(send.encode(p),p);
        assert.equal(receive.decode(p),p);
    }
    const small=frame(3,false,false,4,4);
    assert.equal(send.encode(small),small);
    assert.deepEqual(receive.decode(copy(small)),small);
    const single=frame(4,false,true);
    delete layers(single).thermal.weather;
    layers(single).wind=null;
    layers(single).surface=null;
    const ref=views(single)['globe.climateReference'];
    delete ref.monthlyTmaxP95;delete ref.landFraction;delete ref.monthlyNormalSoil;
    ref.schemaVersion=1;
    assert.deepEqual(receive.decode(copy(send.encode(single))),single);
});
