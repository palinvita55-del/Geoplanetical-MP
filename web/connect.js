function coopLogin({node,btn,line,send,announce},adapters,visible) {
  const key='geoplanetical-coop.nickname';
  let host=true,nick='Игрок',address='',code='',allow='',title='',limit=8,shared=false;
  let ip=adapters[0]?.ip||'127.0.0.1',servers=[],recent=[],searching=false,past=false,list,refresh;
  let hostPass='',guestPass='';
  try{nick=localStorage.getItem(key)||nick;const preferred=localStorage.getItem('gc.adapter');if(adapters.some(a=>a.ip===preferred))ip=preferred}catch{}
  const passwordHint=()=>node('small','Пароль передайте отдельно от приглашения.');
  function browse(){
    if(host||!visible()||searching)return;
    searching=true;draw();send({kind:'browse'});
    setTimeout(()=>{if(searching){searching=false;draw()}},4000);
  }
  setInterval(()=>{if(!host&&visible())browse()},9000);
  function choose(entry,history){
    past=history;address=entry.address;code=history?'':entry.code;
    const form=list.closest('form');
    form.querySelector('#address').value=address;
    const pin=form.querySelector('#pin');pin.value=code;
    pin.parentElement.hidden=true;
    const secret=form.querySelector('#join-password');
    secret.value=guestPass='';
    if(entry.locked)secret.focus();
    else form.querySelector('#connect').focus();
    announce(entry.locked?'Введите пароль выбранной сессии.':'Сессия выбрана. Нажмите «Подключиться».');
  }
  function draw(){
    if(host||!list)return;
    list.replaceChildren();
    refresh.textContent=searching?'Ищем…':'Обновить';
    refresh.disabled=searching;
    if(!servers.length)list.append(node('small',searching?'Поиск в локальных сетях…':'Нет видимых сессий. Можно войти по приглашению.'));
    for(const entry of servers){
      const lock=entry.locked?' · пароль':'';
      const text=entry.compatible?(entry.count+'/'+entry.limit+' · '+entry.ms+' мс'+lock):'Версии не совпадают';
      const item=btn('',()=>choose(entry,false),'server');
      item.disabled=!entry.compatible||entry.count>=entry.limit;
      item.append(line(node('strong',entry.title),node('small',text)),
        node('small',entry.network+' · '+entry.address+(entry.live?' · Игра':' · Лобби')));
      list.append(item);
    }
    if(recent.length){
      list.append(line(node('h3','Недавние'),btn('Очистить',()=>send({kind:'history-clear'}),'subtle small')));
      for(const entry of [...recent].sort((a,b)=>Number(b.favorite)-Number(a.favorite))){
        const item=btn('',()=>choose(entry,true),'server');
        item.append(line(node('strong',entry.title),node('small',entry.resume?'Вернуться':'Выбрать')),
          node('small',entry.address+(entry.locked?' · пароль':'')+(entry.party?' · '+entry.party:'')));
        list.append(line(item,btn(entry.favorite?'★':'☆',()=>send({kind:'favorite',address:entry.address}),'small')));
      }
    }
  }
  function form(repaint){
    const box=node('form','','auth');
    function field(label,id,initial,change,max,type='text'){
      const row=node('label',label),input=node('input');
      input.id=id;input.type=type;input.autocomplete='off';input.spellcheck=false;input.maxLength=max;
      input.value=initial;
      input.oninput=()=>change(input.value);
      row.append(input);box.append(row);return input;
    }
    const tabs=node('div','','tabs');
    tabs.append(btn('Создать',()=>{host=true;repaint()},host?'active':''),
      btn('Войти',()=>{host=false;repaint()},host?'':'active'));
    box.append(tabs);
    field('Ваше имя','nick',nick,s=>nick=s,24);
    if(host){
      field('Название сервера','server-title',title,s=>title=s,24).placeholder='Сессия '+nick;
      const label=node('label','Сеть ведущего');
      const select=node('select');select.id='adapter';
      for(const row of adapters)select.add(new Option(row.name+' · '+row.ip,row.ip));
      select.add(new Option('Steam P2P · экспериментально','steam'));
      select.value=ip;select.onchange=()=>{ip=select.value;localStorage.setItem('gc.adapter',ip);repaint()};
      const cap=node('label','Мест'),seats=node('select');seats.id='limit';
      for(let i=2;i<=8;i++)seats.add(new Option(String(i),String(i)));
      seats.value=String(limit);seats.onchange=()=>limit=Number(seats.value);
      label.append(select);cap.append(seats);box.append(line(label,cap));label.className='fill';cap.className='capacity';
      if(ip==='steam'){
        field('SteamID64 гостей через запятую','allowed',allow,s=>allow=s,144);
        box.append(node('small','При прямом соединении участники могут видеть ваш IP-адрес.'));
      }else if(ip!=='127.0.0.1'){
        const check=node('input');check.type='checkbox';check.id='visible';check.checked=shared;
        check.onchange=()=>shared=check.checked;
        const show=node('label','','check');
        show.append(check,node('span','Показывать в выбранной сети'));box.append(show);
        box.append(node('small','Видимая сессия без пароля открыта всем в этой сети.'));
      }
      field('Пароль · по желанию','password',hostPass,s=>hostPass=s,64,'password').placeholder='Без пароля';
      box.append(passwordHint());
    }else{
      const addr=field('Приглашение или адрес ведущего','address',address,s=>{
        address=s;past=false;pin.parentElement.hidden=s.trim().startsWith('GC5-');
      },150);
      addr.placeholder='GC5-… или 192.168.1.10:41941';
      const pin=field('Код сессии для входа по адресу','pin',code,s=>{code=s;past=false},56);
      pin.parentElement.hidden=past||address.trim().startsWith('GC5-');
      field('Пароль сервера','join-password',guestPass,s=>guestPass=s,64,'password').placeholder='Если установлен';
    }
    const submit=btn(host?'Открыть сессию':'Подключиться',null,'main fill');
    submit.type='submit';submit.id='connect';
    box.onsubmit=event=>{
      event.preventDefault();
      if(!nick.trim())return announce('Введите имя.');
      try{localStorage.setItem(key,nick.trim())}catch{}
      if(host){
        if(ip!=='steam'&&ip!=='127.0.0.1'&&shared&&!hostPass&&!confirm('Все в выбранной сети смогут войти без пароля. Открыть сессию?'))return;
        send({kind:'host',ip,name:nick,allow,title,limit,visible:ip!=='127.0.0.1'&&shared,password:hostPass});
      }else{
        if(!address.trim()||(!code.trim()&&!past&&!address.trim().startsWith('GC5-')))return announce('Вставьте приглашение или выберите сервер.');
        send({kind:'join',address:address.trim(),name:nick,code:code.trim(),password:guestPass,recent:past});
        announce('Подключение…');
      }
    };
    box.append(submit);
    if(host)box.append(node('small','До 8 игроков  ·  LAN  /  Radmin VPN  /  Steam','foot'));
    else{
      refresh=btn('Обновить',browse,'small subtle');
      list=node('div','','servers');
      box.append(btn('Принимать приглашения Steam',()=>send({kind:'steam-listen'}),'small subtle'),line(node('h3','Локальная сеть'),refresh),list,node('small','Подключайтесь к знакомым. Ведущий может видеть ваш IP-адрес.'));
      draw();queueMicrotask(browse);
    }
    return box;
  }
  return {form,steam(code){if(host||!list)return;choose({address:code,code:'',locked:false},false)},results(items){servers=items;searching=false;draw()},
    history(items){recent=items;if(!items.length)past=false;draw()},
    joined(){hostPass='';guestPass=''}};
}
