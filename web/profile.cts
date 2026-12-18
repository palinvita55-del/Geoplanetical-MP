// Stored only on this computer. Session tickets are never broadcast in a
// lobby, copied to saves, or used to select roles on another host.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const valid=(s:any)=>typeof s==='string' && /^[a-f0-9]{40}$/.test(s);
const createId=()=>crypto.randomBytes(20).toString('hex');
function profile(folder?:string) {
    const file=folder && path.join(folder,'network-v5.json');
    let data:any={};
    try{
       if(file && fs.statSync(file).size<2*1024*1024)data=JSON.parse(fs.readFileSync(file,'utf8'));
    }catch{}
    if(!valid(data?.identity))data={identity:createId()};
    if(!Array.isArray(data.recent))data.recent=[];
    if(!Array.isArray(data.campaigns))data.campaigns=[];
    function flush(){
       if(!file)return;
       try{
         fs.mkdirSync(folder,{recursive:true});
         const tmp=file+'.'+process.pid+'.tmp';
         fs.writeFileSync(tmp,JSON.stringify(data),{mode:0o600});
         fs.renameSync(tmp,file);
       }catch{console.error('Не удалось записать профиль мультиплеера.')}
    }
    function history(){
       return data.recent.map((r:any)=>({address:r.address,title:r.title,locked:r.locked,
         day:r.day,key:r.key,party:r.party,resume:!!r.ticket && Date.now()-r.time<86400000}));
    }
    function prior(address:string,code?:string){
       return data.recent.find((r:any)=>r.address===address&&(!code||r.code===code));
    }
    function joined(server:any){
       data.recent=[{...server,time:Date.now()},...data.recent.filter((r:any)=>r.address!==server.address)].slice(0,6);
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
         identity:s.identity,name:s.name,host:s.id==='0',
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
    flush();
    return {identity:data.identity,history,prior,joined,role,leave,save,restore,
      clear:()=>{data.recent=[];flush()}};
}
module.exports={profile,valid};
