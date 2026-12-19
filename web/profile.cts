const {log:localLog,language}=require('./language.cts');
// Stored only on this computer. Session tickets are never broadcast in a
// lobby, copied to saves, or used to select roles on another host.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const valid=(s:any)=>typeof s==='string' && /^[a-f0-9]{40}$/.test(s);
const createId=()=>crypto.randomBytes(20).toString('hex');
function profile(folder?:string) {
    const file=folder && path.join(folder,'network-v5.json');
    const backup=file?file+'.bak':'',limit=2*1024*1024;
    let data:any,previous:string|undefined,readOnly=false;
    function read(name:string){
       if(fs.statSync(name).size>=limit)throw Error('размер профиля достиг 2 МиБ');
       const text=fs.readFileSync(name,'utf8');
       let value;
       try{value=JSON.parse(text.replace(/^\uFEFF/,''))}catch{throw Error('повреждён JSON')}
       if(!valid(value?.identity))throw Error('неверный идентификатор игрока');
       const rows=(a:any)=>Array.isArray(a)&&a.every(r=>r&&typeof r==='object'&&!Array.isArray(r));
       if(value.recent!==undefined&&!rows(value.recent)||value.campaigns!==undefined&&
           (!rows(value.campaigns)||!value.campaigns.every((c:any)=>rows(c.rows))))throw Error('повреждена история профиля');
       return {text,value};
    }
    if(file){
       try{
          const current=read(file);
          data=current.value;previous=current.text;
       }catch(error:any){
          const absent=error.code==='ENOENT';
          try{
             data=read(backup).value;
             readOnly=!absent;
             localLog(language.t('Не удалось открыть ')+file+' ('+(error.code||language.message(error.message))+language.t('). Используется ')+backup+
               (readOnly?language.t('. Изменения профиля не записываются. Сохраните исходный файл и восстановите его из копии.'):language.t('. Восстанавливаем отсутствующий профиль.')));
          }catch(other:any){
             if(!absent||other.code!=='ENOENT')throw Error(language.t('Не удалось открыть ')+file+' ('+(error.code||language.message(error.message))+
               language.t('). Резервная копия недоступна (')+(other.code||language.message(other.message))+language.t('). Файлы не изменены. Проверьте доступ или восстановите профиль.'));
          }
       }
    }
    data??={identity:createId()};
    data.recent??=[];
    data.campaigns??=[];
    function write(name:string,text:string){
       const tmp=name+'.'+crypto.randomUUID()+'.tmp';
       try{
          fs.writeFileSync(tmp,text,{flag:'wx',mode:0o600});
          fs.renameSync(tmp,name);
       }finally{if(fs.existsSync(tmp))fs.unlinkSync(tmp)}
    }
    function flush(){
       if(!file||readOnly)return;
       try{
         fs.mkdirSync(folder,{recursive:true});
         const next=JSON.stringify(data);
         if(Buffer.byteLength(next)>=limit)throw Error('размер профиля достиг 2 МиБ');
         if(previous===next)return;
         if(previous!==undefined){
            if(read(file).text!==previous)throw Error('профиль изменён другим процессом');
            write(backup,previous);
            write(file,next);
         }else{
            fs.writeFileSync(file,next,{flag:'wx',mode:0o600});
         }
         previous=next;
         if(!fs.existsSync(backup))write(backup,next);
       }catch(error:any){localLog(language.t('Не удалось записать профиль мультиплеера. ')+(error.code||language.message(error.message)))}
    }
    function history(){
       return data.recent.map((r:any)=>({address:r.address,title:r.title,locked:r.locked,
         favorite:!!r.favorite,day:r.day,key:r.key,party:r.party,resume:!!r.ticket && Date.now()-r.time<86400000}));
    }
    function prior(address:string,code?:string){
       return data.recent.find((r:any)=>r.address===address&&(!code||r.code===code));
    }
    function joined(server:any){
       const old=prior(server.address);
       data.recent=[{...server,favorite:!!old?.favorite,time:Date.now()},...data.recent.filter((r:any)=>r.address!==server.address)];
       let count=0;data.recent=data.recent.filter((r:any)=>r.favorite||++count<=6).slice(0,28);
       flush();
    }
    function role(address:string,actor:any){
       const entry=prior(address);
       if(entry && actor?.observer){
          if(!entry.observer||entry.key||entry.party){
             delete entry.key;delete entry.party;entry.observer=true;flush();
          }
       }else if(entry && actor?.key && (entry.key!==actor.key||entry.party!==actor.party||entry.observer)){
          delete entry.observer;entry.key=actor.key;entry.party=actor.party;flush();
       }
    }
    function leave(address:string){
       const entry=prior(address);
       if(entry){delete entry.ticket;flush()}
    }
    function save(meta:any,people:any[]){
       if(!meta?.campaignId || !Number.isInteger(meta.inGameDay))return;
       const rows=people.filter(p=>(p.key||p.observer)&&valid(p.identity)).map(s=>({
         identity:s.identity,name:s.name,host:s.id==='0',rights:s.rights,lead:s.lead,policy:s.policy,
         ...(s.observer?{observer:true}:{key:s.key,party:s.party,observer:false})
       }));
       data.campaigns=[{id:meta.campaignId,date:meta.realDate,day:meta.inGameDay,rows},...data.campaigns].slice(0,96);
       flush();
    }
    function restore(meta:any){
       if(!meta?.campaignId)return [];
       const choices=data.campaigns.filter((c:any)=>c.id===meta.campaignId&&c.day===meta.inGameDay);
       const rows=(choices.find((c:any)=>c.date===meta.realDate)||choices[0])?.rows||[];
       return rows.map((r:any)=>r.observer?{identity:r.identity,name:r.name,observer:true,host:false}:r);
    }
    if(previous===undefined)flush();
    else if(!fs.existsSync(backup)){
       try{write(backup,previous)}
       catch(error:any){localLog(language.t('Не удалось создать резервную копию профиля. ')+(error.code||language.message(error.message)))}
    }
    function favorite(address:string){
       const row=prior(address);if(row){row.favorite=!row.favorite;flush()}
    }
    function refresh(items:any[]){
       // A discovered endpoint may only replace the address for the same invitation.
       let changed=false;
       for(const entry of data.recent){
          const updated=items.find((i:any)=>i.code===entry.code&&i.compatible&&i.title===entry.title);
          if(updated&&updated.address!==entry.address&&!prior(updated.address)){entry.address=updated.address;changed=true}
       }
       if(changed)flush();
    }
    return {folder,favorite,refresh,identity:data.identity,history,prior,joined,role,leave,save,restore,
      clear:()=>{data.recent=data.recent.filter((r:any)=>r.favorite);flush()}};
}
module.exports={profile,valid};
