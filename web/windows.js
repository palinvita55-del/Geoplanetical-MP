function coopWindows({el,node,btn,line,room,send,header,pane,offers,tab,shown,setVisible,layout,announce,chat}){
  const key='geoplanetical-coop.windows.v5';
  let saved={},drag=null,mode='',hidden=false;
  try{saved=JSON.parse(localStorage.getItem(key))||{}}catch{}
  const persist=()=>{try{localStorage.setItem(key,JSON.stringify(saved))}catch{}};
  const prefs=node('section');prefs.id='settings';prefs.hidden=true;
  const settings=btn('⚙',()=>{prefs.hidden=!prefs.hidden;layout();fit()},'subtle tools');
  settings.id='options';settings.title='Окна и горячие клавиши';
  settings.setAttribute('aria-label',settings.title);
  header.insertBefore(settings,header.lastChild);
  header.after(prefs);
  const slider=node('input');slider.type='range';slider.id='opacity';slider.min='45';slider.max='100';
  const opacity=node('small');
  function alpha(){
    const n=Math.max(45,Math.min(100,Number(saved.alpha)||100));
    el.host.style.setProperty('--gc-opacity',n/100);
    slider.value=String(n);opacity.textContent=n+'%';
  }
  slider.oninput=()=>{saved.alpha=Number(slider.value);alpha();persist()};
  const showAll=force=>{
    hidden=force===undefined?!hidden:!force;
    if(hidden){el.activeElement?.blur();chat?.release()}
    el.host.classList.toggle('gc-hidden',hidden);
    el.host.inert=hidden;
    if(!hidden){layout();fit();chat?.read()}
  };
  function reset(){
    saved={};persist();mode='';alpha();showAll(true);
    for(const box of [pane,offers]){box.style.removeProperty('width');box.style.removeProperty('height');box.style.removeProperty('left');box.style.removeProperty('top');delete box.dataset.pinned}
    tab.dispatchEvent(new Event('gc-reset'));
    layout();fit();announce('Положение и размеры окон сброшены.');
  }
  const hide=btn('Скрыть всё',()=>{
    if(confirm('Вернуть интерфейс можно сочетанием Ctrl+Shift+H. Скрыть его?'))showAll(false);
  },'small');
  prefs.append(line(node('small','Прозрачность'),slider,opacity),
    line(btn('Сбросить окна',reset,'small'),hide),
    node('small','Ctrl + Shift + M — меню · H — скрыть или вернуть всё · R — сбросить окна'));
  function option(k,title){
     const label=node('label','','check'),ck=node('input');ck.type='checkbox';
     ck.checked=localStorage.getItem('gc.'+k)==='on';
     ck.onchange=()=>{localStorage.setItem('gc.'+k,ck.checked?'on':'off');if(k==='updates')send({kind:'update-settings',enabled:ck.checked});apply()};
     label.append(ck,node('span',title));return label;
  }
  function apply(){
     const val=k=>localStorage.getItem('gc.'+k);
     room().economy=val('low')==='on';
     tab.classList.toggle('compact',val('compact')==='on');
     tab.classList.toggle('fade',val('fade')==='on');
     tab.style.zoom=Number(val('size')||100)/100;
     pane.style.fontSize=Number(val('font')||13)+'px';
     if(val('accent'))for(const k of ['--brass','--brass-2'])el.host.style.setProperty(k,val('accent'));
     if(val('silent')==='on')localStorage.setItem('gc.sound','off');else localStorage.setItem('gc.sound','on');
     localStorage.setItem('gc.listen',val('deaf')==='on'?'off':'on');layout();
  }
  function sliderFor(title,k,min,max,base){
     const input=node('input');input.type=min?'range':'color';input.min=min;input.max=max;input.value=localStorage.getItem('gc.'+k)||base;
     input.oninput=()=>{localStorage.setItem('gc.'+k,input.value);apply()};
     return line(node('small',title),input);
  }
  const shortcuts=['M','H','R'].map(k=>localStorage.getItem('gc.key'+k)||k);
  const keys=line(node('small','Ctrl + Shift'));
  ['M','H','R'].forEach((k,i)=>{
     const input=node('input');input.value=shortcuts[i];input.maxLength=1;input.title=['Меню','Скрыть','Сброс'][i];
     input.onchange=()=>{
        const letter=input.value.toUpperCase();
        if(/^[A-Z]$/.test(letter)&&!shortcuts.includes(letter)){shortcuts[i]=letter;localStorage.setItem('gc.key'+k,letter)}
        input.value=shortcuts[i];
     };
     keys.append(input);
  });
  prefs.append(line(option('compact','Только глобус'),option('fade','Автоскрытие')),line(option('low','Экономный режим'),option('silent','Без сигналов'),option('deaf','Без голосов')),
       option('updates','Проверять версии в приватном GitHub при запуске'),sliderFor('Размер кнопки','size',70,145,100),sliderFor('Шрифт','font',12,20,13),sliderFor('Акцент','accent',0,0,'#dfc582'),keys);
  const languages=node('select');
  for(const [code,label]of [['auto','Язык игры / Auto'],['ru','Русский'],['en','English'],['fr','Français']])languages.add(new Option(label,code));
  languages.value=localStorage.getItem('gc.lang')||'auto';
  languages.onchange=()=>{localStorage.setItem('gc.lang',languages.value);announce('Язык изменится при следующем запуске · Restart required')};
  prefs.append(languages);
  apply();alpha();
  const id=box=>box===pane?(box.classList.contains('wide')?'room':'entry'):box.id;
  const bounds=()=>({w:el.host.clientWidth,h:el.host.clientHeight});
  const clamp=(n,max)=>Math.max(8,Math.min(n,max-8));
  function pin(box,x,y){
    const {w,h}=bounds();
    box.dataset.pinned='1';
    box.style.left=Math.round(clamp(x,w-box.offsetWidth))+'px';
    box.style.top=Math.round(clamp(y,h-box.offsetHeight))+'px';
  }
  function remember(box,resize){
    const {w,h}=bounds(),before=saved[id(box)]||{};
    saved[id(box)]={x:box.offsetLeft/Math.max(1,w-box.offsetWidth),y:box.offsetTop/Math.max(1,h-box.offsetHeight),
      width:resize?box.offsetWidth:before.width,height:resize?box.offsetHeight:before.height};
    persist();
  }
  function fit(){
    if(hidden||drag)return;
    const {w,h}=bounds();
    for(const box of [pane,offers]){
      if(box.hidden)continue;
      const name=id(box),pos=saved[name];
      if(box===pane&&mode!==name){
        mode=name;delete pane.dataset.pinned;pane.style.width='';pane.style.height='';
        if(!pos)layout();
      }
      if(pos?.width)box.style.width=pos.width+'px';
      if(pos?.height)box.style.height=pos.height+'px';
      if(pos&&Number.isFinite(pos.x)&&Number.isFinite(pos.y))pin(box,pos.x*(w-box.offsetWidth),pos.y*(h-box.offsetHeight));
    }
  }
  function bind(box,grip){
    grip.classList.add('draggable');
    box.addEventListener('pointerdown',e=>{
      if(!e.isPrimary||e.button!==0||drag)return;
      const rect=box.getBoundingClientRect();
      const resize=rect.right-e.clientX<=21&&rect.bottom-e.clientY<=21;
      if(!resize&&(!grip.contains(e.target)||e.target.closest('button,input,select,label')))return;
      e.preventDefault();
      drag={box,id:e.pointerId,x:e.clientX,y:e.clientY,left:box.offsetLeft,top:box.offsetTop,w:box.offsetWidth,h:box.offsetHeight,resize,moved:false};
      box.setPointerCapture(e.pointerId);box.classList.add('dragging');
      pin(box,drag.left,drag.top);
    },true);
    box.addEventListener('pointermove',e=>{
      if(!drag||drag.box!==box||drag.id!==e.pointerId)return;
      const {w,h}=bounds(),rect=el.host.getBoundingClientRect();
      const dx=(e.clientX-drag.x)*w/rect.width,dy=(e.clientY-drag.y)*h/rect.height;
      if(!drag.moved&&Math.hypot(dx,dy)<3)return;
      drag.moved=true;
      if(drag.resize){
        box.style.width=Math.max(160,Math.min(w-drag.left-8,drag.w+dx))+'px';
        box.style.height=Math.max(120,Math.min(h-drag.top-8,drag.h+dy))+'px';
        pin(box,drag.left,drag.top);
      }else pin(box,drag.left+dx,drag.top+dy);
    });
    function end(e){
      if(!drag||drag.box!==box||drag.id!==e.pointerId)return;
      box.classList.remove('dragging');remember(box,drag.resize);drag=null;
      fit();
    }
    for(const event of ['pointerup','pointercancel','lostpointercapture'])box.addEventListener(event,end);
  }
  bind(pane,header);bind(offers,offers.firstChild);
  const watch=new ResizeObserver(fit);
  for(const item of [el.host,pane,offers])watch.observe(item);
  window.addEventListener('keydown',event=>{
    if(!event.ctrlKey||!event.shiftKey||event.altKey||event.repeat)return;
    const shortcut=shortcuts.indexOf(event.code.replace(/^Key/,''));if(shortcut<0)return;
    event.preventDefault();event.stopImmediatePropagation();
    if(shortcut===1)showAll();
    if(shortcut===0){showAll(true);setVisible(!shown())}
    if(shortcut===2)reset();
  },true);
  return {fit};
}
