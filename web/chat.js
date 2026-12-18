// The only display path for player-supplied values uses textContent.
function createRoomChat({node,btn,line,send,announce,room,shown,tab}) {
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
    function update() {
        count.textContent=input.value.length+' / 320';
        input.disabled=!room().link;
        submit.disabled=!input.value.trim() || input.disabled;
    }
    function post(){
        if(!room().link)return announce('Сначала восстановите связь с ведущим.');
        const value=input.value.trim();
        if(!value)return;
        send({kind:'lobby',action:'chat',text:value});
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
    area.append(line(node('h3','Общий чат'),count),history,line(input,submit));
    function scroll() {log.scrollTop=log.scrollHeight}
    function read(){
        unread=0;
        delete tab.dataset.unread;
        requestAnimationFrame(scroll);
    }
    function append(row, old=false) {
        if(!row || row.number<=seen)return;
        seen=row.number;
        const mine=row.author===room().self;
        const atEnd=log.scrollHeight-log.scrollTop-log.clientHeight<25;
        const article=node('article');
        article.append(line(node('b',row.name,mine?'myname':''),node('time',clock.format(row.time))),node('p',row.text));
        log.append(article);
        while(log.childElementCount>80)log.firstElementChild.remove();
        if(!old&&!mine&&!shown())tab.dataset.unread=String(++unread);
        if(mine||atEnd||old)scroll();
    }
    function reset(){
        seen=0;
        log.replaceChildren();
        input.value='';
        update();read();
    }
    return {area,append,reset,read,update,restore:rows=>rows.forEach(row=>append(row,true))};
}
