// The native snapshot may exceed the size of one transport packet. Keep a
// small send window and acknowledge only contiguous blocks on this socket.
// Local filenames, slot ids and overwrite decisions never go on the wire.
const {createHash}=require('node:crypto');
const wire=require('./wire.js');
// Saves share the ordered TCP stream with game commands and ping replies.
const blockSize=128*1024;
const binaryBlock=blockSize/4*3;
const maxHeader=768*1024;
const maxBytes=250*1024*1024;
const maximum=256*1024*1024;
const windowSize=2;
const digest=(s:string)=>createHash('sha256').update(s,'utf8').digest('hex');
const invalid=()=>Error('Личная копия получена не полностью. Повторите сохранение.');

function validate(message:any,country:string,header=false){
    const value=message?.payload;
    const parts=value?.artifact?.parts;
    if(message?.type!=='response'||!message.ok||value?.meta?.playerKey!==country ||
       value.meta.nation?.key!==country || !Number.isSafeInteger(value.meta.inGameDay) ||
       !/^solo-[a-f0-9]{32}$/.test(value.meta.campaignId) ||
       !Array.isArray(parts)||parts.length!==8 ||
       !parts.every((p:any)=>header?Number.isSafeInteger(p?.bytes)&&p.bytes>0:
           p?.bytes instanceof ArrayBuffer && p.bytes.byteLength>0))throw invalid();
    const ids=new Set(parts.map((p:any)=>p.id));
    if(!['core','countries','construction','cgetrade','people','finance','transport','statistics']
       .every(id=>ids.has(id)))throw invalid();
}

function sender(message:any,country:string,send:(data:any)=>void,expire:()=>void, rate=0) {
    validate(message,country);
    const {payload}=message,{artifact}=payload,{parts}=artifact;
    const bytes=parts.reduce((sum:number,p:any)=>sum+p.bytes.byteLength,0);
    if(bytes>maxBytes)throw Error('Личная копия занимает '+(bytes/1048576).toFixed(2)+' МиБ. Предел передачи 250 МиБ.');
    // Encode large parts as their blocks enter the window. Keep small saves
    // in one message, and retain support for unusually large metadata.
    const header=wire.pack({...message,payload:{...payload,artifact:{...artifact,
       parts:parts.map((p:any)=>({...p,bytes:p.bytes.byteLength}))}}});
    const encoded=parts.reduce((n:number,p:any)=>n+4*Math.ceil(p.bytes.byteLength/3),0);
    const estimate=encoded+header.length+8*32;
    if(estimate>maximum&&header.length>maxHeader)throw Error('Слишком большое описание личной копии.');
    const split=estimate>blockSize&&header.length<=maxHeader;
    const text=split?header:wire.pack(message);
    const slices:Buffer[]=[];
    const checksum=createHash('sha256').update(text,'utf8');
    if(split)for(const p of parts){
        const data=Buffer.from(p.bytes);
        checksum.update(data);
        for(let i=0;i<data.length;i+=binaryBlock)slices.push(data.subarray(i,i+binaryBlock));
    }
    const hash=checksum.digest('hex');
    const length=split?text.length+bytes:text.length;
    const count=split?1+slices.length:Math.ceil(length/blockSize);
    const requestId=message.requestId;
    let next=0,confirmed=0,timer:any,pace:any,due=0;
    function stop(){clearTimeout(timer);clearTimeout(pace)}
    function fill(){
        stop();
        timer=setTimeout(expire,90000);
        timer.unref();
        while(next<count && next-confirmed<windowSize){
            if(rate&&Date.now()<due){pace=setTimeout(fill,due-Date.now());pace.unref();break}
            const index=next++;
            const body=split?(index?slices[index-1].toString('base64'):text):text.slice(index*blockSize,(index+1)*blockSize);
            if(rate)due=Date.now()+Math.ceil(1000*Buffer.byteLength(body)/(rate*1024));
            send({kind:'save-block',requestId,index,
                ...(index===0?{length,hash,...(split?{parts:true}:{})}:{}),
                text:body});
            if(body.length>blockSize)break; // Send a large metadata header alone.
        }
    }
    function ack(index:number){
        if(index!==confirmed || index>=next)return false;
        confirmed++;
        if(confirmed>=count){stop();return true}
        fill();
        return false;
    }
    function pause(){
        stop();
        timer=setTimeout(expire,120000);
        timer.unref();
    }
    function resume(index:number){
        if(!Number.isInteger(index)||index<confirmed||index>next||index>=count)return false;
        next=confirmed=index;
        fill();return true;
    }
    return {requestId,bytes,fill,ack,stop,pause,resume};
}

function receiver(requestId:number,country:string,expire:()=>void){
    const pieces:string[]=[];
    let size=0,hash='',received=0,timer:any;
    let index=0,part=0,offset=0,split:any,checksum:any;
    function stop(){clearTimeout(timer)}
    function push(packet:any){
        const header=!index&&packet.parts===true;
        if(packet.requestId!==requestId||packet.index!==index||typeof packet.text!=='string'||packet.text.length>(header?maxHeader:blockSize))throw invalid();
        if(!index){
            size=packet.length;
            hash=packet.hash;
            if(!Number.isSafeInteger(size)||size<=0||size>maximum||
               typeof hash!=='string'||!/^[a-f0-9]{64}$/.test(hash))throw invalid();
        }
        if(header){
            let info;
            try{info=wire.unpack(packet.text)}catch{throw invalid()}
            if(info?.requestId!==requestId)throw invalid();
            validate(info,country,true);
            const parts=info.payload.artifact.parts;
            const bytes=parts.reduce((sum:number,p:any)=>sum+p.bytes,0);
            if(bytes>maxBytes||bytes+packet.text.length!==size)throw invalid();
            for(const p of parts)p.bytes=new ArrayBuffer(p.bytes);
            split=info;checksum=createHash('sha256').update(packet.text,'utf8');
            received=packet.text.length;
        }else if(split){
            const target=split.payload.artifact.parts[part]?.bytes;
            if(!target)throw invalid();
            const chunk=Buffer.from(packet.text,'base64');
            if(chunk.length!==Math.min(binaryBlock,target.byteLength-offset)||chunk.toString('base64')!==packet.text)throw invalid();
            new Uint8Array(target,offset,chunk.length).set(chunk);
            checksum.update(chunk);
            offset+=chunk.length;received+=chunk.length;
            if(offset===target.byteLength){part++;offset=0}
        }else{
            if(packet.text.length!==Math.min(blockSize,size-received))throw invalid();
            pieces.push(packet.text);
            received+=packet.text.length;
        }
        index++;
        stop();
        if(received<size){
            timer=setTimeout(expire,90000);
            timer.unref();
            return null;
        }
        if(split){
            if(part!==8||offset||checksum.digest('hex')!==hash)throw invalid();
            return split;
        }
        const text=pieces.join('');
        pieces.length=0;
        if(digest(text)!==hash)throw invalid();
        const result=wire.unpack(text);
        if(result?.requestId!==requestId)throw invalid();
        validate(result,country);
        return result;
    }
    function pause(){
        stop();timer=setTimeout(expire,120000);timer.unref();
    }
    pause(); // Bound the wait for the first block as well as reconnects.
    return {requestId,push,stop,pause,get index(){return index},
        percent:()=>size?Math.floor(received*100/size):0};
}
module.exports={sender,receiver};
