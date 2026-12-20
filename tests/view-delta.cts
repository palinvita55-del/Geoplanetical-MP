const test=require('node:test');
const assert=require('node:assert/strict');
const wire=require('../web/wire.js');
const {viewDelta}=require('../web/view-delta.cts');
const {climate}=require('../web/climate.cts');
const copy=(value:any)=>wire.unpack(wire.pack(value));
const views=(packet:any)=>(packet.msg.payload.status??packet.msg.payload).views;

function frame(day:number,nested=false,seat='643'){
    const countries=Array.from({length:36},(_,i)=>({
        key:String(i),name:'Country '+i,cash:i===2?day:i,notes:['x','y'],
        at:new Date(i),sample:new Uint16Array([i,256]),disabled:i%2===0,optional:undefined
    }));
    const byKey=Object.fromEntries(countries.map(r=>[r.key,r]));
    const status={day,coop:{key:seat,syncTick:'id'+day},views:{
        shell:{day,countries,player:seat},
        sitroom:{day,countries:byKey,currencies:byKey,private:seat},
        hud:{currencies:countries,day},
        'globe.visual':{day,spaceBodies:{moon:{data:new Set(countries.map(c=>c.name.repeat(4)))}},
            countries,plants:countries,fields:countries,bases:countries,provinceClaims:[],construction:null,
            provincePopulationM:new Float64Array(200).fill(42.125)},
        'globe.effects':{day,nuclearFlights:[{seq:day}],climate:{
            thermal:{width:64,height:32,current:new Uint16Array(2048).fill(day)}
        }}
    }};
    return {kind:'game',msg:{type:'response',requestId:day,payload:nested?{result:{ok:true},status}:status}};
}

test('nested and direct statuses, changed rows, private fields and independent typed data',()=>{
    const send=viewDelta(),recv=viewDelta();
    for(let i=0;i<5;i++){
        const p=frame(i,i%2===0),before=wire.pack(p);
        Object.freeze(views(p));Object.freeze(views(p).shell);
        const packet=send.encode(p);
        assert.equal(wire.pack(p),before);
        if(i){
            const v=views(packet);
            assert.equal(v.shell.countries.changed[0][0],2);
            assert.equal(v.sitroom.currencies.changed.length,1);
            assert.equal(v['globe.visual'].spaceBodies.gcView,1);
            assert.equal(v['globe.visual'].provincePopulationM.gcView,1);
            assert.ok(wire.pack(packet).length<before.length/4);
        }
        const data=copy(packet),result=recv.decode(data);
        assert.deepEqual(result,copy(p));
        assert.equal(wire.pack(result),before);
        assert.equal(wire.pack(data),wire.pack(packet));
        views(result).shell.countries[3].name='edited';
        views(result)['globe.visual'].spaceBodies.moon.data.clear();
        views(result)['globe.visual'].provincePopulationM[0]=NaN;
        views(p).shell.countries[3].sample.fill(42);
    }
});

test('wrong bases and corrupt last fields are rejected before committing any changes',()=>{
    const tx=viewDelta(),rx=viewDelta(),other=viewDelta();
    rx.decode(copy(tx.encode(frame(1))));
    other.decode(copy(viewDelta().encode(frame(7))));
    const p=copy(tx.encode(frame(2)));
    assert.throws(()=>other.decode(p));
    assert.throws(()=>viewDelta().decode(p));
    for(const tamper of [
        (x:any)=>x.base='stale',(x:any)=>x.id='changed',(x:any)=>x.gcView=2,
        (x:any)=>x.changed.push(x.changed[0]),(x:any)=>x.changed[0][0]=-1,
        (x:any)=>x.changed[0][0]='__proto__',(x:any)=>x.changed[0][0]=42,
        (x:any)=>x.changed[0][1].cash=5,(x:any)=>x.changed=null,
        (x:any)=>x.changed[0][1]='a'.repeat(330000)
    ]){
        const broken=copy(p);
        tamper(views(broken)['globe.visual'].bases);
        assert.throws(()=>rx.decode(broken));
    }
    assert.deepEqual(rx.decode(p),copy(frame(2)));
});

test('shape changes and missing views, force, reset and periodic full frames',()=>{
    const tx=viewDelta(),rx=viewDelta();
    const round=(p:any,force=false)=>{
        const packet=tx.encode(p,force);
        assert.deepEqual(rx.decode(copy(packet)),copy(p));
        return views(packet);
    };
    round(frame(1));
    const a=frame(2);delete views(a).sitroom;
    views(a).shell.countries.pop();
    assert.ok(Array.isArray(round(a).shell.countries));
    const b=frame(3);views(b).sitroom.countries.new={x:'changed'};
    assert.ok(!round(b).sitroom.countries.gcView);
    const c=frame(4);views(c).shell.countries.reverse();
    assert.ok(Array.isArray(round(c).shell.countries));
    rx.reset();
    assert.ok(Array.isArray(round(frame(5),true).shell.countries));
    tx.reset();
    assert.ok(Array.isArray(round(frame(6)).shell.countries));
    for(let i=7;i<=70;i++)assert.equal(!!round(frame(i)).shell.countries.gcView,i<70);
});

test('field bounds, unrelated messages and composition with climate',()=>{
    const tx=viewDelta(),rx=viewDelta(),a=climate(),b=climate();
    const unrelated=[{kind:'world',view:frame(1)},{kind:'game',msg:{type:'event',payload:frame(1).msg.payload}},
        {kind:'game',msg:{payload:{snapshot:{}}}},{kind:'game',msg:{payload:{views:{shell:{day:3}}}}}];
    for(const m of unrelated){assert.equal(tx.encode(m),m);assert.equal(rx.decode(m),m)}
    for(let day=1;day<=3;day++){
        const p=frame(day),v=views(p);
        v.shell.countries=Array(2050).fill({key:'A'});
        v['globe.visual'].spaceBodies={body:'x'.repeat(330000)};
        const packet=a.encode(tx.encode(p));
        assert.ok(Array.isArray(views(packet).shell.countries));
        assert.equal(views(packet)['globe.visual'].spaceBodies.gcView,undefined);
        assert.deepEqual(rx.decode(b.decode(copy(packet))),copy(p));
    }
});
