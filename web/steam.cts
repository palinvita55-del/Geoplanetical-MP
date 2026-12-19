// Optional Steam P2P tunnel for the same authenticated Rust stream.
// Never initialized by the LAN path. Only explicit SteamIDs are admitted.
const path=require('node:path'),fs=require('node:fs'),crypto=require('node:crypto'),net=require('node:net');
const {createRoom}=require('./room.cts');
function nativeApi(game:string){
  const dir=path.join(game,'resources','app.asar.unpacked','node_modules','steamworks.js','dist','win64');
  const native='steamworksjs.win32-x64-msvc.node';
  for(const [name,sha]of [[native,'1042713f701ace880260e5dcc90cf9a85dfe0ee1768140f650d3268ef8985f17'],
     ['steam_api64.dll','1add7f151fa644870a735ae86e68d1f019f296130d8e7c0a7ed3ecc7482dccbc']]){
    if(crypto.createHash('sha256').update(fs.readFileSync(path.join(dir,name))).digest('hex')!==sha)throw Error('Неизвестная версия библиотеки Steam.');
  }
  const api=require(path.join(dir,native));api.init(940230);
  if(!api.apps.isSubscribedApp(940230))throw Error('Не удалось подтвердить игру в Steam.');
  return api;
}
function steamLink(api:any,notify:(s:string)=>void){
  const me=String(api.localplayer.getSteamId().steamId64);
  if(!/^7656[0-9]{13}$/.test(me))throw Error('Требуется подключение к Steam.');
  const p2p=api.networking;
  const allowed=new Set<string>(),links=new Map<string,any>();
  let bound=0,local:any=null,stopped=false;
  // Avoid a fixed 12 ms gap for every 64 packets. Yield to Node after a
  // bounded amount of work and force a timer turn even on a continuous feed.
  let timer:any=null,immediate:any=null,idlePoll=false,hotUntil=0,bursts=0;
  function schedule(backlog:boolean){
    if(stopped)return;
    if(backlog&&bursts<3){
      bursts++;
      // Keep this turn referenced: otherwise an idle event loop can sleep
      // until an unrelated timer even though the native queue is non-empty.
      immediate=setImmediate(poll);
      return;
    }
    bursts=0;
    idlePoll=!backlog&&performance.now()>=hotUntil;
    timer=setTimeout(poll,backlog?1:idlePoll?12:4);
    if(!backlog)timer.unref();
  }
  function activity(){
    hotUntil=performance.now()+160;
    if(idlePoll&&timer&&!stopped){
      clearTimeout(timer);timer=null;
      schedule(false);
    }
  }
  const reg=api.callback,events=reg.SteamCallback;
  const req=reg.register(events.P2PSessionRequest,({remote}:any)=>{
    if(!stopped&&allowed.has(String(remote)))p2p.acceptP2PSession(remote);
  });
  const loss=reg.register(events.P2PSessionConnectFail,({remote}:any)=>{
    if(allowed.has(String(remote))){links.get(String(remote))?.socket.destroy();notify('Steam P2P недоступен. Проверьте SteamID и подключение.')}
  });
  function bind(remote:string,socket:any,token:Buffer){
    const row={socket,token,tx:0,rx:0};links.get(remote)?.socket.destroy();links.set(remote,row);
    const push=(data:Buffer)=>{
      const head=Buffer.alloc(16);head.write('GCP1',0);token.copy(head,4);head.writeUInt32BE(row.tx++,12);
      if(!p2p.sendP2PPacket(BigInt(remote),p2p.SendType.Reliable,Buffer.concat([head,data])))socket.destroy();
      else activity();
    };
    socket.setNoDelay(true);socket.setTimeout(110000,()=>socket.destroy());
    socket.on('error',()=>socket.destroy());
    socket.on('data',(b:Buffer)=>{for(let i=0;i<b.length&&!socket.destroyed;i+=65536)push(b.subarray(i,i+65536))});
    socket.on('close',()=>{if(links.get(remote)===row){links.delete(remote);if(!stopped)push(Buffer.alloc(0))}});
    return row;
  }
  function consume(remote:string,data:Buffer){
    if(!allowed.has(remote)||data.length<16||data.length>65552||data.toString('ascii',0,4)!=='GCP1')return;
    const token=data.subarray(4,12),seq=data.readUInt32BE(12);
    let r=links.get(remote);
    if(!r?.token.equals(token)){
      if(!bound||seq||data.length===16)return;
      r=bind(remote,net.connect(bound,'127.0.0.1'),token);
    }
    if(seq!==r.rx++||data.length===16||r.socket.writableLength>40*1024*1024){r.socket.destroy();return}
    r.socket.write(data.subarray(16));
  }
  function poll(){
    timer=immediate=null;idlePoll=false;
    if(stopped)return;
    try{
      api.runCallbacks();
      const deadline=performance.now()+2;
      let n=0,bytes=0,backlog=false;
      while(!stopped){
        const size=p2p.isP2PPacketAvailable();
        if(!size||size>1048576)break;
        if(n>=64||bytes>=512*1024||(n&&performance.now()>=deadline)){
          backlog=true;break;
        }
        const packet=p2p.readP2PPacket(size);
        if(!packet)break;
        n++;bytes+=size;
        consume(String(packet.steamId.steamId64),packet.data);
      }
      if(n)activity();
      schedule(backlog);
    }catch{notify('Ошибка подключения Steam P2P.');stop()}
  }
  schedule(false);
  function closeDial(){
    const listener=local;local=null;
    listener?.close();
    allowed.clear();for(const link of links.values())link.socket.destroy();links.clear();
  }
  function stop(){
    if(stopped)return;stopped=true;
    if(timer)clearTimeout(timer);
    if(immediate)clearImmediate(immediate);
    req.disconnect();loss.disconnect();
    closeDial();
  }
  return {me,stop,
    accept(ids:string[],address:string){
      if(!/^127\.0\.0\.1:\d+$/.test(address))throw Error('Ожидался внутренний порт.');
      bound=Number(address.split(':')[1]);
      for(const id of ids)allowed.add(id);
    },
    dial:async(remote:string)=>{
      if(stopped)throw Error('Соединение Steam закрыто.');
      if(remote===me||!/^7656[0-9]{13}$/.test(remote))throw Error('Некорректный SteamID ведущего.');
      closeDial();
      allowed.add(remote);
      const listener=net.createServer((socket:any)=>{
        if(stopped||local!==listener)return socket.destroy();
        bind(remote,socket,crypto.randomBytes(8));
      });
      local=listener;
      return new Promise<string>((ok,no)=>{
        listener.once('error',(e:any)=>{if(local===listener)closeDial();no(e)});
        listener.once('close',()=>no(Error('Подключение Steam отменено.')));
        listener.listen(0,'127.0.0.1',()=>{
          if(stopped||local!==listener){listener.close();return}
          ok('127.0.0.1:'+listener.address().port);
        });
      });
    }
  };
}
function managedRoom(game:string,transport:any,deliver:any,loader=nativeApi,options:any={}){
  const profile=options.profile||require('./profile.cts').profile();
  let link:any=null,api:any=null,whitelist:string[]=[],invites:any=null,steamLobby:any=null,roomCode='',listening=false;
  let connecting=false,dialing:any=null;
  const base=createRoom(game,(msg:any)=>{
    if(msg.cmd==='host'||msg.cmd==='join')connecting=true;
    if(msg.cmd==='reset')connecting=false;
    transport(msg);
  },(packet:any)=>{
    if(packet.kind==='room'&&packet.mode==='off')reset();
    if(packet.kind==='room'&&packet.mode==='host')roomCode=packet.invite?.combined||'';
    deliver(packet);
  },{...options,profile});
  const note=(text:string)=>deliver({kind:'note',text});
  function reset(){dialing=null;link?.stop();link=null;whitelist=[];invites?.disconnect();invites=null;steamLobby?.leave();steamLobby=null;roomCode='';listening=false}
  function use(){
    try{if(!api)api=loader(game);if(!link)link=steamLink(api,note);return link}
    catch(e:any){throw Error('Откройте Steam и войдите в аккаунт с игрой. '+e.message)}
  }
  async function inviteData(id:any){
    try{
       const row=await api.matchmaking.joinLobby(BigInt(id));
       if(!listening){row.leave();return}
       const code=row.getData('gc');
       row.leave();
       const parsed=require('./directory.cts').parseInvite(code||'');
       if(!parsed||!parsed.address.startsWith('steam:'))throw Error();
       deliver({kind:'steam-code',code});
    }catch{note('Не удалось получить приглашение Steam. Попросите код комнаты.')}
  }
  async function route(m:any){
    // The form stays visible while the transport opens. Repeated clicks
    // must not replace the listener used by an in-flight connection.
    if((connecting||dialing)&&['host','join','steam-listen'].includes(m.kind))return;
    if(m.kind==='steam-listen'){
       use();listening=true;
       if(!invites)invites=api.callback.register(api.callback.SteamCallback.GameLobbyJoinRequested,(e:any)=>{
          if(listening)void inviteData(e.lobbySteamId||e.lobbyId||e.lobby||e.steamIdLobby);
       });
       const i=process.argv.indexOf('+connect_lobby');
       if(i>=0&&/^\d+$/.test(process.argv[i+1]))await inviteData(process.argv[i+1]);
       else note('Ожидаем приглашение Steam. После получения проверьте адрес и нажмите «Подключиться».');
       return;
    }
    if(m.kind==='steam-invite'){
       if(!link||!whitelist.length||!roomCode)return note('Создайте комнату Steam P2P.');
       try{
           if(!steamLobby)steamLobby=await api.matchmaking.createLobby(api.matchmaking.LobbyType.Private,8);
           steamLobby.setData('gc',roomCode);
           steamLobby.openInviteDialog();
       }catch{note('Оверлей Steam недоступен. Скопируйте приглашение вручную.')}
       return;
    }
    if(m.kind==='join'){
      const input=String(m.address||'').trim();
      if(input.startsWith('GC5-')){
        const parsed=require('./directory.cts').parseInvite(input);
        if(!parsed)return note('Неверное приглашение. Скопируйте его целиком.');
        m={...m,...parsed};
      }else if(m.recent){
        const previous=profile.prior(input);
        if(!previous)return note('Сессии нет в истории.');
        m={...m,code:previous.code};
      }
    }
    if(m.kind==='host'&&m.ip==='steam'){
      const ids=String(m.allow||'').trim().split(/[,; \n]+/);
      if(!ids.length||ids.length>7||!ids.every(id=>/^7656[0-9]{13}$/.test(id)))throw Error('Введите SteamID64 приглашённых игроков.');
      if(ids.includes(use().me))throw Error('Введите SteamID гостей, а не ведущего.');
      whitelist=ids;base.input({...m,ip:'127.0.0.1',tunnel:true});return;
    }
    if(m.kind==='join'&&String(m.address).trim().startsWith('steam:')){
      const originalAddress=String(m.address).trim();
      const code=require('./directory.cts').checkCode(m.code,m.password??'');
      if(!/^steam:7656[0-9]{13}$/.test(originalAddress))throw Error('Некорректный SteamID ведущего.');
      const current=use();dialing=current;
      try{
        const address=await current.dial(originalAddress.slice(6));
        if(dialing!==current)return;
        base.input({...m,code,address,originalAddress});
        if(!connecting)reset();
      }catch(e){if(dialing===current)throw e}
      finally{if(dialing===current)dialing=null}
      return;
    }
    if(m.kind==='host'||m.kind==='join')reset();
    base.input(m);
  }
  return {...base,idle:()=>base.idle()&&!connecting&&!dialing,input:(m:any)=>{void route(m).catch((e:any)=>{reset();note(e.message)})},
    network:(e:any)=>{
      if(e.ev==='host'&&link&&whitelist.length){
        link.accept(whitelist,e.address);
        return base.network({...e,address:'steam:'+link.me});
      }
      base.network(e);
    },close:()=>{reset();base.close()}};
}
module.exports={managedRoom,steamLink};
