function buildLobby({t,node,btn,line,send,announce,room,close,selector,chat,content,details,backup}) {
    const say=(action, fields={})=>send({kind:'lobby',action,...fields});
    const owner=()=>room().mode==='host';
    const self=()=>room().people?.find(p=>p.id===room().self);
    const invite=node('div');
    invite.id='invite';
    const roster=node('div','','roster');
    roster.id='players';
    const count=node('span','','count');
    const headline=line(node('h3',t('Участники')),count);

    const search=node('input');
    search.type='search'; search.id='search';search.placeholder=t('Поиск страны…');
    search.setAttribute('aria-label',t('Поиск страны'));
    search.autocomplete='off';
    const country=node('select'),party=node('select');
    country.id='country';party.id='party';
    const countries=node('label',t('Страна'));
    countries.htmlFor='country';countries.append(search,country);
    const filters=node('details','','filters'),region=node('select'),size=node('select'),wealth=node('select'),exclude=node('input');
    const regions={
        'Европа':'AL AD AT BY BE BA BG HR CY CZ DK EE FI FR DE GR VA HU IS IE IT LV LI LT LU MT MD MC ME NL MK NO PL PT RO RU SM RS SK SI ES SE CH UA GB XK',
        'Азия':'AF AM AZ BH BD BT BN KH CN GE IN ID IR IQ IL JP JO KZ KW KG LA LB MY MV MN MM NP KP OM PK PS PH QA SA SG KR LK SY TW TJ TH TL TR TM AE UZ VN YE HK MO',
        'Африка':'DZ AO BJ BW BF BI CV CM CF TD KM CG CD CI DJ EG GQ ER SZ ET GA GM GH GN GW KE LS LR LY MG MW ML MR MU MA MZ NA NE NG RW ST SN SC SL SO ZA SS SD TZ TG TN UG ZM ZW EH',
        'Америка':'AG AR BS BB BZ BO BR CA CL CO CR CU DM DO EC SV GD GT GY HT HN JM MX NI PA PY PE KN LC VC SR TT US UY VE GL PR',
        'Океания':'AU FJ KI MH FM NR NZ PW PG WS SB TO TV VU NC'
    };
    region.add(new Option(t('Все части света'),''));
    for(const k of Object.keys(regions))region.add(new Option(t(k),k));
    for(const [menu,title,values]of [[size,t('Население, млн'),[1,10,50,100]],[wealth,t('ВВП на душу, тыс.'),[5,15,30,50]]]){
        menu.add(new Option(title,'0'));
        for(const n of values)menu.add(new Option(t('от ')+n,n));
        menu.onchange=filterChanged;
    }
    region.onchange=filterChanged;
    exclude.placeholder=t('Исключить · RU, UA или название');
    const available=()=>selector.options(search.value).filter(c=>(!region.value||regions[region.value].split(' ').includes(c.code))&&
        (c.pop||0)>=+size.value&&(!+wealth.value||1000*c.gdp/c.pop>=+wealth.value));
    function occupied(k,id){return (room().people||[]).filter(p=>(p.key||p.choice?.key)===k&&(!id||(p.party||p.choice?.party)===id)).length}
    const random=btn(t('Случайная'),()=>{
        const skip=exclude.value.toLowerCase().split(',').map(s=>s.trim()).filter(Boolean);
        const pool=available().filter(c=>!occupied(c.key)&&!skip.some(t=>c.code.toLowerCase()===t||c.name.toLowerCase().includes(t)||c.key===t)&&
           !room().board?.rules?.reservations?.some(r=>r.key===c.key&&r.id!==room().self));
        if(!pool.length)return announce(t('Нет свободных стран с такими фильтрами.'));
        fillCountries('');country.value=pool[Math.floor(Math.random()*pool.length)].key;country.onchange();
    },'small');
    filters.append(node('summary',t('Фильтры и случайная страна')),line(region,size,wealth),line(exclude,random));
    const parties=node('label',t('Роль и партия'));
    parties.htmlFor='party';parties.append(party);
    const pick=node('div','','selection');
    const ready=btn(t('Готов'),()=>{
        const me=self();
        if(!ready.disabled&&matches(me?.choice))say('ready',{choice:me.choice,value:!me.ready});
    },'main fill');
    ready.id='ready';
    const start=btn(t('Начать игру'),()=>{
        if(!start.disabled&&room().canStart&&matches(self()?.choice))say('start');
    },'main fill');
    start.id='launch';
    const observe=node('input');observe.type='checkbox';observe.id='observer';
    const watching=node('label','','check');
    watching.append(observe,node('span',t('Наблюдатель · без страны и партии')));
    watching.hidden=owner();
    observe.onchange=()=>{
        search.value='';querying=false;
        countries.hidden=parties.hidden=observe.checked;
        submitChoice({observer:observe.checked});
    };
    pick.append(watching,countries,parties,filters,line(ready,start));

    const description=node('small');
    const load=btn(t('Загрузить сохранение'),()=>{
        const action=document.getElementById('btn-load');
        if(!action || action.disabled || action.classList.contains('hidden')) {
            close();
            announce(t('Загрузите сохранение через главное меню игры.'));
            return;
        }
        close();
        action.click();
    },'subtle small');
    const personal=btn(t('Сохранить для себя'),()=>{
        const action=document.getElementById('po-save');
        if(!room().link)return announce(t('Сначала восстановите связь с ведущим.'));
        if(!action || action.disabled)return announce(t('Откройте сохранения в меню игры клавишей Esc.'));
        close();
        action.click();
    },'main');
    personal.id='save-personal';
    const stop=btn(t('Вернуться в лобби'),()=>say('unwatch'),'main');
    stop.id='stop-observing';
    const left=node('div','','column');
    const restore=btn(t('Обновить состояние карты'),()=>send({kind:'resync'}),'small');
    restore.id='resync';
    const storage=node('div','','storage');
    const capture=btn(t('Резервная копия'),()=>backup.capture(),'main');
    capture.id='make-backup';
    const policy=node('select');policy.id='backup-period';
    policy.setAttribute('aria-label',t('Период резервного копирования'));
    for(const n of [0,7,30,90])policy.add(new Option(n?t('Каждые {0} дн.',n):t('Вручную'),String(n)));
    policy.value=String(backup.interval());
    policy.onchange=()=>backup.configure(Number(policy.value));
    const backupStatus=node('small');
    backup.render(()=>{backupStatus.textContent=backup.label();capture.disabled=backup.busy()});
    storage.append(node('h3',t('Резервные копии')),line(capture,policy),backupStatus);
    const previousSeats=node('details');
    left.append(headline,roster,previousSeats,pick,personal,storage,restore,description,stop,load);
    const cols=node('div','','columns');
    cols.append(left,chat.area);
    const exit=btn(t('Выйти'),()=>send({kind:'leave'}),'small subtle');
    const note=node('small');
    const bottom=line(note,exit);bottom.id='bottom';
    content.replaceChildren(invite,cols,bottom);

    function fillCountries(selected) {
        const list=available();
        // Keep the confirmed choice visible even if a filter excludes it.
        const current=selector.countries.get(selected);
        if(current&&!querying&&!list.some(c=>c.key===selected))list.unshift(current);
        const prompt=list.length?t('Выберите страну'):selector.countries.size?t('Нет совпадений'):t('Получаем список стран…');
        country.replaceChildren(new Option(prompt,''));
        country.options[0].disabled=true;
        for(const row of list)country.add(new Option(row.name+(occupied(row.key)?' · '+occupied(row.key):''),row.key));
        country.value=selected || '';
        if(country.selectedIndex<0)country.selectedIndex=0;
    }
    function fillParties(choice) {
        const entry=selector.countries.get(choice?.key);
        party.replaceChildren();
        if(!entry)party.add(new Option(t('Сначала выберите страну'),''));
        else {
            const ids=[entry.government,...entry.parties.filter(id=>id!==entry.government)];
            for(const id of ids)party.add(new Option(selector.partyName(entry.key,id)+(occupied(entry.key,id)?' · '+occupied(entry.key,id):''),id));
            party.value=choice.party;
        }
    }
    let previous='',querying=false;
    function submitChoice(choice){
        // A refusal republishes exactly the previous roster. Repaint both
        // selectors from that packet even when the roster did not change.
        previous='';
        observe.disabled=ready.disabled=start.disabled=true;
        say('pick',choice);
    }
    function matches(choice){
        return !!choice&&!querying&&(observe.checked?!!choice.observer:
            !choice.observer&&!!country.value&&country.value===choice.key&&!!party.value&&party.value===choice.party);
    }
    function updateActions(){
        const valid=!observe.disabled&&matches(self()?.choice);
        party.disabled=country.disabled||!country.value||querying;
        ready.disabled=!valid;
        start.disabled=!valid||!room().canStart;
    }
    function filterChanged(){
        querying=!!search.value.trim();
        const choice=self()?.choice;
        fillCountries(querying?'':choice?.key);
        fillParties(country.value?choice:null);
        updateActions();
    }
    search.oninput=filterChanged;
    search.onkeydown=e=>{
        if(e.key==='Enter'&&!e.isComposing && country.options.length>1){
            e.preventDefault();country.selectedIndex=1;country.onchange();
        }
    };
    country.onchange=()=>{
        const item=selector.countries.get(country.value);
        if(!item)return;
        search.value='';querying=false;
        fillCountries(item.key);
        const choice={key:item.key,party:item.government};
        fillParties(choice);
        submitChoice(choice);
    };
    party.onchange=()=>{
        if(!country.value || !party.value)return;
        submitChoice({key:country.value,party:party.value});
    };
    function inviteField(label,text) {
        const box=node('label',label);
        const value=node('code',text);
        value.title=t('Нажмите, чтобы скопировать');
        value.tabIndex=0;
        value.setAttribute('role','button');
        value.onclick=async()=>{
            try {await navigator.clipboard.writeText(text);announce(t('Скопировано'))}
            catch {
                const range=document.createRange();range.selectNodeContents(value);
                const selection=window.getSelection();selection.removeAllRanges();selection.addRange(range);
                announce(t('Скопируйте выделенный текст сочетанием Ctrl+C.'));
            }
        };
        value.onkeydown=e=>{if(e.key==='Enter')value.click()};
        box.append(value);return box;
    }
    const rtt=new Map();
    function metrics(){
      for(const player of room().people||[]){
        const field=rtt.get(player.id);
        if(!field)continue;
        field.textContent=!player.online?'—':player.id==='0'?t('Хост'):player.ping?player.ping+t(' мс'):'…';
        field.classList.toggle('away',player.lag>=3||player.ping>=250);
        field.title=player.lag?t('Отставание в игровых днях · {0}',player.lag):t('Время отклика');
      }
    }
    function banner(data){
      const fallback=node('span',data?.code||'—','code');
      if(!/^[A-Z]{2}$/.test(data?.code||''))return fallback;
      const flag=node('img');flag.className='flag';flag.alt=data.code;flag.title=data.name;
      flag.onerror=()=>flag.replaceWith(fallback);
      const code=data.code.toLowerCase();
      flag.src='flags/'+(['af','sy'].includes(code)?'override/':'')+code+'.svg';
      return flag;
    }
    function update(reload=false) {
        const state=room(),me=self();
        const loading=state.stage==='loading';
        const inGame=!!(me?.inGame || details());
        const locked=!!(me?.waiting||loading || !me?.online || !state.link);
        const people=state.people||[];
        invite.hidden=!owner()||!state.invite;
        if(!invite.hidden && !invite.childElementCount){
            const copy=btn(t('Скопировать приглашение'),async()=>{
              const value=room().invite?.combined;
              if(!value)return;
              try{await navigator.clipboard.writeText(value);announce(t('Приглашение скопировано. Пароль передайте отдельно.'))}
              catch{
                let field=invite.querySelector('input');
                if(!field){field=node('input');field.readOnly=true;invite.append(field)}
                field.value=value;field.focus();field.select();announce(t('Нажмите Ctrl+C'));
              }
            },'small');
            copy.id='invite-copy';
            if(state.invite.address.startsWith('steam:'))invite.append(btn(t('Пригласить друзей Steam'),()=>send({kind:'steam-invite'}),'small'));
            invite.append(inviteField(t('Адрес ведущего'),state.invite.address),inviteField(t('Код сессии'),state.invite.code),copy);
        }
        const away=people.filter(p=>!p.online).length;
        count.textContent=(away?t('Без связи {0}',away)+' · ':'')+people.length+' / '+(state.server?.limit||8);
        count.title=t('Занято мест с учётом отключившихся участников');
        previousSeats.hidden=!state.previous?.length;
        if(!previousSeats.hidden){
           previousSeats.replaceChildren(node('summary',t('Состав при сохранении')));
           for(const old of state.previous){
              const role=old.observer?t('Наблюдатель'):(selector.countries.get(old.key)?.name||old.key)+' / '+selector.partyName(old.key,old.party);
              previousSeats.append(node('small',old.name+' · '+role));
           }
        }
        rtt.clear();
        const y=roster.scrollTop;
        roster.replaceChildren();
        for(const p of people) {
            const mine=p.id===state.self;
            const key=p.key||p.choice?.key;
            const role=p.party||p.choice?.party;
            const data=selector.countries.get(key);
            const titles=node('div','','name');
            const title=p.name+(p.id==='0'?t(' · ведущий'):'')+(mine?t(' · вы'):'');
            const subtitle=p.observer?t('Наблюдатель'):key?(data?.name||key)+' / '+selector.partyName(key,role):t('Выбирает роль');
            titles.append(node('strong',title,mine?'me':''),node('small',subtitle));
            titles.title=title+' — '+subtitle;
            const status=p.waiting?t('Ждёт допуска'):!p.online?t('Нет связи'):p.inGame?(p.observer?t('Смотрит'):t('В игре')):p.ready?loading||state.live?t('Входит…'):t('Готов'):t('Не готов');
            const badge=node('span',status,'status '+(!p.online?'away':p.ready?'good':'waiting'));
            const ms=node('small','','rtt');rtt.set(p.id,ms);
            const row=line(banner(data),titles,ms,badge);
            if(mine)row.classList.add('mine');
            if(owner()&&!mine&&!loading){
                const remove=btn('×',()=>{
                    if(confirm(t('Удалить игрока «{0}» из сессии?',p.name)))send({kind:'kick',id:p.id});
                },'small subtle');
                remove.title=t('Убрать игрока');remove.setAttribute('aria-label',t('Убрать {0}',p.name));row.append(remove);
            }
            roster.append(row);
        }
        roster.scrollTop=y;metrics();
        const chosen=me?.choice;
        const id=JSON.stringify([chosen,people.map(p=>p.choice)]);
        if(reload || previous!==id&&(!querying||chosen?.observer)) {
            previous=id;
            if(chosen?.observer||observe.checked){search.value='';querying=false}
            fillCountries(querying?'':chosen?.key);
            fillParties(country.value?chosen:null);
        }
        observe.checked=!!chosen?.observer;
        countries.hidden=parties.hidden=observe.checked;
        filters.hidden=observe.checked;pick.hidden=inGame||!!me?.waiting;
        stop.hidden=!me?.inGame||!me?.observer;stop.disabled=locked;
        storage.hidden=!owner()||!inGame||!state.live;
        restore.hidden=!inGame||!state.live;restore.disabled=locked;observe.disabled=locked;
        personal.hidden=owner()||!!me?.observer||!state.live||!me?.key||!details();
        personal.disabled=locked;
        search.disabled=locked||observe.checked;country.disabled=locked||observe.checked||!selector.countries.size;
        random.disabled=country.disabled;
        ready.textContent=(me?.ready?t('Снять готовность'):state.live?(observe.checked?t('Начать наблюдение'):t('Готов')):t('Готов'));
        ready.setAttribute('aria-pressed',String(!!me?.ready));
        ready.classList.toggle('main',!me?.ready);
        start.hidden=!owner()||state.live;
        updateActions();
        const connected=state.link;
        const readyCount=people.filter(p=>p.ready&&p.online).length;
        description.textContent=me?.waiting?t('Ожидайте подтверждения входа ведущим.'):!connected?t('Восстанавливаем соединение…'):inGame?
            (me?.observer?t('Вращайте глобус мышью. Наведите курсор на территорию для просмотра сведений.'):owner()?t('Вы управляете временем и загружаете общую кампанию. Гости могут делать личные копии.'):
              t('Выберите имя и сохраните игру на этом компьютере. Чтобы продолжить в одиночку, загрузите копию из главного меню вне лобби.')):
            loading?t('Ведущий загружает кампанию…'):observe.checked?t('Откроется общая карта мира. Вам доступны наблюдение и чат.'):state.live?t('После подтверждения вы войдёте в действующую кампанию.'):
            t('Можно выбрать одну страну вдвоём и играть за одну или разные партии.');
        const disconnected=state.mode==='join'&&!connected;
        note.textContent=disconnected?t('Можно дождаться подключения или выйти из лобби.'):
            state.live?inGame?(me?.observer?t('Режим наблюдения'):t('Для выхода вернитесь в главное меню.')):t('Кампания уже началась'):
            t('Готовы {0} из {1}',readyCount,people.length)+(state.canStart&&!owner()?t(' · Ждём ведущего'):'');
        // A dropped boot reply can leave the host's seat ahead of the local menu.
        const stranded=state.mode==='join'&&me?.inGame&&!me.observer&&!details()&&
            document.getElementById('screen-menu')?.classList.contains('active');
        exit.hidden=!disconnected&&!stranded&&(inGame||loading);
        exit.textContent=(owner()?t('Закрыть сессию'):t('Выйти из лобби'));
        const resume=document.getElementById('btn-load');
        load.hidden=!owner()||state.live||loading||!document.getElementById('screen-menu')?.classList.contains('active')||
            !resume||resume.classList.contains('hidden');
        load.disabled=people.some(p=>p.id!=='0'&&(!p.online||!p.ready));
        chat.update();
    }
    function refresh(){update(true)}
    refresh();
    function snapshot(){
        return {search:search.value,region:region.value,size:size.value,wealth:wealth.value,
            exclude:exclude.value,open:filters.open,top:roster.scrollTop,chat:chat.scrollTop()};
    }
    function restoreDraft(draft){
        search.value=draft.search;region.value=draft.region;size.value=draft.size;
        wealth.value=draft.wealth;exclude.value=draft.exclude;filters.open=draft.open;
        filterChanged();roster.scrollTop=draft.top;chat.scrollTop(draft.chat);
    }
    return {update,refresh,metrics,snapshot,restoreDraft};
}
