// The normal local game API writes each backup as a standalone .gsav.
function coopBackups({room,announce,t=s=>s,i18n={message:s=>s}}){
  const key='geoplanetical-coop.backups.v5';
  let data={},running=false,session=null,day=0,stamp=0,from=0,nextRetry=0;
  let changed=()=>{};
  try{
    const saved=JSON.parse(localStorage.getItem(key));
    if(saved&&typeof saved==='object'&&!Array.isArray(saved))data=saved;
  }catch{}
  const persist=()=>{try{localStorage.setItem(key,JSON.stringify(data))}catch{
    announce(t('Не удалось записать настройки и список резервных копий. Проверьте копии в меню загрузки.'));
  }};
  const interval=()=>[0,7,30,90].includes(data.interval)?data.interval:30;
  const owner=()=>room().mode==='host'&&room().live&&room().link;
  function tick(info){
    if(!owner()||!info){session=null;return}
    const sim=window.__geo?.getSim?.();
    if(!sim)return;
    day=info.day;
    if(sim!==session){session=sim;stamp=Date.now();from=day;nextRetry=0}
    if(!interval()||running||Date.now()<nextRetry||day<=from)return;
    if(day-from>=interval()||Date.now()-stamp>=600000)void capture(true);
  }
  async function capture(automatic=false){
    const sim=window.__geo?.getSim?.();
    if(!sim||!owner()||running)return;
    let written=false;
    running=true;changed();
    try{
      const api=window.desktop.saves;
      const snap=await sim.saveSnapshot();
      if(!owner()||sim!==window.__geo?.getSim?.())return;
      const meta=snap.meta;
      const name='Coop-D'+meta.inGameDay+'-'+crypto.randomUUID().slice(0,8);
      const result=await api.write(name,snap.artifact,meta,{overwrite:false,collisionPolicy:'unique-name'});
      if(!result?.ok)throw Error(result?.error?.message||result?.message||t('Не удалось записать резервную копию.'));
      written=true;
      if(sim===window.__geo?.getSim?.()){from=meta.inGameDay;stamp=Date.now()}
      data.last=result.id||name;
      announce(t('Резервная копия готова · {0}',data.last));
      persist();
      if(!automatic)return;
      // Retire only auto-generated slots whose original size and timestamp
      // still match. Renamed or overwritten slots belong to the user.
      const list=await api.list();
      if(!list?.ok||!Array.isArray(list.saves))throw Error(t('Список сохранений недоступен.'));
      // Older versions mixed manual and scheduled copies. Do not guess
      // which of those files the user intended to keep.
      const keep=Array.isArray(data.slots)?data.slots.filter(r=>r?.automatic===true):[];
      const fresh=list.saves.find(s=>s.id===data.last);
      if(!fresh||!meta.campaignId||fresh.campaignId!==meta.campaignId||!/^Coop-D\d+-[a-f0-9]{8}$/.test(fresh.id))return;
      const slots=[{id:fresh.id,mtime:fresh.mtime,bytes:fresh.bytes,campaign:meta.campaignId,automatic:true},...keep];
      let count=0,failed=false;
      const retained=[],seen=new Set();
      for(const row of slots){
        if(!/^Coop-D\d+-[a-f0-9]{8}$/.test(row.id)||seen.has(row.id))continue;
        const entry=list.saves.find(s=>s.id===row.id&&s.mtime===row.mtime&&s.bytes===row.bytes&&s.campaignId===row.campaign);
        if(!entry)continue;
        seen.add(row.id);
        if(row.campaign===meta.campaignId&&Number.isFinite(row.mtime)&&Number.isFinite(row.bytes)&&++count>3){
          try{if((await api.remove(row.id,{mtime:row.mtime,bytes:row.bytes}))?.ok)continue}
          catch{ /* Keep the slot for the next rotation. */ }
          failed=true;
        }
        retained.push(row);
      }
      data.slots=retained;
      persist();
      if(failed)announce(t('Не удалось убрать часть старых автокопий. Повторим при следующей записи.'));
    }catch(error){
       if(!written&&sim===window.__geo?.getSim?.())nextRetry=Date.now()+60000;
       const detail=i18n.message(String(error?.message||error)).slice(0,130);
       announce(written?t('Копия сохранена. Не удалось завершить очистку. ')+detail:t('Ошибка резервного копирования. {0}',detail));
    }finally{running=false;changed()}
  }
  return {tick,capture,interval,
    configure(n){data.interval=n;from=day;stamp=Date.now();persist()},
    render(fn){changed=fn;fn()},
    label:()=>running?t('Записываем…'):t('Ручные .gsav остаются в меню загрузки. Автоматические · 3 на кампанию.')+
      (data.last?t(' Последняя копия · ')+data.last:''),
    busy:()=>running};
}
