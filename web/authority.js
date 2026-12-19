// Executed inside the 1.2.7 worker closure. No filesystem, transport or client code here.
// A chair is bound to the authenticated connection. The country is not a connection id.
const coopSessions = new WeakMap();
function coopCountries(world,local) {
  const room=coopSessions.get(world);
  if(!room)return [local];
  const actors=new Set([...room.players.values()].filter(x=>!x.observer).map(x=>x.key));
  actors.delete(wLe(world));
  return [local,...[...actors].sort().map(key=>({id:'coop/'+key,actorRef:{actorType:r0.COUNTRY,actorId:key}}))];
}
function coopCountry(world,id) {
  if(typeof id!=='string'||!id.startsWith('coop/'))return null;
  const key=id.slice(5);
  for(const p of coopSessions.get(world)?.players.values()||[])if(!p.observer&&p.key===key)return key;
  return null;
}
function coopOwns(world,key,party) {
  for(const p of coopSessions.get(world)?.players.values()||[])if(!p.observer&&p.key===key&&p.party===String(party))return true;
  return false;
}
function coopRoom(world) {
  const room=coopSessions.get(world);
  if(!room)throw Error('Ведущий ещё не запустил кампанию.');
  return room;
}
function coopSeat(id,country,party,opts) {
  const subscriptions=new Map();
  for(const sub of opts?.viewSubscriptions||[]){
    if(Object.values(Ce).includes(sub?.viewId))subscriptions.set(sub.viewId,sub.params||{});
  }
  return {id,key:country,party,subscriptions,cache:new Map(),seen:-1,rev:1};
}
function coopInvalidate(room,command) {
  room.version++;
  for(const player of room.players.values()){
    for(const key of player.cache.keys()){
      if(key===Ce.GLOBE_STRUCTURE||key===Ce.GLOBE_CLIMATE_REFERENCE||key===Ce.FLAGS&&!/Flag/.test(command))continue;
      player.cache.delete(key);
    }
  }
}
// The native engine stores one operational war under side B. While servicing a
// viewer use that viewer’s opponents as keys, then merge creations and closures.
function coopMirror(world,w) {
  brA(w);
  [w.occupied,w.lost]=[w.lost,w.occupied];
  const enemy=world.countries.get(w.sideBKey);
  w.enemyKey=w.sideBKey;w.enemyName=enemy?fn(world,enemy):w.enemyKey;
}
async function coopAs(host,seat,operation,focus=true){
  const w=host.sim,c=w.countries.get(seat.key),pol=c?.pol;
  if(!pol||!oR(c,seat.party))throw Error('Страна или партия больше недоступна.');
  const saved=iBe(w), party=pol.playerPartyId, subscriptions=host.viewSubscriptions, cache=host.viewCache;
  const previous=w.wars??=new Map(), visible=new Map(),initial=new Set(),flipped=[];
  const oldRevision=w._playerControlRevision;
  try {
    host.viewSubscriptions=seat.subscriptions;host.viewCache=seat.cache;
    if(saved.playerKey!==seat.key||party!==seat.party){
      Zha(w,seat.key,{partyId:seat.party});
      w._playerControlRevision=seat.rev;
    }
    if(focus){
      for(const war of previous.values()){
        if(war.sideAKey!==seat.key&&war.sideBKey!==seat.key)continue;
        if(war.sideBKey===seat.key){
          flipped.push([war,war.enemyName,war.enemyKey]);coopMirror(w,war);
        }
        visible.set(war.sideBKey,war);initial.add(war);
      }
      w.wars=visible;
    }
    return await operation(w,c);
  } finally {
    if(focus){
      w.wars=previous;
      for(const [war,name,key] of flipped){coopMirror(w,war);war.enemyKey=key;war.enemyName=name}
      const remain=new Set(visible.values());
      for(const [key,war] of previous)if(initial.has(war)&&!remain.has(war))previous.delete(key);
      for(const war of remain)if(!initial.has(war))previous.set(war.sideBKey,war);
    }
    host.viewSubscriptions=subscriptions;host.viewCache=cache;
    if(saved.playerKey!==seat.key||party!==seat.party){
      pol.playerPartyId=party;sBe(w,saved);
    }else if(w._playerControlRevision!==oldRevision)seat.rev=w._playerControlRevision;
  }
}
function coopInfo(w,seat,room){
  const active=iA(w);
  return {version:room.version,day:w.day,key:seat.key,party:seat.party,role:active.parliamentaryRole,
    signed:(room.signed||[]).filter(r=>r.to===seat.key||r.from===seat.key),observer:!!seat.observer,executive:!seat.observer&&active.controlsExecutive,offers:seat.observer?[]:gcCards(w,seat),players:[...room.players.values()].map(s=>({id:s.id,key:s.key,party:s.party,observer:!!s.observer}))};
}
function coopStatus(h,seat,room,dirty,source=null){
  const status=source||h.status(dirty);
  // Share immutable views only with the same party, version and parameters.
  if(status.views){
    if(room.cachedVersion!==room.version){room.shared=new Map();room.cachedVersion=room.version}
    for(const id of [Ce.GLOBE_STRUCTURE,Ce.GLOBE_CLIMATE_REFERENCE,Ce.FLAGS]){
      if(!status.views[id])continue;
      const key=JSON.stringify([seat.key,seat.party,id,seat.subscriptions.get(id)]);
      if(!room.shared.has(key))room.shared.set(key,status.views[id]);
      else if(!Object.isFrozen(status.views))status.views[id]=room.shared.get(key);
    }
  }
  seat.seen=room.version;
  return {...status,coop:coopInfo(h.sim,seat,room)};
}
// The native economy ledgers are keyed by the running simulation. Keep
// that identity, settle the day, then scope the export to this one FIFO job.
// No game command can observe the temporary player or filtered offers.
async function gcPersonalSave(h,seat,room) {
  const w=h.requireHealthySession(), day=w.day;
  await h.settlePendingDay(w);
  if(day!==w.day)room.version++;
  if(h.requireHealthySession()!==w)throw Error('Кампания уже сменилась.');
  const country=w.countries.get(seat.key);
  const party=country && oR(country,seat.party);
  if(!party)throw Error('Выбранная страна или партия больше недоступна.');
  const original=iBe(w), previousParty=country.pol.playerPartyId;
  const {wars,guestSeats,finance,_playerProvs}=w;
  // Retain every native war key and both sides. A one-player game must
  // never wait for another human to accept a pending treaty.
  const conflicts=new Map();
  for(const [key,war] of wars) {
    const offers=war.peaceOffers;
    conflicts.set(key,Array.isArray(offers)?{...war,peaceOffers:offers.filter(
      item=>!item?.geoCoopAccord && typeof item?.coopId!=='string')}:war);
  }
  // The native save routine can align bank loan currencies during capture.
  // Keep those repairs local to the copy as well.
  const instruments={...finance.instruments};
  for(const [key,row] of Object.entries(instruments)){
    if(row?.type==='bank_loan')instruments[key]={...row,terms:{...row.terms}};
  }
  try {
    w.finance={...finance,instruments};
    w.wars=conflicts;
    w.guestSeats=[];
    w._playerProvs=null;
    country.pol.playerPartyId=seat.party;
    Mit(w,seat.key,{schema:jH,campaignId:seat.soloId,assumedDay:seat.joinedDay,
      controlledOfficeIds:ore(country,party,null)});
    const snapshot=await h.saveSnapshot();
    if(snapshot.meta?.playerKey!==seat.key || snapshot.meta?.campaignId!==seat.soloId ||
       snapshot.meta?.inGameDay!==w.day || iA(w).partyId!==seat.party)
      throw Error('Не удалось подтвердить роль и дату в личной копии.');
    return snapshot;
  } finally {
    w.finance=finance; w.wars=wars; w.guestSeats=guestSeats; w._playerProvs=_playerProvs;
    country.pol.playerPartyId=previousParty;
    sBe(w,original);
  }
}
// Build a small lobby catalogue from installed campaign data. Run only on
// the host before boot. No campaign or random game state is created here.
function gcCountriesAtStart() {
  const entries = [];
  for (const key of Object.keys(_d.archetypes)) {
    if (!Ada(key)) continue;
    const {polity, preset} = $eo({key, pop: eyn(key).pop});
    polity.constitution = eto(key, preset);
    tto({pol:polity});
    const parties = polity.parties.map(p => String(p.id));
    if (parties.length) entries.push({key,pop:eyn(key).pop,gdp:eyn(key).gdp, government:polity.rulingPartyId, parties});
  }
  return entries;
}

