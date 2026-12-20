function coopLogin({t,node,btn,line,send,announce},adapters,visible) {
  const key='geoplanetical-coop.nickname';
  let host=true,nick=null,address='',code='',allow='',title='',limit=8,shared=false;
  let ip=adapters[0]?.ip||'127.0.0.1',servers=[],recent=[],searching=false,past=false,list,refresh;
  let hostPass='',guestPass='';
  try{nick=localStorage.getItem(key)||nick;const preferred=localStorage.getItem('gc.adapter');if(adapters.some(a=>a.ip===preferred))ip=preferred}catch{}
  let scanIp=ip,scanned=false,searchTimer,cooldown,nextScan=0;
  const passwordHint=()=>node('small',t('Пароль передайте отдельно от приглашения.'));
  function cancelSearch(){
    if(!searching)return;
    clearTimeout(searchTimer);searching=false;
    send({kind:'browse-cancel'});draw();
  }
  function browse(){
    if(host||!visible()||searching||Date.now()<nextScan)return;
    nextScan=Date.now()+1500;
    clearTimeout(cooldown);
    cooldown=setTimeout(()=>{if(refresh&&!searching)refresh.disabled=false},1510);
    searching=true;scanned=false;servers=[];draw();
    searchTimer=setTimeout(cancelSearch,4000);
    send({kind:'browse',ip:scanIp});
  }
  function choose(entry,history){
    cancelSearch();
    past=history;address=entry.address;code=history?'':entry.code;
    const form=list.closest('form');
    form.querySelector('#address').value=address;
    const pin=form.querySelector('#pin');pin.value=code;
    pin.parentElement.hidden=true;
    const secret=form.querySelector('#join-password');
    secret.value=guestPass='';
    if(entry.locked)secret.focus();
    else form.querySelector('#connect').focus();
    announce(entry.locked?t('Введите пароль выбранной сессии.'):t('Сессия выбрана. Нажмите «Подключиться».'));
  }
  function draw(){
    if(host||!list)return;
    list.replaceChildren();
    refresh.textContent=searching?t('Ищем…'):t('Найти комнаты');
    refresh.disabled=searching||Date.now()<nextScan;
    if(!servers.length&&(searching||scanned))list.append(node('small',searching?t('Поиск в выбранной сети…'):t('Нет видимых сессий. Можно войти по приглашению.')));
    for(const entry of servers){
      const lock=entry.locked?t(' · пароль'):'';
      const text=entry.compatible?(entry.count+'/'+entry.limit+' · '+entry.ms+t(' мс')+lock):t('Версии не совпадают');
      const item=btn('',()=>choose(entry,false),'server');
      item.disabled=!entry.compatible||entry.count>=entry.limit;
      item.append(line(node('strong',entry.title),node('small',text)),
        node('small',(entry.network==='Этот компьютер'?t('Этот компьютер'):entry.network)+' · '+entry.address+(entry.live?t(' · Игра'):t(' · Лобби'))));
      list.append(item);
    }
    if(recent.length){
      list.append(line(node('h3',t('Недавние')),btn(t('Очистить'),()=>send({kind:'history-clear'}),'subtle small')));
      for(const entry of [...recent].sort((a,b)=>Number(b.favorite)-Number(a.favorite))){
        const item=btn('',()=>choose(entry,true),'server');
        item.append(line(node('strong',entry.title),node('small',entry.resume?t('Вернуться'):t('Выбрать'))),
          node('small',entry.address+(entry.locked?t(' · пароль'):'')+(entry.party?' · '+entry.party:'')));
        list.append(line(item,btn(entry.favorite?'★':'☆',()=>send({kind:'favorite',address:entry.address}),'small')));
      }
    }
  }
  function form(repaint){
    const nickname=()=>nick??t('Игрок');
    const box=node('form','','auth');
    function field(label,id,initial,change,max,type='text'){
      const row=node('label',label),input=node('input');
      input.id=id;input.type=type;input.autocomplete='off';input.spellcheck=false;input.maxLength=max;
      input.value=initial;
      input.oninput=()=>change(input.value);
      row.append(input);box.append(row);return input;
    }
    const tabs=node('div','','tabs');
    tabs.append(btn(t('Создать'),()=>{cancelSearch();host=true;repaint()},host?'active':''),
      btn(t('Войти'),()=>{host=false;repaint()},host?'':'active'));
    box.append(tabs);
    field(t('Ваше имя'),'nick',nickname(),s=>{nick=s;if(host)serverTitle.placeholder=t('Сессия {0}',s)},24);
    let serverTitle;
    if(host){
      serverTitle=field(t('Название сервера'),'server-title',title,s=>title=s,24);
      serverTitle.placeholder=t('Сессия {0}',nickname());
      const label=node('label',t('Сеть ведущего'));
      const select=node('select');select.id='adapter';
      for(const row of adapters)select.add(new Option((row.ip==='127.0.0.1'?t('Этот компьютер'):row.name)+' · '+row.ip,row.ip));
      select.add(new Option(t('Steam P2P · экспериментально'),'steam'));
      select.value=ip;select.onchange=()=>{
        ip=select.value;
        if(ip!=='steam'){scanIp=ip;servers=[];scanned=false;try{localStorage.setItem('gc.adapter',ip)}catch{}}
        repaint();
      };
      const cap=node('label',t('Мест')),seats=node('select');seats.id='limit';
      for(let i=2;i<=8;i++)seats.add(new Option(String(i),String(i)));
      seats.value=String(limit);seats.onchange=()=>limit=Number(seats.value);
      label.append(select);cap.append(seats);box.append(line(label,cap));label.className='fill';cap.className='capacity';
      if(ip==='steam'){
        field(t('SteamID64 гостей через запятую'),'allowed',allow,s=>allow=s,144);
        box.append(node('small',t('При прямом соединении участники могут видеть ваш IP-адрес.')));
      }else if(ip!=='127.0.0.1'){
        const check=node('input');check.type='checkbox';check.id='visible';check.checked=shared;
        check.onchange=()=>shared=check.checked;
        const show=node('label','','check');
        show.append(check,node('span',t('Показывать в выбранной сети')));box.append(show);
        box.append(node('small',t('Видимая сессия без пароля открыта всем в этой сети.')));
      }
      field(t('Пароль · по желанию'),'password',hostPass,s=>hostPass=s,64,'password').placeholder=t('Без пароля');
      box.append(passwordHint());
    }else{
      const addr=field(t('Приглашение или адрес ведущего'),'address',address,s=>{
        if(s.trim()===address.trim()){address=s;return}
        if(address.trim()){
          if(pin.parentElement.hidden)pin.value=code='';
          secret.value=guestPass='';
        }
        cancelSearch();address=s;past=false;pin.parentElement.hidden=s.trim().startsWith('GC5-');
      },150);
      addr.placeholder=t('GC5-… или 192.168.1.10:41941');
      const pin=field(t('Код сессии для входа по адресу'),'pin',code,s=>{cancelSearch();code=s;past=false},56);
      pin.parentElement.hidden=past||address.trim().startsWith('GC5-');
      const secret=field(t('Пароль сервера'),'join-password',guestPass,s=>guestPass=s,64,'password');
      secret.placeholder=t('Если установлен');
    }
    const submit=btn(host?t('Открыть сессию'):t('Подключиться'),null,'main fill');
    submit.type='submit';submit.id='connect';
    box.onsubmit=event=>{
      event.preventDefault();
      nick=nickname();
      if(!nick.trim())return announce(t('Введите имя.'));
      try{localStorage.setItem(key,nick.trim())}catch{}
      if(host){
        if(ip!=='steam'&&ip!=='127.0.0.1'&&shared&&!hostPass&&!confirm(t('Все в выбранной сети смогут войти без пароля. Открыть сессию?')))return;
        send({kind:'host',ip,name:nick,allow,title:title.trim()||t('Сессия {0}',nick),limit,visible:ip!=='127.0.0.1'&&shared,password:hostPass});
      }else{
        if(!address.trim()||(!code.trim()&&!past&&!address.trim().startsWith('GC5-')))return announce(t('Вставьте приглашение или выберите сервер.'));
        cancelSearch();
        send({kind:'join',address:address.trim(),name:nick,code:code.trim(),password:guestPass,recent:past});
        announce(t('Подключение…'));
      }
    };
    box.append(submit);
    if(host)box.append(node('small',t('До 8 игроков  ·  LAN  /  Radmin VPN  /  Steam'),'foot'));
    else{
      const network=node('select');network.id='lan-adapter';network.setAttribute('aria-label',t('Сеть для поиска комнат'));
      for(const row of adapters)network.add(new Option((row.ip==='127.0.0.1'?t('Этот компьютер'):row.name)+' · '+row.ip,row.ip));
      network.value=scanIp;
      network.onchange=()=>{cancelSearch();scanIp=network.value;servers=[];scanned=false;draw()};
      refresh=btn(t('Найти комнаты'),browse,'small subtle');refresh.id='lan-search';
      list=node('div','','servers');
      box.append(btn(t('Принимать приглашения Steam'),()=>{cancelSearch();send({kind:'steam-listen'})},'small subtle'),line(node('h3',t('Локальная сеть')),refresh),network,list,node('small',t('Подключайтесь к знакомым. Ведущий может видеть ваш IP-адрес.')));
      draw();
    }
    return box;
  }
  return {form,steam(code){if(host||!list)return;choose({address:code,code:'',locked:false},false)},results(items){
      if(!searching)return;
      clearTimeout(searchTimer);servers=items;scanned=true;searching=false;draw();
    },
    history(items){
      recent=items;
      if(past&&!items.some(item=>item.address===address)){
        past=false;
        const pin=list?.closest('form')?.querySelector('#pin');
        if(pin)pin.parentElement.hidden=false;
      }
      draw();
    },
    joined(){hostPass='';guestPass='';list=refresh=null}};
}
