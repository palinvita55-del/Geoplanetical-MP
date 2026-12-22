const {test}=require('node:test');
const assert=require('node:assert/strict');
const {sender,receiver}=require('../web/personal.cts');
const wire=require('../web/wire.js');
const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const fail=()=>assert.fail('transfer expired unexpectedly');
function sample(size=330000){
    const ids=['core','countries','construction','cgetrade','people','finance','transport','statistics'];
    const parts=ids.map((id,i)=>({id,bytes:new Uint8Array(size).fill(i+1).buffer}));
    const meta={playerKey:'643',nation:{key:'643',name:'Россия'},inGameDay:73,campaignId:'solo-'+'f'.repeat(32)};
    return {type:'response',requestId:101,ok:true,payload:{meta,artifact:{parts}}};
}
test('at most two 128 KiB blocks in flight, ordered complete copy, no early result',()=>{
    const source=sample(),blocks:any[]=[];
    const send=sender(source,'643',(b:any)=>blocks.push(wire.unpack(wire.pack(b))),fail);
    const read=receiver(101,'643',fail);
    try{
        send.fill();
        assert.equal(blocks.length,2);
        assert.equal(blocks[0].parts,true);
        assert.equal(send.ack(1),false);
        assert.equal(blocks.length,2);
        let done=false;
        while(blocks.length){
            assert.ok(blocks.length<=2&&!done);
            const next=blocks.shift();
            assert.ok(Buffer.byteLength(next.text)<=128*1024);
            const result=read.push(next);
            done=send.ack(next.index);
            if(!done)assert.equal(result,null);
            else assert.deepEqual(result,source);
        }
        assert.equal(done,true);
    }finally{send.stop();read.stop()}
});
test('resume resends only from the first missing block after a lost ack',()=>{
    const source=sample(),blocks:any[]=[];
    const send=sender(source,'643',(b:any)=>blocks.push(b),fail);
    const read=receiver(101,'643',fail);
    try{
        send.fill();
        assert.equal(read.push(blocks.shift()),null);
        assert.equal(send.ack(0),false);
        assert.equal(read.push(blocks.shift()),null);
        assert.equal(read.index,2);
        blocks.length=0;
        send.pause();read.pause();
        assert.equal(send.resume(0),false);
        assert.equal(send.resume(4),false);
        assert.equal(send.resume(read.index),true);
        assert.deepEqual(blocks.map(b=>b.index),[2,3]);
        let result;
        while(blocks.length){
            const block=blocks.shift();
            result=read.push(block);
            assert.equal(send.ack(block.index),!!result);
        }
        assert.deepEqual(result,source);
        assert.equal(read.percent(),100);
    }finally{send.stop();read.stop()}
});
test('small copies use one block and large metadata travels alone',()=>{
    for(const len of [0,140*1024,800*1024]){
        const source=sample(16),blocks:any[]=[];
        Object.assign(source.payload.meta,{title:'x'.repeat(len)});
        const send=sender(source,'643',(b:any)=>blocks.push(b),fail);
        const read=receiver(101,'643',fail);
        try{
            send.fill();
            if(!len)assert.equal(blocks[0].parts,undefined);
            if(len<=768*1024)assert.equal(blocks.length,1);
            if(len===140*1024)assert.equal(blocks[0].parts,true);
            let result;
            while(blocks.length){
                const block=blocks.shift();
                result=read.push(block);
                assert.equal(send.ack(block.index),!!result);
            }
            assert.deepEqual(result,source);
        }finally{send.stop();read.stop()}
    }
});
test('reject mixed saves, damaged data and different countries',()=>{
    const blocks:any[]=[],source=sample();
    const send=sender(source,'643',(b:any)=>blocks.push(b),fail);
    const read=receiver(101,'643',fail);
    try{
        send.fill();
        assert.throws(()=>read.push(blocks[1]));
        assert.throws(()=>read.push({...blocks[0],requestId:99}));
        assert.throws(()=>read.push({...blocks[0],length:1000000000}));
        assert.throws(()=>sender(source,'804',()=>{},fail));
        const wrongCountry=receiver(101,'804',fail);
        try{assert.throws(()=>wrongCountry.push(blocks[0]),/Личная копия/)}
        finally{wrongCountry.stop()}
        const header=wire.unpack(blocks[0].text);
        header.payload.artifact.parts[0].bytes=-1;
        assert.throws(()=>read.push({...blocks[0],text:wire.pack(header)}),/Личная копия/);
        assert.throws(()=>read.push({...blocks[0],text:'!'+blocks[0].text.slice(1)}),/Личная копия/);
        // A valid Base64 block of the correct length still has to match the digest.
        blocks[1].text='B'+blocks[1].text.slice(1);
        assert.throws(()=>{
            while(blocks.length){
                const block=blocks.shift();
                read.push(block);
                send.ack(block.index);
            }
        },/Личная копия/);
    }finally{send.stop();read.stop()}
});
test('a failed native save restores the host, party, finances and pending negotiations',async()=>{
    const src=fs.readFileSync(path.join(__dirname,'..','web','authority.js'),'utf8');
    const capture=vm.runInNewContext(src+'\ngcPersonalSave',{
        JQe:(w:any)=>({playerControl:w.playerControl,playerKey:w.playerKey,_playerControlRevision:w._playerControlRevision}),
        ZQe:(w:any,p:any)=>Object.assign(w,p),
        Q_:()=>({id:'KPRF'}),bne:()=>[],Fj:'role',
        m1t:(w:any,key:string,control:any)=>{w.playerControl=control;w.playerKey=key;w._playerControlRevision++}
    });
    const party={pol:{playerPartyId:'ER'}};
    const state:any={day:9,playerKey:'643',playerControl:{campaignId:'original'},_playerControlRevision:5,
        countries:new Map([['643',party]]),wars:new Map([['804',{peaceOffers:[{geoCoopAccord:{}},{id:'ai'}]}]]),
        finance:{instruments:{loan:{type:'bank_loan',terms:{name:'original'}}}},guestSeats:[],_playerProvs:[7]};
    const before={...state};
    await assert.rejects(capture({
        requireHealthySession:()=>state,settlePendingDay:async()=>{},
        saveSnapshot:async()=>{
            assert.equal(party.pol.playerPartyId,'KPRF');
            assert.equal(state.wars.get('804').peaceOffers.length,1);
            state.finance.instruments.loan.terms.name='different';
            throw Error('disk mock');
        }
    },{key:'643',party:'KPRF',soloId:'copy',joinedDay:0},{version:1}),/disk mock/);
    for(const key of Object.keys(before))assert.equal(state[key],before[key]);
    assert.equal(party.pol.playerPartyId,'ER');
    assert.equal(state.wars.get('804').peaceOffers.length,2);
    assert.equal(state.finance.instruments.loan.terms.name,'original');
});
