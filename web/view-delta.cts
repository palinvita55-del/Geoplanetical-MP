// Per ordered link, after sync.filterViews. Never cache mutable views or
// choose a property name from a peer. Missing views leave this history alone.
const wire=require('./wire.js'),{hash}=require('node:crypto');
const groups:Record<string,string[]>={
    shell:['countries'],sitroom:['countries','currencies'],hud:['currencies'],
    'globe.visual':['spaceBodies','countries','plants','fields','bases','provincePopulationM','provinceClaims','construction']
};
const rowFields=new Set(['countries','currencies','plants','fields','bases']);
const maxLength=320*1024,maxRows=2048;
type State={text:string,id:string,age:number,keys?:string[],rows?:string[]};
const invalid=():never=>{throw Error('Не удалось восстановить данные карты. Требуется синхронизация.')};
const join=(array:boolean,keys:string[],rows:string[])=>array?'['+rows.join(',')+']':
    '{'+keys.map((k,i)=>JSON.stringify(k)+':'+rows[i]).join(',')+'}';

function capture(value:any,byRow:boolean):State|undefined{
    let keys:string[]|undefined,rows:string[]|undefined,text:string;
    const array=Array.isArray(value);
    if(byRow&&(array||value&&Object.getPrototypeOf(value)===Object.prototype)){
        // Serialize a row once. The assembled text has the same order and
        // typed-value tags as wire.pack(value) for dense arrays and records.
        keys=Object.keys(value);
        if(keys.length>maxRows||array&&(keys.length!==value.length||keys.some((k,i)=>k!==String(i))))return;
        rows=keys.map(k=>wire.pack(value[k]));
        if(rows.some(r=>r===undefined))return;
        text=join(array,keys,rows);
    }else text=wire.pack(value);
    if(!text||text.length<512||text.length>maxLength)return;
    return {text,id:hash('sha256',text,'base64url'),age:0,keys,rows};
}

function encodeField(old:State,state:State,value:any){
    const patch={gcView:1,base:old.id,id:state.id};
    if(state.text===old.text)return patch;
    const {keys,rows}=state;
    if(!keys||!rows||!old.rows||old.keys?.length!==keys.length||
        old.text[0]!==state.text[0]||keys.some((k,i)=>old.keys![i]!==k))return;
    const changed:any[]=[];
    let size=160;
    for(let i=0;i<rows.length;i++){
        if(rows[i]===old.rows[i])continue;
        size+=rows[i].length+10;
        if(size>state.text.length*.7)return;
        changed.push([i,value[keys[i]]]);
    }
    return {...patch,changed};
}

function decodeField(old:State|undefined,patch:any){
    if(!old||patch.gcView!==1||patch.base!==old.id||typeof patch.id!=='string')return invalid();
    if(!Object.hasOwn(patch,'changed')){
        if(patch.id!==old.id)return invalid();
        return {state:old,value:wire.unpack(old.text)};
    }
    const changes=patch.changed,keys=old.keys,rows=old.rows?.slice();
    if(!keys||!rows||!Array.isArray(changes)||!changes.length||changes.length>keys.length)return invalid();
    let last=-1;
    for(const pair of changes){
        if(!Array.isArray(pair)||pair.length!==2||!Number.isInteger(pair[0])||
            pair[0]<=last||pair[0]>=keys.length)return invalid();
        last=pair[0];
        rows[last]=wire.pack(pair[1]);
        if(!rows[last]||rows[last].length>maxLength)return invalid();
    }
    const text=join(old.text[0]==='[',keys,rows);
    if(text.length>maxLength||hash('sha256',text,'base64url')!==patch.id)return invalid();
    return {state:{text,id:patch.id,keys,rows,age:0},value:wire.unpack(text)};
}

function viewDelta(){
    let sent=new Map<string,State>(),received=new Map<string,State>();
    function transform(packet:any,reading:boolean,force=false){
        if(force)sent.clear();
        if(packet?.kind!=='game'||packet.msg?.type==='event')return packet;
        const payload=packet.msg?.payload,status=payload?.status??payload,views=status?.views;
        if(!views)return packet;
        const next=new Map(reading?received:sent);
        let output:any;
        for(const [name,fields] of Object.entries(groups)){
            const view=views[name];
            if(!view)continue;
            for(const field of fields){
                if(!Object.hasOwn(view,field))continue;
                const key=name+'/'+field,old=next.get(key),value=view[field];
                let replacement;
                if(reading&&value&&Object.hasOwn(value,'gcView')){
                    const result=decodeField(old,value);
                    next.set(key,result.state);
                    replacement=result.value;
                }else{
                    const state=capture(value,rowFields.has(field));
                    if(!state){next.delete(key);continue}
                    if(!reading&&old&&old.age<63)replacement=encodeField(old,state,value);
                    if(replacement)state.age=old!.age+1;
                    next.set(key,state);
                }
                if(replacement===undefined)continue;
                output??={...views};
                if(output[name]===view)output[name]={...view};
                output[name][field]=replacement;
            }
        }
        if(reading)received=next;
        else sent=next;
        if(!output)return packet;
        const updated={...status,views:output};
        return {...packet,msg:{...packet.msg,payload:payload===status?updated:{...payload,status:updated}}};
    }
    return {reset(){sent.clear();received.clear()},
        encode:(packet:any,force=false)=>transform(packet,false,force),
        decode:(packet:any)=>transform(packet,true)};
}
module.exports={viewDelta};
