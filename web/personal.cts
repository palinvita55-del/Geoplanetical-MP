// The native snapshot may exceed the size of one transport packet. Keep a
// small send window and acknowledge only contiguous blocks on this socket.
// Local filenames, slot ids and overwrite decisions never go on the wire.
const {createHash}=require('node:crypto');
const wire=require('./wire.js');
const blockSize=768*1024;
const maximum=256*1024*1024;
const windowSize=3;
const digest=(s:string)=>createHash('sha256').update(s,'utf8').digest('hex');
const invalid=()=>Error('Личная копия получена не полностью. Повторите сохранение.');

function validate(message:any,country:string){
    const value=message?.payload;
    const parts=value?.artifact?.parts;
    if(message?.type!=='response'||!message.ok||value?.meta?.playerKey!==country ||
       value.meta.nation?.key!==country || !Number.isSafeInteger(value.meta.inGameDay) ||
       !/^solo-[a-f0-9]{32}$/.test(value.meta.campaignId) ||
       !Array.isArray(parts)||parts.length!==8 ||
       !parts.every((p:any)=>p?.bytes instanceof ArrayBuffer && p.bytes.byteLength>0))throw invalid();
    const ids=new Set(parts.map((p:any)=>p.id));
    if(!['core','countries','construction','cgetrade','people','finance','transport','statistics']
       .every(id=>ids.has(id)))throw invalid();
}

function sender(message:any,country:string,send:(data:any)=>void,expire:()=>void, rate=0) {
    validate(message,country);
    const text=wire.pack(message);
    if(text.length>maximum)throw Error('Размер личного сохранения превышает лимит передачи.');
    const hash=digest(text);
    const requestId=message.requestId;
    let next=0,confirmed=0,timer:any,pace:any,due=0;
    function stop(){clearTimeout(timer);clearTimeout(pace)}
    function fill(){
        stop();
        timer=setTimeout(expire,90000);
        timer.unref();
        while(next*blockSize<text.length && next-confirmed<windowSize){
            if(rate&&Date.now()<due){pace=setTimeout(fill,due-Date.now());pace.unref();break}
            due=Date.now()+Math.ceil(1000*blockSize/(rate*1024||1));
            const index=next++;
            send({kind:'save-block',requestId,index,
                ...(index===0?{length:text.length,hash}:{}),
                text:text.slice(index*blockSize,(index+1)*blockSize)});
        }
    }
    function ack(index:number){
        if(index!==confirmed || index>=next)return false;
        confirmed++;
        if(confirmed*blockSize>=text.length){stop();return true}
        fill();
        return false;
    }
    function pause(){
        stop();
        timer=setTimeout(expire,120000);
        timer.unref();
    }
    function resume(index:number){
        if(!Number.isInteger(index)||index<confirmed||index>next||index*blockSize>=text.length)return false;
        next=confirmed=index;
        fill();return true;
    }
    return {requestId,fill,ack,stop,pause,resume};
}

function receiver(requestId:number,country:string,expire:()=>void){
    const pieces:string[]=[];
    let size=0,hash='',received=0,timer:any;
    function stop(){clearTimeout(timer)}
    function push(packet:any){
        if(packet.requestId!==requestId||packet.index!==pieces.length||typeof packet.text!=='string')throw invalid();
        if(!pieces.length){
            size=packet.length;
            hash=packet.hash;
            if(!Number.isSafeInteger(size)||size<=0||size>maximum||
               typeof hash!=='string'||!/^[a-f0-9]{64}$/.test(hash))throw invalid();
        }
        if(packet.text.length!==Math.min(blockSize,size-received))throw invalid();
        pieces.push(packet.text);
        received+=packet.text.length;
        stop();
        if(received<size){
            timer=setTimeout(expire,90000);
            timer.unref();
            return null;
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
    return {requestId,push,stop,pause,get index(){return pieces.length},
        percent:()=>size?Math.floor(received*100/size):0};
}
module.exports={sender,receiver};
