// The UI can receive a new status before the native client has installed it.
// Sample the applied revision. Unchanged references on an idle revision may
// skip one check, but never submit the old hash as a second confirmation.
function coopTelemetry(){
  let previous=null;
  return sim=>{
    const applied=sim?.status?.coop;
    if(applied?.stamp==null||applied.day!==sim.day||sim.status.fault){
      previous=null;
      return;
    }
    const views=new Map();
    const read=id=>{
      if(!views.has(id)){
        try{views.set(id,sim.readView(id))}catch{views.set(id,null)}
      }
      return views.get(id);
    };
    const partial=previous?.sim===sim&&previous.stamp===applied.stamp&&previous.day===sim.day;
    const changed=partial?{has:id=>read(id)!==previous.views.get(id)}:null;
    const proof=coopSignature(read('shell'),read('player.control'));
    const parts=coopSignature.parts(read,partial?{}:null,changed);
    previous=partial?null:{sim,day:sim.day,stamp:applied.stamp,views};
    return {stamp:applied.stamp,day:sim.day,proof,parts};
  };
}

// Geoplanetical MULTIPLAYER • the window exists only in the launched game process.
function mountCoop(adapters,version,styles,initial){
  const i18n=coopLabels(initial),{t}=i18n;
  const wire=coopWire(),emit=globalThis.__gcSend;
  const root=document.createElement('div');
  root.id='geoplanetical-coop';root.lang=i18n.locale;
  document.body.appendChild(root);
  const el=root.attachShadow({mode:'open'});
  const node=(tag,text='',cls='')=>{
    const item=document.createElement(tag);item.textContent=text;item.className=cls;return item;
  };
  const btn=(title,fn,cls='')=>{
    const item=node('button',title,cls);item.type='button';item.onclick=fn;return item;
  };
  const line=(...children)=>{const row=node('div','','line');row.append(...children);return row};
  function write(packet){
    const text=wire.pack(packet);
    const size=384*1024;
    for(let i=0;i<text.length;i+=size)emit((i+size<text.length?'1':'0')+text.slice(i,i+size));
  }

  let state={mode:'off'},info=null,shown=false,noticeTimer,lobby=null;
  const pane=node('section'),offerPanel=node('section'),offers=node('div'),toast=node('div');
  const progress=node('div'),bar=node('progress'),caption=node('span');
  progress.id='gc-progress';progress.hidden=true;progress.setAttribute('role','status');
  bar.max=100;progress.append(caption,bar);let progressTimer;
  const content=node('div'),heading=node('h2'),kicker=node('div','','eyebrow');
  const context=node('span');
  kicker.append(node('span','Geoplanetical MULTIPLAYER','gc-brand'),context);
  pane.id='room-window';pane.hidden=true;pane.setAttribute('role','dialog');
  heading.id='coop-heading';pane.setAttribute('aria-labelledby',heading.id);
  toast.id='toast';toast.hidden=true;toast.setAttribute('role','status');
  offerPanel.id='offers';offerPanel.hidden=true;offerPanel.append(node('h3',t('Дипломатия')),offers);
  const header=node('header');
  const group=node('div');group.append(kicker,heading);
  const closeButton=btn('×',()=>setVisible(false),'close subtle');
  closeButton.setAttribute('aria-label',t('Свернуть'));
  header.append(group,closeButton);pane.append(header,content);
  el.append(node('style',styles),toast,offerPanel,pane,progress);
  const {button:tab,layout,connection}=mountMultiplayerButton(el,pane,()=>setVisible(!shown),t);
  tab.setAttribute('aria-expanded','false');
  for(const name of ['keydown','keyup','keypress','wheel','pointerdown','pointerup','click','mousedown','mouseup','dblclick','contextmenu']) {
    root.addEventListener(name,event=>event.stopPropagation());
  }
  pane.addEventListener('keydown',event=>{
    if(event.key==='Escape'&&!event.defaultPrevented&&!event.isComposing&&!event.repeat){event.preventDefault();setVisible(false);tab.focus()}
  });
  const notes=[];
  const note=text=>{
    notes.push(new Date().toLocaleTimeString(i18n.locale)+' · '+text);if(notes.length>100)notes.shift();
    toast.textContent=text;
    toast.hidden=false;
    clearTimeout(noticeTimer);
    noticeTimer=setTimeout(()=>toast.hidden=true,5500);
  };
  const tools={t,i18n,node,btn,line,send:write,announce:note,room:()=>state,shown:()=>shown,tab};
  const selector=createCampaignSelector(()=>state,write,()=>setVisible(false),note,i18n);
  const chat=createRoomChat({...tools,partyLabel:selector.partyLabel});
  const windows=coopWindows({...tools,changeLanguage,el,header,pane,offers:offerPanel,setVisible,layout,chat,version,content});
  const login=coopLogin(tools,adapters,()=>shown&&state.mode==='off'&&!window.__geo?.getSim?.());
  const backup=coopBackups(tools);
  // Give an active map draft first refusal of Escape outside form controls.
  const map=sharedMap({...tools,el,chat,hide:()=>setVisible(false)});
  const viewer=worldObserver({...tools,el,selector,setVisible});
  const countryName=key=>selector.countries.get(String(key))?.name||String(key);
  const desk=commandDesk({...tools,el,content,pane,layout,chat,viewer,selector,map,notes,countryName,describe,details:()=>info});
  function changeLanguage(code){
    if(!i18n.selectPreference(code))return;
    root.lang=i18n.locale;
    try{localStorage.setItem('gc.lang',code)}catch{}
    write({kind:'language',code,resolved:i18n.locale});
    toast.hidden=true;
    closeButton.setAttribute('aria-label',t('Свернуть'));
    offerPanel.firstChild.textContent=t('Дипломатия');
    connection(state,state.live?info?.waitingFor:null);
    selector.localize();chat.localize();windows.localize();viewer.localize();
    if(!progress.hidden)paintProgress();
    signature='';paintOffers();
    const draft=lobby?.snapshot();
    lobby=null;paint();
    if(draft)lobby?.restoreDraft(draft);
  }

  function setVisible(value){
    shown=value;
    pane.hidden=!shown;
    tab.setAttribute('aria-expanded',String(shown));
    if(shown){paint();chat.read()}
    else {windows.updates.refresh();chat.release()}
  }

  function paint(){
    const active=state.mode!=='off';
    windows.updates.refresh();
    pane.classList.toggle('wide',active);
    context.textContent=active?(state.mode==='host'?t('Ведущий'):t('Гость'))+' / '+(state.server?.title||t('Подключение')):version;
    heading.textContent=(active?((info||viewer.active())?t('Участники и чат'):t('Лобби')):t('Сетевая игра'));
    if(!active) {
      lobby=null;
      if(shown)content.replaceChildren(window.__geo?.getSim?.()
          ? node('p',t('Вернитесь в главное меню, чтобы создать сессию или подключиться к ведущему.'))
          : login.form(paint));
    } else if(!lobby) lobby=buildLobby({...tools,backup,content,selector,chat,close:()=>setVisible(false),details:()=>info});
    else if(shown)lobby.update();
    else chat.update(); // Keep recipients and microphone permissions current.
    desk.update();
    if(shown){layout();windows.fit()}
  }
  let queue='', signature='';
  function describe(term, card) {
    switch (term.type) {
      case 'annex': {
        const provinces=window.__geo?.world?.provinces;
        const names=(term.provIds||[]).map((id,i)=>provinces?.[id]?.__name||card?.provinces?.[i]||String(id));
        return names.length?t('Уступка территорий — {0}',names.join(', ')):t('Уступка территорий');
      }
      case 'truce': return t('Перемирие на {0} лет',term.years);
      case 'status_change': return t('Изменение статуса · {0}',term.goalId);
      case 'operation_end': return t('Завершение операции');
      case 'disarm': return t('Разоружение');
      case 'renounce_claims': return t('Отказ от претензий');
      case 'return_occupied': return t('Возврат занятых территорий');
      default: return term.type;
    }
  }
  const outcomes={expired:'срок истёк','mandate-ended':'смена правительства',withdrawn:'отозвано',
    refused:'отклонено',countered:'встречное предложение',signed:'подписано'};

  function paintOffers() {
    const cards = info?.offers ?? [];
    const key = JSON.stringify([cards,cards.map(card=>card.until-info.day<=2)]);
    if (signature === key) return;
    signature = key;
    offerPanel.hidden = cards.length === 0;
    const expanded=new Set(Array.from(offers.querySelectorAll('details[open]'),item=>item.dataset.offer));
    offers.replaceChildren();
    for (const card of cards) {
      const row = node('article');
      const heading = card.received ? (card.counter ? t('Встречные условия') : t('Предложение мира')) : t('Мир предложен');
      row.append(node('h2', heading), node('p', card.sender + ' → ' + card.recipient));
      const terms = node('ul');
      for (const demand of card.demands) terms.append(node('li', describe(demand, card)));
      if (card.demands.length === 0) terms.append(node('li', t('Мир без дополнительных требований')));
      if(card.note)row.append(node('p',card.note));
      if(card.history?.length){
         const old=card.history.at(-1),log=node('details');
         log.dataset.offer=card.id;log.open=expanded.has(card.id);
         log.append(node('summary',t('История переговоров · ')+card.history.length));
         for(const entry of card.history){
            const terms=(entry.terms||[]).map(t=>describe(t)).join(', ')||t('Мир без дополнительных требований');
            log.append(node('p',t('День {0}',entry.day)+' · '+countryName(entry.from)+' → '+countryName(entry.to)+' · '+(t(outcomes[entry.outcome])||entry.outcome)+' · '+terms));
         }
         row.append(log);
         if(card.counter){
            const diff=(a,b)=>a.filter(term=>!b.some(t=>JSON.stringify(t)===JSON.stringify(term)));
            for(const term of diff(old.terms||[],card.demands))row.append(node('small','− '+describe(term)));
            for(const term of diff(card.demands,old.terms||[]))row.append(node('small','+ '+describe(term,card)));
         }
      }
      if(card.until-info.day<=2)row.append(node('strong',t('Истекает срок предложения!')));
      row.append(terms, node('small', t('Можно ответить до дня {0} включительно',card.until)));
      if (card.received) {
        row.append(line(
          btn(t('Принять'), () => bridge.answer(card.id, 'accept'), 'main fill'),
          btn(t('Отклонить'), () => bridge.answer(card.id, 'refuse'), 'fill')
        ));
        row.append(btn(t('Предложить свои условия'), () => bridge.counter(card), 'fill'));
      } else {
        row.append(line(btn(t('Отозвать предложение'), () => bridge.answer(card.id, 'withdraw'), 'fill')));
      }
      if (offers.childElementCount) offers.append(node('hr'));
      offers.append(row);
    }
  }

  function explain(command, result) {
    if (command === 'coop.answer' && result.ok) {
      note(result.withdrawn ? t('Предложение отозвано') : result.accepted ? t('Мир заключён') : t('Предложение отклонено'));
      return;
    }
    const warnings = {
      superseded: t('Эти условия больше не действуют. Проверьте новое предложение.'),
      pending: t('Переговоры уже идут. Откройте карточку, чтобы изменить условия.'),
      mandate: t('Для переговоров нужны полномочия правительства.'),
      wrong_side: t('Ответить может только получатель предложения.'),
      absent: t('Ожидаем возвращения второго правительства.'),
      expired: t('Срок предложения истёк.'),
      war_changed: t('Состав участников войны изменился.'),
      coop_last_province: t('Условия лишают игрока последней провинции. Оставьте его стране хотя бы одну провинцию.'),
      use_negotiation: t('Отправьте предложение через окно мирных переговоров.'),
      cooldown: t('Повторное предложение можно отправить с игрового дня {0}.',result.until)
    };
    if (Object.hasOwn(warnings, result.reasonId)) note(warnings[result.reasonId]);
    else if (command === 'coop.answer') note(t('Проверьте условия и состав правительства.'));
  }

  const bridge = connectGamePort({
    room: () => state, output: write, translate:i18n.message, notice: note, onResult: explain,
    display(value) {
      // The lobby does not display the day. Backups and offer expiry do.
      const redraw = !value || !info || value.party !== info.party || value.key !== info.key ||
        value.executive !== info.executive || value.signed?.[0]?.id !== info.signed?.[0]?.id;
      if (value?.waitingFor !== info?.waitingFor) connection(state, value?.waitingFor);
      info = value;
      backup.tick(info);
      paintOffers();
      if (redraw) paint();
    }
  });

  let lastProgress;
  function paintProgress(){
    const {label,value}=lastProgress;
    caption.textContent=i18n.message(label)+(value>=0?' · '+value+'%':'');
  }
  let starting='',mapSeat='';
  const telemetry=coopTelemetry();
  function receiveRoom(packet) {
    const old=state;
    state=packet;
    const me=state.people?.find(p=>p.id===state.self);
    const changed=old.mode!==state.mode||(old.live&&!state.live)||
        (old.round!=null&&state.round!=null&&old.round!==state.round);
    if(changed||state.back)telemetry(null);
    // Private diagnostics never belong to the shared lobby snapshot.
    if(!changed&&state.mode==='host'&&old.self===state.self){
      for(const player of state.people||[]){
        const prior=old.people?.find(p=>p.id===player.id);
        if(!player.online||!prior?.online||player.key!==prior.key||player.party!==prior.party)continue;
        player.errors=prior.errors;player.panel=prior.panel;
      }
    }
    // A reconnect welcome has no roster. It cannot revoke a seat or erase a draft.
    const seat=state.back&&!me&&!changed?mapSeat:state.live&&me?.inGame?JSON.stringify([me.id,me.observer,me.key,me.party]):'';
    if(changed||(mapSeat&&mapSeat!==seat))map.reset();
    mapSeat=seat;
    state.peaceNote=changed?'':old.peaceNote;
    state.economy=localStorage.getItem('gc.low')==='on';
    tab.dispatchEvent(new CustomEvent('gc-layout',{detail:!!state.live}));
    connection(state, state.live ? info?.waitingFor : null);
    map.restore(state.board?.markers,state.sentAt);
    if(state.mode==='host'&&state.people?.some(p=>p.waiting&&!old.people?.find(o=>o.id===p.id)))note(t('Запрос на вход · откройте «Комната».'));
    if(state.board?.votes?.length>(old.board?.votes?.length||0))note(t('Нужно согласование решения · откройте «Команда».'));
    const active=state.mode==='host'||state.mode==='join';
    const watch=state.mode==='join'&&state.live&&me?.inGame&&me.observer;
    if(state.back&&!me&&viewer.active())return;
    if(viewer.active()&&!watch)viewer.leave();
    bridge.listen(active&&!watch);
    if(!active){
        starting='';info=null;selector.catalog([]);chat.reset();paintOffers();paint();return;
    }
    if(state.mode==='join'&&!state.live&&old.live&&info){
        note(t('Ведущий вышел из кампании. Вернитесь в главное меню.'));
        info=null;paintOffers();
    }
    if(state.back){bridge.resume();note(t('Соединение восстановлено.'))}
    if(old.mode==='off'){login.joined();toast.hidden=true;setVisible(true)}
    else paint();
    map.checkSharing();
    if(watch){starting='';viewer.enter();desk.update();return}
    const go=me?.ready && me.choice && !me.observer && (!me.key||me.returning) && state.link &&
        (state.mode==='host' ? state.stage==='loading' && !state.restoring : state.stage==='live');
    const attempt=go&&!info?JSON.stringify([state.self,state.round,state.stage,me.choice.key,me.choice.party]):'';
    if(attempt!==starting){
        starting=attempt;
        if(!attempt)return;
        void selector.begin(me.choice);
    }
  }

  setInterval(()=>{
    if(!state.link||!state.live||!info||state.mode!=='join'){telemetry(null);return}
    const value=telemetry(window.__geo?.getSim?.());
    if(value)write({kind:'telemetry',value});
  },2000);
  return (chunk,more)=>{
    queue+=chunk;if(more)return;
    const text=queue;queue='';
    const packet=wire.unpack(text);
    switch(packet.kind){
      case 'update-status':windows.updates.receive(packet);break;
      case 'game': bridge.receive(packet.msg); break;
      case 'clock-push': bridge.pushClock(packet.status); break;
      case 'clock-sync': bridge.pullClock(packet.retry===true); break;
      case 'marker':map.receive(packet.marker,packet.sentAt);break;
      case 'voice':chat.audio.play(packet);break;
      case 'log':case 'receipt':case 'perf':case 'vault':desk.receive(packet);break;
      case 'world': viewer.receive(packet); break;
      case 'note': note(i18n.message(packet.text)); break;
      case 'steam-code':login.steam(packet.code);break;
      case 'servers':login.results(packet.items);break;
      case 'recent':login.history(packet.items);break;
      case 'refresh':bridge.repair();note(t('Получаем актуальное состояние карты…'));break;
      case 'metrics':
        for(const m of packet.records){
          const seat=state.people?.find(p=>p.id===m.id);
          if(seat){seat.ping=m.ms;seat.lag=m.lag;seat.jitter=m.jitter;seat.lost=m.lost;seat.errors=m.errors;seat.panel=m.panel}
        }
        connection(state, state.live ? info?.waitingFor : null);if(shown)lobby?.metrics();desk.receive(packet);break;
      case 'progress':
        clearTimeout(progressTimer);progress.hidden=false;
        bar.value=Math.max(0,packet.value);bar.hidden=packet.value<0;
        lastProgress=packet;paintProgress();
        if(packet.value===100||packet.value<0)progressTimer=setTimeout(()=>progress.hidden=true,3200);
        break;
      case 'chat': chat.append(packet.row); break;
      case 'history': chat.restore(packet.rows); break;
      case 'catalog': selector.catalog(packet.items);lobby?.refresh();break;
      case 'offline':
        starting='';chat.release();state.link=false;map.checkSharing();viewer.updateTiming();
        connection(state);note(t('Связь потеряна. Переподключение…'));paint();break;
      case 'room': receiveRoom(packet);break;
    }
  };
}
