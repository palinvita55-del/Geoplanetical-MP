// Geoplanetical's earth camera uses [longitude, latitude, radius].
function sharedMap({el,room,node,btn,line,send,announce,chat,hide}){
    const layer=node('canvas');layer.id='coop-chart';el.prepend(layer);
    const ctx=layer.getContext('2d'),marks=new Map();
    const globe=()=>window.__geo?.globe;
    const valid=()=>room().link&&room().live&&(!globe()?.activeBody||globe().activeBody==='earth')&&room().people?.some(p=>p.id===room().self&&p.inGame);
    const focus=p=>{if(valid()){globe().focusObservation(p);hide()}};
    const camera=()=>globe()?.observationCamera?.();
    const bag='gc.personal.points';
    let selected='pin',points=[],label='',color='#ecc477',seconds=45,cursor=false,share=false,follow='',last=0,local=[];
    try{local=JSON.parse(localStorage.getItem(bag)||'[]').slice(0,40)}catch{}
    const post=(type,coords)=>send({kind:'lobby',action:'marker',type,points:coords,channel:chat.channel.value||'all',text:label,color,seconds});
    function receive(m){
        if(!m||m.expires<Date.now()||chat.muted.has(m.by))return;
        if(m.type==='camera'){
            if(follow===m.by&&valid())globe().focusObservation(m.points[0]);
            return;
        }
        marks.set(m.type==='cursor'?m.by:m.id,m);
        if(m.type==='rally'&&m.by!==room().self)announce(m.name+' приглашает к точке · Мультиплеер → Карта');
        if(marks.size>96)marks.delete(marks.keys().next().value);
    }
    function project(p){
        const c=globe().camera,x=p[0]*Math.PI/180,y=p[1]*Math.PI/180,r=Math.cos(y);
        const v=c.position.clone().set(r*Math.cos(x),Math.sin(y),-r*Math.sin(x));
        if(v.dot(c.position)<.998)return null;
        v.project(c);
        return [(v.x+1)*layer.width/2,(1-v.y)*layer.height/2];
    }
    function draw(m){
        const p=m.points.map(project);
        if(p.some(v=>!v))return;
        const [x,y]=p.at(-1);
        ctx.strokeStyle=ctx.fillStyle=m.color;ctx.lineWidth=2;ctx.beginPath();
        for(const [a,b] of p)ctx.lineTo(a,b);
        if(p.length===1){ctx.arc(x,y,6,0,Math.PI*2);ctx.fill()}
        if(m.type==='region'){ctx.closePath();ctx.fillStyle=m.color+'44';ctx.fill()}
        ctx.stroke();
        if(m.type==='arrow'&&p.length>1){
            const [a,b]=p.at(-2),u=Math.atan2(y-b,x-a);
            for(const angle of [u-.5,u+.5]){ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x-15*Math.cos(angle),y-15*Math.sin(angle));ctx.stroke()}
        }
        const text=m.name+(m.text?' · '+m.text:'');
        ctx.font='600 13px Segoe UI';ctx.lineWidth=4;ctx.strokeStyle='#111926';ctx.strokeText(text,x+10,y-4);
        ctx.fillStyle=m.color;ctx.fillText(text,x+10,y-4);
    }
    let painted=false;
    setInterval(()=>{
        const t=Date.now();
        for(const [k,m] of marks)if(m.expires<t)marks.delete(k);
        if(document.hidden||!valid()||!globe()?.camera||!marks.size&&!points.length){
            if(painted){ctx.clearRect(0,0,layer.width,layer.height);painted=false}
            return;
        }
        const w=el.host.clientWidth,h=el.host.clientHeight;
        if(layer.width!==w||layer.height!==h){layer.width=w;layer.height=h}
        ctx.clearRect(0,0,w,h);painted=true;
        for(const m of marks.values())draw(m);
        if(points.length)draw({points,color,type:selected,name:'Черновик'});
    },50);
    setInterval(()=>{if(share&&valid()&&!document.hidden)post('camera',[camera()])},650);
    function at(e){
        if(!valid()||e.composedPath().includes(el.host))return;
        const coord=globe()._latLonAt(e.clientX,e.clientY);
        if(coord)return [coord[0],coord[1],camera()[2]];
    }
    window.addEventListener('pointermove',e=>{
        if(!cursor||Date.now()-last<180)return;
        last=Date.now();const pt=at(e);if(pt)post('cursor',[pt]);
    });
    window.addEventListener('contextmenu',e=>{
        if(!e.altKey)return;
        const pt=at(e);if(!pt)return;
        e.preventDefault();e.stopImmediatePropagation();
        if(['arrow','line','region'].includes(selected)){
            points.push(pt);
            if(selected==='arrow'&&points.length>=2||points.length===32){post(selected,points);points=[]}
            else announce('Точек · '+points.length+'   Enter — отправить, Esc — отменить');
        }else post(selected,[pt]);
    },true);
    window.addEventListener('keydown',e=>{
        if(!points.length||!['Escape','Enter'].includes(e.key))return;
        e.preventDefault();e.stopImmediatePropagation();
        if(e.key==='Enter'&&points.length>=(selected==='region'?3:2))post(selected,points);
        points=[];
    },true);
    function render(body,{field,select,toggle,refresh}){
        if(!valid()){body.append(node('p','Инструменты доступны на карте Земли.'));return}
        const scope=chat.channel.selectedOptions[0]?.textContent||'Общий чат';
        body.append(node('h3','Получатели · '+scope),node('small','Выберите канал в чате. Alt + правая кнопка мыши ставит метку. Для линии и области выберите несколько точек и нажмите Enter.'),
            line(select([['pin','Метка'],['arrow','Стрелка'],['region','Область'],['line','Линия'],['note','Заметка']],selected,v=>{points=[];selected=v}),
            field('Подпись',label,v=>label=v),field('Цвет',color,v=>color=v,'color'),field('Секунды',seconds,v=>seconds=+v,'number')),
            line(btn('Координаты в чат',()=>{const p=camera();send({kind:'lobby',action:'chat',channel:chat.channel.value,point:p,text:p[1].toFixed(3)+'°, '+p[0].toFixed(3)+'° '+label})}),
            btn('Позвать сюда',()=>post('rally',[camera()])),btn('Закладка группе',()=>post('bookmark',[camera()])),
            btn('Сохранить себе',()=>{local.unshift({text:label||new Date().toLocaleString(),point:camera()});local.splice(40);localStorage.setItem(bag,JSON.stringify(local));refresh()})),
            line(toggle('Мой курсор',cursor,v=>cursor=v),toggle('Показывать мою камеру',share,v=>share=v),
            select([['','Своя камера'],...room().people.filter(p=>p.id!==room().self).map(p=>[p.id,'Следить · '+p.name])],follow,v=>follow=v)));
        for(const m of [...marks.values()].reverse())if(m.type!=='cursor')body.append(btn(m.name+' · '+(m.text||m.type),()=>focus(m.points.at(-1))));
        for(const r of local)body.append(line(btn('★ '+r.text,()=>focus(r.point),'fill'),btn('×',()=>{local.splice(local.indexOf(r),1);localStorage.setItem(bag,JSON.stringify(local));refresh()})));
    }
    return {render,receive,reset(){marks.clear();points=[];cursor=share=false;follow=''}};
}
