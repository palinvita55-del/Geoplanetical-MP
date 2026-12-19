const {log:localLog,language}=require('./language.cts');
// Standalone modes use the ordinary host, protocol and native worker.
const fs=require('node:fs'),path=require('node:path'),net=require('node:net');
const {createInterface}=require('node:readline');
const {createRoom}=require('./room.cts');
const {profile}=require('./profile.cts');
function config(flag:string,announce=true){
    const index=process.argv.indexOf(flag);
    const value=index>=0&&process.argv[index+1];
    if(!value)throw Error('Укажите путь к JSON с настройками.');
    const file=path.resolve(value);
    if(announce)localLog(language.t('Файл настроек ')+flag+' · '+file);
    const data=JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''));
    if(!net.isIPv4(data.ip)||data.ip==='0.0.0.0')throw Error('Укажите конкретный IPv4 сетевого адаптера.');
    if(flag==='--server'&&data.stop!==undefined&&typeof data.stop!=='boolean')throw Error('Параметр stop должен быть true или false.');
    if(flag==='--server'&&data.resume!==undefined&&typeof data.resume!=='boolean'&&
        !(typeof data.resume==='string'&&/^[a-f0-9]{64}$/.test(data.resume)))
        throw Error('Параметр resume должен быть true, false или полным идентификатором контрольной точки.');
    return data;
}
// Fixed private endpoint, no client-provided destination or anonymous forwarding.
function relay(settings=config('--relay'),onReady?:any){
    const {ip,target,allow}=settings;
    if(!net.isIPv4(target)||ip===target||!Array.isArray(allow)||!allow.length||!allow.every(net.isIPv4))throw Error('Укажите адрес ведущего и разрешённые адреса гостей.');
    const server=net.createServer((a:any)=>{
        if(!allow.includes(a.remoteAddress))return a.destroy();
        const b=net.createConnection({host:target,port:41941});
        const finish=()=>{a.destroy();b.destroy()};
        for(const s of [a,b]){s.on('error',finish);s.on('close',finish);s.setTimeout(110000,finish);s.setNoDelay(true)}
        a.pipe(b).pipe(a);
    });
    server.maxConnections=7;
    return new Promise((ok,no)=>{
        server.once('error',no);server.once('close',ok);
        server.listen(41941,ip,()=>{localLog(language.t('Ретранслятор готов. Для входа используйте адрес ')+ip+language.t(' и код ведущего.'));onReady?.(server)});
    });
}
async function dedicated(game:string){
    let cfg=config('--server');
    require('./sim.cts').check(game);
    const folder=path.join(process.env.LOCALAPPDATA,'Geoplanetical Coop','Server');
    const input=createInterface({input:process.stdin,crlfDelay:Infinity});
    let id=0,live=false,day=0,saved=-1,speed=-1,catalog:any,summary:any;
    let selected='',retryAt=0;
    const pending=new Map();let session:any;
    const transport=(m:any)=>process.stdout.write(JSON.stringify(m)+'\n');
    const request=(command:string,payload:any={})=>new Promise<any>((ok,no)=>{
        const requestId=++id;
        pending.set(requestId,{ok,no});
        session.input({kind:'game',msg:{requestId,command,payload}});
    });
    const lobby=(action:string,data:any)=>session.input({kind:'lobby',action,...data});
    function selectCheckpoint(){
        const store=require('./vault.cts').vault(folder);
        const auto=cfg.resume===true;
        for(const item of store.list()){
            if(!auto&&cfg.resume!==item.id)continue;
            const label=(item.gameDate||(language.t('день ')+(item.day??'?')))+' · '+item.id.slice(0,12);
            // The room validates all eight parts before publishing its selection.
            // A rejected selection only emits a note, never start a fresh world.
            selected='';
            if(!item.broken)session.input({kind:'vault',action:'select',id:item.id});
            if(selected===item.id)return label;
            if(!auto)throw Error('Не удалось загрузить указанную контрольную точку · '+label);
            localLog(language.t('Пропущена недоступная контрольная точка · ')+label);
        }
        throw Error(auto?'Нет целой контрольной точки сервера.':'Указанная контрольная точка сервера не найдена.');
    }
    function clock(status:any){
        if(!Number.isSafeInteger(status?.day)||!Number.isInteger(status.speedIdx))
            throw Error('Симуляция не подтвердила день и скорость.');
        day=status.day;speed=status.speedIdx;
    }
    async function setSpeed(value:number){
        if(speed!==value)clock(await request('clock.setSpeed',{speedIdx:value,manual:true}));
    }
    async function save(){
        try{
            const result=await request('save.snapshot');
            if(!/^[a-f0-9]{64}$/.test(result?.checkpointId)||!Number.isSafeInteger(result?.day)||result.day<day)
                throw Error('Архив не подтвердил запись текущего дня.');
            saved=day=result.day;retryAt=0;
            localLog((cfg.stop?'SERVER SAVED':'SERVER CHECKPOINT')+language.t(' · день ')+saved+' · '+result.checkpointId);
            return true;
        }catch(e:any){
            retryAt=Date.now()+10000;
            localLog(language.t('Ошибка сохранения. Пауза, повтор через 10 секунд. ')+e.message);
            await setSpeed(0);
            return false;
        }
    }
    async function launch(){
        if(!catalog||!summary?.invite)return;
        const key=String(cfg.country||''),row=catalog.find((p:any)=>p.key===key);
        if(!row)throw Error('В настройках сервера нет доступной страны.');
        const party=cfg.party||row.government,choice={key,party};
        if(!row.parties.includes(party))throw Error('Партия недоступна.');
        lobby('rules',{value:{text:cfg.rules||'',protect:cfg.protect!==false,delay:cfg.delay||0}});
        const restored=cfg.resume?selectCheckpoint():'';
        lobby('pick',choice);lobby('ready',{choice,value:true});lobby('start',{});
        if(summary.stage!=='loading')throw Error('Не удалось запустить лобби выделенного сервера.');
        const result=await request('session.boot',{playerKey:key,playerControl:{partyId:party},seed:Number(cfg.seed)||424242,viewSubscriptions:[]});
        if(!summary.live||summary.stage!=='live'||!result?.status)throw Error('Сервер не подтвердил загрузку кампании.');
        await setSpeed(0);
        live=true;
        if(restored){
            // Restarting a paused server should not rotate out older saves.
            saved=day;
            localLog(language.t('Кампания восстановлена · ')+restored+language.t(' · игровой день ')+day);
        }
        localLog(language.t('SERVER READY · день ')+day+'\n'+summary.invite.combined);
    }
    function receive(m:any){
        if(m.kind==='catalog')catalog=m.items;
        if(m.kind==='room')summary=m;
        if(m.kind==='vault')selected=m.selected;
        if(m.kind==='game'&&m.msg.type==='response'){
            const q=pending.get(m.msg.requestId);pending.delete(m.msg.requestId);
            if(q)m.msg.ok?q.ok(m.msg.payload):q.no(Error(m.msg.error.message));
        }
        if(m.kind==='note')localLog(m.text);
    }
    session=createRoom(game,transport,receive,{profile:profile(folder),dedicated:true});
    input.on('line',(line:string)=>session.network(JSON.parse(line)));
    let running=true;input.on('close',()=>running=false);
    session.input({kind:'host',ip:cfg.ip,name:'Сервер',title:cfg.title||'Кампания',limit:8,visible:!!cfg.visible,password:cfg.password||''});
    let start=Date.now(),last=0;
    try{
        while(running){
            await new Promise(resolve=>setTimeout(resolve,125));
            if(!live){
                if(Date.now()-start>60000)throw Error('Не удалось запустить выделенный сервер.');
                await launch();continue;
            }
            if(Date.now()-last>2500){
                last=Date.now();
                try{cfg=config('--server',false)}catch{localLog('Настройки не прочитаны. Сохранены предыдущие значения.')}
            }
            session.setStopping(!!cfg.stop);
            if(cfg.stop||retryAt)await setSpeed(0);
            if(Date.now()>=retryAt&&(cfg.stop||retryAt||saved<0||day-saved>=Math.max(1,+cfg.every||7))){
                if(await save()&&cfg.stop)break;
            }
            // Room pauses and throttles are applied outside this request loop.
            // Compare against the actual speed reported by the last pulse.
            const target=cfg.stop||retryAt?0:Math.max(0,Math.min(3,Math.trunc(+cfg.speed||0)));
            await setSpeed(session.dedicatedClock(target));
            clock(await request('clock.pulse',{dtSeconds:speed>0 ? .125 : 0}));
        }
    }finally{session.close();input.close()}
}
module.exports={dedicated,relay};
