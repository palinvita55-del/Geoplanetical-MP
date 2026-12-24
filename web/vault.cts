const {log:localLog,language}=require('./language.cts');
// Content-addressed native save parts. The manifest is committed last.
// Never trust a path, slot id or compressed byte count from a peer.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),z=require('node:zlib');
const background=require('./archive.cts');
const {isMarkedAsUntransferable}=require('node:worker_threads');
const ids=['core','countries','construction','cgetrade','people','finance','transport','statistics'];
// Keep native versions intact. The game validates the old schema when booting.
const saveVersions=new Set(['1.2.7','1.2.8','1.2.9','1.3.0']);
const digest=(x:any)=>crypto.hash('sha256',x);
const valid=(s:any)=>typeof s==='string'&&/^[0-9a-f]{64}$/.test(s);
const requireValid=(v:any)=>{if(!v)throw Error('Повреждена контрольная точка. Загрузка отменена.')};
const chunk=192*1024;
function verify(m:any){
    requireValid(m?.format===1&&saveVersions.has(m.meta?.saveVersion)&&Number.isSafeInteger(m.meta.inGameDay)&&
       typeof m.meta.campaignId==='string'&&Array.isArray(m.parts)&&m.parts.length===8&&
       Array.isArray(m.players)&&m.players.length<=8&&m.players.every((p:any)=>typeof p.name==='string'&&typeof p.party!=='object')&&
       ids.every(id=>m.parts.some((p:any)=>p.id===id)));
    let raw=0,total=0;
    for(const p of m.parts){
        requireValid(valid(p.hash)&&Number.isSafeInteger(p.size)&&p.size>0&&Number.isSafeInteger(p.rawBytes)&&p.rawBytes>0&&
          ['identity','zstd','deflate'].includes(p.compression));
        total+=p.size;raw+=p.rawBytes;
    }
    requireValid(raw<=640*1024*1024&&total<=250*1024*1024&&JSON.stringify(m).length<500000);
}
function vault(folder:string,create=true){
    const dir=path.join(folder,'checkpoints-v1');
    if(create)fs.mkdirSync(dir,{recursive:true});
    const ensureIdle=()=>background.ensureIdle(folder);
    const listAsync=()=>background.run(folder);
    const loc=(hash:string,ext='.bin')=>{requireValid(valid(hash));return path.join(dir,hash+ext)};
    const tmp=()=>path.join(dir,crypto.randomUUID()+'.part');
    function discard(t:string){
        try{fs.rmSync(t,{force:true})}
        catch(error:any){localLog(language.t('Не удалось убрать временный файл контрольной точки · ')+error.code)}
    }
    function write(file:string,bytes:any,append?:(t:string)=>void){
        const t=tmp();
        try{
            fs.writeFileSync(t,bytes,{flag:'wx',mode:0o600});
            append?.(t);
            fs.renameSync(t,file);
        }catch(error:any){
            if(error.code!=='EEXIST')discard(t);
            throw error;
        }
    }
    function has(p:any){
        try{return fs.statSync(loc(p.hash)).size===p.size&&digest(fs.readFileSync(loc(p.hash)))===p.hash}catch{return false}
    }
    function read(id:string){
        const bytes=fs.readFileSync(loc(id,'.json'));requireValid(digest(bytes)===id);
        const m=JSON.parse(bytes.toString());verify(m);return m;
    }
    // Apply this default to old manual checkpoints too. An explicit local
    // override survives import, without changing the manifest or its hash.
    function pinned(id:string,m:any){
        try{return fs.readFileSync(loc(id,'.pin'),'utf8')!=='0'}
        catch(error:any){
            if(error.code!=='ENOENT')throw error;
            return m.title==='Ручная копия';
        }
    }
    function list(){
        const rows:any[]=[];
        for(const file of fs.readdirSync(dir).filter((n:string)=>/^[a-f0-9]{64}\.json$/.test(n))){
            const id=file.slice(0,64);
            try{
                const m=read(id);
                const players=m.players.map(({name,key,party,lead,observer}:any)=>({name,key,party,lead,observer}));
                rows.push({id,date:m.created,day:m.meta.inGameDay,gameDate:m.meta.inGameDate,country:m.meta.playerKey,
                    title:m.title,pinned:pinned(id,m),players});
            }catch{rows.push({id,broken:true,date:0})}
        }
        return rows.sort((a,b)=>b.date-a.date);
    }
    function commit(m:any){
        verify(m);requireValid(m.parts.every(has));
        const text=JSON.stringify(m),id=digest(text);
        write(loc(id,'.json'),text);
        // A locked old file must not turn a committed save into a failed one.
        try{rotate(m,id)}
        catch(error:any){localLog(language.t('Контрольная точка записана. Не удалось завершить очистку архива · ')+(error.code||language.message(error.message)))}
        return id;
    }
    function rotate(m:any,id:string){
        // Keep six unpinned copies per campaign and native version. The first
        // days after an upgrade must not evict snapshots usable on rollback.
        const items=list(),keep=new Set();let seen=0;
        if(!items.some(r=>r.broken)){
            for(const r of items){
                const row=read(r.id);
                if(!r.pinned&&row.meta.campaignId===m.meta.campaignId&&
                   row.meta.saveVersion===m.meta.saveVersion&&++seen>6&&r.id!==id){
                    fs.unlinkSync(loc(r.id,'.json'));
                    if(row.title==='Ручная копия')fs.unlinkSync(loc(r.id,'.pin'));
                    continue;
                }
                for(const p of row.parts)keep.add(p.hash);
            }
            for(const name of fs.readdirSync(dir))if(/^[a-f0-9]{64}\.bin$/.test(name)&&!keep.has(name.slice(0,64))){
                try{fs.unlinkSync(loc(name.slice(0,64)))}catch{}
            }
        }
    }
    function capture(snapshot:any,players:any[],title:string,settings:any,chat:any[]){
        ensureIdle();
        const payloads=new Map();
        const parts=snapshot.artifact.parts.map(({id,rawBytes,compression,bytes}:any)=>{
            const data=Buffer.from(bytes),hash=digest(data);payloads.set(hash,data);
            return {id,rawBytes,compression,hash,size:data.length};
        });
        const m={format:1,meta:snapshot.meta,parts,players,title,created:Date.now(),settings,chat};
        verify(m);
        for(const p of parts)if(!has(p))write(loc(p.hash),payloads.get(p.hash));
        return commit(m);
    }
    // The local game may still need the very same buffers for its .gsav.
    // Only one-shot checkpoints may give up ownership of native ArrayBuffers.
    async function captureAsync(snapshot:any,players:any[],title:string,settings:any,chat:any[],options:{consume?:boolean}={}):Promise<string>{
        const transfer=new Set<ArrayBuffer>();
        const parts=snapshot.artifact.parts.map(({id,rawBytes,compression,bytes}:any)=>{
            if(options.consume===true&&bytes instanceof ArrayBuffer&&!isMarkedAsUntransferable(bytes))transfer.add(bytes);
            return {id,rawBytes,compression,bytes};
        });
        const input={meta:snapshot.meta,artifact:{parts}};
        return background.run(folder,[input,players,title,settings,chat],[...transfer]);
    }
    function readPart(p:any){
        const file=loc(p.hash);
        requireValid(fs.statSync(file).size===p.size);
        const bytes=fs.readFileSync(file);
        requireValid(bytes.length===p.size&&digest(bytes)===p.hash);
        return bytes;
    }
    function load(id:string){
        const m=read(id);
        const parts=m.parts.map((p:any)=>{
            const b=readPart(p);
            // The last three parts carry the engine's own deflate codecs.
            if(p.compression==='deflate')return {id:p.id,rawBytes:p.rawBytes,bytes:b.buffer.slice(b.byteOffset,b.byteOffset+b.length),compression:'deflate'};
            const raw=p.compression==='zstd'?z.zstdDecompressSync(b,{maxOutputLength:p.rawBytes}):b;
            requireValid(raw.length===p.rawBytes);
            return {id:p.id,rawBytes:p.rawBytes,bytes:raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.length),compression:'identity'};
        });
        return {meta:m.meta,parts,formatVersion:3};
    }
    function pin(id:string,keep:boolean){
        ensureIdle();
        const m=read(id),file=loc(id,'.pin');
        if(keep||m.title==='Ручная копия')write(file,keep?'1':'0');
        else if(fs.existsSync(file))fs.unlinkSync(file);
    }
    function archive(id:string){
        ensureIdle();
        const m=read(id);
        const bytes=Buffer.from(JSON.stringify(m)),size=Buffer.alloc(4);size.writeUInt32BE(bytes.length);
        const name=path.join(dir,'Coop-'+id.slice(0,12)+'.gcpack');
        write(name,Buffer.concat([Buffer.from('GCP1'),size,bytes]),t=>{
            for(const p of m.parts)fs.appendFileSync(t,readPart(p));
        });
        return name;
    }
    function importFile(name:string){
        ensureIdle();
        requireValid(fs.statSync(name).size<=252*1024*1024);
        const bytes=fs.readFileSync(name);requireValid(bytes.length>=8&&bytes.toString('ascii',0,4)==='GCP1');
        let offset=8+bytes.readUInt32BE(4);requireValid(offset<bytes.length&&offset<2000000);
        const m=JSON.parse(bytes.toString('utf8',8,offset));verify(m);
        // Check the whole file before placing any of its chunks in the vault.
        const payloads=new Map();
        for(const p of m.parts){
            const part=bytes.subarray(offset,offset+p.size);offset+=p.size;
            requireValid(part.length===p.size&&digest(part)===p.hash);
            payloads.set(p.hash,part);
        }
        requireValid(offset===bytes.length);
        for(const p of m.parts)if(!has(p))write(loc(p.hash),payloads.get(p.hash));
        return commit(m);
    }
    function block(m:any,index:number,offset:number){
        requireValid(Number.isSafeInteger(index)&&Number.isSafeInteger(offset)&&index>=0&&index<8&&offset>=0&&offset<m.parts[index].size&&offset%chunk===0);
        const p=m.parts[index],file=fs.openSync(loc(p.hash),'r');
        try{
            const data=Buffer.alloc(Math.min(chunk,p.size-offset));
            requireValid(fs.readSync(file,data,0,data.length,offset)===data.length);return data.toString('base64');
        }finally{fs.closeSync(file)}
    }
    function receive(m:any){
        ensureIdle();
        verify(m);
        let index=0,offset=0,t='';
        const abort=()=>{if(t)discard(t);t=''};
        function next(){
            ensureIdle();
            while(index<8&&!offset&&has(m.parts[index]))index++;
            if(index===8)return {done:commit(m)};
            return {index,offset};
        }
        function push(b:any){
            ensureIdle();
            const p=m.parts[index];
            requireValid(p&&index===b.index&&offset===b.offset&&typeof b.data==='string'&&b.data.length<=chunk*2);
            const bytes=Buffer.from(b.data,'base64');requireValid(bytes.length===Math.min(chunk,p.size-offset));
            if(!offset)t=tmp();
            fs.appendFileSync(t,bytes,{flag:offset?'a':'wx'});offset+=bytes.length;
            if(offset===p.size){
                requireValid(digest(fs.readFileSync(t))===p.hash);fs.renameSync(t,loc(p.hash));t='';index++;offset=0;
            }
            return next();
        }
        return {next,push,abort};
    }
    return {read,list,listAsync,load,pin,capture,captureAsync,archive,importFile,block,receive};
}
module.exports={vault,verify};
