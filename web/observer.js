// Use the game's existing globe as a public map. The spectator never starts
// a local campaign, opens country setup or holds a simulation port.
function worldObserver({el,node,selector,shown,setVisible,room,announce}) {
    const top=node('section'),clock=node('strong'),wars=node('details'),count=node('summary'),list=node('div');
    const place=node('section'),name=node('strong'),population=node('span');
    const dateFormat=new Intl.DateTimeFormat('ru',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'});
    const number=new Intl.NumberFormat('ru',{maximumFractionDigits:2});
    top.id='world-bar';top.hidden=true;clock.id='world-date';wars.id='world-wars';
    wars.append(count,list);top.append(node('h3','Наблюдение'),clock,wars);
    place.id='world-place';place.hidden=true;place.append(name,population);
    el.append(top,place);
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
        prior=null;world=null;paintKey=hoverKey='';nations.clear();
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
        const key=v.countries.map(c=>c.key).join('|')+';'+v.owners.join(',');
        if(key!==paintKey){
            const palette=globe.politicalPalette();
            const colors=v.countries.map(row=>palette.get(row.key)?.fill||[120,133,145]);
            const fills=[];
            for(const p of window.__geo.world.provinces){
                const id=p.__provId,fill=colors[v.owners[id]-1];
                if(fill)fills[id]=[fill[0],fill[1],fill[2],255];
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
    return {enter,leave,receive,active:()=>!!prior};
}
