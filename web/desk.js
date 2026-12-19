// All secondary tools use the existing window. No extra permanent HUD.
function commandDesk({el,node,btn,line,send,announce,room,content,pane,layout,chat,viewer,selector,map,details,notes,countryName,describe}){
    const labels={finance:'Экономика',defence:'Оборона',foreign:'Дипломатия',party:'Партия',building:'Строительство',domestic:'Внутренние дела'};
    const nav=node('nav'),body=node('div','','gc-desk');
    nav.id='gc-nav';body.id='gc-body';
    content.before(nav,body);
    let page='',metrics={},log=[],vault=[],selected='',pinSlot='',liveData=null,lastMode='off';
    let commandList=null,more=null,limit=100;
    const visible=()=>!pane.hidden&&!el.host?.inert&&!pane.ownerDocument?.hidden;
    const say=(action,fields={})=>send({kind:'lobby',action,...fields});
    const save=(action,fields={})=>send({kind:'vault',action,...fields});
    const local=(k,v)=>localStorage.setItem('gc.'+k,v);
    function field(name,value,fn,type='text'){
        const box=node('label',name),input=node('input');input.type=type;
        input.value=value??'';input.oninput=()=>fn(input.value);
        box.append(input);return box;
    }
    function select(items,value,fn){
        const box=node('select');
        for(const [k,name]of items)box.add(new Option(name,k));
        box.value=value;box.onchange=()=>fn(box.value);return box;
    }
    function toggle(title,v,fn){
        const box=node('label','','check'),input=node('input');input.type='checkbox';input.checked=!!v;
        input.onchange=()=>fn(input.checked);box.append(input,node('span',title));return box;
    }
    const group=(title,...items)=>{
        const card=node('div','','storage');card.append(node('h3',title),...items);body.append(card);return card;
    };
    const people=()=>room().people||[];
    const contact=id=>people().find(p=>p.id===id)?.name||'Вышел';
    const date=ms=>new Date(ms).toLocaleString();
    const host=()=>room().mode==='host';
    const me=()=>people().find(p=>p.id===room().self);
    const deputy=()=>room().board||{};
    const tools={field,select,toggle,refresh:()=>render()};
    const open=(p='')=>{
        if(page!==p)limit=100;
        page=p;render();pane.scrollTop=0;layout();
        if(p==='archive')save('list');
        if(p==='network')say('log');
        if(!p)chat.read();else chat.release();
    };
    function rules(b){
        const r={...b.rules};
        group('Описание комнаты',node('p',r.description||'Описание не задано'),node('small',r.text||'Нет дополнительных правил.'));
        if(!host())return;
        const presets=JSON.parse(localStorage.getItem('gc.presets')||'{}');
        let title='';
        const templates=select([['','Выберите шаблон'],...Object.keys(presets).map(n=>[n,n])],'',v=>{
            if(v&&presets[v])say('rules',{value:presets[v]});
        });
        group('Параметры ведущего',field('Описание',r.description,v=>r.description=v),field('Правила',r.text,v=>r.text=v),
            line(toggle('Закрыть после старта',r.closed,v=>r.closed=v),toggle('Подтверждать вход',r.approval,v=>r.approval=v)),
            line(field('Мест за страну',r.country,v=>r.country=+v,'number'),field('Зрителей',r.viewers,v=>r.viewers=+v,'number'),
                field('Задержка карты, с',r.delay,v=>r.delay=+v,'number')),
            line(field('Копии, КиБ/с · 0 без лимита',r.bandwidth,v=>r.bandwidth=+v,'number'),field('Интервал резерва, дней',r.period,v=>r.period=+v,'number')),
            line(toggle('Копии перед миром и входом',r.protect,v=>r.protect=v)),
            line(btn('Применить',()=>say('rules',{value:r}),'main'),templates,field('Имя шаблона','',v=>title=v),
            btn('Сохранить',()=>{if(!title.trim())return;local('presets',JSON.stringify({...presets,[title.trim().slice(0,40)]:r}));render()})));
        for(const p of people().filter(p=>p.waiting))body.prepend(line(node('strong',p.name),btn('Допустить',()=>say('admit',{id:p.id})),btn('Отказать',()=>send({kind:'kick',id:p.id}))));
        const countries=selector.options(''),users=people().map(p=>[p.id,p.name]);
        let id=users[0]?.[0],key=countries[0]?.key;
        if(key){
            const box=group('Резервирование',line(select(countries.map(p=>[p.key,p.name]),key,v=>key=v),select(users,id,v=>id=v),btn('Забронировать',()=>say('reserve',{id,key}))));
            for(const r of b.rules.reservations)box.append(line(node('span',selector.countries.get(r.key)?.name+' · '+contact(r.id)),btn('Снять',()=>say('reserve',{...r,clear:true}))));
        }
    }
    function roles(b){
        const admin=host()||b.leader===room().self;
        const policy={...b.policy};
        if(admin&&me()?.key)group('Решения страны',line(toggle('Согласовывать войну и мир',policy.treaty,v=>policy.treaty=v),
            toggle('Все решения',policy.all,v=>policy.all=v),btn('Применить',()=>say('consent',policy))));
        for(const v of b.votes){
            const done=v.yes.length===v.voters.length;
            group(v.by+' · '+v.method,node('small',v.detail),node('p',done?'Одобрено. Автор может повторить команду.':'Голосов · '+v.yes.length+'/'+v.voters.length),
                line(btn('Одобрить',()=>say('vote',{id:v.id,yes:true})),btn('Отклонить',()=>say('vote',{id:v.id,yes:false}))));
        }
        for(const role of b.roles){
            const p=people().find(p=>p.id===role.id),key=p?.key||p?.choice?.key;
            if(!key)continue;
            const set=new Set(role.rights);
            const card=group(p.name+' · '+(selector.countries.get(key)?.name||key)+(role.leader?' · руководитель':''),node('small',(p.party||p.choice?.party)+(p.panel||role.panel?' · Последний запрос · '+(p.panel||role.panel):'')));
            if(admin){
                const checks=node('div','','gc-checks');
                for(const [k,title]of Object.entries(labels))checks.append(toggle(title,set.has(k),v=>v?set.add(k):set.delete(k)));
                card.append(checks,line(btn('Назначить',()=>say('role',{id:p.id,rights:[...set]})),btn('Передать руководство',()=>say('role',{id:p.id,rights:[...set],lead:true}))));
            }else card.append(node('small',role.rights.map(k=>labels[k]).join(' · ')));
        }
        const self=me();
        if(room().live?self?.key&&self.party:self?.choice?.key){
            let text='';
            const list=group('Общие задачи',line(field('Новая задача','',v=>text=v),btn('Добавить',()=>say('task',{text}))));
            for(const t of b.tasks)list.append(toggle(t.by+' · '+t.text,t.done,()=>say('task',{id:t.id})));
        }
        group('Журнал изменений',...b.audit.map(r=>node('small',date(r.at)+' · '+r.by+' · '+r.text)));
    }
    function talks(b){
        const others=people().filter(p=>p.id!==room().self&&!p.waiting);
        const ids=new Set();
        let name='',text='';
        const box=group('Закрытая группа',field('Название','',v=>name=v));
        for(const p of others)box.append(line(toggle(p.name,false,v=>v?ids.add(p.id):ids.delete(p.id)),
            toggle('Не слышать и скрыть сообщения',chat.muted.has(p.id),v=>{chat.setMuted(p.id,v);map.refreshMuted()})));
        box.append(btn('Создать канал',()=>say('group',{text:name,ids:[...ids]})));
        for(const g of b.rooms){
            const channelButton=btn('',()=>{
                if(!Array.from(chat.channel.options).some(o=>!o.disabled&&o.value===g.id))return announce('Этот канал закрыт.');
                chat.channel.value=g.id;chat.channel.dispatchEvent(new Event('change'));open();
            });
            channelButton.textContent=g.title;
            const lineRow=line(channelButton,node('small',g.ids.map(contact).join(', ')));
            const candidates=others.filter(p=>!g.ids.includes(p.id));
            if(g.owner===room().self&&candidates.length){
                let id=candidates[0].id;
                lineRow.append(select(candidates.map(p=>[p.id,p.name]),id,v=>id=v),btn('Пригласить посредника',()=>say('mediator',{group:g.id,id})));
            }
            box.append(lineRow);
        }
        group('Мирные переговоры',field('Примечание к следующему предложению',room().peaceNote||'',v=>room().peaceNote=v),
            node('small','Используйте обычное окно мирного договора. Примечание увидит другое правительство.'));
        for(const r of details()?.signed||[]){
            const terms=(r.terms||[]).map(t=>describe(t)).join(', ')||'Мир без дополнительных требований';
            group('Подписан мир · день '+r.day,node('small',countryName(r.from)+' → '+countryName(r.to)),
                node('p',terms),node('small',r.note||'Без примечания'));
        }
        const entries=Array.from(chat.channel.options).filter(o=>!o.disabled&&o.value!=='all');
        let channel=entries.find(o=>o.value===chat.channel.value)?.value||entries[0]?.value;
        if(channel)group('Письменное соглашение между игроками',node('small','Сохраняется в комнате. Дипломатия игры не изменяется.'),
            line(select(entries.map(o=>[o.value,o.text]),channel,v=>channel=v),field('Условия','',v=>text=v),btn('Предложить',()=>say('pact',{channel,text}))));
        for(const p of b.pacts){
            const card=group(p.title+' · '+p.by,node('p',p.text),node('small','Подписали · '+p.signed.map(contact).join(', ')));
            if(!p.signed.includes(room().self))card.append(btn('Подписать',()=>say('sign',{id:p.id})));
        }
    }
    function archives(b){
        if(!host()&&me()?.key)group('Резервный ведущий',toggle('Разрешить приём общей кампании от этого ведущего',me()?.trusted,value=>save('trust',{value})),
            node('small','Доверяйте только знакомому ведущему. Копии сохраняются в локальном профиле мода.'));
        if(host()&&room().live){
            const card=group('Резервный ведущий',line(btn('Сделать копию',()=>save('copy'),'main'),btn('Остановить передачу',()=>save('untrust'))),
                node('small','Преемнику передаётся полная кампания. После подтверждения остановите старую комнату. Преемник создаёт новую, выбирает копию и приглашает остальных.'));
            for(const p of people().filter(p=>p.online&&p.trusted&&p.key)){
                card.append(line(node('strong',p.name+(p.id===b.rules.standby?' · резерв':'')),node('small',p.confirmed!=null?'День '+p.confirmed+(p.confirmedId?' · '+p.confirmedId:''):''),
                    btn('Фоновая копия',()=>save('transfer',{id:p.id})),btn('Передать ведение',()=>{
                        if(confirm('Поставить игру на паузу и передать кампанию игроку '+p.name+'?'))save('transfer',{id:p.id,handoff:true});
                    })));
            }
        }
        if(!vault.length)body.append(node('p','Пока нет контрольных точек. Обычные сохранения доступны в меню игры.'));
        if(selected)body.append(btn('Отменить восстановление',()=>save('select',{id:''})));
        for(const row of vault){
            if(row.broken){body.append(node('small','Повреждён заголовок копии'));continue}
            const card=group((row.pinned?'★ ':'')+row.title+' · '+row.gameDate,node('small',date(row.date)+' · день '+row.day+' · '+row.id.slice(0,10)),
                node('p',row.players.map(r=>r.name+' · '+(r.observer?'наблюдатель':countryName(r.key)+' / '+selector.partyName(r.key,r.party)+(r.lead?' ★':''))).join('   |   ')));
            const controls=line(btn(row.pinned?'Открепить':'Закрепить',()=>save('pin',{id:row.id,value:!row.pinned})),
                btn('Проверить',()=>save('verify',{id:row.id})),btn('Экспорт',()=>save('archive',{id:row.id})));
            if(host()&&!room().live)controls.append(btn(selected===row.id?'Выбрано':'Продолжить',()=>save('select',{id:row.id}),'main'));
            card.append(controls);
        }
    }
    const mb=n=>Math.round((n||0)/1048576);
    function stats(){
        const rows=[node('p','Процесс мода · '+(metrics.cpu||0)+'% ядра · '+mb(metrics.rss)+' МБ'),
            node('small','Интерфейс сервера · '+mb(metrics.heap)+' МБ   |   Буферы · '+mb(metrics.buffers)+' МБ   |   Симуляция · '+mb(metrics.simulation)+' МБ'),
            node('small','До сжатия · ↑ '+Math.round((metrics.tx||0)/1024)+' КиБ/с   ↓ '+Math.round((metrics.rx||0)/1024)+' КиБ/с')];
        for(const p of people().filter(p=>p.id!=='0')){
            const lag=p.inGame&&p.observer?' · задержка карты '+(deputy().rules?.delay||0)+' с':'';
            const online=room().link&&p.online;
            const ping=online?(p.ping??'—')+' мс':'нет связи';
            const jitter=online&&p.ping!=null?p.jitter??'—':'—';
            rows.push(node('p',p.name+' · '+ping+' · разброс '+jitter+' мс · разрывов '+(p.lost??0)+lag+(p.errors?.length?' · Проверяем '+p.errors.join(', '):'')));
        }
        if(metrics.flow&&host()){
            const {queued,flight,window}=metrics.flow;
            rows.push(node('small','Очередь · '+Math.ceil(queued/1024)+' КиБ   |   В пути · '+Math.ceil(flight/1024)+' КиБ   |   Окно · '+Math.ceil(window/1024)+' КиБ'));
        }
        if(metrics.waitingFor&&host())rows.push(node('p','Ждём синхронизации с игроком '+metrics.waitingFor));
        liveData?.replaceChildren(...rows);
    }
    const commandRow=r=>node('small',(r.ok?'✓ ':'× ')+(r.round!=null?'Партия '+r.round+' · ':'')+'день '+r.day+' · '+r.by+' · '+r.method+' #'+r.requestId+' '+(r.reason||''));
    function showCommands(){
        commandList.replaceChildren(...log.slice(-limit).reverse().map(commandRow));
        more.hidden=log.length<=limit;
    }
    function network(){
        liveData=group('Связь и производительность');stats();
        const actions=line(btn('Запросить обновление',()=>send({kind:'resync'})),btn('Журнал команд',()=>say('log')));
        if(!host())actions.append(btn('Переподключиться',()=>send({kind:'recover'})));
        body.append(actions);
        const entries=group('Последние команды · до 1000');
        commandList=node('div','','gc-list');
        more=btn('Показать ещё',()=>{
            const end=Math.min(log.length,limit+100);
            for(let i=limit;i<end;i++)commandList.append(commandRow(log[log.length-i-1]));
            limit+=100;more.hidden=log.length<=limit;
        },'small');
        showCommands();
        entries.append(commandList,more);
        group('Уведомления',...notes.slice(-40).reverse().map(v=>node('small',v)));
    }
    function render(){
        commandList=more=liveData=null;
        const s=room(),b=deputy();
        const total=(b.votes?.length||0)+(host()?people().filter(p=>p.waiting).length:0);
        const tabs=s.mode==='off'?[['','Подключение'],['archive','Архив']]:[['','Лобби'],['rules','Комната'],['team','Команда'],['talk','Переговоры'],['map','Карта'],['archive','Архив'],['network','Связь']];
        if(viewer.active())tabs.push(['watch','Мир']);
        if(!tabs.some(([k])=>page===k)||b.waiting)page='';
        nav.hidden=!!b.waiting;
        body.hidden=!page;content.hidden=!!page;
        nav.replaceChildren(...tabs.map(([k,label])=>btn(label+(total&&['team','rules'].includes(k)?' ·':''),
            ()=>open(k),'small '+(page===k?'active':'subtle'))));
        body.replaceChildren();
        if(!page)return;
        const fn={rules,team:roles,talk:talks,map:()=>map.render(body,tools),watch:()=>viewer.dashboard(body,tools),archive:archives,network}[page];
        if(b.rules||page==='archive')fn?.(b);
    }
    let pendingUpdate=false,lastContext='';
    function update(){
        const s=room(),self=me();
        if(s.mode!==lastMode){page='';log=[];limit=100;metrics={};lastMode=s.mode}
        if(!visible()){pinSlot='';return}
        const context=JSON.stringify([s.mode,s.self,s.round,s.live,viewer.active(),self?.inGame,self?.waiting,self?.key,self?.party]);
        const key=JSON.stringify([context,s.link,{...s.board,markers:undefined},
            details()?.signed?.[0]?.id,s.people?.map(p=>[p.id,p.online,p.waiting,p.key,p.party,p.inGame,p.observer,p.trusted,p.confirmed,p.confirmedId])]);
        pendingUpdate=key!==pinSlot;
        if(!pendingUpdate)return;
        // A departed player must not retain an editable panel for the old seat.
        if(context===lastContext&&page&&body.contains(el.activeElement)&&['INPUT','SELECT'].includes(el.activeElement.tagName))return;
        pendingUpdate=false;pinSlot=key;lastContext=context;render();
    }
    // A snapshot received while typing must still appear once editing ends.
    body.addEventListener('focusout',()=>setTimeout(()=>{
        if(pendingUpdate&&!body.contains(el.activeElement))update();
    },0));
    body.addEventListener('click',()=>{if(pendingUpdate)queueMicrotask(update)});
    // Ctrl+Shift+H and minimizing the game can hide a tab without closing it.
    pane.ownerDocument?.addEventListener('visibilitychange',update);
    if(el.host)new MutationObserver(update).observe(el.host,{attributes:true,attributeFilter:['inert']});
    function receive(m){
        if(m.kind==='perf')metrics=m;
        if(m.kind==='vault'){vault=m.rows;selected=m.selected}
        if(m.kind==='log')log=m.rows.slice(-1000);
        if(m.kind==='receipt'){log.push(m.row);if(log.length>1000)log.shift()}
        if(!visible()){pinSlot='';return}
        if(m.kind==='vault'&&page==='archive')render();
        if(page!=='network'||!commandList)return;
        if(m.kind==='perf'||m.kind==='metrics')stats();
        if(m.kind==='log')showCommands();
        if(m.kind==='receipt'){
            commandList.prepend(commandRow(m.row));
            if(commandList.childElementCount>limit)commandList.lastElementChild.remove();
            more.hidden=log.length<=limit;
        }
    }
    return {update,receive,open};
}
