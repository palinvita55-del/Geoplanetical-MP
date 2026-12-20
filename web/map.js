// Geoplanetical's earth camera uses [longitude, latitude, radius].
function sharedMap({t,i18n,el,room,node,btn,line,send,announce,chat,hide,tab,shown}){
    const layer=node('canvas');layer.id='coop-chart';
    layer.style.width=layer.style.height='100%';el.prepend(layer);
    const fixed=layer.getContext('2d'),marks=new Map();
    let cursorLayer=null,lastCamera=null,lastCursor=null;
    const globe=()=>window.__geo?.globe;
    const seated=()=>room().link&&room().live&&room().people?.some(p=>p.id===room().self&&p.inGame&&!p.waiting);
    const valid=()=>seated()&&globe()&&(!globe().activeBody||globe().activeBody==='earth');
    const validPoint=p=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite)&&Math.abs(p[0])<=180&&Math.abs(p[1])<=90&&p[2]>=1&&p[2]<=20;
    const focus=p=>{if(valid()&&validPoint(p)){globe().focusObservation(p);hide()}};
    const camera=()=>globe()?.observationCamera?.();
    const bag='gc.personal.points';
    let selected='pin',points=[],label='',color='#ecc477',seconds=45,cursor=false,share=false,follow='',last=-Infinity,local=[];
    let stream=null,draft=null,cursorBox,cameraBox,lastManual=-Infinity;
    try{local=JSON.parse(localStorage.getItem(bag)||'[]').filter(r=>validPoint(r?.point)).slice(0,40)}catch{}
    // A channel name alone does not capture who will receive a stream.
    // Mirror the host's route, including reserved offline seats.
    function audience(){
        const s=room(),channel=chat.channel.value;
        if(!s.link||!s.live||!chat.available())return null;
        const people=(s.people||[]).filter(p=>!p.waiting),me=people.find(p=>p.id===s.self);
        if(!me?.inGame)return null;
        const group=s.board?.rooms?.find(r=>r.id===channel);
        const ids=people.filter(p=>{
            if(channel==='all')return true;
            if(channel==='watch')return p.inGame&&p.observer;
            if(channel==='country'||channel==='party')return me.key&&me.party&&p.party&&p.key===me.key&&(channel==='country'||p.party===me.party);
            if(channel.startsWith('dm:'))return p===me||p.id===channel.slice(3);
            return group?.ids.includes(p.id);
        }).map(p=>p.id).sort();
        if(!ids.includes(me.id)||channel.startsWith('dm:')&&ids.length!==2)return null;
        return {channel,ids};
    }
    const same=(a,b)=>a&&b&&a.channel===b.channel&&a.ids.length===b.ids.length&&a.ids.every((id,i)=>id===b.ids[i]);
    function stopSharing(){
        stream=null;cursor=share=false;
        lastCamera=lastCursor=null;
        if(cursorBox)cursorBox.checked=false;
        if(cameraBox)cameraBox.checked=false;
    }
    function checkSharing(){
        if(stream&&!same(stream,audience())){
            stopSharing();
            announce(t('Передача координат остановлена. Проверьте получателей.'));
        }
    }
    chat.channel.addEventListener('change',checkSharing);
    function enable(type,on){
        checkSharing();
        if(type==='cursor'){cursor=on;lastCursor=null}
        else {share=on;lastCamera=null}
        if(!cursor&&!share)return stopSharing();
        stream=audience();
        if(!stream){stopSharing();announce(t('Выберите получателя в чате.'));return}
        cursorBox.checked=cursor;cameraBox.checked=share;
    }
    function post(type,coords){
        const automatic=type==='camera'||type==='cursor';
        if(automatic){checkSharing();if(!stream)return false}
        const recipients=automatic?stream:audience();
        if(!valid()||!recipients||!coords.every(validPoint)){
            if(!automatic)announce(t('Выберите получателя в чате.'));
            return false;
        }
        if(coords===points&&!same(draft,recipients)){
            announce(t('Адресаты черновика изменились. Верните исходный канал или отмените черновик клавишей Esc.'));
            return false;
        }
        if(!automatic){
            const now=performance.now();
            if(now-lastManual<90){announce(t('Слишком частые метки. Повторите действие.'));return false}
            lastManual=now;
        }
        send({kind:'lobby',action:'marker',type,points:coords,channel:recipients.channel,
            audience:recipients.ids,text:automatic?'':label,color,seconds});
        return true;
    }
    let list=null;
    function refreshList(){
        if(!list?.isConnected)return;
        list.replaceChildren();
        for(const m of [...marks.values()].reverse())if(m.type!=='cursor'&&!chat.muted.has(m.by))
            list.append(btn(m.name+' · '+(m.text||m.type),()=>focus(m.points.at(-1))));
    }
    function receive(m,sentAt,restoring=false){
        if(!m||!seated()||chat.muted.has(m.by)||marks.has(m.id))return;
        if(!Array.isArray(m.points)||!m.points.length||m.points.length>32||!m.points.every(validPoint))return;
        // A room update can carry the same invitation many times. Keep the
        // first deadline on the local monotonic clock even after a clock change.
        const remaining=m.expires-(Number.isFinite(sentAt)?sentAt:Date.now());
        if(!(remaining>0))return;
        if(m.type==='camera'){
            if(follow===m.by&&valid())globe().focusObservation(m.points[0]);
            return;
        }
        marks.set(m.type==='cursor'?m.by:m.id,{...m,deadline:performance.now()+remaining});
        if(!restoring&&m.type==='rally'&&m.by!==room().self)announce(m.name+t(' приглашает к точке · Мультиплеер → Карта'));
        const full=marks.size>96;
        if(full)marks.delete(marks.keys().next().value);
        if(!restoring&&(full||m.type!=='cursor'))refreshList();
        invalidate(m.type==='cursor'&&!full);
        return true;
    }
    // Reconcile the host's retained marks, including removals and the 80-item
    // history limit. Live cursors are not part of a room snapshot.
    function restore(rows,sentAt){
        if(!seated()||!Array.isArray(rows))return;
        const ids=new Set(rows.map(m=>m?.id));
        let changed=false;
        for(const [id,m] of marks)if(m.type!=='cursor'&&!ids.has(id)){marks.delete(id);changed=true}
        for(const m of rows)if(receive(m,sentAt,true))changed=true;
        if(changed){refreshList();invalidate()}
    }
    function refreshMuted(){
        if(chat.muted.has(follow))follow='';
        refreshList();invalidate();
    }
    // Work in unit-sphere coordinates. A surface point p is visible when
    // p · eye >= radius / cameraDistance. Zoom is only a focus hint.
    function projector(cam,radius,w,h){
        const eye=cam.position.clone().normalize(),cut=radius/cam.position.length();
        const rad=Math.PI/180,tau=2*Math.PI,eps=1e-9;
        const perpendicular=p=>p.clone().set(0,Math.abs(p.y)<.9?1:0,Math.abs(p.y)<.9?0:1).cross(p).normalize();
        const east=perpendicular(eye),north=eye.clone().cross(east),rim=Math.sqrt(Math.max(0,1-cut*cut));
        function surface([lon,lat]){
            const x=lon*rad,y=lat*rad,r=Math.cos(y);
            return eye.clone().set(r*Math.cos(x),Math.sin(y),-r*Math.sin(x));
        }
        function screen(point){
            const v=point.clone().multiplyScalar(radius).project(cam);
            return [(1+v.x)*w/2,(1-v.y)*h/2];
        }
        const bearing=p=>Math.atan2(p.dot(north),p.dot(east));
        const horizon=t=>eye.clone().multiplyScalar(cut).addScaledVector(east,rim*Math.cos(t)).addScaledVector(north,rim*Math.sin(t));
        // Solve the visible interval of a great-circle arc analytically. Even
        // two hidden endpoints can enclose a visible arc near the horizon.
        function arc(a,b){
            const dot=Math.max(-1,Math.min(1,a.dot(b))),angle=Math.acos(dot);
            if(angle<eps||a.distanceToSquared(b)<eps*eps)return null;
            const tangent=dot<-1+1e-14?perpendicular(a):b.clone().addScaledVector(a,-dot).normalize();
            const x=eye.dot(a),y=eye.dot(tangent),height=Math.hypot(x,y);
            if(height<=cut)return null;
            let peak=Math.atan2(y,x);
            if(peak<-Math.PI/2)peak+=tau;
            const span=Math.acos(cut/height),start=Math.max(0,peak-span),end=Math.min(angle,peak+span);
            if(end-start<eps)return null;
            const steps=Math.ceil((end-start)/(2*rad)),path=[];
            for(let i=0;i<=steps;i++){
                const t=start+(end-start)*i/steps;
                path.push(a.clone().multiplyScalar(Math.cos(t)).addScaledVector(tangent,Math.sin(t)));
            }
            return path;
        }
        function paths(vertices,closed){
            const runs=[];
            // Orient the polygon once in geographic space. A camera-based
            // triangle fan is singular as a vertex crosses the far pole.
            const anchor=vertices[0];
            let area=0,winding=0;
            for(let i=0;i<vertices.length-(closed?0:1);i++){
                const a=vertices[i],b=vertices[(i+1)%vertices.length],path=arc(a,b);
                if(closed){
                    const cross=eye.dot(a.clone().cross(b)),x=eye.dot(a),y=eye.dot(b);
                    if(i>0&&i<vertices.length-1)
                        area+=2*Math.atan2(anchor.dot(a.clone().cross(b)),1+anchor.dot(a)+anchor.dot(b)+a.dot(b));
                    winding+=Math.atan2(cross,a.dot(b)-x*y);
                }
                if(!path)continue;
                const prev=runs.at(-1);
                if(prev&&prev.at(-1).distanceToSquared(path[0])<eps*eps)prev.push(...path.slice(1));
                else runs.push(path);
            }
            if(!closed)return runs;
            if(runs.length>1&&runs.at(-1).at(-1).distanceToSquared(runs[0][0])<eps*eps){
                const tail=runs.pop();runs[0]=tail.concat(runs[0].slice(1));
            }
            // Close each visible component along the limb, never with a
            // straight chord across the globe. Choose the smaller spherical
            // interior regardless of the order in which the user drew it.
            area%=2*tau;
            if(Math.abs(area)>tau)area-=Math.sign(area)*2*tau;
            const sign=area<0?-1:1,loops=[];
            if(!runs.length&&winding*sign>Math.PI){
                loops.push(Array.from({length:180},(_,i)=>horizon(i*2*rad)));
            }
            while(runs.length){
                const loop=runs.shift();
                for(;;){
                    const end=loop.at(-1);
                    if(end.distanceToSquared(loop[0])<eps*eps)break;
                    const from=bearing(end);
                    const turn=p=>((bearing(p)-from)*sign+tau)%tau;
                    let delta=turn(loop[0]),next=-1;
                    runs.forEach((run,i)=>{
                        const d=turn(run[0]);
                        if(d<delta){delta=d;next=i}
                    });
                    for(let t=2*rad;t<delta;t+=2*rad)loop.push(horizon(from+t*sign));
                    if(next<0)break;
                    loop.push(...runs.splice(next,1)[0]);
                }
                loops.push(loop);
            }
            return loops;
        }
        return {surface,screen,paths,visible:p=>eye.dot(p)>=cut};
    }
    function draw(m,{surface,screen,paths,visible},ctx){
        const p=m.points.map(surface),tip=p.at(-1),region=m.type==='region'&&p.length>=3;
        if(!tip||p.length===1&&!visible(tip))return;
        const lines=p.length===1?[p]:paths(p,region);
        if(!lines.length)return;
        ctx.strokeStyle=ctx.fillStyle=m.color;ctx.lineWidth=2;ctx.beginPath();
        for(const path of lines){
            const [a,b]=screen(path[0]);
            if(path.length===1){ctx.arc(a,b,6,0,Math.PI*2);ctx.fill();continue}
            ctx.moveTo(a,b);
            for(let i=1;i<path.length;i++)ctx.lineTo(...screen(path[i]));
            if(region)ctx.closePath();
        }
        if(region){ctx.fillStyle=m.color+'44';ctx.fill()}
        ctx.stroke();
        if(!visible(tip))return;
        const [x,y]=screen(tip);
        if(m.type==='arrow'&&p.length>1){
            const [a,b]=screen(lines.at(-1).at(-2)),u=Math.atan2(y-b,x-a);
            for(const angle of [u-.5,u+.5]){ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x-15*Math.cos(angle),y-15*Math.sin(angle));ctx.stroke()}
        }
        const text=m.name+(m.text?' · '+m.text:'');
        ctx.font='600 13px Segoe UI';ctx.lineWidth=4;ctx.strokeStyle='#111926';ctx.strokeText(text,x+10,y-4);
        ctx.fillStyle=m.color;ctx.fillText(text,x+10,y-4);
    }
    // Keep spherical paths on a static canvas. A moving cursor only repaints
    // the small set of live cursors. Release the extra surface when idle.
    let frame=null,dirty=true,cursorDirty=true,painted=false,view,projection,previousRadius;
    let previousWidth=0,previousHeight=0,previousDpr=0;
    function invalidate(cursorOnly=false){
        if(!cursorOnly)dirty=true;
        cursorDirty=true;
        if(frame===null)frame=requestAnimationFrame(paint);
    }
    function releaseCursors(){
        if(!cursorLayer)return;
        cursorLayer.width=cursorLayer.height=1;
        cursorLayer.remove();cursorLayer=null;
    }
    function paint(){
        frame=null;
        const now=performance.now();
        let expired=false,hasCursors=false,hasFixed=!!points.length;
        for(const [k,m] of marks){
            if(m.deadline<=now){
                marks.delete(k);
                if(m.type==='cursor')cursorDirty=true;
                else expired=dirty=true;
            }else if(!chat.muted.has(m.by)){
                if(m.type==='cursor')hasCursors=true;
                else hasFixed=true;
            }
        }
        if(expired)refreshList();
        const active=marks.size||points.length;
        if(active)frame=requestAnimationFrame(paint);
        const g=globe(),cam=g?.camera,radius=g?.sphere?.geometry?.parameters?.radius;
        if(!active||document.hidden||el.host.inert||!valid()||!cam||!(radius>0)){
            if(painted){layer.width=layer.height=1;releaseCursors();painted=false}
            return;
        }
        const w=window.innerWidth,h=window.innerHeight,dpr=window.devicePixelRatio||1;
        const width=Math.round(w*dpr),height=Math.round(h*dpr);
        if(!width||!height)return;
        const moved=!painted||previousRadius!==radius||previousWidth!==width||previousHeight!==height||
            previousDpr!==dpr||!view.equals(cam.matrixWorldInverse)||!projection.equals(cam.projectionMatrix);
        if(!dirty&&!cursorDirty&&!moved)return;
        const project=projector(cam,radius,w,h);
        function prepare(canvas,ctx){
            if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height}
            ctx.setTransform(width/w,0,0,height/h,0,0);
            ctx.clearRect(0,0,w,h);
        }
        if(dirty||moved){
            if(hasFixed){
                prepare(layer,fixed);
                for(const m of marks.values())if(m.type!=='cursor'&&!chat.muted.has(m.by))draw(m,project,fixed);
                if(points.length)draw({points,color,type:selected,name:t('Черновик')},project,fixed);
            }else if(layer.width!==1||layer.height!==1)layer.width=layer.height=1;
        }
        if(!hasCursors)releaseCursors();
        else if(cursorDirty||moved){
            if(!cursorLayer){
                cursorLayer=node('canvas');
                Object.assign(cursorLayer.style,{position:'absolute',inset:'0',pointerEvents:'none',width:'100%',height:'100%'});
                layer.after(cursorLayer);
            }
            const ctx=cursorLayer.getContext('2d');
            prepare(cursorLayer,ctx);
            for(const m of marks.values())if(m.type==='cursor'&&!chat.muted.has(m.by))draw(m,project,ctx);
        }
        if(!view){view=cam.matrixWorldInverse.clone();projection=cam.projectionMatrix.clone()}
        else {view.copy(cam.matrixWorldInverse);projection.copy(cam.projectionMatrix)}
        previousWidth=width;previousHeight=height;previousDpr=dpr;
        previousRadius=radius;painted=true;dirty=cursorDirty=false;
    }
    // A follower joining a stationary view still needs a recent position.
    // Keep the heartbeat shorter than the server's 3000/1600 ms lifetimes.
    const unchanged=(prev,pt,ms)=>prev&&performance.now()-prev.time<ms&&
        pt.every((x,i)=>Math.abs(x-prev.point[i])<1e-6);
    setInterval(()=>{
        checkSharing();
        if(!share||!valid()||document.hidden)return;
        const pt=camera();
        if(validPoint(pt)&&!unchanged(lastCamera,pt,2500)&&post('camera',[pt]))
            lastCamera={point:pt.slice(),time:performance.now()};
    },650);
    function at(e){
        if(!valid()||e.composedPath().includes(el.host))return;
        // _latLonAt returns latitude first. The wire format and focusObservation
        // both use [longitude, latitude, camera distance].
        const g=globe(),hit=g?._latLonAt?.(e.clientX,e.clientY);
        if(!hit)return;
        const [lat,lon]=hit,zoom=camera()?.[2];
        if([lon,lat,zoom].every(Number.isFinite))return [lon,lat,zoom];
    }
    window.addEventListener('pointermove',e=>{
        if(!cursor||performance.now()-last<180)return;
        last=performance.now();const pt=at(e);
        if(pt&&!unchanged(lastCursor,pt,900)&&post('cursor',[pt]))
            lastCursor={point:pt,time:last};
    });
    // The game also picks a country on pointerup. Reserve Alt + right click
    // on the globe and keep the hit from the instant the button went down.
    let press=null;
    window.addEventListener('pointerdown',e=>{
        press=null;
        if(!e.altKey||e.button!==2||!e.composedPath().includes(globe()?.renderer?.domElement))return;
        const point=at(e);
        if(!point)return;
        press={id:e.pointerId,point};
        e.stopImmediatePropagation();
    },true);
    window.addEventListener('pointerup',e=>{
        if(!press||e.pointerId!==press.id||e.button!==2)return;
        e.stopImmediatePropagation();
        const held=press;
        setTimeout(()=>{if(press===held)press=null},0);
    },true);
    window.addEventListener('pointercancel',()=>{press=null},true);
    window.addEventListener('contextmenu',e=>{
        if(!valid()||e.composedPath().includes(el.host))return;
        if(!press&&(!e.altKey||!e.composedPath().includes(globe()?.renderer?.domElement)))return;
        const pt=press?.point||at(e);if(!pt)return;
        e.preventDefault();e.stopImmediatePropagation();
        if(!chat.available()){announce(t('Выберите получателя в чате.'));return}
        if(['arrow','line','region'].includes(selected)){
            if(!points.length)draft=audience();
            if(!same(draft,audience())){announce(t('Верните исходный канал или отмените черновик клавишей Esc.'));return}
            if(points.length<32)points.push(pt);
            if(selected==='arrow'&&points.length>=2||points.length===32){if(post(selected,points))points=[]}
            else announce(t('Точек · ')+points.length+t('   Enter — отправить, Esc — отменить'));
            invalidate();
        }else post(selected,[pt]);
    },true);
    window.addEventListener('keydown',e=>{
        if(!points.length||!['Escape','Enter'].includes(e.key)||e.isComposing||e.defaultPrevented||e.repeat)return;
        const path=e.composedPath(),onTab=e.key==='Escape'&&path.includes(tab)&&!shown();
        if(!onTab&&path.some(n=>n===el.host||n.isContentEditable||['INPUT','TEXTAREA','SELECT','BUTTON'].includes(n.tagName)))return;
        e.preventDefault();e.stopImmediatePropagation();
        if(e.key==='Enter'){
            if(points.length<(selected==='region'?3:2)){
                announce(selected==='region'?t('Для области нужны хотя бы три точки.'):t('Добавьте ещё одну точку.'));
                return;
            }
            if(!valid()){announce(t('Дождитесь подключения к карте.'));return}
            if(!post(selected,points))return;
        }
        points=[];invalidate();
    },true);
    function render(body,{field,select,toggle,refresh}){
        checkSharing();
        if(!valid()){body.append(node('p',t('Инструменты доступны на карте Земли.')));return}
        const scope=chat.channel.selectedOptions[0]?.textContent||t('Выберите получателя');
        const cursorToggle=toggle(t('Мой курсор'),cursor,v=>enable('cursor',v));
        const cameraToggle=toggle(t('Показывать мою камеру'),share,v=>enable('camera',v));
        cursorBox=cursorToggle.querySelector('input');cameraBox=cameraToggle.querySelector('input');
        body.append(node('h3',t('Получатели · ')+scope),node('small',t('Выберите канал в чате. Alt + правая кнопка мыши ставит метку. Для линии и области выберите несколько точек и нажмите Enter.')),
            line(select([['pin',t('Метка')],['arrow',t('Стрелка')],['region',t('Область')],['line',t('Линия')],['note',t('Заметка')]],selected,v=>{points=[];selected=v;invalidate()}),
            field(t('Подпись'),label,v=>label=v),field(t('Цвет'),color,v=>{color=v;if(points.length)invalidate()},'color'),field(t('Секунды'),seconds,v=>seconds=+v,'number')),
            line(btn(t('Координаты в чат'),()=>{
                const recipients=audience(),p=camera();
                if(!recipients)return announce(t('Выберите получателя в чате.'));
                if(!valid()||!validPoint(p))return announce(t('Координаты доступны на карте Земли.'));
                send({kind:'lobby',action:'chat',channel:recipients.channel,audience:recipients.ids,point:p,text:p[1].toFixed(3)+'°, '+p[0].toFixed(3)+'° '+label});
            }),
            btn(t('Позвать сюда'),()=>post('rally',[camera()])),btn(t('Закладка группе'),()=>post('bookmark',[camera()])),
            btn(t('Сохранить себе'),()=>{
                const point=camera();
                if(!valid()||!validPoint(point))return announce(t('Координаты доступны на карте Земли.'));
                local.unshift({text:label||new Date().toLocaleString(i18n.locale),point});local.splice(40);localStorage.setItem(bag,JSON.stringify(local));refresh();
            })),
            line(cursorToggle,cameraToggle,
            select([['',t('Своя камера')],...room().people.filter(p=>p.id!==room().self&&!p.waiting&&!chat.muted.has(p.id)).map(p=>[p.id,t('Следить · ')+p.name])],follow,v=>follow=v)));
        list=node('div');list.style.display='contents';body.append(list);refreshList();
        for(const r of local)body.append(line(btn('★ '+r.text,()=>focus(r.point),'fill'),btn('×',()=>{local.splice(local.indexOf(r),1);localStorage.setItem(bag,JSON.stringify(local));refresh()})));
    }
    return {render,receive,restore,checkSharing,refreshMuted,reset(){
        press=draft=null;marks.clear();points=[];stopSharing();
        last=lastManual=-Infinity;follow=label='';refreshList();invalidate();
    }};
}
