// Guests see their own round trip. The host sees the highest current guest ping.
function multiplayerConnection(state,t=s=>s) {
    const host=state.mode==='host';
    if(!host&&state.mode!=='join')return {status:'idle',text:'',hint:''};
    if(!state.link)return {status:'lost',text:t('— мс'),hint:t('Связь потеряна. Переподключение…')};
    const peers=(state.people||[]).filter(p=>host?p.id!==state.self:p.id===state.self);
    if(host&&!peers.length)return {status:'good',text:'',hint:t('Сессия открыта. Ожидание гостей')};
    const online=peers.filter(p=>p.online);
    const offline=peers.length-online.length;
    const slow=online.some(p=>p.lag>=3);
    const worst=online.reduce((max,p)=>Number.isFinite(p.ping)&&p.ping>(max?.ping??-1)?p:max,null);
    const ms=worst?.ping??-1;
    const text=ms>=0?ms+t(' мс'):offline?t('— мс'):t('… мс');
    const target=host?t('Максимальный пинг гостей'):t('Пинг до ведущего');
    const peer=host&&worst?.name?' · '+worst.name+(worst.observer?' ('+t('наблюдатель')+')':''):'';
    const hint=ms>=0?target+' · '+text+peer:t('Измеряем пинг…');
    if(offline)return {status:'lost',text,hint:online.length?t('Нет связи с частью гостей. ')+hint:t('Нет связи с гостями')};
    const status=slow||ms>=250?'slow':'good';
    return {status,text,hint:slow?hint+t(' · Отставание в игре'):hint};
}

