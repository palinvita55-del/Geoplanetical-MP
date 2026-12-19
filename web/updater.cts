// The renderer can select a channel and confirm the exact offer it saw.
// Release IDs, downloads, paths and version switches stay in the launcher.
function controller(io:any){
    let config=io.read(),offer:any=null,phase='idle',progress=-1,message='',serial=0;
    let pending:Promise<void>|null=null;
    const broadcast=()=>io.send({
        kind:'update-status',...config,current:io.current,previous:io.previous||'',
        tag:offer?.tag||'',phase,progress,message
    });
    function status(next:string,text:string,percent=-1){
        phase=next;message=text;progress=percent;broadcast();
    }
    function failed(err:any){
        // Never expose process output, paths, credentials or signed URLs to the game.
        const text=typeof err?.message==='string'?err.message:'';
        const safe=/^[А-ЯЁа-яё][А-Яа-яЁё ,.…·0-9-]*$/.test(text.replace(/\b(?:GitHub|Git|CLI|HTTP|HTTPS|SHA-256)\b/g,''))&&!/парол|секрет|токен|ключ/i.test(text);
        status('error',safe?text.slice(0,200):'Не удалось обновить мод. Проверьте сеть и доступ к приватному GitHub.');
    }
    async function check(){
        const id=++serial;
        offer=null;status('checking','Проверяем выпуски на GitHub…');
        try{
            const release=await io.latest(config.channel);
            if(id!==serial)return;
            if(release&&io.newer(release.tag,io.current)){
                offer=release;
                status('available','Доступна версия '+offer.tag+'.');
            }else{
                status('current',release?'В этом канале нет более новой версии.':'В выбранном канале пока нет выпусков.');
            }
        }catch(e){if(id===serial)failed(e)}
    }
    async function install(item:any){
        try{
            status('downloading','Подготовка загрузки…',0);
            await io.ready();
            await io.stage(item,(n:number)=>{
                if(n<0)status('installing','Проверяем и распаковываем архив…');
                else status('downloading','Скачиваем '+item.tag+'…',Math.min(100,Math.max(0,Math.floor(n))));
            });
            // A player may have entered a campaign while the download ran.
            await io.ready();
            status('restarting','Закрываем игру и запускаем '+item.tag+'…');
            await io.activate(item.tag);
        }catch(e){failed(e)}
    }
    function input(packet:any){
        if(!['update-check','update-settings','update-install'].includes(packet?.kind))return false;
        if(pending){broadcast();return true}
        if(packet.kind==='update-settings'){
            if(typeof packet.enabled!=='boolean'||!['stable','preview'].includes(packet.channel)){broadcast();return true}
            const next={enabled:packet.enabled,channel:packet.channel};
            try{io.write(next)}catch{status('error','Не удалось сохранить настройки обновлений.');return true}
            const changed=next.channel!==config.channel,enabled=next.enabled&&!config.enabled;
            config=next;
            if(changed||enabled||phase==='checking'){
                serial++;offer=null;
                if(changed||enabled)void check();
                else status('idle','Автоматическая проверка выключена.');
            }else broadcast();
        }else if(packet.kind==='update-check'){
            if(phase==='checking')broadcast();
            else void check();
        }else if(!offer||packet.tag!==offer.tag||!['available','error'].includes(phase)){
            broadcast();
        }else{
            pending=install(offer).finally(()=>{pending=null});
        }
        return true;
    }
    return {
        init(){if(config.enabled)void check();else broadcast()},
        input,settled:()=>pending||Promise.resolve(),installing:()=>!!pending
    };
}
module.exports={controller};
