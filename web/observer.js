// Use the game's existing globe as a public map. The spectator never starts
// a local campaign, opens country setup or holds a simulation port.
function worldObserver({el,node,btn,line,selector,shown,setVisible,room,announce}) {
    const top=node('section'),clock=node('strong'),wars=node('details'),count=node('summary'),list=node('div');
    const place=node('section'),name=node('strong'),population=node('span');
    const dateFormat=new Intl.DateTimeFormat('ru',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'});
    const number=new Intl.NumberFormat('ru',{maximumFractionDigits:2});
    top.id='world-bar';top.hidden=true;clock.id='world-date';wars.id='world-wars';
    wars.append(count,list);top.append(node('h3','Наблюдение'),clock,wars);
    place.id='world-place';place.hidden=true;place.append(name,population);
    el.append(top,place);
    const frames=[],events=[];
    let baseline=null,frozen=false,layer='political',follow=false,playing=null;
    let prior=null,world=null,nations=new Map(),paintKey='',hoverKey='';
    const title=k=>selector.countries.get(k)?.name||nations.get(k)?.name||k;
    function inspect(feature){
        if(!prior||!world||!feature){place.hidden=true;hoverKey='';return}
        const globe=prior.globe,ll=globe._hoverLL;
        const id=ll&&globe._provinceAt?globe._provinceAt(ll[1],ll[0]):-1;
        const row=world.countries[world.owners[id]-1]||nations.get(feature.__key);
        if(!row){place.hidden=true;hoverKey='';return}
        if(hoverKey===row.key)return;
        hoverKey=row.key;
        name.textContent=title(row.key);
        population.textContent=row.population>0?number.format(row.population)+' млн чел.':'';
        place.hidden=false;
    }
    function enter(){
        if(prior)return;
        const globe=window.__geo.globe,screen=document.querySelector('#screen-setup.active,#screen-menu.active');
        if(!globe||!screen||window.__geo.getSim?.()){
            announce('Вернитесь в главное меню для наблюдения.');return;
        }
        prior={globe,screen,display:screen.style.display,inert:screen.inert,mode:globe._mode,
            strategic:globe._forceStrategic,selected:globe.selectedKey,view:globe.setViewInset(0),
            pick:globe.onPick,hover:globe.onHover,enabled:globe.controls.enabled};
        screen.inert=true;screen.style.display='none';
        globe.onPick=null;globe.onHover=inspect;
        globe.setMode('pick');globe.setSelected(null);globe.controls.enabled=true;
        globe._forceStrategic=true;
        clock.textContent='Получаем карту…';delete clock.dataset.day;
        top.hidden=false;wars.hidden=true;wars.open=false;
        setVisible(false);
    }
    function leave(){
        if(!prior)return;
        const {globe,screen,display,inert,mode,strategic,selected,view,pick,hover,enabled}=prior;
        clearInterval(playing);playing=null;frames.length=events.length=0;frozen=false;baseline=null;follow=false;prior=null;world=null;paintKey=hoverKey='';nations.clear();
        top.hidden=place.hidden=true;list.replaceChildren();
        screen.style.display=display;screen.inert=inert;
        globe.onHover=hover;globe.onPick=pick;globe.controls.enabled=enabled;
        globe.clearChoropleth();
        globe._forceStrategic=strategic;
        globe.setSelected(selected);globe.setViewInset(view);globe.setMode(mode);
        setVisible(true);
    }
    function receive(packet){
        if(!prior||packet.round!==room().round)return;
        const v=packet.view;
        if(!Number.isSafeInteger(v?.day)||!Array.isArray(v.countries)||!Array.isArray(v.wars)||!(v.owners instanceof Uint16Array))return;
        const last=frames.at(-1);
        baseline??=v;
        const changes=[];
        for(const [a,b] of v.wars)if(!last?.wars.some(([x,y])=>x===a&&y===b))changes.push({a,b,text:'Война'});
        for(const [a,b] of last?.wars||[])if(!v.wars.some(([x,y])=>x===a&&y===b))changes.push({a,b,text:'Завершение войны'});
        if(last&&v.owners.length===last.owners.length){
            let changed=0,a;
            v.owners.forEach((n,i)=>{if(v.countries[n-1]?.key!==last.countries[last.owners[i]-1]?.key){changed++;a=v.countries[n-1]?.key}});
            if(changed)changes.push({a,text:'Смена границ · '+changed});
        }
        for(const row of changes)events.unshift({...row,day:v.day,version:v.version});
        events.splice(160);
        if(last?.day===v.day&&!changes.length)frames.pop();
        frames.push(v);if(frames.length>150)frames.shift();
        if(frozen)return;
        draw(v);
        if(follow&&changes[0])locate(changes[0].a);
    }
    function locate(key){
        const f=window.__geo?.world?.features?.find(row=>String(row.__key)===key);
        const point=f?.__centroid||f?.__center||f?.center;
        if(Array.isArray(point))prior?.globe.focusObservation([...point.slice(0,2),2.15]);
        else if(f&&typeof prior?.globe.focusCountry==='function')prior.globe.focusCountry(f);
    }
    function draw(v){
        world=v;
        nations=new Map(v.countries.map(c=>[c.key,c]));
        const date=new Date(v.date);
        clock.textContent=Number.isFinite(date.getTime())?dateFormat.format(date):'День '+v.day;
        clock.dataset.day=String(v.day);
        count.textContent='Войны · '+v.wars.length;
        wars.hidden=false;
        list.replaceChildren(...v.wars.map(([a,b])=>node('div',title(a)+' — '+title(b))));
        if(!v.wars.length)list.append(node('div','Нет активных войн'));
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
        hoverKey='';inspect(globe.hovered);
    }
    window.addEventListener('keydown',e=>{
        if(!prior||e.key!=='Escape'||e.repeat)return;
        e.preventDefault();e.stopImmediatePropagation();
        if(wars.open)wars.open=false;else setVisible(!shown());
    },true);
    function dashboard(body,{select,toggle,refresh}){
        if(!prior||!world)return body.append(node('p','Ожидаем карту наблюдателя.'));
        const pop=world.countries.reduce((s,c)=>s+c.population,0);
        const rank=layer==='gdp'?'gdp':'population';
        body.append(node('h3',world.countries.length+' стран · '+number.format(pop)+' млн жителей · '+world.wars.length+' войн'),
            line(select([['political','Политическая'],['gdp','ВВП'],['population','Население'],['change','Изменения границ с начала наблюдения']],layer,k=>{layer=k;draw(world);refresh()}),
            toggle('Следовать за событиями',follow,v=>follow=v)));
        const bar=node('input');bar.type='range';bar.min='0';bar.max=frames.length-1;bar.value=Math.max(0,frames.indexOf(world));
        const label=node('small','День '+world.day);
        function jump(i){frozen=true;draw(frames[i]);bar.value=i;label.textContent='День '+world.day}
        function pause(){clearInterval(playing);playing=null}
        bar.oninput=()=>{pause();jump(+bar.value)};
        body.append(line(label,bar,btn('▶',()=>{pause();if(world===frames.at(-1))jump(0);playing=setInterval(()=>{
            const next=frames.indexOf(world)+1;if(next>=frames.length){pause();return}jump(next)
        },850)}),btn('Стоп',()=>{pause();frozen=true}),btn('В эфир',()=>{pause();frozen=false;draw(frames.at(-1));refresh()})),
            node('small','В памяти остаётся до 150 кадров. Ctrl + Shift + H скрывает интерфейс и возвращает его.'));
        const table=node('div','','gc-list');
        for(const row of [...world.countries].sort((a,b)=>b[rank]-a[rank]))table.append(btn(title(row.key)+' · '+number.format(row[rank])+(rank==='gdp'?' ВВП':' млн'),()=>{locate(row.key);setVisible(false)},'subtle'));
        body.append(node('h3',rank==='gdp'?'Страны по ВВП':'Страны по населению'),table,node('h3','События'));
        for(const e of events)body.append(btn('День '+e.day+' · '+e.text+' · '+[e.a,e.b].filter(Boolean).map(title).join(' — '),()=>{
            const i=frames.findIndex(f=>f.version===e.version);if(i>=0)jump(i);locate(e.a);setVisible(false);
        }));
    }
    return {enter,leave,receive,dashboard,active:()=>!!prior};
}
