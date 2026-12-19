// The only display path for player-supplied values uses textContent.
function createRoomChat({node,btn,line,send,announce,room,shown,tab}) {
    const channel=node('select'),replyText=node('small'),pinned=node('div'),muted=new Set();
    channel.id='channel';channel.setAttribute('aria-label','Получатели');
    let reply=null;
    const audio=roomAudio({room,send,announce},()=>channel.value,id=>muted.has(id)||localStorage.getItem('gc.listen')==='off');
    const talk=btn('Говорить',null,'small');talk.title='Удерживайте для передачи голоса в выбранный канал';
    talk.onpointerdown=e=>{if(e.button!==0)return;talk.setPointerCapture(e.pointerId);talk.textContent='В эфире';void audio.talk()};
    const release=()=>{talk.textContent='Говорить';audio.stop()};
    talk.onlostpointercapture=release;talk.onpointercancel=release;talk.onpointerup=release;
    const area=node('section');
    area.id='chat';
    const log=node('div');
    log.id='messages';
    log.setAttribute('role','log');
    log.setAttribute('aria-label','Чат сессии');
    log.setAttribute('aria-live','polite');
    const history=node('div');
    history.id='history';
    history.append(log);
    const input=node('input');
    input.type='text';
    input.id='chat-text';
    input.placeholder='Сообщение…';
    input.maxLength=320;
    input.autocomplete='off';
    input.setAttribute('aria-label','Текст сообщения');
    const count=node('small','0 / 320','count');
    const submit=btn('Отправить',post,'');
    submit.id='chat-send';
    const clock=new Intl.DateTimeFormat('ru-RU',{hour:'2-digit',minute:'2-digit'});
    let seen=0,unread=0;
    function channels(){
        const selected=channel.value,s=room(),me=s.people?.find(p=>p.id===s.self);
        const choices=[['all','Общий чат']];
        if(me?.key||me?.choice?.key)choices.push(['country','Моя страна'],['party','Моя партия']);
        if(me?.observer)choices.push(['watch','Наблюдатели']);
        for(const p of s.people||[])if(p.id!==s.self&&!p.waiting)choices.push(['dm:'+p.id,'Лично · '+p.name]);
        for(const g of s.board?.rooms||[])choices.push([g.id,g.title]);
        const key=JSON.stringify(choices);
        if(key!==channel.dataset.list){
            channel.dataset.list=key;
            channel.replaceChildren(...choices.map(([id,text])=>new Option(text,id)));
            if(selected&&choices.some(a=>a[0]===selected))channel.value=selected;
            else if(selected&&selected!=='all'){input.value='';reply=null;replyText.textContent='';announce('Канал закрыт. Проверьте получателя.')}
        }
        pinned.replaceChildren(...(s.board?.pins||[]).filter(r=>!muted.has(r.author)).map(r=>node('small','◆ '+r.name+' · '+r.text)));
        if(!s.link)release();
    }
    function update() {
        channels();
        count.textContent=input.value.length+' / 320';
        input.disabled=!room().link;
        submit.disabled=!input.value.trim() || input.disabled;
    }
    function post(){
        if(!room().link)return announce('Сначала восстановите связь с ведущим.');
        const value=input.value.trim();
        if(!value)return;
        send({kind:'lobby',action:'chat',text:value,channel:channel.value,reply});
        reply=null;replyText.textContent='';
        input.value='';
        update();
        input.focus();
    }
    input.oninput=update;
    input.onkeydown=e=>{
        if(e.key==='Enter'&&!e.isComposing&&!e.repeat){
            e.preventDefault();
            post();
        }
    };
    channel.onchange=()=>{reply=null;replyText.textContent='';release()};
    replyText.onclick=()=>{reply=null;replyText.textContent=''};
    area.append(line(node('h3','Чат'),count),line(channel,talk),pinned,history,replyText,line(input,submit));
    function scroll() {log.scrollTop=log.scrollHeight}
    function read(){
        unread=0;
        delete tab.dataset.unread;
        requestAnimationFrame(scroll);
    }
    function append(row, old=false) {
        if(!row || row.number<=seen)return;
        seen=row.number;
        if(muted.has(row.author))return;
        const mine=row.author===room().self;
        const mention=row.text.toLowerCase().includes('@'+(room().name||'').toLowerCase());
        const atEnd=log.scrollHeight-log.scrollTop-log.clientHeight<25;
        const article=node('article');
        article.append(line(node('b',row.name,mine?'myname':''),node('time',clock.format(row.time))),node('p',row.text));
        if(row.channel)article.prepend(node('small','◆ '+row.channel));
        if(row.reply)article.querySelector('p').before(node('small','↳ '+row.reply));
        if(mention)article.classList.add('mention');
        const actions=line(btn('↩',()=>{
            const target=row.scope?.startsWith('dm:')&&!mine?'dm:'+row.author:row.scope||'all';
            if(!Array.from(channel.options).some(o=>o.value===target))return announce('Этот канал закрыт.');
            channel.value=target;reply=row.number;replyText.textContent='×  '+row.name+' · '+row.text.slice(0,42);input.focus();
        },'subtle small'),btn('@',()=>{input.value+=('@'+row.name+' ');input.focus();update()},'subtle small'));
        if(room().mode==='host')actions.append(btn('◆',()=>send({kind:'lobby',action:'pin',number:row.number}),'subtle small'));
        if(row.point)actions.append(btn('На карте',()=>window.__geo.globe.focusObservation(row.point),'small'));
        actions.classList.add('chat-actions');article.append(actions);
        if(!old&&!mine&&localStorage.getItem('gc.sound')!=='off'&&(mention||!shown()))audio.beep();
        log.append(article);
        while(log.childElementCount>80)log.firstElementChild.remove();
        if(!old&&!mine&&!shown())tab.dataset.unread=String(++unread);
        if(mine||atEnd||old)scroll();
    }
    function reset(){
        release();muted.clear();channel.replaceChildren();delete channel.dataset.list;reply=null;replyText.textContent='';seen=0;
        log.replaceChildren();
        input.value='';
        update();read();
    }
    return {area,append,reset,read,update,audio,muted,channel,restore:rows=>rows.forEach(row=>append(row,true))};
}