// The position is a fraction of the available space, independent of resolution.
function mountMultiplayerButton(element, panel, toggle, t) {
    const button = document.createElement('button');
    button.id = 'tab';
    button.type = 'button';
    button.setAttribute('aria-controls','room-window');
    const emblem = document.createElementNS('http://www.w3.org/2000/svg','svg');
    emblem.setAttribute('viewBox','0 0 32 32');
    emblem.setAttribute('aria-hidden','true');
    // Original globe, meridians and three connected capitals.
    const draw = (tag, attributes) => {
        const part = document.createElementNS(emblem.namespaceURI,tag);
        for (const [k,v] of Object.entries(attributes)) part.setAttribute(k,v);
        emblem.append(part);
    };
    draw('circle',{cx:16,cy:16,r:11.8});
    draw('ellipse',{cx:16,cy:16,rx:5.7,ry:11.8,opacity:.66});
    draw('path',{d:'M4.3 16H27.7M6.3 9.2Q16 13.2 25.7 9.2M6.3 22.8Q16 18.8 25.7 22.8',opacity:.65});
    draw('path',{d:'M5 18L15 10L26.8 20','stroke-width':1.55});
    for (const [cx,cy] of [[5,18],[15,10],[26.8,20]]) {
        draw('circle',{cx,cy,r:2.55,fill:'currentColor',stroke:'var(--body)'});
    }
    const label=document.createElement('span');
    const grip=document.createElement('i');
    grip.setAttribute('aria-hidden','true');
    const ping=document.createElement('span');
    ping.id='tab-ping';
    button.append(emblem,label,ping,grip);
    function connection(state, waitingFor){
        const {status,text,hint}=multiplayerConnection(state,t);
        const title=t('Мультиплеер');
        if(label.textContent!==title)label.textContent=title;
        const delayed=!!(state.link && state.live && waitingFor);
        button.dataset.connection=delayed&&status==='good'?'slow':status;
        ping.hidden=!text;
        if(ping.textContent!==text)ping.textContent=text;
        const description=(hint?title+' · '+hint:title)+
            (delayed?' · '+t('Ждём синхронизации с игроком ')+waitingFor:'');
        button.title=description+'\n'+t('Перетащите мышью, чтобы переместить');
        button.setAttribute('aria-label',description);
    }
    connection({mode:'off'});
    element.append(button);
    let key='geoplanetical-coop.position.v1';
    const clamp=(n,max)=>Math.min(Math.max(0,n),Math.max(0,max));
    const edges=()=>({
        w: Math.max(0,element.host.clientWidth-button.offsetWidth-24),
        h: Math.max(0,element.host.clientHeight-button.offsetHeight-24)
    });
    let relative={x:.992,y:.11};
    try {
        const saved=JSON.parse(localStorage.getItem(key));
        if (saved && Number.isFinite(saved.x) && Number.isFinite(saved.y)) relative=saved;
    } catch {}
    function placeWindow() {
        if (panel.hidden || panel.dataset.pinned) return;
        const w=element.host.clientWidth,h=element.host.clientHeight;
        const x=button.offsetLeft, y=button.offsetTop;
        const right=x+button.offsetWidth;
        const width=panel.offsetWidth,height=panel.offsetHeight;
        let left=x < w/2 ? x : right-width;
        let top=y+button.offsetHeight+9;
        if(top+height>h-12) {
            if(y>=height+21) top=y-height-9;
            else {
                if(x>=width+21)left=x-width-9;
                else if(right+width+21<=w)left=right+9;
                top=(h-height)/2;
            }
        }
        panel.style.left=12+clamp(left-12,w-width-24)+'px';
        panel.style.top=12+clamp(top-12,h-height-24)+'px';
    }
    function layout() {
        const {w,h}=edges();
        button.style.left=Math.round(12+clamp(relative.x*w,w))+'px';
        button.style.top=Math.round(12+clamp(relative.y*h,h))+'px';
        placeWindow();
    }
    button.addEventListener('gc-layout',e=>{
        const next='geoplanetical-coop.position.v1'+(e.detail?'.map':'');
        if(next===key)return;
        key=next;
        try{const pos=JSON.parse(localStorage.getItem(key));if(Number.isFinite(pos?.x)&&Number.isFinite(pos?.y))relative=pos}catch{}
        layout();
    });
    const remember=()=>{try{localStorage.setItem(key,JSON.stringify(relative))}catch{}};
    function move(left,top) {
        const {w,h}=edges();
        relative={x:clamp(left-12,w)/(w||1), y:clamp(top-12,h)/(h||1)};
        layout();
    }
    let drag=null, ignoreClick=false;
    button.addEventListener('pointerdown',event=>{
        if(event.button!==0 || !event.isPrimary)return;
        ignoreClick=false;
        drag={id:event.pointerId,x:event.clientX,y:event.clientY,left:button.offsetLeft,top:button.offsetTop};
        button.setPointerCapture(event.pointerId);
    });
    button.addEventListener('pointermove',event=>{
        if(!drag||drag.id!==event.pointerId)return;
        const dx=event.clientX-drag.x,dy=event.clientY-drag.y;
        if(!ignoreClick && Math.hypot(dx,dy)<5)return;
        ignoreClick=true;
        button.classList.add('moving');
        const box=element.host.getBoundingClientRect();
        move(drag.left+dx*element.host.clientWidth/box.width,drag.top+dy*element.host.clientHeight/box.height);
    });
    function end(event) {
        if(!drag || drag.id!==event.pointerId)return;
        drag=null;
        button.classList.remove('moving');
        if(ignoreClick)remember();
    }
    for (const kind of ['pointerup','pointercancel','lostpointercapture']) button.addEventListener(kind,end);
    button.onclick=event=>{
        if(!ignoreClick||event.detail===0)toggle();
        ignoreClick=false;
    };
    button.onkeydown=event=>{
        if(!event.altKey)return;
        const step={ArrowUp:[0,-12],ArrowDown:[0,12],ArrowLeft:[-12,0],ArrowRight:[12,0]}[event.key];
        if(!step)return;
        event.preventDefault();
        move(button.offsetLeft+step[0],button.offsetTop+step[1]);remember();
    };
    button.addEventListener('gc-reset',()=>{relative={x:.992,y:.11};remember();layout()});
    const observer=new ResizeObserver(layout);
    for(const node of [element.host,button,panel])observer.observe(node);
    layout();
    return {button,layout,connection};
}
