// Use the game's existing globe as a public map. The spectator never starts
// a local campaign, opens country setup or holds a simulation port.
function worldObserver({i18n,t,el,node,btn,line,selector,shown,setVisible,room,announce,tab}) {
    const top=node('section'),clock=node('strong'),timing=node('small'),wars=node('details'),count=node('summary'),list=node('div');
    const place=node('section'),name=node('strong'),population=node('span');
    const heading=node('h3');
    let dateFormat,number;
    function localize(){
        heading.textContent=t('Наблюдение');
        dateFormat=new Intl.DateTimeFormat(i18n.locale,{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'});
        number=new Intl.NumberFormat(i18n.locale,{maximumFractionDigits:2});
        if(world)draw(world);
        else if(prior)clock.textContent=t('Получаем карту…');
        updateTiming();
    }
    top.id='world-bar';top.hidden=true;clock.id='world-date';wars.id='world-wars';
    wars.append(count,list);top.append(heading,clock,timing,wars);
    place.id='world-place';place.hidden=true;place.append(name,population);
    el.append(top,place);
    const frames=[],events=[];
    let baseline=null,frozen=false,layer='political',follow=false,playing=null;
    let prior=null,world=null,nations=new Map(),paintKey='',hoverKey='',updateDashboard=null;
    const title=k=>selector.countries.get(k)?.name||nations.get(k)?.name||k;
    function updateTiming(){
        const delay=room().board?.rules?.delay||0;
        timing.textContent=!room().link?t('Нет связи'):playing?t('Повтор'):frozen?t('Пауза'):delay?t('Задержка ')+delay+t(' с'):'';
        timing.hidden=!timing.textContent;
    }
    function inspect(feature){
        if(!prior||!world||!feature){place.hidden=true;hoverKey='';return}
        const globe=prior.globe,ll=globe._hoverLL;
        const id=ll&&globe._provinceAt?globe._provinceAt(ll[1],ll[0]):-1;
        const row=world.countries[world.owners[id]-1]||nations.get(feature.__key);
        if(!row){place.hidden=true;hoverKey='';return}
        if(hoverKey===row.key)return;
        hoverKey=row.key;
        name.textContent=title(row.key);
        population.textContent=row.population>0?t('{0} млн чел.',number.format(row.population)):'';
        place.hidden=false;
    }
    function enter(){
        if(prior&&prior.round===room().round){updateTiming();updateDashboard?.();return}
        if(prior)leave();
        const globe=window.__geo.globe,screen=document.querySelector('#screen-setup.active,#screen-menu.active');
        if(!globe||!screen||window.__geo.getSim?.()){
            announce(t('Вернитесь в главное меню для наблюдения.'));return;
        }
        prior={globe,screen,round:room().round,display:screen.style.display,inert:screen.inert,mode:globe._mode,
            strategic:globe._forceStrategic,selected:globe.selectedKey,view:globe.setViewInset(0),
            pick:globe.onPick,hover:globe.onHover,enabled:globe.controls.enabled};
        screen.inert=true;screen.style.display='none';
        globe.onPick=null;globe.onHover=inspect;
        globe.setMode('pick');globe.setSelected(null);globe.controls.enabled=true;
        globe._forceStrategic=true;
        clock.textContent=t('Получаем карту…');delete clock.dataset.day;updateTiming();
        top.hidden=false;wars.hidden=true;wars.open=false;
        setVisible(false);
    }
    function leave(){
        if(!prior)return;
        const {globe,screen,display,inert,mode,strategic,selected,view,pick,hover,enabled}=prior;
        pause();updateDashboard=null;frames.length=events.length=0;frozen=false;baseline=null;follow=false;prior=null;world=null;paintKey=hoverKey='';nations.clear();
        top.hidden=place.hidden=true;list.replaceChildren();
        screen.style.display=display;screen.inert=inert;
        globe.onHover=hover;globe.onPick=pick;globe.controls.enabled=enabled;
        globe.clearChoropleth();
        globe._forceStrategic=strategic;
        globe.setSelected(selected);globe.setViewInset(view);globe.setMode(mode);
        setVisible(true);
    }
    function receive(packet){
        if(!prior||packet.round!==prior.round||packet.round!==room().round)return;
        const v=packet.view;
        if(!Number.isSafeInteger(v?.version)||!Number.isSafeInteger(v.day)||!Array.isArray(v.countries)||!Array.isArray(v.wars)||!(v.owners instanceof Uint16Array))return;
        const last=frames.at(-1);
        if(last&&v.version<=last.version)return;
        baseline??=v;
        const changes=[];
        // The first delayed frame is a baseline. Swapping the order of the
        // participants in the public list does not start a new conflict.
        if(last){
            const pairs=rows=>new Map(rows.map(([a,b])=>[JSON.stringify([a,b].sort()),[a,b]]));
            const before=pairs(last.wars),after=pairs(v.wars);
            for(const [id,[a,b]] of after)if(!before.has(id))changes.push({a,b,text:'Война'});
            for(const [id,[a,b]] of before)if(!after.has(id))changes.push({a,b,text:'Завершение войны'});
        }
        if(last&&v.owners.length===last.owners.length){
            let changed=0,a,province;
            v.owners.forEach((n,i)=>{
                const now=v.countries[n-1]?.key,old=last.countries[last.owners[i]-1]?.key;
                if(now===old)return;
                if(!changed){a=now||old;province=i}
                changed++;
            });
            if(changed)changes.push({a,province,text:'Смена границ · ',changed});
        }
        for(const row of changes)events.unshift({...row,day:v.day,version:v.version});
        events.splice(160);
        // Never coalesce away a bookmarked event or the paused playhead.
        if(last?.day===v.day&&!changes.length&&!(frozen&&last===world)&&!events.some(e=>e.version===last.version))frames.pop();
        frames.push(v);
        if(frames.length>150){
            const [old]=frames.splice(frozen&&frames[0]===world?1:0,1);
            for(let i=events.length-1;i>=0;i--)if(events[i].version===old.version)events.splice(i,1);
        }
        if(frozen){updateDashboard?.();return}
        draw(v);
        if(follow&&changes[0])locate(changes[0].a,changes[0].province);
    }
    function locate(key,province){
        const f=window.__geo?.world?.features?.find(row=>String(row.__key)===key);
        const point=window.__geo?.world?.provinces?.[province]?.__centroid||f?.__centroid||f?.__center||f?.center;
        if(Array.isArray(point)&&Number.isFinite(point[0])&&Number.isFinite(point[1]))prior?.globe.focusObservation([...point.slice(0,2),2.15]);
        else if(f&&typeof prior?.globe.focusCountry==='function')prior.globe.focusCountry(f);
    }
    function draw(v){
        world=v;
        nations=new Map(v.countries.map(c=>[c.key,c]));
        const date=new Date(v.date);
        clock.textContent=Number.isFinite(date.getTime())?dateFormat.format(date):t('День {0}',v.day);
        clock.dataset.day=String(v.day);
        count.textContent=t('Войны · {0}',v.wars.length);
        wars.hidden=false;
        list.replaceChildren(...v.wars.map(([a,b])=>node('div',title(a)+' — '+title(b))));
        if(!v.wars.length)list.append(node('div',t('Нет активных войн')));
        const globe=prior.globe;
        const key=layer+'|'+(layer==='political'?v.countries.map(c=>c.key).join('|'):v.version)+';'+v.owners.join(',');
        if(key!==paintKey){
            const palette=globe.politicalPalette();
            const max=Math.max(1,...v.countries.map(r=>r[layer]||0));
            const colors=v.countries.map(row=>{
                if(!['population','gdp'].includes(layer))return palette.get(row.key)?.fill||[120,133,145];
                const t=Math.sqrt((row[layer]||0)/max);
                return layer==='gdp'?[40+182*t,60+151*t,85+30*t]:[45+50*t,60+168*t,86+155*t];
            });
            const fills=[];
            for(const p of window.__geo.world.provinces){
                const id=p.__provId,fill=colors[v.owners[id]-1];
                if(layer==='change'&&baseline.countries[baseline.owners[id]-1]?.key!==v.countries[v.owners[id]-1]?.key)fills[id]=[242,163,66,255];
                else if(fill)fills[id]=[fill[0],fill[1],fill[2],255];
            }
            globe.setProvinceChoropleth(fills);
            paintKey=key;
        }
        hoverKey='';inspect(globe.hovered);updateTiming();updateDashboard?.();
    }
    window.addEventListener('keydown',e=>{
        if(!prior||e.key!=='Escape'||e.repeat||e.isComposing||e.defaultPrevented)return;
        const path=e.composedPath();
        if(path.includes(el.host)&&!path.includes(tab)&&!path.includes(wars))return;
        if(path.some(n=>n.isContentEditable||['INPUT','TEXTAREA','SELECT'].includes(n.tagName)))return;
        e.preventDefault();e.stopImmediatePropagation();
        if(wars.open)wars.open=false;else setVisible(!shown());
    },true);
    function pause(){clearInterval(playing);playing=null;updateTiming()}
    function jump(frame){if(frame){frozen=true;draw(frame)}}
    function dashboard(body,{select,toggle}){
        const summary=node('h3');
        const controls=node('div'),heading=node('h3'),table=node('div','','gc-list'),history=node('div');
        const bar=node('input'),label=node('small');
        bar.type='range';bar.min='0';bar.setAttribute('aria-label',t('Кадр наблюдения'));
        bar.oninput=()=>{pause();jump(frames[+bar.value])};
        controls.hidden=true;
        controls.append(line(select([['political',t('Политическая')],['gdp',t('ВВП')],['population',t('Население')],['change',t('Изменения границ с начала наблюдения')]],layer,k=>{layer=k;draw(world)}),
            toggle(t('Следовать за событиями'),follow,v=>follow=v)),
            line(label,bar,btn('▶',()=>{
                pause();
                if(world===frames.at(-1))jump(frames[0]);
                playing=setInterval(()=>{
                    const next=frames.find(f=>f.version>world.version);
                    if(next)jump(next);else pause();
                },850);
                updateTiming();
            }),btn(t('Стоп'),()=>{frozen=true;pause()}),btn(t('В эфир'),()=>{pause();frozen=false;draw(frames.at(-1))})),
            node('small',t('В памяти остаётся до 150 кадров. Ctrl + Shift + H скрывает интерфейс и возвращает его.')),
            heading,table,node('h3',t('События')),history);
        body.append(summary,controls);
        let lastWorld,lastRank,lastEvent,lastCount;
        updateDashboard=()=>{
            if(!body.contains(summary)){updateDashboard=null;return}
            const delay=room().board?.rules?.delay||0;
            if(!world){
                summary.textContent=t('Ожидаем карту наблюдателя.')+(delay?t(' Задержка · ')+delay+t(' с'):'');
                return;
            }
            controls.hidden=false;
            bar.max=frames.length-1;bar.value=frames.indexOf(world);
            label.textContent=t('День {0}',world.day)+(delay?t(' · задержка ')+delay+t(' с'):'');
            const rank=layer==='gdp'?'gdp':'population';
            if(lastWorld!==world||lastRank!==rank){
                lastWorld=world;lastRank=rank;
                const pop=world.countries.reduce((s,c)=>s+c.population,0);
                summary.textContent=world.countries.length+t(' стран · ')+number.format(pop)+t(' млн жителей · ')+world.wars.length+t(' войн');
                heading.textContent=rank==='gdp'?t('Страны по ВВП'):t('Страны по населению');
                const scroll=table.scrollTop,focused=table.contains(el.activeElement)?el.activeElement.dataset.country:null;
                const rows=[...world.countries].sort((a,b)=>b[rank]-a[rank]).map(row=>{
                    const button=btn(title(row.key)+' · '+number.format(row[rank])+(rank==='gdp'?t(' ВВП'):t(' млн')),()=>{locate(row.key);setVisible(false)},'subtle');
                    button.dataset.country=row.key;
                    return button;
                });
                table.replaceChildren(...rows);
                if(focused)rows.find(b=>b.dataset.country===focused)?.focus({preventScroll:true});
                table.scrollTop=scroll;
            }
            if(lastEvent===events[0]&&lastCount===events.length)return;
            lastEvent=events[0];lastCount=events.length;
            history.replaceChildren(...events.map(e=>btn(t('День {0}',e.day)+' · '+t(e.text)+(e.changed||'')+' · '+[e.a,e.b].filter(Boolean).map(title).join(' — '),()=>{
                const frame=frames.find(f=>f.version===e.version);
                if(!frame)return;
                pause();jump(frame);locate(e.a,e.province);setVisible(false);
            })));
        };
        updateDashboard();
    }
    localize();
    return {localize,enter,leave,receive,dashboard,updateTiming,active:()=>!!prior};
}