// One public projection for all spectators. No player context, country assignment,
// private subscriptions or gameplay commands are needed to draw the globe.
function coopWorldView(w,room,last){
  if(w._dayJob || last===room.version)return null;
  const countries=[],index=new Map();
  for(const [key,c] of w.countries){
    countries.push({key,name:fn(w,c),a2:c.a2||'',gdp:Number(c.gdp)||0,population:0});
    index.set(key,countries.length);
  }
  const provinces=w.world?.provinces||[];
  const owners=new Uint16Array(provinces.length);
  for(let i=0;i<provinces.length;i++){
    const p=provinces[i],n=index.get(Te(p))||index.get(p.__countryKey)||0;
    owners[i]=n;
    if(n&&Number.isFinite(p.__pop))countries[n-1].population+=p.__pop;
  }
  const wars=[];
  for(const war of w.wars?.values()||[]){
    if(war.ended||war.status==='ended'||!war.sideAKey||!war.sideBKey)continue;
    wars.push([war.sideAKey,war.sideBKey]);
  }
  return {version:room.version,day:w.day,date:w.date?.toISOString().slice(0,10),wars,countries,owners};
}

async function coopRequest(h,request){
  const {id,command,payload:p}=request;
  if(command==='coop.catalog' && id==='0')return gcCountriesAtStart();
  if(command==='session.boot'&&id==='0'){
    const {takeover,signed,...opts}=p;
    if(takeover&&opts.savePayload){
      opts.playerKey=opts.savePayload.meta.playerKey;opts.playerControl=null;
    }
    const result=await h.boot({...opts,viewSubscriptions:[]});
    const w=h.sim;
    if(takeover){
      const c=w.countries.get(takeover.key);
      if(!c||!oR(c,takeover.party))throw Error('Роль преемника отсутствует в кампании.');
      Zha(w,takeover.key,{partyId:takeover.party});
      c.pol.playerPartyId=takeover.party;
    }
    const control=iA(w);
    const seat=coopSeat(id,control.countryKey,control.partyId,p);
    const room={players:new Map([[id,seat]]),version:1,signed:Array.isArray(signed)?signed.slice(0,64):[]};
    coopSessions.set(w,room);
    return coopAs(h,seat,()=>({...result,status:coopStatus(h,seat,room,true)}));
  }
  const w=h.requireHealthySession(),room=coopRoom(w);
  if(command==='coop.world'&&id==='0')return coopWorldView(w,room,p.version);
  let seat=room.players.get(id);
  if(command==='coop.release'){
    await h.settlePendingDay(w);
    if(id!=='0')room.players.delete(id);
    coopInvalidate(room,'release');return {ok:true};
  }
  if(command==='coop.reopen'){
    if(!seat||seat.key!==p.playerKey||seat.party!==p.playerControl?.partyId)throw Error('Ваше место изменилось.');
    await h.settlePendingDay(w);
    seat.subscriptions=coopSeat(id,seat.key,seat.party,p).subscriptions;
    seat.cache.clear();seat.seen=-1;
    return coopAs(h,seat,()=>({sessionId:h.sessionId,sessionEpoch:h.sessionEpoch,status:coopStatus(h,seat,room,true)}));
  }
  if(command==='session.boot'){
    if(p.observer)throw Error('Наблюдение не требует игровой роли.');
    if(p.savePayload)throw Error('Сохранение загружает ведущий.');
    await h.settlePendingDay(w);
    const c=w.countries.get(String(p.playerKey));
    if(!c||c.__playable===false)throw Error('Страна недоступна.');
    const party=p.playerControl?.partyId||jt(c)||Ga(c);
    if(!oR(c,party))throw Error('Партия недоступна.');
    if(seat&&(seat.key!==c.key||seat.party!==party))throw Error('Для смены места сначала выйдите из сессии.');
    seat=coopSeat(id,c.key,party,p);
    seat.joinedDay=w.day;
    seat.soloId='solo-'+globalThis.crypto.randomUUID().replaceAll('-','');
    const first=!seat.observer&&![...room.players.values()].some(s=>!s.observer&&s.key===seat.key);
    if(first){
      await coopAs(h,seat,()=>{F5t(w,c);ZPo(w,c.key)},false);
      c.pol.playerPartyId=party;
    }
    await h.commitTransportBoundary(w);
    room.players.set(id,seat);
    coopInvalidate(room,'join');h.commit();
    return coopAs(h,seat,()=>({sessionId:h.sessionId,sessionEpoch:h.sessionEpoch,status:coopStatus(h,seat,room,true)}));
  }
  if(!seat)throw Error('Сначала выберите страну и партию.');
  if(command==='coop.repair'){
    for(const name of p.views)if(seat.subscriptions.has(name))seat.cache.delete(name);
    seat.seen=-1;
    return {ok:true};
  }
  if(command==='coop.resume'){
    // A reply may have been lost after the host committed the request.
    // Force a complete refresh for this connection, without replaying it.
    seat.cache.clear();seat.seen=-1;return {ok:true};
  }
  if(command==='session.shutdown')return {closed:true};
  if(seat.observer&&!['clock.pulse','view.snapshot','view.subscribe','coop.info'].includes(command))throw Error('Наблюдатель не управляет страной.');
  if(command==='save.snapshot'){
    if(id==='0')return {...await h.saveSnapshot(),coopSigned:room.signed||[]};
    return gcPersonalSave(h,seat,room);
  }
  if(command==='clock.advanceDays'){
    if(id!=='0')throw Error('Игровым временем управляет ведущий.');
    const result=await h.advanceDays({days:1});
    room.version++;
    return coopAs(h,seat,()=>({...result,status:coopStatus(h,seat,room,true)}));
  }
  if(command==='clock.pulse'||command==='clock.setSpeed'){
    if(id==='0'){
      const last=w.day,rev=h.commitRevision;
      if(command==='clock.pulse')await h.pulse({dtSeconds:Math.max(0,Math.min(.25,Number(p.dtSeconds)||0)),deadlineBrake:!!p.deadlineBrake});
      else h.setSpeed(p);
      if(last!==w.day||rev!==h.commitRevision||command==='clock.setSpeed')room.version++;
    }
    if(w._dayJob&&id!=='0'){
      const day=w.day;
      await h.settlePendingDay(w);
      if(day!==w.day)room.version++;
    }
    return coopAs(h,seat,()=>coopStatus(h,seat,room,seat.seen!==room.version));
  }
  await h.settlePendingDay(w);
  if(command==='coop.answer'){
    const result=await gcDecision(h,seat,p);
    if(result.ok){
      // Changing borders and control can invalidate the game's routing network.
      // Commit it before publishing the new map, as for a native domain action.
      await h.commitTransportBoundary(w);
      h.commit();coopInvalidate(room,'answer');h.flushDomainEvents()
    }
    return coopAs(h,seat,()=>({result,status:coopStatus(h,seat,room,true)}));
  }
  return coopAs(h,seat,async()=>{
    if(command==='coop.info')return coopInfo(w,seat,room);
    if(command==='view.snapshot'||command==='view.subscribe'){
      if(!Object.values(Ce).includes(p.viewId))throw Error('Неизвестный экран.');
      return command==='view.snapshot'?h.viewSnapshot(p):h.subscribeView(p);
    }
    if(command!=='domain.call')throw Error('Неизвестная команда.');
    const method = p.methodId;
    const args = p.args ?? [];
    const descriptor = typeof method === 'string' && U8t.descriptor(method);
    if (!GCaccess.permits(descriptor, args)) {
      return {result: {ok: false, reason: 'coop_scope'}, status: coopStatus(h, seat, room, false)};
    }
    if (method === 'proposePeace' || method === 'acceptEnemyTerms') {
      const result = gcProposal(w, seat, {...p, args}, descriptor);
      if (result !== null) {
        if (result.ok) {
          h.commit();
          coopInvalidate(room, 'diplomacy');
        }
        return {result, status: coopStatus(h, seat, room, true)};
      }
    }
    const answer=await h.domainCall({methodId:method,args});
    coopInvalidate(room,method);
    return {...answer,status:coopStatus(h,seat,room,true,answer.status)};
  });
}
