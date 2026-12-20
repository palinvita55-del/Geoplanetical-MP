// The only display path for player-supplied values uses textContent.
function createRoomChat({node,btn,line,send,announce,room,shown,tab,t,i18n,partyLabel}) {
    const channel=node('select'),replyText=node('small'),pinned=node('div'),muted=new Set();
    channel.id='channel';
    let reply=null;
    const self=()=>room().people?.find(p=>p.id===room().self);
    const admitted=()=>{
        const me=self();
        return !!room().link&&!!me&&me.online!==false&&!me.waiting&&!room().board?.waiting;
    };
    function team(){
        const me=self(),role=room().live?me:me?.choice||me;
        return me&&!me.waiting&&!me.observer&&role?.key&&role.party?role:null;
    }
    const available=()=>admitted()&&!!channel.value&&!channel.selectedOptions[0]?.disabled;
    const audio=roomAudio({room,send,announce:text=>announce(i18n.message(text))},()=>channel.value,id=>muted.has(id)||localStorage.getItem('gc.listen')==='off');
    const talk=btn('',null,'small');
    talk.onpointerdown=e=>{if(e.button!==0)return;if(!available())return announce(t('Выберите канал в чате.'));talk.setPointerCapture(e.pointerId);talk.textContent=t('В эфире');void audio.talk()};
    const release=()=>{talk.textContent=t('Говорить');audio.stop()};
    talk.onlostpointercapture=release;talk.onpointercancel=release;talk.onpointerup=release;
    const area=node('section');
    area.id='chat';
    const log=node('div');
    log.id='messages';
    log.setAttribute('role','log');
    log.setAttribute('aria-live','polite');
    const history=node('div');
    history.id='history';
    history.append(log);
    const input=node('input');
    input.type='text';
    input.id='chat-text';
    input.maxLength=320;
    input.autocomplete='off';
    const count=node('small','0 / 320','count');
    const submit=btn('',post,'main');
    submit.id='chat-send';
    let clock;
    function updateChannelLabel(label){
        const {teamKey,partyId,channelLabel}=label.dataset;
        label.textContent='◆ '+(teamKey&&partyId?t('Партия · ')+partyLabel(teamKey,partyId):i18n.message(channelLabel));
    }
    function localize(){
        channel.setAttribute('aria-label',t('Получатели'));
        talk.textContent=t('Говорить');
        talk.title=t('Удерживайте для передачи голоса в выбранный канал');
        log.setAttribute('aria-label',t('Чат сессии'));
        log.dataset.empty=t('Напишите первым');
        input.placeholder=t('Сообщение…');
        input.setAttribute('aria-label',t('Текст сообщения'));
        submit.textContent=t('Отправить');
        area.querySelector('h3').textContent=t('Чат');
        clock=new Intl.DateTimeFormat(i18n.locale,{hour:'2-digit',minute:'2-digit'});
        for(const time of log.querySelectorAll('time'))time.textContent=clock.format(Number(time.dataset.timestamp));
        for(const btn of log.querySelectorAll('.map-link'))btn.textContent=t('На карте');
        for(const label of log.querySelectorAll('[data-channel-label]'))updateChannelLabel(label);
    }
    function scrollTop(top){
        if(top!==undefined)log.scrollTop=top;
        return log.scrollTop;
    }
    let seen=0,unread=0;
    function channels(){
        const selected=channel.value,prior=channel.selectedOptions[0],s=room(),me=self();
        // Welcome arrives before the full roster on a reconnect. Keep the
        // recipient and the unfinished message until its membership is known.
        if(s.back&&!me)return;
        const choices=[['all',t('Общий чат')]];
        // While a campaign is running, a lobby preview grants no team access.
        const role=team();
        if(role){
            choices.push(['country',t('Моя страна'),String(role.key)],['party',t('Моя партия'),JSON.stringify([role.key,role.party])]);
        }
        if(!me?.waiting&&me?.observer&&(!s.live||me.inGame))choices.push(['watch',t('Наблюдатели')]);
        for(const p of s.people||[])if(p.id!==s.self&&!p.waiting)choices.push(['dm:'+p.id,t('Лично · ')+p.name]);
        for(const g of s.board?.rooms||[])choices.push([g.id,g.title,JSON.stringify(g.ids)]);
        const key=JSON.stringify(choices);
        if(key!==channel.dataset.list){
            const initial=!channel.dataset.list;
            channel.dataset.list=key;
            channel.replaceChildren(...choices.map(([id,text,scope])=>{
                const option=new Option(text,id);
                if(scope)option.dataset.scope=scope;
                return option;
            }));
            // The same channel id may now address another country or party.
            // Keep drafts blocked until the sender explicitly chooses a recipient.
            if(prior&&!prior.disabled&&choices.some(([id,,scope])=>id===selected&&scope===prior.dataset.scope)){
                channel.value=selected;
            }else if(!initial){
                const closed=new Option(t('Канал изменился · выберите получателя'),'__closed__');
                closed.disabled=true;channel.add(closed);closed.selected=true;
                reply=null;replyText.textContent='';
                if(!prior?.disabled)announce(t('Канал изменился. Выберите получателя.'));
            }
        }
        pinned.replaceChildren(...(s.board?.pins||[]).filter(r=>!muted.has(r.author)).map(r=>node('small','◆ '+r.name+' · '+r.text)));
    }
    function update() {
        channels();
        count.textContent=input.value.length+' / 320';
        channel.disabled=input.disabled=!admitted();
        talk.disabled=!available();
        if(talk.disabled)release();
        submit.disabled=!input.value.trim()||talk.disabled;
    }
    function post(){
        if(!room().link)return announce(t('Сначала восстановите связь с ведущим.'));
        if(!available())return announce(t('Выберите канал в чате.'));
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
    channel.onchange=()=>{
        reply=null;replyText.textContent='';release();
        if(channel.value&&!channel.selectedOptions[0]?.disabled){
            for(const option of Array.from(channel.options))if(option.disabled)option.remove();
        }
        update();
    };
    replyText.onclick=()=>{reply=null;replyText.textContent=''};
    area.append(line(node('h3'),count),line(channel,talk),pinned,history,replyText,line(input,submit));
    localize();
    function scroll() {log.scrollTop=log.scrollHeight}
    const visible=()=>shown()&&area.isConnected&&!area.closest('[hidden]')&&!area.getRootNode().host?.inert;
    function read(){
        if(!visible())return;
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
        article.dataset.author=row.author;
        article.dataset.number=row.number;
        const time=node('time',clock.format(row.time));time.dataset.timestamp=String(row.time);
        article.append(line(node('b',row.name,mine?'myname':''),time),node('p',row.text));
        if(row.channel){
            const label=node('small','◆ '+row.channel);
            if(['country','party','watch'].includes(row.scope)){
                label.dataset.channelLabel=row.channel;
                if(row.scope==='party'&&row.teamKey&&row.partyId){
                    label.dataset.teamKey=row.teamKey;
                    label.dataset.partyId=row.partyId;
                }
                updateChannelLabel(label);
            }
            article.prepend(label);
        }
        if(row.reply)article.querySelector('p').before(node('small','↳ '+row.reply));
        if(mention)article.classList.add('mention');
        const original=row.teamKey?{key:row.teamKey,party:row.partyId}:!old?team():null;
        const actions=line(btn('↩',()=>{
            if(!admitted()||(row.channel&&!row.scope))return announce(t('Этот канал недоступен.'));
            const target=row.scope?.startsWith('dm:')&&!mine?'dm:'+row.author:row.scope||'all';
            if(target==='country'||target==='party'){
                const current=team();
                if(!original||!current||current.key!==original.key||(target==='party'&&current.party!==original.party)){
                    return announce(t('Этот канал недоступен. Проверьте страну и партию.'));
                }
            }
            if(!Array.from(channel.options).some(o=>!o.disabled&&o.value===target))return announce(t('Этот канал закрыт.'));
            channel.value=target;channel.dispatchEvent(new Event('change'));
            reply=row.number;replyText.textContent='×  '+row.name+' · '+row.text.slice(0,42);input.focus();
        },'subtle small'),btn('@',()=>{input.value+=('@'+row.name+' ');input.focus();update()},'subtle small'));
        if(room().mode==='host')actions.append(btn('◆',()=>send({kind:'lobby',action:'pin',number:row.number}),'subtle small'));
        if(row.point)actions.append(btn(t('На карте'),()=>{
            const globe=window.__geo?.globe;
            if(!room().live||!self()?.inGame||typeof globe?.focusObservation!=='function'||(globe.activeBody&&globe.activeBody!=='earth')){
                return announce(t('Сначала откройте карту Земли в кампании.'));
            }
            globe.focusObservation(row.point);
        },'small map-link'));
        actions.classList.add('chat-actions');article.append(actions);
        const hidden=!visible();
        if(!old&&!mine&&localStorage.getItem('gc.sound')!=='off'&&(mention||hidden))audio.beep();
        log.append(article);
        while(log.childElementCount>80)log.firstElementChild.remove();
        if(!old&&!mine&&hidden)tab.dataset.unread=String(++unread);
        if(mine||atEnd||old)scroll();
    }
    function setMuted(id,on){
        if(on)muted.add(id);else muted.delete(id);
        for(const row of log.children)if(row.dataset.author===id){
            row.hidden=on;
            if(on&&reply===Number(row.dataset.number)){reply=null;replyText.textContent=''}
        }
        update();
    }
    function reset(){
        release();muted.clear();channel.replaceChildren();delete channel.dataset.list;reply=null;replyText.textContent='';seen=0;
        log.replaceChildren();
        input.value='';
        unread=0;delete tab.dataset.unread;
        update();
    }
    return {area,localize,scrollTop,append,reset,read,update,audio,muted,setMuted,channel,available,release,restore:rows=>rows.forEach(row=>append(row,true))};
}
