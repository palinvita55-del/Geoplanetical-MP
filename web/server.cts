// Standalone modes use the ordinary host, protocol and native worker.
const fs=require('node:fs'),path=require('node:path'),net=require('node:net');
const {createInterface}=require('node:readline');
const {createRoom}=require('./room.cts');
const {profile}=require('./profile.cts');
function config(flag:string){
    const value=process.argv[process.argv.indexOf(flag)+1];
    if(!value)throw Error('Укажите путь к JSON с настройками.');
    const data=JSON.parse(fs.readFileSync(value,'utf8').replace(/^\uFEFF/,''));
    if(!net.isIPv4(data.ip)||data.ip==='0.0.0.0')throw Error('Укажите конкретный IPv4 сетевого адаптера.');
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
        server.listen(41941,ip,()=>{console.error('Ретранслятор готов. Для входа используйте адрес '+ip+' и код ведущего.');onReady?.(server)});
    });
}
async function dedicated(game:string){
    let cfg=config('--server');
    require('./sim.cts').check(game);
    const folder=path.join(process.env.LOCALAPPDATA,'Geoplanetical Coop','Server');
    const input=createInterface({input:process.stdin,crlfDelay:Infinity});
    let id=0,live=false,boot=false,connected=0,day=0,saved=-1,speed=-1,catalog:any,summary:any;
    const pending=new Map();let session:any;
    const transport=(m:any)=>process.stdout.write(JSON.stringify(m)+'\n');
    const request=(command:string,payload:any={})=>new Promise<any>((ok,no)=>{
        const requestId=++id;
        pending.set(requestId,{ok,no});
        session.input({kind:'game',msg:{requestId,command,payload}});
    });
    const lobby=(action:string,data:any)=>session.input({kind:'lobby',action,...data});
    async function launch(){
        if(boot||!catalog||!summary?.invite)return;
        boot=true;
        const key=String(cfg.country||''),row=catalog.find((p:any)=>p.key===key);
        if(!row)throw Error('В настройках сервера нет доступной страны.');
        const party=cfg.party||row.government,choice={key,party};
        if(!row.parties.includes(party))throw Error('Партия недоступна.');
        lobby('rules',{value:{text:cfg.rules||'',protect:cfg.protect!==false,delay:cfg.delay||0}});
        if(cfg.resume){
            const store=require('./vault.cts').vault(folder);
            const item=store.list().find((r:any)=>!r.broken&&(cfg.resume===true||cfg.resume===r.id));
            if(!item)throw Error('Нет контрольной точки сервера.');
            store.load(item.id);
            session.input({kind:'vault',action:'select',id:item.id});
        }
        lobby('pick',choice);lobby('ready',{choice,value:true});lobby('start',{});
        const result=await request('session.boot',{playerKey:key,playerControl:{partyId:party},seed:Number(cfg.seed)||424242,viewSubscriptions:[]});
        day=result.status.day;
        await request('clock.setSpeed',{speedIdx:0,manual:true});
        live=true;
        console.error('SERVER READY · день '+day+'\n'+summary.invite.combined);
    }
    function receive(m:any){
        if(m.kind==='catalog')catalog=m.items;
        if(m.kind==='room'){
            summary=m;
            connected=m.people.filter((s:any)=>s.id!=='0'&&s.online&&s.key).length;
        }
        if(m.kind==='game'&&m.msg.type==='response'){
            const q=pending.get(m.msg.requestId);pending.delete(m.msg.requestId);
            if(q)m.msg.ok?q.ok(m.msg.payload):q.no(Error(m.msg.error.message));
        }
        if(m.kind==='note')console.error(m.text);
    }
    session=createRoom(game,transport,receive,{profile:profile(folder)});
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
                try{cfg=config('--server')}catch{console.error('Настройки не прочитаны. Сохранены предыдущие значения.')}
                if(cfg.stop){
                    await request('save.snapshot');
                    console.error('SERVER SAVED · день '+day);break;
                }
                const value=connected?Math.max(0,Math.min(4,Math.trunc(+cfg.speed||0))):0;
                if(speed!==value){await request('clock.setSpeed',{speedIdx:value,manual:true});speed=value}
                if(saved<0||day-saved>=Math.max(1,+cfg.every||7)){
                    await request('save.snapshot');saved=day;
                    console.error('SERVER CHECKPOINT · день '+day);
                }
            }
            const status=await request('clock.pulse',{dtSeconds:.125});
            day=status.day;
        }
    }finally{session.close();input.close()}
}
module.exports={dedicated,relay};
