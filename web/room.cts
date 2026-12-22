const {log:localLog}=require('./language.cts');
// Authoritative host: a connected player can only send a whitelisted game request.
// Rust owns sockets. Only a host instance creates a simulation worker.
const os=require('node:os'),crypto=require('node:crypto'),net=require('node:net');
const {start}=require('./sim.cts');
const wire=require('./wire.js');
const {createLobby}=require('./lobby.cts');
const {treatyDecision}=require('./council.cts');
const personal=require('./personal.cts');
const directory=require('./directory.cts');
const profiles=require('./profile.cts');
const sync=require('./sync.cts');
const flow=require('./flow.cts'),{climate}=require('./climate.cts'),{viewDelta}=require('./view-delta.cts');
function gameCodec(){
   const layers=climate(),data=viewDelta();
   return {encode:(pkt:any)=>data.encode(layers.encode(pkt)),
      decode:(pkt:any)=>layers.decode(data.decode(pkt)),
      reset(){layers.reset();data.reset()}};
}
const PROTOCOL='gc-'+require('../mod/mod.json').version+'/27575788/v7';
const port=41941;
const fresh=()=>crypto.randomBytes(20).toString('hex');
const nameOf=(x:any)=>String(x||'Игрок').replace(/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069<>]/g,'').trim().slice(0,24)||'Игрок';
const permissions = require('./access.js')();
const refusal:Record<string,string> = {
  observer:'Наблюдатель может только просматривать игру.',
  owner: 'Это действие доступно только ведущему.',
  unknown: 'Команда отсутствует в протоколе сессии.',
  seat: 'Сначала выберите страну и партию.',
  loading: 'Ведущий ещё загружает кампанию.',
  country: 'Некорректная страна.',
  party: 'Некорректная партия.',
  views: 'Некорректный список экранов.'
};
const rejected=(rid:number,message:string)=>({protocolVersion:2,sessionEpoch:1,commitRevision:0,type:'response',requestId:rid,ok:false,error:{message}});
function interfaces(){
 const all:any[]=[];
 for(const [name,rows] of Object.entries(os.networkInterfaces()) as any)for(const r of rows||[])
   if(r.family==='IPv4'&&!r.internal)all.push({name,ip:r.address});
 const rank=(name:string)=>/radmin|vpn|virtual|vethernet/i.test(name)?2:/ethernet|wi-fi|wlan|беспровод/i.test(name)?0:1;
 all.sort((a,b)=>rank(a.name)-rank(b.name));
 return [...all,{name:'Этот компьютер',ip:'127.0.0.1'}];
}
function createRoom(game:string,transport:(arg:any)=>void,deliver:(msg:any)=>any,options:any={}){
 let mode='off',name='',invite:any,login:any,session='',ticket='',link=false,live=false;
 let host:any=null,attempts=0,timer:any,serial=0;
 let stopping=false,leaving=false,pendingShutdown=false,guestRound:number|undefined;
 let roundEpoch=0,writeTail:Promise<void>|null=null,transfer:any=null;
 // Reserve the order of writes before preparing a snapshot.
 function reserveWrite(){
    const wait=writeTail;
    let unlock!:()=>void;
    const tail=new Promise<void>(resolve=>{unlock=resolve});
    writeTail=tail;
    return {wait,finish(){if(writeTail===tail)writeTail=null;unlock()}};
 }
 let receiving:any=null,localCountry='',watching=false;
 let worldBusy=false;
 const seats=new Map<string,any>(),pending=new Map<number,any>();
 const incomingGame=gameCodec(),slices=flow.receiver();
 const queue=flow.scheduler((id:string,body:string)=>transport({cmd:'send',id,body}),
    (id:string)=>transport({cmd:'drop',id}));
 const timeline=require('./timeline.cts').timeline(seats);
 const say=(text:string)=>deliver({kind:'note',text});
 let lobby=createLobby(seats);
 const profile=options.profile||profiles.profile();
  const dispatch=(s:any,packet:any)=>{if(s?.id==='0')deliver(packet);else if(s?.online&&s.conn)send(s.conn,packet)};
 const makeBoard=()=>require('./council.cts').council(seats,dispatch);
 let board=makeBoard(),speed=0,dedicatedPaused=false,dedicatedTarget=0,incomingBackup:any,loadingId='',lastCopy=-1,standbyReady=false;
 const vault=profile.folder?require('./vault.cts').vault(profile.folder):null;
 let saving:any=null,tx=0,rx=0,lastCpu=process.cpuUsage(),lastTime=Date.now();
 const worldFrames:any[]=[];
 let vaultRevision=0;
 const vaultList=()=>{vaultRevision++;deliver({kind:'vault',rows:vault?.list()||[],selected:loadingId})};
 function afterCapture(){
    if(!vault||options.dedicated)return;
    const id=++vaultRevision;
    void vault.listAsync().then((rows:any[])=>{
       if(id===vaultRevision)deliver({kind:'vault',rows,selected:loadingId});
    }).catch(()=>{if(id===vaultRevision)say('Обновите список архива.')});
 }
 function localBackup(m:any){
    if(!vault)return say('Недоступно хранилище профиля.');
    try{
       if(m.action==='pin')vault.pin(m.id,!!m.value);
       if(m.action==='archive')say('Архив записан · '+vault.archive(m.id));
       if(m.action==='verify'){vault.load(m.id);say('Проверено содержимое восьми частей сохранения.')}
       if(m.action==='select'&&mode==='host'&&!live&&lobby.phase()==='waiting'){
          if(m.id){
              const value=vault.read(m.id);
              vault.load(m.id);
              archived=value.players;
              for(const p of seats.values())assignPrevious(p);
          }else archived=[];
          loadingId=m.id||'';publish();
       }
       if(m.action==='copy'&&mode==='host'&&live)void checkpoint('Ручная копия').catch((e:any)=>say(e.message));
       if(m.action==='trust'&&mode==='join'&&link){
           standbyReady=!!m.value;
           if(!standbyReady){incomingBackup?.abort();incomingBackup=null}
           send('host',{kind:'trust',value:standbyReady});
       }
       if(m.action==='transfer'&&mode==='host'&&live){
           const peer=seats.get(m.id);
           if(!peer?.trusted||!peer.online||!peer.key)return say('Сначала игрок должен разрешить приём резервных копий.');
           if(peer.replica)return say('Дождитесь подтверждения предыдущей передачи.');
           if(transfer||[...seats.values()].some(p=>p.replica))return say('Передача уже выполняется.');
           void startTransfer(peer,!!m.handoff).catch((e:any)=>say(e.message));
       }
       if(m.action==='untrust'&&mode==='host'){
          transfer=null;for(const s of seats.values())s.replica=null;
          board.rules.standby='';publish();
       }
       vaultList();
    }catch(e:any){say(e.message)}
 }
 async function startTransfer(peer:any,handoff:boolean){
    const request={peer,handoff},instance=host,epoch=roundEpoch,previous=board.rules.standby;
    transfer=request;
    const slot=reserveWrite();
    try{
       if(slot.wait)await slot.wait;
       if(transfer!==request||instance!==host||epoch!==roundEpoch||!live)return;
       if(handoff){
          const pause=await instance.send('0','clock.setSpeed',{speedIdx:0,manual:true});
          if(!pause.ok)throw Error('Не удалось приостановить игру для передачи.');
          if(instance===host&&epoch===roundEpoch){speed=0;notifyClock()}
       }
       if(saving)await saving;
       if(transfer!==request||instance!==host||epoch!==roundEpoch||!live)return;
       if(seats.get(peer.id)!==peer||!peer.online||!peer.trusted||!peer.key||peer.replica)
          throw Error('Получатель больше не готов к передаче.');
       board.rules.standby=peer.id;peer.confirmed=undefined;peer.confirmedId=undefined;
       publish();
       await checkpoint(handoff?'Передача ведущего':'Резервный ведущий',handoff,request);
    }catch(error){
       if(transfer===request){board.rules.standby=previous;publish()}
       throw error;
    }finally{
       if(transfer===request)transfer=null;
       slot.finish();
    }
 }
 async function saveRecord(snapshot:any,title:string,handoff=false,request?:any,consume=false){
    const instance=host,epoch=roundEpoch;
    const rows=board.rows().filter((s:any)=>s.key||s.observer);
    // Keep saved roles across server restarts, current seats always have priority.
    const seated=new Set(rows.map((s:any)=>s.identity));
    for(const entry of archived)if(rows.length<8&&!entry.host&&!seated.has(entry.identity)){
       rows.push(entry);seated.add(entry.identity);
    }
    profile.save(snapshot.meta,rows);
    if(!vault)return;
    const users=profile.restore(snapshot.meta);
    const id=await vault.captureAsync(snapshot,users,title,{...board.rules,standby:'',reservations:[],signed:snapshot.coopSigned||[]},
       board.history(seats.get('0'),lobby).filter((r:any)=>!r.channel),{consume});
    if(instance!==host||epoch!==roundEpoch||!live)return;
    lastCopy=snapshot.meta.inGameDay;
    afterCapture();
    if(request&&transfer!==request)return id;
    const peer=seats.get(board.rules.standby);
    if(request&&(request.peer!==peer||!peer?.trusted||!peer.online||!peer.key||peer.replica))
       throw Error('Копия сохранена локально. Получатель недоступен, повторите передачу.');
    if((!transfer||transfer===request)&&peer?.trusted&&peer.online&&peer.key&&!peer.replica){
       const manifest=vault.read(id);
       peer.replica={id,manifest,handoff,at:now()};
       dispatch(peer,{kind:'standby',id,manifest,handoff});
    }
    return id;
 }
 async function checkpoint(title:string,handoff=false,request?:any){
    if(!vault||!host||!live)return;
    const instance=host,epoch=roundEpoch;
    while(saving)await saving;
    if(instance!==host||epoch!==roundEpoch||!live||request&&request!==transfer)return;
    const job=instance.send('0','save.snapshot',{}).then(async(r:any)=>{
       if(instance!==host||epoch!==roundEpoch||!live||!r.ok)throw Error('Не удалось создать контрольную точку.');
       await saveRecord(r.payload,title,handoff,request,true);
       if(instance!==host||epoch!==roundEpoch||!live)return;
       say(title+' · день '+r.payload.meta.inGameDay);
    });
    saving=job;
    try{await job}finally{if(saving===job)saving=null}
 }
 function replicate(s:any,msg:any){
    const copy=s.replica;
    if(!vault||!s.trusted||!copy||copy.id!==msg.id||s.id!==board.rules.standby)return;
    if(msg.done===copy.id){
       s.replica=null;s.confirmed=copy.manifest.meta.inGameDay;s.confirmedId=copy.id;
       if(copy.handoff){
           broadcast({kind:'note',text:'Копия '+copy.id.slice(0,10)+' подтверждена. Новый ведущий «'+s.name+'» может открыть комнату с контрольной точки дня '+s.confirmed+'.'});
           dispatch(s,{kind:'note',text:'Вернитесь в меню, создайте комнату и выберите копию '+copy.id.slice(0,10)+' в «Архиве». Передайте друзьям новое приглашение.'});
       }else say('Резервный ведущий подтвердил день '+s.confirmed);
       publish();return;
    }
    if(copy.busy)return;
    const {index,offset}=msg;
    copy.busy=true;
    const pace=board.rules.bandwidth||4096;
    setTimeout(()=>{
       if(s.replica!==copy||!s.trusted||!s.online||board.rules.standby!==s.id)return;
       try{
           const data=vault.block(copy.manifest,index,offset);
           copy.at=now();copy.busy=false;
           dispatch(s,{kind:'replica',id:copy.id,index,offset,data});
       }catch{s.replica=null;say('Не удалось передать резервную копию.')}
    },Math.ceil(192000/pace)).unref();
 }
 function standby(msg:any){
    if(!standbyReady||!vault)return;
    try{
       if(msg.kind==='standby'){
          if(crypto.hash('sha256',JSON.stringify(msg.manifest))!==msg.id)throw Error();
          incomingBackup?.abort();incomingBackup=vault.receive(msg.manifest);
          incomingBackup.id=msg.id;
       }
       if(incomingBackup?.id!==msg.id)return;
       const next=msg.kind==='standby'?incomingBackup.next():incomingBackup.push(msg);
       send('host',{kind:'replicate',id:msg.id,...next});
       if(next.done){incomingBackup=null;vaultList();say('Контрольная точка проверена и записана.')}
    }catch{incomingBackup?.abort();incomingBackup=null;say('Ошибка проверки резервной копии. Предыдущие копии сохранены.')}
 }
 function perf(){
    const t=now(),u=process.cpuUsage(),ram=process.memoryUsage();
    const info={kind:'perf',rss:ram.rss,heap:ram.heapUsed,buffers:ram.arrayBuffers,
       cpu:Math.round((u.user+u.system-lastCpu.user-lastCpu.system)/Math.max(1,t-lastTime)/10),
       tx:Math.round(tx*1000/(t-lastTime)),rx:Math.round(rx*1000/(t-lastTime)),
       flow:mode==='host'?queue.stats():undefined,
       waitingFor:live&&mode==='host'?timeline.first(day,1200)?.name:undefined};
    tx=rx=0;lastTime=t;lastCpu=u;
    if(host?.memory)void host.memory().then((mem:any)=>deliver({...info,simulation:mem.used_heap_size})).catch(()=>{});
    else deliver(info);
 }

 const mods=directory.signature(options.mods||[]);
 let server:any=null,publicAddress='',seed='',advertiser:any,scanner:any,day=0;
 let resumedCold=false,report:any=null,archived:any[]=[];
 const now=()=>Date.now();
 const cancelDiscovery=()=>{advertiser?.();advertiser=null;scanner?.();scanner=null};
 function roster(){
    return archived.map(({name,key,party,observer}:any)=>({name,key,party,observer}));
 }
 function assignPrevious(seat:any){
    if(seat.id==='0'||seat.key||seat.observer||seat.choice?.observer)return;
    const saved=archived.find(s=>s.identity===seat.identity);
    if(!saved||board.check(seat,saved))return;
    const different=seat.choice?.key!==saved.key||seat.choice?.party!==saved.party||
        !!seat.choice?.observer!==!!saved.observer;
    if(different && !lobby.choose(seat,saved.key,saved.party,!!saved.observer)){
       seat.ready=false;
       if(seat.conn)send(seat.conn,{kind:'note',text:'Восстановлена роль из сохранения. Проверьте выбор и нажмите «Готов».'});
    }
 }
 let lastProgress=-2,lastLabel='';
 function updateProgress(value:number,label:string){
    if(value>0&&value<100&&value===lastProgress&&label===lastLabel)return;
    lastProgress=value;lastLabel=label;
    deliver({kind:'progress',value,label});
 }
 function refresh(seat:any,views:string[]=[]){
    if(!host||!live||!seat?.key||!seat.online||seat.refreshing)return;
    seat.refreshing=true;
    const instance=host,epoch=roundEpoch,connection=seat.conn;
    void instance.send(seat.id,views.length?'coop.repair':'coop.resume',{views}).then((r:any)=>{
       if(instance!==host||epoch!==roundEpoch||connection!==seat.conn||!seat.key||!r.ok)return;
       if(views.length){for(const id of views)seat.hashes.delete(id);sync.repaired(seat,views)}
       else {
          const {ack,behind,lastAck}=seat;
          sync.resetView(seat);
          Object.assign(seat,{ack,behind,lastAck});
       }
       seat.codec?.reset();
       if(seat.conn)send(seat.conn,{kind:'refresh'});
    }).catch(()=>{}).finally(()=>{seat.refreshing=false});
 }
 // Only a renderer which has already applied a day may opt in. Send a
 // normal, personalised status on its ordered lane, never another seat's views.
 async function pushDay(s:any){
    const instance=host,epoch=roundEpoch,connection=s.conn,target=day;
    const valid=()=>live&&host===instance&&epoch===roundEpoch&&s.online&&s.conn===connection&&
        seats.get(s.id)===s&&s.key&&!s.booting&&!s.reopen&&!s.observer&&!s.waiting&&day===target;
    try{
       const r=await instance.send(s.id,'clock.pulse',{dtSeconds:0});
       if(!valid())return;
       const status=r.payload;
       if(!r.ok||!status?.coop||status.day!==target)throw Error('clock');
       sync.filterViews(s,status);
       status.coop.syncTick=timeline.tick(s,target);
       dispatch(s,{kind:'game',msg:{...r,requestId:0,clockPush:true,round:lobby.snapshot().round}});
    }catch{
       if(valid()){s.fastClock=false;dispatch(s,{kind:'clock-sync',retry:true})}
    }
 }
 function notifyClock(source?:any,changedDay=false){
    for(const s of seats.values()){
       if(s===source||!s.online||!s.key||s.observer||s.reopen||s.waiting||(options.dedicated&&s.id==='0'))continue;
       if(changedDay&&s.fastClock&&s.conn&&!s.booting)void pushDay(s);
       else dispatch(s,{kind:'clock-sync'});
    }
 }
 function absent(){
    return [...seats.values()].some(s=>timeline.playing(s)&&(!s.online||s.reopen));
 }
 function dedicatedClock(target=dedicatedTarget){
    dedicatedTarget=target;
    if(!live||dedicatedPaused||absent()||transfer?.handoff||stopping)return 0;
    return [...seats.values()].some(s=>timeline.playing(s)&&s.key)?target:0;
 }
 function inspect(seat:any,sample:any){
    const state=sync.check(seat,sample,day);
    if(state.lag!=null)seat.lag=state.lag;
    if(state.repair&&state.lag<2){
       if(profile.folder)require('./maintenance.cts').report('sync','day '+day+' · '+(seat.errors||[]).join(', ')+' · lag '+seat.lag);
       refresh(seat,state.views);
    }
 }
 function probe(){
    if(mode!=='off')perf();
    if(mode!=='host')return;
    queue.expire();
    if(live)timeline.remind(day,(s:any)=>dispatch(s,{kind:'clock-sync',retry:true}));
    const records:any[]=[];
    for(const seat of seats.values()){
       if(seat.replica&&now()-seat.replica.at>90000){seat.replica=null;say('Истекло время передачи контрольной точки.')}
       if(!seat.conn||!seat.online){
          if(!seat.online&&seat.left&&now()-seat.left>300000)release(seat);
          continue;
       }
       if(!seat.probe||now()-seat.probe>11000){
          seat.probe=now();seat.probeStart=performance.now();send(seat.conn,{kind:'probe',at:seat.probe,day});
       }
       records.push({id:seat.id,ms:seat.ping,lag:seat.lag||0,jitter:seat.jitter,lost:seat.lost||0});
    }
    if(records.length){
       deliver({kind:'metrics',records:records.map(r=>({...r,errors:seats.get(r.id)?.errors,panel:seats.get(r.id)?.panel})),day});
       for(const s of seats.values())if(s.conn&&s.online&&!s.waiting)send(s.conn,{kind:'metrics',records,day:s.observer&&board.rules.delay?undefined:day});
    }
    const standby=seats.get(board.rules.standby);
    if(vault&&live&&standby?.trusted&&standby.online&&!standby.replica&&!saving&&!transfer&&day-lastCopy>=board.rules.period){
        void checkpoint('Фоновая копия').catch((e:any)=>say(e.message));
    }
 }
 function broadcast(packet:any) {
    deliver(packet);
    for(const seat of seats.values()) if(seat.conn && seat.online&&!seat.waiting) send(seat.conn,packet);
 }
 // Observers have lobby seats only. One read per update serves all of them.
 async function sendWorld(){
   if(mode!=='host'||!host||!live||worldBusy)return;
   const viewers=[...seats.values()].filter(s=>s.online&&s.observer&&s.conn);
   if(!viewers.length){worldFrames.length=0;return}
   const instance=host,round=lobby.snapshot().round;
   const delay=board.rules.delay*1000;
   const version=worldFrames.at(-1)?.view.version;
   const flush=()=>{
      const frame=worldFrames.findLast(f=>f.at<=now()-delay&&f.round===round);
      if(!frame)return;
      for(const s of viewers){
         if(!s.online||!s.observer||seats.get(s.id)!==s||(s.worldFloor??-1)>frame.view.version||s.worldVersion===frame.view.version)continue;
         send(s.conn,{kind:'world',round,view:frame.view});s.worldVersion=s.worldFloor=frame.view.version;
      }
   };
   // Extra lobby publications must not evict delayed frames before playback.
   // At most 376 samples cover the full five-minute delay.
   if(delay&&worldFrames.length&&now()-worldFrames.at(-1).at<800){flush();return}
   worldBusy=true;
   try{
     const result=await instance.send('0','coop.world',{version});
     if(!live||host!==instance||round!==lobby.snapshot().round)return;
     if(!result.ok)throw Error(result.error?.message);
     if(result.payload){
        worldFrames.push({at:now(),view:result.payload,round});
        while(worldFrames.length>2&&worldFrames[1].at<now()-Math.max(delay,10000))worldFrames.shift();
        if(worldFrames.length>380)worldFrames.shift();
     }
     if(board.rules.delay*1000===delay)flush();
   }catch(error:any){
     if(instance===host&&live)localLog('Карта наблюдателя',String(error.message).slice(0,160));
   }finally{worldBusy=false}
 }
 function publish(){
   if(mode==='host'&&live)lobby.enterObservers();
   board.setLive(live);
   const summary = {...lobby.snapshot(),server,previous:roster()};
   deliver({kind:'room',mode,name,live,invite,link,self:session,...summary,board:mode==='host'?board.state(seats.get('0')):undefined});
   if(mode==='host') for(const s of seats.values()) {
      if(s.conn && s.online)send(s.conn,{kind:'people',live,...(s.waiting?{people:summary.people.filter((p:any)=>p.id===s.id),server}:summary),board:board.state(s)});
   }
   if(live)void sendWorld();
 }
 function lobbyAction(s:any, msg:any) {
    if(!s?.online)return;
    const warn=(text:string)=>s.conn?send(s.conn,{kind:'note',text}):say(text);
    let issue;
    if(s.waiting)return warn('Ожидайте допуска ведущего.');
    if(s.conn){
       s.actions=(s.actions||[]).filter((t:number)=>now()-t<1000);
       if(s.actions.length>=34)return;
       s.actions.push(now());
    }
    switch(msg.action) {
      case 'voice':case 'marker':board.transmit(s,msg);return;
      case 'chat': {
          const error=board.chat(s,msg,lobby);
          if(error)warn(error);
          return;
      }
      case 'log':dispatch(s,{kind:'log',rows:board.log(s)});return;
      case 'pick': {
          issue=board.check(s,msg);
          if(!issue){
             issue=lobby.choose(s,msg.key,msg.party,msg.observer===true);
          }
          if(issue&&!s.key&&!s.observer&&!s.booting&&lobby.phase()!=='loading')s.ready=false;
          break;
      }
      case 'ready': issue=(msg.value&&board.check(s,s.choice||{}))||lobby.mark(s,msg.value,msg.choice);break;
      case 'start': issue=[...seats.values()].map(p=>board.check(p,p.choice||{})).find(Boolean)||lobby.launch(s);break;
      case 'unwatch':
        if(!s.observer)return;
        lobby.leaveMap(s);s.worldVersion=null;break;
      case 'failed':
        if(s.key || s.observer || s.booting)return;
        lobby.cancel(s);break;
      default:issue=board.action(s,msg,lobby);
    }
    if(issue){warn(issue);if(['pick','ready'].includes(msg.action))publish();return}
    publish();
 }
 function send(id:string,msg:any){
   // Marker expiry is expressed on the host's clock, including on reconnect.
   const timed=msg.kind==='marker'||msg.kind==='people';
   if(mode==='host'&&msg.kind==='game'){
      const player=[...seats.values()].find(s=>s.conn===id);
      if(player)msg=(player.codec??=gameCodec()).encode(msg);
   }
   const body=wire.pack(timed?{...msg,sentAt:now()}:msg);
   tx+=Buffer.byteLength(body);
   if(mode==='host')queue.put(id,msg.kind,body,msg.kind==='save-block'?msg.index:undefined);
   else transport({cmd:'send',id,body});
 }
 function stopTransfer(seat:any){
    seat.stream?.stop();
    seat.stream=null;seat.captureId=0;
 }
 function finishGuestSave(result:any){
    if(!receiving)return;
    const seq=receiving.requestId;
    receiving.stop();
    receiving=null;
    updateProgress(result.ok?100:-1,result.ok?'Передано, идёт запись':'Передача прервана');
    const original=pending.get(seq);
    pending.delete(seq);
    if(original!==undefined)deliver({kind:'game',msg:{...result,requestId:original}});
 }
 function abortGuestSave(text:string){
    if(!receiving)return;
    const seq=receiving.requestId;
    if(link)send('host',{kind:'save-cancel',requestId:seq});
    finishGuestSave(rejected(seq,text));
 }
 function receiveBlock(packet:any){
    if(!receiving || packet.requestId!==receiving.requestId)return;
    try {
       const response=receiving.push(packet);
       if(!response)updateProgress(receiving.percent(),'Получение сохранения');
       send('host',{kind:'save-ack',requestId:packet.requestId,index:packet.index});
       if(response)finishGuestSave(response);
    }catch{abortGuestSave('Передача прервана. Повторите сохранение для себя.')}
 }
 function reply(id:string,m:any) {
   if(id==='0')return deliver({kind:'game',msg:m});
   const s=seats.get(id);
   if(s?.online&&s.conn)send(s.conn,{kind:'game',msg:m});
 }
 function init(){
   host=start(game,(id:string,msg:any)=>{
      if(msg.eventId==='war.report'&&Array.isArray(msg.payload?.coopReports)){
         const reports=new Map(msg.payload.coopReports);
         for(const player of seats.values()){
            if(!player.online||!player.key||!reports.has(player.key))continue;
            reply(player.id,{...msg,payload:reports.get(player.key)});
         }
      }else if(msg.eventId==='territory.changed'){
         // Active renderers also use this public delta to redraw the borders.
         // Observers continue to receive their separately delayed world view.
         for(const player of seats.values())if(player.online&&player.key)reply(player.id,msg);
      }else if(msg.eventId==='session.ready'||msg.eventId==='boot.phase')reply('0',msg);
      else if(msg.eventId!=='closing.steps')reply(id,msg);
   },(err:string)=>{live=false;board.clearRound();lobby.leaveMap(seats.get('0'));publish();say('Ошибка симуляции: '+err)});
   const instance=host;
   instance.send('0','coop.catalog',{}).then((response:any)=>{
      if(instance!==host)return;
      if(!response.ok || !response.payload?.length) throw Error('Каталог стран недоступен.');
      lobby.install(response.payload);
      broadcast({kind:'catalog',items:lobby.available()});
      publish();
   }).catch((error:any)=>{if(instance===host)say(error.message)});

 }
 // Request numbers are scoped to a seat and survive a socket reconnect.
 // Consume each number before awaiting the worker, even for refused requests.
 async function processRequest(seat:any, message:any) {
   const requestId = message?.requestId;
   if (!seat || !Number.isSafeInteger(requestId) || requestId < 1) return;
   const owner = seat.id === '0';
   const connection = seat.conn;
   const engine = host;
   let epoch=roundEpoch;
   const sameSeat=()=>engine===host&&seats.get(seat.id)===seat;
   const belongs=()=>sameSeat()&&epoch===roundEpoch;
   const stillHere = () => belongs() &&
      (connection === seat.conn || seat.captureId === requestId);
   const respond = (answer:any) => {
     if (stillHere()) reply(seat.id, {...answer, requestId});
     else if(sameSeat()&&connection===seat.conn&&epoch!==roundEpoch){
        reply(seat.id,rejected(requestId,'Кампания завершена. Повторите действие в новой сессии.'));
     }
   };
   const reject = (text:string) => respond(rejected(requestId, text));
   if(seat.waiting)return reject('Ведущий ещё не подтвердил вход.');
   if (!engine) return reject(refusal.loading);
   if (!owner) {
     if (requestId <= seat.last) return reject('Команда уже обработана.');
     seat.last = requestId;
   }
   if (!owner && (seat.observer||seat.choice?.observer))return reject(refusal.observer);
   if (seat.busy >= 32) return reject('Слишком много одновременных запросов.');

   let {command, payload = {}} = message;
   if(stopping&&!owner&&['session.boot','domain.call','coop.answer'].includes(command)){
      return reject('Сервер завершает сохранение. Игровые действия приостановлены.');
   }
   const decision = permissions.route(
      {host: owner, seated: Boolean(seat.key), active: live, observer:seat.observer}, command, payload
   );
   if (decision === 'read-clock') {
      command = 'clock.pulse';
      payload = {dtSeconds: 0};
   } else if (decision === 'pause') {
      if(seat.reopen||seat.booting||stopping)return reject('Дождитесь загрузки игры.');
      payload={manual:true,sharedPause:true,speedIdx:payload.speedIdx>0?1:0};
   } else if (decision !== 'allow') return reject(refusal[decision]);
   if(command==='clock.setSpeed'&&payload?.speedIdx>0&&!(owner&&options.dedicated)){
      if(transfer?.handoff||stopping||absent()||(options.dedicated&&!dedicatedTarget))
         return reject('Пока идёт передача игры, восстановление связи или серверная пауза, продолжить нельзя.');
   }

   // Only the two role selectors and the requested views can cross a guest boot.
   if (!owner && command === 'session.boot') {
      payload = {
         playerKey: payload.playerKey,
         playerControl: {partyId: payload.playerControl?.partyId},
         viewSubscriptions: payload.viewSubscriptions ?? []
      };
   }
   if (command === 'domain.call' && (typeof payload?.methodId !== 'string' ||
       payload.methodId.length > 96 || !Array.isArray(payload.args))) return reject(refusal.unknown);

   if (command === 'session.boot') {
      const problem=lobby.authorizeBoot(seat,payload);
      if (problem) {
         if (!seat.booting && !seat.key && (owner || live)) {
             lobby.cancel(seat);
             publish();
         }
         return reject(problem);
      }
      timeline.reset(seat);seat.fastClock=false;seat.codec?.reset();
      if(owner){
         if(loadingId&&!payload.savePayload){
            try{
                const checkpoint=vault.read(loadingId);
                payload={...payload,savePayload:vault.load(loadingId),takeover:seat.choice,signed:checkpoint.settings?.signed};
                archived=checkpoint.players;
                board.action(seat,{action:'rules',value:checkpoint.settings},lobby);
            }catch(e:any){lobby.cancel(seat);publish();return reject(e.message)}
         }else archived=profile.restore(payload.savePayload?.meta);
         epoch=++roundEpoch;transfer=null;lastCopy=0;worldFrames.length=0;
         day=0;speed=0;dedicatedPaused=false;board.clearRound();
         for(const player of seats.values()){
            timeline.reset(player);sync.resetView(player);player.codec?.reset();player.fastClock=false;
            player.worldVersion=player.worldFloor=null;player.joinedOnce=false;player.panel='';
         }
         if(payload.savePayload)publish();
      }
   }
   const exporting=!owner && command==='save.snapshot';
   if(exporting){
      if(seat.captureId || seat.stream)return reject('Уже создаётся личная копия.');
      seat.captureId=requestId;
      payload={};
   }
   const mutation=command==='domain.call'||command==='coop.answer';
   const method=command==='domain.call'?payload.methodId:command;
   const permit=mutation?board.begin(seat,command,payload):null;
   if(permit?.error){
       if(permit.voting)publish();
       board.result(seat,method,requestId,day,false,permit.error);
       return reject(permit.error);
   }
   seat.busy++;
   const slot=mutation||['session.boot','session.shutdown','save.snapshot'].includes(command)?reserveWrite():null;
   let success=false,recorded=false;
   const operation=seat.reopen?'coop.reopen':'session.boot';
   try {
      if(slot?.wait)await slot.wait;
      if(!belongs())return reject('Кампания завершена.');
      if(command==='session.boot'&&!stillHere()){
         lobby.cancel(seat);publish();return;
      }
      if (command === 'session.shutdown') {
         if (owner) {
            epoch=++roundEpoch;live=false;archived=[];worldFrames.length=0;loadingId='';transfer=null;board.clearRound();
            for(const player of seats.values()){stopTransfer(player);player.replica=null;player.worldVersion=player.worldFloor=null}
         }else {
            stopTransfer(seat);board.revokeStandby(seat);
            if (live && seat.key) await engine.send(seat.id, 'coop.release', {});
         }
         if (belongs()) {lobby.leaveMap(seat);timeline.reset(seat);sync.resetView(seat);publish()}
         respond({protocolVersion: 2, type: 'response', ok: true, payload: {closed: true}});
         return;
      }

      if(board.rules.protect&&live&&vault){
         const protectedDeal=command==='coop.answer'?payload.decision==='accept':
            command==='domain.call'&&treatyDecision(method,payload.args)&&!/declareWar|startWar/i.test(method);
         if(protectedDeal)await checkpoint('Перед переговорами');
         else if(!owner&&command==='session.boot'&&!seat.reopen&&seat.choice&&!seat.joinedOnce)await checkpoint('Перед входом игрока');
         if(!belongs()||!live)return reject('Кампания завершена.');
         if(command==='session.boot'&&!stillHere()){lobby.cancel(seat);publish();return}
      }
      const op=command==='session.boot'?operation:command;
      // Bind even queued requests to the last day seen by the gateway.
      // No wall time is accumulated while waiting for a receipt or a write.
      if(owner&&(command==='clock.pulse'||command==='clock.advanceDays')){
         const hold=writeTail||timeline.first(day)||transfer?.handoff||stopping;
         payload={...payload,coopThrough:hold?day:day+1};
      }
      if(options.dedicated&&owner&&command==='clock.setSpeed'){
         payload={...payload,speedIdx:Math.min(dedicatedClock(),payload.speedIdx)};
      }
      permit?.commit?.();
      const response = await engine.send(seat.id, op, payload ?? {});
      if(command==='session.boot'&&!owner&&!stillHere()){
         // The worker may have finished boot after the socket vanished. Keep
         // the seat reserved until its worker-side entry has been released.
         if(response.ok&&engine===host&&epoch===roundEpoch&&operation==='session.boot'){
            await engine.send(seat.id,'coop.release',{});
         }
         if(belongs()){
            lobby.cancel(seat);seat.reopen=!!seat.key;
            if(seat.reopen)seat.ready=true;
            publish();
         }
         return;
      }
      success=!!response.ok&&response.payload?.result!==false&&response.payload?.result?.ok!==false;
      if(mutation&&belongs()){
         recorded=true;
         board.result(seat,method,requestId,day,success,response.payload?.result?.reasonId||response.payload?.result?.reason||response.error?.message,response.commitRevision);
         if(permit&&board.state(seat).policy)publish();
      }
      if(response.ok && stillHere()){
         const status=['clock.pulse','clock.setSpeed'].includes(command)?response.payload:response.payload?.status;
         if(status?.coop){
            const previousDay=day,previousSpeed=speed;
            day=Math.max(day,status.day);
            if(Number.isInteger(status.speedIdx))speed=status.speedIdx;
            if(options.dedicated&&decision==='pause')dedicatedPaused=speed===0;
            if(!owner){
               // Mutations also return the full subscription map. Keep only
               // changes, except on boot or after resetView invalidated it.
               sync.filterViews(seat,status,command==='session.boot');
               if(status.day===day)status.coop.syncTick=timeline.tick(seat,day);
            }
            const waiting=timeline.first(day,1200);
            if(waiting)status.coop.waitingFor=waiting.name;
            if(live&&(day!==previousDay||speed!==previousSpeed))notifyClock(seat,day!==previousDay);
         }
         if(command==='view.subscribe'&&typeof payload.viewId==='string'){
            const panel=payload.viewId.slice(0,68);
            if(payload.active!==false)seat.panel=panel;
            else if(seat.panel===panel)seat.panel='';
         }
         if(!owner && command==='view.subscribe'){
            seat.hashes?.delete(payload.viewId);
            if(payload.active===false){
               seat.sample?.delete(payload.viewId);
               seat.parts=require('./state.js').parts((id:string)=>seat.sample?.get(id));
            }else if(response.payload?.snapshot&&/^(military|diplomacy)\./.test(payload.viewId)){
               seat.sample?.set(payload.viewId,response.payload.snapshot);
               seat.parts=require('./state.js').parts((id:string)=>seat.sample?.get(id));
            }
         }
         if(owner && command==='save.snapshot'){
            try{
               const checkpointId=await saveRecord(response.payload,'Сохранение ведущего',false,undefined,!!options.dedicated);
               if(!stillHere())return;
               if(options.dedicated){
                  if(!checkpointId)throw Error('Архив не подтвердил запись.');
                  respond({...response,payload:{checkpointId,day:response.payload.meta.inGameDay}});
                  return;
               }
            }catch(e:any){
               if(options.dedicated)throw Error('Контрольная точка не записана. '+e.message);
               say('Ошибка архива мультиплеера. '+e.message);
            }
         }
      }
      if(exporting && response.ok){
         if(!stillHere() || seat.captureId!==requestId)return;
         if(!live || !seat.key)return reject('Кампания завершена.');
         const stream=personal.sender({...response,requestId},seat.key,
            (block:any)=>{if(seat.conn&&seat.online)send(seat.conn,block)},()=>{
               if(seat.stream!==stream)return;
               stopTransfer(seat);
               if(seat.online)reply(seat.id,rejected(requestId,'Истекло время передачи личной копии.'));
            },board.rules.bandwidth);
         seat.stream=stream;
         if(seat.online&&seat.conn&&stream.bytes)send(seat.conn,{kind:'note',text:'Личная копия · '+(stream.bytes/1048576).toFixed(1)+' МиБ без сетевой упаковки.'});
         if(seat.online)stream.fill();else stream.pause();
         return;
      }
      if (!response.ok) localLog('Симуляция', command, String(response.error?.message).slice(0,200));
      if (command === 'session.boot' && stillHere()) {
         if (response.ok) {
            lobby.joined(seat,response.payload.status.coop);
            seat.joinedOnce=true;board.restore(seat,archived.find(r=>r.identity===seat.identity));seat.joinDay=day;seat.lastAck=now();seat.ack=day;
            if(owner){
              live=true;loadingId='';
              for(const p of seats.values())assignPrevious(p);
            }
         } else lobby.cancel(seat);
         publish();
      }
      respond(response);
   } catch (error:any) {
      if (command==='session.boot' && belongs()) {lobby.cancel(seat);publish()}
      if(mutation&&!recorded&&belongs())board.result(seat,method,requestId,day,false,error.message);
      reject(error.message);
   } finally {
      if(exporting&&seat.captureId===requestId)seat.captureId=0;
      slot?.finish();
      permit?.finish?.(success);
      seat.busy--;
   }
 }
 function guestDispatch(m:any) {
   if(m.command==='session.shutdown'&&!watching){
      pendingShutdown=!!localCountry;
      report=null;
      abortGuestSave('Вы вышли из кампании.');
      if(!link)return;
   }
   if(watching)return deliver({kind:'game',msg:rejected(m.requestId,refusal.observer)});
   if(!link||!session)return deliver({kind:'game',msg:rejected(m.requestId,'Нет соединения с ведущим')});
   if(m.command==='session.boot'&&m.payload?.savePayload)return deliver({kind:'game',msg:rejected(m.requestId,'Выйдите из лобби, чтобы загрузить личную копию.')});
   const seq=++serial;
   if(m.command==='save.snapshot'){
      if(receiving||!live||!localCountry)return deliver({kind:'game',msg:rejected(m.requestId,
        receiving?'Уже создаётся личная копия.':'Дождитесь загрузки кампании.')});
      updateProgress(0,'Подготовка личной копии');
      receiving=personal.receiver(seq,localCountry,()=>abortGuestSave('Истекло время передачи. Повторите сохранение.'));
   }
   pending.set(seq,m.requestId);
   send('host',{kind:'request',req:{command:m.command,payload:m.command==='save.snapshot'?{}:m.payload,requestId:seq}});
 }
 function disconnected(){
   if(leaving){reset();return}
   if(!session){
      reset();say('Соединение прервано до входа в комнату. Проверьте свободные места и повторите попытку.');return;
   }
   link=false;report=null;slices.reset();incomingGame.reset();
   if(receiving){
      receiving.pause();updateProgress(receiving.percent(),'Ждём восстановления связи');
   }
   for (const [seq,id] of pending) {
      if(receiving?.requestId===seq)continue;
      pending.delete(seq);
      const msg = rejected(id, 'Соединение прервано. Проверьте результат команды после возврата.');
      deliver({kind:'game', msg:{...msg, error:{...msg.error, interrupted:true}}});
   }
   deliver({kind:'offline'});
   if(ticket&&attempts<20){
     attempts++;clearTimeout(timer);
     timer=setTimeout(()=>{if(mode==='join'&&!link)transport(login)},Math.min(8000,1000+attempts*700));
   }else {abortGuestSave('Передача прервана.');say('Соединение закрыто. Вернитесь в меню и подключитесь снова.')}
 }
 function connected(id:string){
    if(mode==='join'){
       send('host',{kind:'hello',protocol:PROTOCOL,mods,name,ticket,identity:profile.identity,cold:resumedCold,
          push:options.pushClock===true,transfer:receiving?{requestId:receiving.requestId,index:receiving.index}:null});
       return;
    }
    const timer=setTimeout(()=>{if(![...seats.values()].some(p=>p.conn===id))transport({cmd:'drop',id})},12000);timer.unref();
 }
 function incoming(id:string,body:string){
   if(mode==='host'){
     rx+=Buffer.byteLength(body);
     // Guests send plain JSON only. Binary payloads are reserved for game views from the host.
     const msg=JSON.parse(body);
     if(!msg||typeof msg!=='object')return;
     if(msg.kind==='hello'){
       const deny=(reason:string)=>send(id,{kind:'denied',reason});
       if([...seats.values()].some(p=>p.conn===id))return transport({cmd:'drop',id});
       if(msg.protocol!==PROTOCOL)return deny('Разные версии игры или мультиплеера. Нужна сборка 27575788 и одинаковый мод.');
       if(msg.mods!==mods)return deny('Список или версии активных модов не совпадают с ведущим.');
       if(!profiles.valid(msg.identity))return deny('Неверный профиль игрока.');
       let s=msg.ticket&&[...seats.values()].find(p=>p.ticket===msg.ticket&&p.identity===msg.identity&&p.id!=='0');
       if(msg.ticket&&!s)return deny('Место освобождено. Подключитесь ещё раз для выбора новой роли.');
       if(stopping)return deny('Сервер завершает сохранение.');
       if(!s&&options.dedicated&&!live)return deny('Сервер загружает кампанию. Попробуйте через несколько секунд.');
       if(!s&&live&&board.rules.closed)return deny('После старта вход в эту комнату закрыт.');
       if(!s&&seats.size>=server.limit)return deny('В сессии нет свободных мест.');
       if(!s){
          s={waiting:board.rules.approval,id:fresh(),ticket:fresh(),identity:msg.identity,name:nameOf(msg.name),last:0,busy:0};
          seats.set(s.id,s);
       }
       if(s.conn){queue.remove(s.conn);transport({cmd:'drop',id:s.conn})}
       const resumeClock=!!(s.fastClock&&msg.push===true&&!msg.cold&&msg.ticket&&live&&s.key);
       s.codec=gameCodec();s.fastClock=false;
       s.conn=id;s.online=true;s.probe=0;s.ping=s.jitter=undefined;s.lag=0;s.worldVersion=null;
       timeline.reset(s);sync.resetView(s);
       s.reopen=!!(msg.cold&&s.key&&live);
       if(msg.cold)board.revokeStandby(s);
       if(s.reopen&&!s.booting)s.ready=true;
       if(!msg.ticket&&live)assignPrevious(s);
       if(msg.ticket&&live&&s.key&&!s.reopen){
          const instance=host,epoch=roundEpoch;
          void instance.send(s.id,'coop.resume',{}).then((r:any)=>{
             if(instance!==host||epoch!==roundEpoch||s.conn!==id)return;
             if(!r.ok)return transport({cmd:'drop',id});
             if(resumeClock&&!s.booting&&!s.reopen&&!s.observer&&!s.waiting)void pushDay(s);
             else dispatch(s,{kind:'clock-sync',retry:true});
          }).catch(()=>transport({cmd:'drop',id}));
       }
       // A reconnect may precede the worker finishing the snapshot.
       const pendingCopy=s.stream?.requestId||s.captureId;
       const canContinue=!!(pendingCopy&&!msg.cold&&msg.transfer?.requestId===pendingCopy);
       send(id,{kind:'welcome',ticket:s.ticket,session:s.id,live,server,seq:s.last,canContinue,round:lobby.snapshot().round,
           items:lobby.available(),history:s.waiting?[]:board.history(s,lobby)});
       if(!canContinue)stopTransfer(s);
       else if(s.stream&&!s.stream.resume(msg.transfer.index)){
           stopTransfer(s);send(id,{kind:'game',msg:rejected(msg.transfer.requestId,'Не удалось продолжить передачу. Сохранитесь заново.')});
       }
       publish();return;
     }
     const s=[...seats.values()].find(p=>p.conn===id&&p.online);
     if(!s)return;
     if(msg.kind==='slice-ack'){queue.ack(id,msg);return}
     if(msg.kind==='day-ready'){
        if(live&&timeline.confirm(s,day,msg)){s.lag=0;s.fastClock=msg.push===true}
        return;
     }
     if(msg.kind==='trust'&&s.key&&vault){
        if(msg.value===true)s.trusted=true;else board.revokeStandby(s);
        publish();return;
     }
     if(msg.kind==='replicate'){replicate(s,msg);return}
     if(msg.kind==='save-ack'||msg.kind==='save-cancel'){
        if(msg.kind==='save-cancel' && s.captureId===msg.requestId)s.captureId=0;
        if(s.stream && s.stream.requestId===msg.requestId &&
           (msg.kind==='save-cancel'||s.stream.ack(msg.index)))stopTransfer(s);
        return;
     }
     if(msg.kind==='probe-ack'&&s.probe&&s.probe===msg.at){
        const prev=s.ping;s.ping=Math.min(99999,Math.max(1,Math.round(performance.now()-s.probeStart)));s.probe=0;if(prev)s.jitter=Math.round(.8*(s.jitter||0)+.2*Math.abs(s.ping-prev));
        if(live)inspect(s,msg.report);
        return;
     }
     if(msg.kind==='resync'){
        if(!s.refreshed||now()-s.refreshed>4000){
           s.refreshed=now();
           if(s.observer){s.worldVersion=null;void sendWorld()}
           else refresh(s);
        }
        return;
     }
     if(msg.kind==='lobby'){lobbyAction(s,msg);return}
     if(msg.kind==='ping'){send(id,{kind:'pong'});return}
     if(msg.kind==='leave'){release(s);return}
     if(msg.kind==='request'&&msg.req)void processRequest(s,msg.req).catch(()=>transport({cmd:'drop',id}));
     return;
   }
   if(mode!=='join'||id!=='host')return;
   if(body.startsWith('{"kind":"slice",')){
      const full=slices.take(JSON.parse(body),(id:number,index:number)=>send('host',{kind:'slice-ack',id,index}));
      if(full===null)return;
      body=full;
   }
   rx+=Buffer.byteLength(body);
   const msg=incomingGame.decode(wire.unpack(body));
   if(msg.kind==='denied'){
      profile.leave(publicAddress);ticket='';abortGuestSave('Сессия завершена.');reset();
      say(msg.reason||'Не удалось подключиться.');return
   }
   if(msg.kind==='probe'&&link){
      const sample=report;
      report=null;
      send('host',{kind:'probe-ack',at:msg.at,report:sample&&now()-sample.time<4500?sample.value:null});return;
   }
   if(link&&['standby','replica'].includes(msg.kind)){standby(msg);return}
   if(link&&['clock-sync','metrics','refresh','receipt','voice','marker','log'].includes(msg.kind)){deliver(msg);return}
   if(msg.kind==='welcome'){
      const back=!!ticket&&!resumedCold;
      if(!back||guestRound!==msg.round)pendingShutdown=false;
      guestRound=msg.round;
      session=msg.session;ticket=msg.ticket;server=msg.server;
      resumedCold=false;serial=Math.max(msg.seq||0,serial);
      profile.joined({address:publicAddress,code:seed,ticket,title:server.title,locked:server.locked});
      deliver({kind:'recent',items:profile.history()});
      if(receiving&&!msg.canContinue)abortGuestSave('Передача истекла. Повторите сохранение.');
      link=true;live=!!msg.live;attempts=0;clearTimeout(timer);
      deliver({kind:'room',mode,live,name,link,people:[],self:session,back,server,round:msg.round});
      deliver({kind:'catalog',items:msg.items});
      deliver({kind:'history',rows:msg.history});
      // Retry an interrupted exit only for the same campaign. The earlier
      // socket may have closed before the host received the first request.
      if(pendingShutdown&&live)send('host',{kind:'request',req:{command:'session.shutdown',requestId:++serial,payload:{}}});
   }else if(msg.kind==='people'&&link){
      const me=msg.people?.find((p:any)=>p.id===session);localCountry=me?.key||'';watching=!!(me?.observer&&me.inGame&&msg.live);
      guestRound=msg.round;
      if(!msg.live||!localCountry)pendingShutdown=false;
      profile.role(publicAddress,me);server=msg.server;
      if(!msg.live||!localCountry){
         report=null;abortGuestSave('Кампания завершена.');
         standbyReady=false;incomingBackup?.abort();incomingBackup=null;
      }
      live=!!msg.live;deliver({kind:'room',mode,live,name,link,self:session,stage:msg.stage,server,previous:msg.previous,
          round:msg.round,sentAt:msg.sentAt,board:msg.board,people:msg.people,canStart:msg.canStart});
   }else if(msg.kind==='world'&&link&&watching){
      deliver(msg);
   }else if(link && ['catalog','chat','note'].includes(msg.kind)){
      deliver(msg);
   }else if(msg.kind==='save-block'&&link){
      receiveBlock(msg);
   }else if(msg.kind==='game'&&link){
      const m=msg.msg;
      if(m.type==='response'){
        if(m.clockPush===true&&m.requestId===0){
           if(options.pushClock&&live&&localCountry&&!pendingShutdown&&!watching&&guestRound===m.round)
              deliver({kind:'clock-push',status:m.payload});
           return;
        }
        if(!pending.has(m.requestId))return;
        if(receiving && receiving.requestId===m.requestId){
           if(!m.ok)finishGuestSave(m);
           else abortGuestSave('Неподдерживаемый формат передачи сохранения.');
           return;
        }
        const orig=pending.get(m.requestId);pending.delete(m.requestId);m.requestId=orig;
      }
      deliver({kind:'game',msg:m});
   }
 }
 function release(s:any){
   stopTransfer(s);
   board.forget(s);seats.delete(s.id);
   archived=archived.filter(r=>r.identity!==s.identity);
   if(s.conn){queue.remove(s.conn);transport({cmd:'drop',id:s.conn})}
   if(host&&live&&s.key)void host.send(s.id,'coop.release',{}).catch(()=>{});
   publish();
 }
 function reset(){
    clearTimeout(timer);
    stopping=false;leaving=false;pendingShutdown=false;guestRound=undefined;roundEpoch++;writeTail=null;transfer=null;
    cancelDiscovery();server=null;archived=[];resumedCold=false;report=null;day=0;
    for (const seat of seats.values())stopTransfer(seat);
    receiving?.stop();receiving=null;localCountry='';watching=false;lastProgress=-2;lastLabel='';
    queue.reset();slices.reset();incomingGame.reset();vaultRevision++;
    transport({cmd:'reset'});
    incomingBackup?.abort();incomingBackup=null;standbyReady=false;loadingId='';lastCopy=-1;saving=null;worldFrames.length=0;speed=0;dedicatedPaused=false;dedicatedTarget=0;host?.stop();host=null;seats.clear();board=makeBoard();pending.clear();lobby=createLobby(seats);
    mode='off';session='';ticket='';link=false;live=false;invite=null;attempts=0;login=null;seed='';publicAddress='';publish();
 }
 function input(m:any){
    if(m.kind==='vault')return localBackup(m);
    if(m.kind==='favorite'){profile.favorite(m.address);deliver({kind:'recent',items:profile.history()});return}
    if(m.kind==='recover'&&mode==='join'){
       if(link)transport({cmd:'drop',id:'host'});
       else if(login&&ticket){clearTimeout(timer);attempts=0;transport(login)}
       return;
    }
    if(m.kind==='lobby'){
      if(mode==='host')lobbyAction(seats.get('0'),m);
      else if(mode==='join'&&link)send('host',m);
      else say('Дождитесь подключения к ведущему.');
    }else if(m.kind==='game'){
      if(mode==='host')void processRequest(seats.get('0'),m.msg).catch((e:any)=>say(e.message));
      else if(mode==='join')guestDispatch(m.msg);
      else deliver({kind:'game',msg:rejected(m.msg.requestId,'Сессия закрыта')});
    }else if(m.kind==='browse-cancel'){
       if(scanner){const cancel=scanner;scanner=null;cancel()}
    }else if(m.kind==='browse'&&mode==='off'){
      if(scanner)return;
      scanner=directory.discover((items:any[])=>{
         scanner=null;
         if(mode==='off'){
            const list=items.map(i=>({...i,compatible:i.protocol===PROTOCOL&&i.mods===mods}));
            profile.refresh(list);deliver({kind:'recent',items:profile.history()});deliver({kind:'servers',items:list});
         }
      },options.scanInterface||m.ip);
    }else if(m.kind==='history-clear'&&mode==='off'){
      profile.clear();deliver({kind:'recent',items:profile.history()});
    }else if(m.kind==='day-ready'&&mode==='join'&&link&&live&&!pendingShutdown&&localCountry&&!watching){
      send('host',{kind:'day-ready',day:m.day,tick:m.tick,push:options.pushClock===true});
    }else if(m.kind==='telemetry'&&mode==='join'&&link&&live&&!pendingShutdown&&localCountry){
      report={value:m.value,time:now()};
    }else if(m.kind==='resync'&&link&&live){
      if(mode==='join')send('host',{kind:'resync'});
      else if(mode==='host')refresh(seats.get('0'));
    }else if(m.kind==='host'&&mode==='off'){
      if(!interfaces().some(row=>row.ip===m.ip))return say('Выберите адаптер сети.');
      seed=crypto.randomBytes(16).toString('hex').toUpperCase();
      let secret;
      try{secret=directory.key(seed,m.password??'')}catch(e:any){return say(e.message)}
      name=nameOf(m.name);
      const limit=Number.isInteger(m.limit)&&m.limit>=2&&m.limit<=8?m.limit:8;
      server={title:nameOf(m.title?.trim()||'Сессия '+name),limit,locked:!!m.password,visible:!!m.visible&&!m.tunnel};
      mode='opening';transport({cmd:'host',address:m.ip+':'+port,code:secret});
    }else if(m.kind==='join'&&mode==='off'){
      const [ip,p=String(port)]=String(m.address).trim().split(':');
      if(!net.isIPv4(ip)||!Number.isInteger(+p)||+p<1||+p>65535)return say('Проверьте адрес ведущего.');
      publicAddress=m.originalAddress||ip+':'+p;
      seed=String(m.code||'').trim().replace(/[ -]/g,'').toUpperCase();
      const last=profile.prior(publicAddress,seed);
      ticket=last?.ticket&&now()-last.time<86400000?last.ticket:'';
      resumedCold=!!ticket;
      let secret;
      try{secret=directory.key(seed,m.password??'')}catch(e:any){return say(e.message)}
      name=nameOf(m.name);mode='join';
      login={cmd:'join',address:ip+':'+p,code:secret};
      transport(login);
    }else if(m.kind==='leave'){
      if(mode!=='join'||!link)return reset();
      if(leaving)return;
      // Wait until the host removes the seat and closes the socket.
      // An immediate reset could discard the queued leave packet.
      profile.leave(publicAddress);leaving=true;
      clearTimeout(timer);
      timer=setTimeout(reset,1500);
      send('host',{kind:'leave'});
    }else if(m.kind==='kick'&&mode==='host'&&m.id!=='0'&&seats.has(m.id))release(seats.get(m.id));
 }
 function network(e:any){
   if(mode==='off')return;
   if(e.ev==='host'){
      if(mode!=='opening'||!server)return;
      mode='host';link=true;invite={address:e.address,code:seed,combined:directory.invitation(e.address,seed)};session='0';
      if(server.visible)advertiser=directory.announce(e.address.split(':')[0],()=>server&&({
         ...server,live,protocol:PROTOCOL,mods,count:seats.size,code:seed
      }),say);
      seats.set('0',{id:'0',name,online:true,busy:0,last:0,identity:profile.identity});
      publish();init();
   }else if(e.ev==='error'){
     if(profile.folder)require('./maintenance.cts').report('network',e.message);
     if(mode==='join'&&ticket&&!resumedCold){disconnected();return}
     if(mode==='opening'||mode==='join')reset();
     say(/10048|already in use|занят|использован/i.test(e.message)?'Адрес или порт 41941 уже занят. Закройте другую комнату или смените адаптер.':/код|версия/.test(e.message)?'Проверьте код, пароль и версии игры и мода. Нужна Geoplanetical 1.2.9 и одинаковая версия мода.':e.message);
   }else if(e.ev==='open')connected(e.id);
   else if(e.ev==='close'){
      if(mode==='join'&&e.id==='host')disconnected();
      if(mode==='host'){
         queue.remove(e.id);
         const s=[...seats.values()].find(p=>p.conn===e.id);
         if(s){s.stream?.pause();s.replica=null;s.online=false;s.conn=null;s.left=now();s.lost=(s.lost||0)+1;sync.resetView(s);
           if(!s.key&&!s.observer)s.ready=false;
           publish();
           if(live&&s.key&&!s.observer){
              const instance=host,epoch=roundEpoch;
              void instance.send('0','clock.setSpeed',{speedIdx:0,manual:true}).then((r:any)=>{
                 if(r.ok&&instance===host&&epoch===roundEpoch){speed=0;notifyClock()}
              }).catch(()=>{});
           }
         }
      }
   }else if(e.ev==='data'){
      try{incoming(e.id,e.body)}catch(err){localLog('Неверное сообщение');transport({cmd:'drop',id:e.id})}
   }
 }
 const ping=setInterval(probe,2400);
 const worldTimer=setInterval(sendWorld,850);
 ping.unref();worldTimer.unref();
 return {input,network,idle:()=>mode==='off'&&!live,dedicatedClock,setStopping:(v:boolean)=>{if(options.dedicated)stopping=v},history:profile.history,close:()=>{clearInterval(ping);clearInterval(worldTimer);reset()},drop:()=>transport({cmd:'drop',id:'host'})};
}
module.exports={createRoom,interfaces};
