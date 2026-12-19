// Lossless climate fields in ordered game responses. No transforms on the
// authoritative view cache, game events, saves or other clients' private data.
const z = require('node:zlib');
const {hash} = require('node:crypto');

type Base = {bytes:Buffer, id:string, age:number};
type Field = {
    key:string, parent?:string, name:string, width:number, channels:number,
    reference?:boolean, monthly?:boolean
};
const fields:Field[] = [
    {key:'temperature', parent:'thermal', name:'current', width:2, channels:1},
    {key:'weather', parent:'thermal', name:'weather', width:1, channels:3},
    {key:'surface', parent:'surface', name:'current', width:1, channels:4},
    {key:'wind', parent:'wind', name:'current', width:1, channels:2},
    {key:'normal', reference:true, name:'monthlyNormal', width:2, channels:1, monthly:true},
    {key:'soil', reference:true, name:'monthlyNormalSoil', width:1, channels:1, monthly:true},
    {key:'p95', reference:true, name:'monthlyTmaxP95', width:2, channels:1, monthly:true},
    {key:'land', reference:true, name:'landFraction', width:1, channels:1}
];
const maxCells = 256*128, keyInterval = 64;
const compressOptions = {params:{[z.constants.ZSTD_c_compressionLevel]:3,[z.constants.ZSTD_c_checksumFlag]:1}};
const digest=(bytes:Buffer)=>hash('sha256',bytes,'base64url');
function invalid():never {throw Error('Повреждены климатические данные. Требуется синхронизация.')}
function cells(layer:any){
    const w=layer?.width,h=layer?.height;
    return Number.isInteger(w)&&Number.isInteger(h)&&w>0&&h>0&&w*h<=maxCells?w*h:0;
}

// At most one immutable compressed string per public field for the whole
// process. With identical content and base, every recipient gets the same
// bytes. No seat information, simulation buffers or mutable views are shared.
const recent = new Map<string,{id:string,base:string,data:string|null}>();
function pack(f:Field, raw:Buffer, id:string, prev?:Base){
    const base=prev?.id||'';
    const cached=recent.get(f.key);
    if(cached?.id===id&&cached.base===base)return cached.data;
    const stride=f.width*f.channels, count=raw.length/stride;
    const buf=Buffer.allocUnsafe(raw.length);
    // Split the halves of 16-bit samples and interleaved byte channels.
    for(let k=0;k<stride;k++){
        let at=k*count;
        if(prev)for(let i=k;i<raw.length;i+=stride)buf[at++]=raw[i]^prev.bytes[i];
        else for(let i=k;i<raw.length;i+=stride)buf[at++]=raw[i];
    }
    const zipped=z.zstdCompressSync(buf,compressOptions);
    // The following JSON and zlib transport need room for the descriptor.
    const data=zipped.length+160<raw.length?zipped.toString('base64'):null;
    recent.set(f.key,{id,base,data});
    return data;
}

function unpack(f:Field, v:any, size:number, prev?:Base){
    if(!size||v?.gcClimate!==1||v.key!==f.key||v.bytes!==size||
       typeof v.id!=='string'||v.id.length!==43||typeof v.base!=='string'||
       (v.base!==''&&(!prev||prev.id!==v.base||prev.bytes.length!==size))||
       typeof v.data!=='string'||!v.data.length||v.data.length>4*Math.ceil(size/3))invalid();
    const zipped=Buffer.from(v.data,'base64');
    if(zipped.toString('base64')!==v.data)invalid();
    const buf=z.zstdDecompressSync(zipped,{
        maxOutputLength:size,params:{[z.constants.ZSTD_d_windowLogMax]:20}
    });
    if(buf.length!==size)invalid();
    const raw=Buffer.allocUnsafe(size);
    const stride=f.width*f.channels,count=size/stride;
    for(let k=0;k<stride;k++){
        let at=k*count;
        if(v.base)for(let i=k;i<size;i+=stride)raw[i]=buf[at++]^prev!.bytes[i];
        else for(let i=k;i<size;i+=stride)raw[i]=buf[at++];
    }
    if(digest(raw)!==v.id)invalid();
    return raw;
}

function climate(){
    let sent=new Map<string,Base>(),received=new Map<string,Base>();
    function reset(){sent.clear();received.clear()}
    function transform(packet:any, reading:boolean, force=false){
        if(force)sent.clear();
        if(packet?.kind!=='game'||packet.msg?.type==='event')return packet;
        const payload=packet.msg?.payload;
        const status=payload?.status??payload;
        const views=status?.views;
        const effects=views?.['globe.effects'], layer=effects?.climate;
        const reference=views?.['globe.climateReference'];
        if(!layer&&!reference)return packet;
        // Never advance the receive history if any field in this packet fails.
        const bases=reading?received:sent;
        const next=new Map(bases);
        let dynamic:any, fixed:any;
        for(const f of fields){
            const obj=f.reference?reference:layer?.[f.parent!];
            const value=obj?.[f.name];
            if(value==null)continue;
            const grid=f.reference?reference:layer?.thermal;
            const size=cells(grid)*f.width*f.channels*(f.monthly?(grid?.months===12?12:0):1);
            const Typed=f.width===2?Uint16Array:Uint8Array;
            const old=bases.get(f.key);
            const prev=old&&old.bytes.length===size?old:undefined;
            let replacement;
            if(reading&&!(value instanceof Typed)){
                const raw=unpack(f,value,size,prev);
                if(!f.reference)next.set(f.key,{id:value.id,bytes:raw,age:0});
                // The consumer owns its output. Never expose the XOR history.
                const array=new Typed(size/f.width);
                new Uint8Array(array.buffer).set(raw);
                replacement=array;
            }else{
                // Plain fields remain valid key frames (e.g. incompressible data).
                if(!(value instanceof Typed)||!size||value.byteLength!==size){
                    if(reading)invalid();
                    next.delete(f.key);
                    continue;
                }
                if(reading&&f.reference)continue;
                const raw=Buffer.from(value.buffer,value.byteOffset,size);
                const id=digest(raw);
                const base=prev&&prev.age<keyInterval-1?prev:undefined;
                const data=reading?null:pack(f,raw,id,base);
                if(!f.reference)next.set(f.key,{id,bytes:Buffer.from(raw),age:data&&base?base.age+1:0});
                if(!data)continue;
                replacement={gcClimate:1,key:f.key,bytes:size,id,base:base?.id||'',data};
            }
            if(f.reference){
                fixed??={...reference};
                fixed[f.name]=replacement;
            }else{
                dynamic??={...layer};
                const parent=f.parent!;
                if(dynamic[parent]===obj)dynamic[parent]={...obj};
                dynamic[parent][f.name]=replacement;
            }
        }
        if(reading)received=next;
        else sent=next;
        if(!dynamic&&!fixed)return packet;
        const output={...views};
        if(dynamic)output['globe.effects']={...effects,climate:dynamic};
        if(fixed)output['globe.climateReference']=fixed;
        const updated={...status,views:output};
        return {...packet,msg:{...packet.msg,payload:payload===status?updated:{...payload,status:updated}}};
    }
    return {reset,encode:(packet:any,force=false)=>transform(packet,false,force),
        decode:(packet:any)=>transform(packet,true)};
}
module.exports={climate};
