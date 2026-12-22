const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),z=require('node:zlib');
const {markAsUntransferable}=require('node:worker_threads');
const {vault}=require('../web/vault.cts');
const names=['core','countries','construction','cgetrade','people','finance','transport','statistics'];

function temporary(t:any){
    const folder=fs.mkdtempSync(path.join(os.tmpdir(),'coop-archive-'));
    t.after(()=>fs.rmSync(folder,{force:true,recursive:true}));
    return folder;
}
function make(day:number){
    const parts=names.map((id,i)=>{
        const raw=Buffer.alloc(50000,i?i:day);
        const compression=i===1?'zstd':i===2?'deflate':'identity';
        const data=i===1?z.zstdCompressSync(raw):i===2?z.deflateSync(raw):raw;
        return {id,rawBytes:raw.length,compression,bytes:new Uint8Array(data).buffer};
    });
    return {meta:{saveVersion:'1.2.9',campaignId:'test',inGameDay:day},artifact:{parts}};
}
const save=(store:any,day:number)=>store.captureAsync(make(day),[],'test',{},[]);

test('captureAsync freezes inputs at submission, preserves buffers, roles and export format',async(t:any)=>{
    const dir=temporary(t),store=vault(dir);
    const snap=make(5),initial=structuredClone(snap);
    const users=[{name:'A',key:'643',party:'ER'}],settings={period:30},chat=[{text:'OK'}];
    const job=store.captureAsync(snap,users,'Ручная копия',settings,chat);
    assert.deepEqual(snap,initial);
    snap.meta.inGameDay=6;
    new Uint8Array(snap.artifact.parts[0].bytes).fill(42);
    users[0].name='B';settings.period=7;chat.length=0;
    const id=await job;
    assert.match(id,/^[a-f0-9]{64}$/);
    const m=store.read(id);
    assert.deepEqual(m.meta,initial.meta);
    assert.deepEqual(m.players,[{name:'A',key:'643',party:'ER'}]);
    assert.deepEqual(m.settings,{period:30});assert.deepEqual(m.chat,[{text:'OK'}]);
    const loaded=store.load(id);
    assert.equal(loaded.formatVersion,3);
    for(const [i,p] of loaded.parts.entries()){
        const bytes=Buffer.from(p.bytes);
        assert.deepEqual(p.compression==='deflate'?z.inflateSync(bytes):bytes,Buffer.alloc(50000,i?i:5));
    }
    const rows=await store.listAsync();
    assert.deepEqual(rows,store.list());assert.equal(rows[0].pinned,true);
    const dest=vault(path.join(dir,'import'));
    assert.equal(dest.importFile(store.archive(id)),id);
    assert.deepEqual(dest.load(id),loaded);
});

test('consume transfers only explicitly owned native save parts once',async(t:any)=>{
    const store=vault(temporary(t)),snap=make(1);
    const parts=snap.artifact.parts;
    const unrelated=new ArrayBuffer(23);
    parts[5].bytes=parts[4].bytes;
    markAsUntransferable(parts[6].bytes);
    const pooled=Buffer.alloc(5,9);
    const last:any=parts[7];last.bytes=pooled;last.rawBytes=5;
    const job=store.captureAsync({...snap,extra:unrelated,ignored:()=>false},[],'test',{},[],{consume:true});
    assert.ok(parts.slice(0,6).every(p=>!p.bytes.byteLength));
    assert.equal(parts[6].bytes.byteLength,50000);
    assert.equal(unrelated.byteLength,23);
    assert.equal(pooled.length,5);
    const loaded=store.load(await job);
    assert.equal(loaded.parts.length,8);
    assert.deepEqual(loaded.parts[4].bytes,loaded.parts[5].bytes);
    assert.deepEqual(Buffer.from(loaded.parts[7].bytes),pooled);
});

test('same-directory queues serialize rotation across vault instances and recover after errors',async(t:any)=>{
    const dir=temporary(t),one=vault(dir),two=vault(path.join(dir,'.'));
    const saved=one.capture(make(1),[],'test',{},[]);
    one.pin(saved,true);
    const job=save(one,2);
    assert.throws(()=>two.capture(make(3),[],'test',{},[]),/записи/);
    assert.throws(()=>two.pin(saved,false),/записи/);
    const broken=make(3);
    broken.artifact.parts.length=7;
    const bad=assert.rejects(two.captureAsync(broken,[],'test',{},[]),/контрольная точка/);
    const jobs=Array.from({length:8},(_,i)=>save(i%2?one:two,i+4));
    const list=one.listAsync();
    await Promise.all([job,bad,...jobs]);
    const rows=await list;
    assert.deepEqual(rows,two.list());
    assert.equal(rows.length,7);
    assert.ok(rows.some((r:any)=>r.id===saved&&r.pinned));
    for(const row of rows)assert.equal(two.load(row.id).meta.inGameDay,row.day);
    await assert.rejects(one.captureAsync(make(12),[],'test',{invalid:()=>{}},[]));
    two.pin(saved,false);
    assert.ok(await save(one,13));
    assert.equal(one.list().length,6);
    assert.equal(fs.readdirSync(path.join(dir,'checkpoints-v1')).filter((p:string)=>p.endsWith('.part')).length,0);
});

test('a late read reports a retired profile and leaves it closed',async(t:any)=>{
    const folder=path.join(temporary(t),'retired'),store=vault(folder);
    await save(store,1);
    fs.rmSync(folder,{recursive:true});
    await assert.rejects(store.listAsync(),/ENOENT/);
    assert.equal(fs.existsSync(folder),false);
});
