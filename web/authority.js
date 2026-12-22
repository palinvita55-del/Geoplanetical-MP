// Executed inside the 1.2.9 worker closure. No filesystem, transport or client code here.
// A chair is bound to the authenticated connection. The country is not a connection id.
const coopSessions = new WeakMap();
const coopMirrored = new WeakSet();
function coopCountries(world,local) {
  const room=coopSessions.get(world);
  if(!room)return [local];
  const actors=new Set([...room.players.values()].filter(x=>!x.observer).map(x=>x.key));
  actors.delete(kje(world));
  return [local,...[...actors].sort().map(key=>({id:'coop/'+key,actorRef:{actorType:xl.COUNTRY,actorId:key}}))];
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
// AI scheduling is global. Command permissions, including a party in opposition
// sharing a country with the government, must stay scoped to the current seat.
function coopGovernment(world,country,recipient=false) {
  const room=coopSessions.get(world);
  if(!room || (room.active&&!recipient) || room.players.size<2)return false;
  const key=typeof country==='string'?country:country?.key;
  return !!key && !!gcExecutive(world,key);
}
// During the daily handoff keep decisions which belong to other seated parties.
// Never add their identities to the command's own list of permitted assignees.
function coopDayActors(world,actors) {
  const room=coopSessions.get(world);
  if(!room || room.players.size<2)return actors;
  const refs=new Map(actors.map(ref=>[LF(ref),ref]));
  const add=(actorType,actorId)=>refs.set(actorType+':'+actorId,{actorType,actorId});
  for(const seat of room.players.values()){
    if(seat.observer || seat.id==='0')continue;
    const c=world.countries.get(seat.key),party=c&&Q_(c,seat.party);
    if(!party)continue;
    const rights=XQe(c,party,bne(c,party));
    if(rights.controlsExecutive)add('country',seat.key);
    add('political_party',seat.key+':'+party.id);
    for(const id of rights.heldOfficeIds)add('political_office',seat.key+':'+id);
  }
  return [...refs.values()];
}
// The native save format requires a distinct real country as the side-B key.
// For A attacking B and C attacking B we store A/B and B/C. Only the new
// conflict can be reversed, before it has a battlefield or an airborne unit.
// The aggressor, casus belli, selected target and per-country plans stay intact.
const coopReverseOnInsert=new WeakSet();
function coopWarBusy(world,key,fresh=true) {
  const room=coopSessions.get(world);
  if(!room)return false;
  return !!(room.allWars?.has(key) || fresh && world.conflicts?.has('player:'+key));
}
function coopWarSlot(world,opponent){
  if(!coopWarBusy(world,opponent))return opponent;
  const room=coopSessions.get(world),actor=room?.active?.key;
  if(!actor||!room.allWars||room.allWars===world.wars||actor===opponent||
     actor!==kje(world)||world.wars?.has(opponent)||coopWarBusy(world,actor))return null;
  const other=room.allWars.get(opponent);
  if(!other||other.sideAKey===actor||other.sideBKey===actor)return null;
  return actor;
}
function coopRegisterWar(world,opponent,war,slot){
  if(slot!==opponent)coopReverseOnInsert.add(war);
  world.wars.set(opponent,war);
}
function coopStoredOpponent(war){
  return coopMirrored.has(war)||coopReverseOnInsert.has(war)?war.sideAKey:war.sideBKey;
}
function coopDecisionKey(world,source){
  const key=String(source.warKey||''),id=source.entityId;
  if(id==null)return key;
  if(world.wars?.get(key)?.id===id)return key;
  for(const [local,war] of world.wars||[])if(war.id===id)return local;
  return '';
}
function coopAirMission(war,mission,unit){
  if(!mission)return false;
  if(mission.warKey)return mission.warKey===war.id||mission.warKey===coopStoredOpponent(war);
  return unit?.assignment?.conflictId===war.id;
}
function coopMissionView(war,mission,key){
  if(!coopMirrored.has(war))return mission;
  const copy={...mission,warKey:key};
  if(mission.side===0||mission.side===1)copy.side=1-mission.side;
  return copy;
}
function coopScore(world,war){
  const score=mJ(world,war)?.total;
  if(Number.isFinite(score))return score;
  // A freshly loaded save has only the canonical side-B country's score
  // until the first daily update rebuilds the per-war breakdown.
  const stored=world.countries.get(coopStoredOpponent(war))?.warScore;
  if(!Number.isFinite(stored))return war.score||0;
  return coopMirrored.has(war)||coopReverseOnInsert.has(war)?-stored:stored;
}
function coopViewScore(world,country){
  const war=world.wars?.get(country.key);
  return war&&war.sideAKey===kje(world)?coopScore(world,war):country.warScore;
}
function coopResetScore(world,war,enemy){
  const country=war?world.countries.get(coopStoredOpponent(war)):enemy;
  if(country)country.warScore=0;
}
function coopWarTargets(world){
  // A treaty on one front can shrink the other war's target. Keep the saved
  // province list a subset of the target polity, as required by the loader.
  if(!coopSessions.has(world))return;
  for(const war of world.conflicts?.values()||[]){
    if(war.mode!=='operational'||!war.targetProvinceKeys?.length)continue;
    const target=war.selectedTargetActorKey||coopStoredOpponent(war);
    const valid=war.targetProvinceKeys.filter(key=>{
      const province=world.world.provByKey.get(key);
      return province&&Oe(province)===target;
    });
    if(valid.length!==war.targetProvinceKeys.length)war.targetProvinceKeys=valid;
  }
}
// The engine already stores inactive countries' choices in _opecPlayerControl.
// Swap only these two values. Native ySn also changes sovereign fund orders.
function coopCartelChoice(world,cartel,key) {
  if(key===kje(world) || !coopSessions.has(world))return {
    stance:cartel._playerStance,quotaTarget:cartel._playerQuotaTarget
  };
  return world.countries.get(key)?._opecPlayerControl?.[cartel.organizationId]||{};
}
function coopEnterCartels(world,country,permanent=false) {
  if(!world.cartels?.size)return null;
  const previous=world.countries.get(world.playerKey);
  if(previous===country)return null;
  const saved=[];
  for(const [id,row] of world.cartels){
    const choice=country._opecPlayerControl?.[id];
    saved.push([id,row,row._playerStance,row._playerQuotaTarget]);
    row._playerStance=choice?.stance??0;
    row._playerQuotaTarget=choice?.quotaTarget??null;
  }
  if(permanent && previous){
    previous._opecPlayerControl=Object.fromEntries(saved.map(([id,,stance,quotaTarget])=>[id,{stance,quotaTarget}]));
  }
  return (record=true)=>{
    for(const [id,row,stance,quotaTarget] of saved){
      const choice=country._opecPlayerControl?.[id];
      if(record && (row._playerStance!==(choice?.stance??0) || row._playerQuotaTarget!==(choice?.quotaTarget??null))){
        (country._opecPlayerControl??={})[id]={stance:row._playerStance,quotaTarget:row._playerQuotaTarget};
      }
      row._playerStance=stance;
      row._playerQuotaTarget=quotaTarget;
    }
  };
}
function coopRoom(world) {
  const room=coopSessions.get(world);
  if(!room)throw Error('Ведущий ещё не запустил кампанию.');
  return room;
}
function coopSeat(id,country,party,opts) {
  const subscriptions=new Map();
  for(const sub of opts?.viewSubscriptions||[]){
    if(Object.values(Pe).includes(sub?.viewId))subscriptions.set(sub.viewId,sub.params||{});
  }
  return {id,key:country,party,subscriptions,cache:new Map(),seen:-1,rev:1};
}
function coopInvalidate(room,command) {
  room.version++;
  for(const player of room.players.values()){
    for(const key of player.cache.keys()){
      if(key===Pe.GLOBE_STRUCTURE||key===Pe.GLOBE_CLIMATE_REFERENCE||key===Pe.FLAGS&&!/Flag/.test(command))continue;
      player.cache.delete(key);
    }
  }
}
// The native engine stores one operational war under side B. While servicing a
// viewer use that viewer’s opponents as keys, then merge creations and closures.
function coopMirror(world,w) {
  Wmi(w);
  [w.occupied,w.lost]=[w.lost,w.occupied];
  const enemy=world.countries.get(w.sideBKey);
  w.enemyKey=w.sideBKey;w.enemyName=enemy?On(world,enemy):w.enemyKey;
  w.enemyPop0=enemy?.pop||0;
  w.enemyProvTotal0=enemy?.provs?.length||0;
  const goal=w.commandPlans?.[w.sideAKey]?.objectiveProvinceKey;
  w.objective=world.world?.provByKey?.get(goal)?.__provId??null;
  if(w.log?.length)w.log=w.log.map(row=>({...row,enemyKey:w.enemyKey,
    side:row.side==='p'?'e':row.side==='e'?'p':row.side}));
}
function coopMergeWars(world,stored,visible,initial){
  // The end of a country can terminate a second, currently hidden front.
  // Never bring it back from the projection when the command returns.
  for(const [key,war] of stored){
    if(war.status==='ended'||world.conflicts?.get(war.id)!==war)stored.delete(key);
  }
  for(const war of visible.values()){
    if(initial.has(war)||war.status==='ended'||world.conflicts?.get(war.id)!==war)continue;
    if(coopReverseOnInsert.delete(war)){
      coopMirror(world,war);
      if(war.aggressorKey===war.sideBKey)war._aggressor=war.sideBKey;
      else delete war._aggressor;
      // The first theatre will be built by the daily tick in canonical order.
      war.field=null;zRa(war);
      delete war._fieldFootprint;delete war._fieldTerritoryRevision;
    }
    const previous=stored.get(war.sideBKey);
    if(previous&&previous!==war)throw Error('Для этой войны нет отдельного места в сохранении.');
    stored.set(war.sideBKey,war);
  }
}
async function coopAs(host,seat,operation,focus=true){
  const w=host.sim,c=w.countries.get(seat.key),pol=c?.pol;
  if(!pol||!Q_(c,seat.party))throw Error('Страна или партия больше недоступна.');
  const saved=JQe(w), party=pol.playerPartyId, subscriptions=host.viewSubscriptions, cache=host.viewCache;
  const previous=w.wars??=new Map(), visible=new Map(),initial=new Set(),flipped=[];
  const oldRevision=w._playerControlRevision,oldBlackout=w._playerBlackout;
  const room=coopRoom(w),active=room.active,allWars=room.allWars;
  const restoreCartels=coopEnterCartels(w,c);
  try {
    room.active=seat;
    room.allWars=allWars||previous;
    host.viewSubscriptions=seat.subscriptions;host.viewCache=seat.cache;
    if(saved.playerKey!==seat.key){
      w._playerProvs=null;
      w._playerBlackout=(c.energy?.deficitFrac||0)>.03;
    }
    if(saved.playerKey!==seat.key||party!==seat.party){
      bMa(w,seat.key,{partyId:seat.party});
      w._playerControlRevision=seat.rev;
    }
    if(focus){
      for(const war of previous.values()){
        if(war.sideAKey!==seat.key&&war.sideBKey!==seat.key)continue;
        if(war.sideBKey===seat.key){
          flipped.push([war,war.enemyName,war.enemyKey,war.enemyPop0,war.enemyProvTotal0,war.enemySuing]);
          coopMirror(w,war);
          war.enemySuing=war.support.e<=EL||oht(war)==='A';
          coopMirrored.add(war);
        }
        visible.set(war.sideBKey,war);initial.add(war);
      }
      w.wars=visible;
    }
    return await operation(w,c);
  } finally {
    room.active=active;
    room.allWars=allWars;
    restoreCartels?.();
    if(focus){
      w.wars=previous;
      for(const [war,name,key,pop,total,suing] of flipped){
        coopMirrored.delete(war);
        coopMirror(w,war);war.enemyKey=key;war.enemyName=name;
        war.enemyPop0=pop;war.enemyProvTotal0=total;war.enemySuing=suing;
      }
    }
    host.viewSubscriptions=subscriptions;host.viewCache=cache;
    if(saved.playerKey!==seat.key){w._playerProvs=null;w._playerBlackout=oldBlackout}
    if(saved.playerKey!==seat.key||party!==seat.party){
      pol.playerPartyId=party;ZQe(w,saved);
    }else if(w._playerControlRevision!==oldRevision)seat.rev=w._playerControlRevision;
    if(focus)coopMergeWars(w,previous,visible,initial);
  }
}
function coopInfo(w,seat,room){
  const active=Qi(w);
  return {version:room.version,day:w.day,key:seat.key,party:seat.party,role:active.parliamentaryRole,
    signed:(room.signed||[]).filter(r=>r.to===seat.key||r.from===seat.key),observer:!!seat.observer,executive:!seat.observer&&active.controlsExecutive,offers:seat.observer?[]:gcCards(w,seat),players:[...room.players.values()].map(s=>({id:s.id,key:s.key,party:s.party,observer:!!s.observer}))};
}
function coopStatus(h,seat,room,dirty,source=null){
  const status=source||h.status(dirty);
  // Share immutable views only with the same party, version and parameters.
  if(status.views){
    if(room.cachedVersion!==room.version){room.shared=new Map();room.cachedVersion=room.version}
    for(const id of [Pe.GLOBE_STRUCTURE,Pe.GLOBE_CLIMATE_REFERENCE,Pe.FLAGS]){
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
  const party=country && Q_(country,seat.party);
  if(!party)throw Error('Выбранная страна или партия больше недоступна.');
  const original=JQe(w), previousParty=country.pol.playerPartyId;
  const {wars,guestSeats,finance,_playerProvs,_playerBlackout}=w;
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
  const restoreCartels=coopEnterCartels(w,country);
  try {
    w.finance={...finance,instruments};
    w.wars=conflicts;
    w.guestSeats=[];
    w._playerProvs=null;
    w._playerBlackout=(country.energy?.deficitFrac||0)>.03;
    country.pol.playerPartyId=seat.party;
    m1t(w,seat.key,{schema:Fj,campaignId:seat.soloId,assumedDay:seat.joinedDay,
      controlledOfficeIds:bne(country,party,null)});
    const snapshot=await h.saveSnapshot();
    if(snapshot.meta?.playerKey!==seat.key || snapshot.meta?.campaignId!==seat.soloId ||
       snapshot.meta?.inGameDay!==w.day || Qi(w).partyId!==seat.party)
      throw Error('Не удалось подтвердить роль и дату в личной копии.');
    return snapshot;
  } finally {
    restoreCartels?.(false);
    w.finance=finance; w.wars=wars; w.guestSeats=guestSeats; w._playerProvs=_playerProvs;w._playerBlackout=_playerBlackout;
    country.pol.playerPartyId=previousParty;
    ZQe(w,original);
  }
}
// Build a small lobby catalogue from installed campaign data. Run only on
// the host before boot. No campaign or random game state is created here.
function gcCountriesAtStart() {
  const entries = [];
  for (const key of Object.keys(v1.archetypes)) {
    if (!y5a(key)) continue;
    const {polity, preset} = cEo({key, pop: UDn(key).pop});
    polity.constitution = uEo(key, preset);
    ixo({pol:polity});
    const parties = polity.parties.map(p => String(p.id));
    const partyNames = Object.fromEntries(polity.parties.map(p => [p.id, p.nameDesc]));
    if (parties.length) entries.push({key,pop:UDn(key).pop,gdp:UDn(key).gdp, government:polity.rulingPartyId, parties, partyNames});
  }
  return entries;
}

// One public projection for all spectators. No player context, country assignment,
// private subscriptions or gameplay commands are needed to draw the globe.
function coopWorldView(w,room,last){
  if(w._dayJob || last===room.version)return null;
  const countries=[],index=new Map();
  for(const [key,c] of w.countries){
    countries.push({key,name:On(w,c),a2:c.a2||'',gdp:Number(c.gdp)||0,population:0});
    index.set(key,countries.length);
  }
  const provinces=w.world?.provinces||[];
  const owners=new Uint16Array(provinces.length);
  for(let i=0;i<provinces.length;i++){
    const p=provinces[i],n=index.get(Oe(p))||index.get(p.__countryKey)||0;
    owners[i]=n;
    if(n&&Number.isFinite(p.__pop))countries[n-1].population+=p.__pop;
  }
  const wars=[],seen=new Set();
  for(const source of [w.wars,w.aiWars]){
    for(const war of source?.values()||[]){
      if(!war||war.ended||war.status==='ended')continue;
      const a=war.sideAKey||war.a,b=war.sideBKey||war.b;
      if(!a||!b||a===b)continue;
      const pair=JSON.stringify(a<b?[a,b]:[b,a]);
      if(seen.has(pair))continue;
      seen.add(pair);
      wars.push([a,b]);
    }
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
      if(!c||!Q_(c,takeover.party))throw Error('Роль преемника отсутствует в кампании.');
      coopEnterCartels(w,c,true);
      bMa(w,takeover.key,{partyId:takeover.party});
      c.pol.playerPartyId=takeover.party;
      w._playerProvs=null;
      w._playerBlackout=(c.energy?.deficitFrac||0)>.03;
    }
    const control=Qi(w);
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
    const party=p.playerControl?.partyId||Ka(c)||Vt(c);
    if(!Q_(c,party))throw Error('Партия недоступна.');
    if(seat&&(seat.key!==c.key||seat.party!==party))throw Error('Для смены места сначала выйдите из сессии.');
    const previousSeat=seat;
    seat=coopSeat(id,c.key,party,p);
    seat.joinedDay=w.day;
    seat.soloId='solo-'+globalThis.crypto.randomUUID().replaceAll('-','');
    const first=!seat.observer&&![...room.players.values()].some(s=>!s.observer&&s.key===seat.key);
    if(first){
      await coopAs(h,seat,()=>{LIt(w,c);SYo(w,c.key)},false);
      c.pol.playerPartyId=party;
    }
    await h.commitTransportBoundary(w);
    room.players.set(id,seat);
    try{
      gcRemoveAiOffers(w);
      coopInvalidate(room,'join');h.commit();
      return await coopAs(h,seat,()=>({sessionId:h.sessionId,sessionEpoch:h.sessionEpoch,status:coopStatus(h,seat,room,true)}));
    }catch(error){
      if(room.players.get(id)===seat){
        if(previousSeat)room.players.set(id,previousSeat);
        else room.players.delete(id);
        coopInvalidate(room,'release');
      }
      throw error;
    }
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
    // The limit was captured before queuing this request. A previous job
    // may already have completed a day, even while the next RPC was queued.
    if(Number.isSafeInteger(p.coopThrough)){
      const before=w.day;
      if(w._dayJob)await h.settlePendingDay(w);
      if(w.day!==before)room.version++;
      if(w.day>=p.coopThrough||w.day!==before){
        return coopAs(h,seat,()=>({advanced:w.day-before,status:coopStatus(h,seat,room,seat.seen!==room.version)}));
      }
    }
    const result=await h.advanceDays({days:1});
    room.version++;
    return coopAs(h,seat,()=>({...result,status:coopStatus(h,seat,room,true)}));
  }
  if(command==='clock.pulse'||command==='clock.setSpeed'){
    const last=w.day,rev=h.commitRevision,rate=w.speedIdx;
    if(id==='0'&&command==='clock.pulse'){
      // Do not feed even dt=0 into a blocked clock: the native accumulator
      // can already contain enough time to start another day.
      if(w._dayJob||!Number.isSafeInteger(p.coopThrough)||w.day<p.coopThrough){
        const dt=w._dayJob?0:Math.max(0,Math.min(.25,Number(p.dtSeconds)||0));
        await h.pulse({dtSeconds:dt,deadlineBrake:!!p.deadlineBrake});
      }
    }else if(command==='clock.setSpeed'){
      const running=w.speedIdx>0;
      if(running)room.runSpeed=w.speedIdx;
      if(id==='0')h.setSpeed(p);
      else if(p.sharedPause===true&&running!==(p.speedIdx>0)){
        // A guest has only two actions. The selected rate belongs to the host.
        h.setSpeed({speedIdx:running?0:room.runSpeed||1,manual:true});
      }
      if(w.speedIdx>0)room.runSpeed=w.speedIdx;
    }
    if(w._dayJob&&id!=='0'){
      await h.settlePendingDay(w);
    }
    if(last!==w.day||rev!==h.commitRevision||rate!==w.speedIdx)room.version++;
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
      if(!Object.values(Pe).includes(p.viewId))throw Error('Неизвестный экран.');
      return command==='view.snapshot'?h.viewSnapshot(p):h.subscribeView(p);
    }
    if(command!=='domain.call')throw Error('Неизвестная команда.');
    const method = p.methodId;
    const args = p.args ?? [];
    const descriptor = typeof method === 'string' && VCt.descriptor(method);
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
    const target=method==='declareWarPlan'&&Kh(w,String(args[0]||''))?.primaryDefenseAuthorityKey;
    const competing=target&&!w.wars.has(target)&&room.allWars?.has(target);
    const unavailable=competing&&!coopWarSlot(w,target);
    const answer=await h.domainCall({methodId:method,args});
    coopInvalidate(room,method);
    const status=coopStatus(h,seat,room,true,answer.status);
    if(competing&&coopReverseOnInsert.has(w.wars.get(target))){
      return {...answer,status,coopWarNotice:'Открыт отдельный фронт. Условия мира согласуются отдельно.'};
    }
    if(unavailable&&answer.result===false){
      return {...answer,status,coopWarNotice:'Обе страны уже заняты в других конфликтах. Завершите один из них перед новым объявлением войны.'};
    }
    return {...answer,status};
  });
}
