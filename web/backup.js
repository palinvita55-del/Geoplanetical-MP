// The normal local game API writes each backup as a standalone .gsav.
function coopBackups({room,announce}){
  const key='geoplanetical-coop.backups.v5';
  let data={},running=false,session=null,day=0,stamp=0,from=0,nextRetry=0;
  let changed=()=>{};
  try{data=JSON.parse(localStorage.getItem(key))||{}}catch{}
  const persist=()=>{try{localStorage.setItem(key,JSON.stringify(data))}catch{}};
  const interval=()=>[0,7,30,90].includes(data.interval)?data.interval:30;
  const owner=()=>room().mode==='host'&&room().live&&room().link;
  function tick(info){
    if(!owner()||!info){session=null;return}
    const sim=window.__geo?.getSim?.();
    if(!sim)return;
    day=info.day;
    if(sim!==session){session=sim;stamp=Date.now();from=day;nextRetry=0}
    if(!interval()||running||Date.now()<nextRetry||day<=from)return;
    if(day-from>=interval()||Date.now()-stamp>=600000)void capture();
  }
  async function capture(){
    const sim=window.__geo?.getSim?.();
    if(!sim||!owner()||running)return;
    running=true;changed();
    try{
      const api=window.desktop.saves;
      const snap=await sim.saveSnapshot();
      if(!owner()||sim!==window.__geo?.getSim?.())return;
      const meta=snap.meta;
      const name='Coop-D'+meta.inGameDay+'-'+crypto.randomUUID().slice(0,8);
      const result=await api.write(name,snap.artifact,meta,{overwrite:false,collisionPolicy:'unique-name'});
      if(!result?.ok)throw Error('Не удалось записать резервную копию.');
      from=meta.inGameDay;stamp=Date.now();
      data.last=result.id||name;
      announce('Резервная копия готова · '+data.last);
      persist();
      // Retire only auto-generated slots whose original size and timestamp
      // still match. Renamed or overwritten slots belong to the user.
      const list=await api.list();
      if(!list?.ok)return;
      const keep=Array.isArray(data.slots)?data.slots:[];
      const fresh=list.saves.find(s=>s.id===data.last);
      if(!fresh||!/^Coop-D\d+-[a-f0-9]{8}$/.test(fresh.id))return;
      const slots=[{id:fresh.id,mtime:fresh.mtime,bytes:fresh.bytes,campaign:meta.campaignId},...keep];
      let count=0;
      data.slots=[];
      for(const row of slots){
        if(!/^Coop-D\d+-[a-f0-9]{8}$/.test(row.id))continue;
        const entry=list.saves.find(s=>s.id===row.id&&s.mtime===row.mtime&&s.bytes===row.bytes&&s.campaignId===row.campaign);
        if(!entry)continue;
        if(row.campaign!==meta.campaignId||++count<=3||!Number.isFinite(row.mtime)||!Number.isFinite(row.bytes))data.slots.push(row);
        else if(!(await api.remove(row.id,{mtime:row.mtime,bytes:row.bytes}))?.ok)data.slots.push(row);
      }
      persist();
    }catch(error){
       nextRetry=Date.now()+60000;
       announce('Ошибка резервного копирования. '+String(error.message).slice(0,130));
    }finally{running=false;changed()}
  }
  return {tick,capture,interval,
    configure(n){data.interval=n;from=day;stamp=Date.now();persist()},
    render(fn){changed=fn;fn()},
    label:()=>running?'Записываем…':data.last?'Последняя копия · '+data.last:'Копии доступны в меню загрузки',
    busy:()=>running};
}
