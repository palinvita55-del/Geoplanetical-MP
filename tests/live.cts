const {wait}=require('../web/desktop.cts'),assert=require('node:assert/strict');
const {spawn}=require('node:child_process'),path=require('node:path'),readline=require('node:readline');
const {createRoom}=require('../web/room.cts');
const log=(...s:any[])=>console.error('TEST',...s);
async function check(page:any,game:string,mods:any[]=[]){
 let guestDay:number|undefined,syncQueued=false,syncing=false,syncError:unknown;
 const evalUi=async(s:string)=>(await page.evaluate('(()=>{const $=document.getElementById("geoplanetical-coop").shadowRoot;const btn=text=>[...$.querySelectorAll("button")].find(b=>b.textContent===text); const sim=window.__geo?.getSim(); '+s+'})()')).value;
 const until=async(s:string,label:string,limit=120)=>{
   for(let i=0;i<limit;i++){
     if(syncError)throw syncError;
     const x=await evalUi('return '+s);if(x){log(label);return x}
     await wait(500);
   }
   const report=await evalUi('return [document.querySelector(".screen.active")?.id,$.querySelector("#tab")?.textContent,$.querySelector("#toast")?.textContent, document.getElementById("btn-start")?.disabled, document.querySelector("#setup-start-error")?.textContent,!!sim]');
   await capture('failure');
   const extra=await evalUi('return ["#search","#country","#party","#ready","#launch","#players"].map(key=>{const x=$.querySelector(key);return [key,x?.value,x?.disabled,x?.options?.length??x?.textContent?.slice(0,125)]})');
   log('state',JSON.stringify(extra));
   throw Error('timeout '+label+' '+JSON.stringify(report));
 };
 const child=spawn(path.join(__dirname,'..','Geoplanetical-Coop.exe'),['--transport'],{stdio:['pipe','pipe','inherit'],windowsHide:true});
 let latest:any, seq=0, pending=new Map<number,any>(),chat:any[]=[];
 const capture=async (name:string)=>{
   if(!process.argv.includes('--capture'))return;
   const fs=require('node:fs');
   const dir=path.join(__dirname,'..','build');
   fs.mkdirSync(dir,{recursive:true});
   const clip=['overview','campaign'].includes(name)
     ?await evalUi('return {x:0,y:0,width:innerWidth,height:innerHeight,scale:0.8}')
     :['peace','counter','updates'].includes(name)
     ?await evalUi('const settings='+String(name==='updates')+',r=$.querySelector(settings?"#room-window":"#offers").getBoundingClientRect(),end=settings?$.querySelector("#gc-update").getBoundingClientRect().bottom:r.bottom; const x=Math.max(0,Math.floor(r.x-18)),y=Math.max(0,Math.floor(r.y-18));return {x,y,width:Math.ceil(Math.min(innerWidth,r.right+18)-x),height:Math.ceil(Math.min(innerHeight,end+18)-y),scale:1}')
     :name==='button'
     ?await evalUi('const b=$.querySelector("#tab").getBoundingClientRect();const x=Math.max(0,Math.floor(b.left-16)),y=Math.max(0,Math.floor(b.top-16));return {x,y,width:Math.ceil(Math.min(innerWidth,b.right+16)-x),height:Math.ceil(Math.min(innerHeight,b.bottom+16)-y),scale:1}')
     :await evalUi('const b=$.querySelector("#tab").getBoundingClientRect(),r=$.querySelector("#room-window").getBoundingClientRect();const x=Math.floor(Math.max(0,Math.min(b.left,r.left)-32)),y=Math.floor(Math.max(0,Math.min(b.top,r.top)-32));return {x,y,width:Math.ceil(Math.min(innerWidth,Math.max(b.right,r.right)+32)-x),height:Math.ceil(Math.min(innerHeight,Math.max(b.bottom,r.bottom)+32)-y),scale:1}');
   await evalUi('const code=$.querySelectorAll("#invite code")[1];if(code)code.style.webkitTextSecurity="disc"');
   try {
     await wait(180);
     const metrics=await page.send('Page.getLayoutMetrics');
     const zoom=metrics.cssVisualViewport?.zoom || await evalUi('return devicePixelRatio');
     for(const edge of ['x','y','width','height'])clip[edge]=Math.round(clip[edge]*zoom);
     log('preview',name,zoom,clip);
     const data=await page.send('Page.captureScreenshot',{format:'png',clip});
     fs.writeFileSync(path.join(dir,name+'.png'),Buffer.from(data.data,'base64'));
   } finally {
     await evalUi('const code=$.querySelectorAll("#invite code")[1];if(code)code.style.webkitTextSecurity=""');
   }
 };
 const peer=createRoom(game,(msg:any)=>child.stdin.write(JSON.stringify(msg)+'\n'),(packet:any)=>{
   if(packet.kind==='room')latest=packet;
   if(packet.kind==='chat')chat.push(packet.row);
   if(packet.kind==='clock-sync'&&guestDay!==undefined)void syncClock();
   if(packet.kind==='game'&&packet.msg.type==='response'){
     const m=packet.msg,fn=pending.get(m.requestId);
     if(fn){pending.delete(m.requestId);fn(m)}
   }
   if(packet.kind==='note')log('remote note',packet.text);
 },{mods}); // Both local seats use the same installed game and active content.
 readline.createInterface({input:child.stdout}).on('line',(s:string)=>peer.network(JSON.parse(s)));
 const request=(command:string,payload:any={}):Promise<any>=>new Promise<any>((yes,no)=>{
   const requestId=++seq,timer=setTimeout(()=>no(Error('No remote answer '+command)),45000);
   pending.set(requestId,(m:any)=>{clearTimeout(timer);m.ok?yes(m.payload):no(Error(m.error?.message))});
   peer.input({kind:'game',msg:{command,payload,requestId}});
 }).then(body=>{
   const status=body?.status??body;
   if(status?.coop){
     assert.ok(Number.isSafeInteger(status.day));
     assert.ok(typeof status.coop.syncTick==='string'&&status.coop.syncTick.length>0,command+' missing syncTick');
     if(guestDay===undefined||status.day>=guestDay){
       guestDay=status.day;
       peer.input({kind:'day-ready',day:status.day,tick:status.coop.syncTick});
     }
   }
   return body;
 });
 async function syncClock(){
   syncQueued=true;
   if(syncing)return;
   syncing=true;
   try{
     do{
       syncQueued=false;
       await request('clock.pulse',{dtSeconds:0});
     }while(syncQueued);
   }catch(error){syncError=error}
   finally{syncing=false}
 }
 try{
   await until('document.querySelector("#screen-menu")?.classList.contains("revealed")','menu',80);
   const position=()=>evalUi('const b=$.querySelector("#tab"),r=b.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2,r.width,r.height,b.textContent,document.documentElement.clientWidth,document.documentElement.clientHeight]');
   await wait(850);
   const from=await position();
   log('tab',JSON.stringify(from));
   assert.equal(from[4],'Мультиплеер');
   const mouse=(type:string,x:number,y:number,buttons:number)=>page.send('Input.dispatchMouseEvent',{type,x,y,button:'left',buttons,clickCount:1});
   await mouse('mousePressed',from[0],from[1],1);
   await mouse('mouseMoved',from[0]-85,from[1]+50,1);
   await mouse('mouseReleased',from[0]-85,from[1]+50,0);
   await wait(300);
   const to=await position();
   log('after drag',JSON.stringify(to));
   assert.ok(Math.abs(from[0]-to[0])>45);
   assert.ok(await evalUi('return $.querySelector("#room-window").hidden && !!localStorage.getItem("geoplanetical-coop.position.v1")'));
   await evalUi('$.querySelector("#tab").click()');
   await wait(200);
   await evalUi('$.querySelector("#options").click()');
   for(const [code,caption] of [['de','Sitzung öffnen'],['zh','创建房间'],['en','Open session'],['ru','Открыть сессию']]){
      const actual=await evalUi('const s=$.querySelector("#language");s.value='+JSON.stringify(code)+';s.dispatchEvent(new Event("change"));return $.querySelector("#connect").textContent');
      assert.equal(actual,caption);
   }
   await evalUi('$.querySelector("#options").click()');
   log('language switching passed');
   await evalUi('const s=$.querySelector("#adapter");s.value="127.0.0.1";s.dispatchEvent(new Event("change"))');
   assert.equal(await evalUi('return $.querySelector(".gc-brand").textContent'),'Geoplanetical MULTIPLAYER');
   if(process.argv.includes('--capture')){
      await evalUi('for(const [id,value] of [["#nick","Север"],["#server-title","Общая кампания"]]){const n=$.querySelector(id);n.value=value;n.dispatchEvent(new Event("input"))}');
      await capture('connect');
      await evalUi('$.querySelector("#options").click()');
      await capture('updates');
      await evalUi('$.querySelector("#options").click()');
   }
   await evalUi('btn("Открыть сессию").click()');
   await until('$.querySelectorAll("code").length===2','LAN listening',18);
   assert.ok(await evalUi('return $.querySelector("#tab-ping").hidden && $.querySelector("#tab").dataset.connection==="good" && !$.querySelector("#mini,#show-mini")'));
   const [address,code]=await evalUi('return [...$.querySelectorAll("code")].map(c=>c.textContent)');
   peer.input({kind:'join',name:'Юг',address,code});
   await until('$.querySelector("#country")?.options.length>150 && $.querySelectorAll("#players .line").length===2','country selector and peers',36);
   peer.input({kind:'lobby',action:'pick',key:'804',party:'SN'});
   peer.input({kind:'lobby',action:'chat',text:'Выбираю Украину. Начинаем?'});
   await evalUi('const s=$.querySelector("#search");s.value="РФ";s.dispatchEvent(new Event("input"));s.dispatchEvent(new KeyboardEvent("keydown",{key:"Enter"}))');
   await wait(400);
   log('search',await evalUi('return ["#country","#party","#players"].map(k=>{const x=$.querySelector(k);return [x?.value,x?.selectedOptions?.[0]?.textContent,x?.disabled,x?.textContent.slice(0,100)]})'));
   await until('$.querySelector("#party").value==="ER" && !$.querySelector("#ready").disabled','Russian government selected',16);
   const labels=await evalUi('return [...$.querySelector("#party").options].map(o=>[o.value,o.textContent])');
   assert.ok(labels.every(([id,name]:string[])=>!name.split(' · ').includes(id)),JSON.stringify(labels));
   if(await evalUi('return window.__geo.i18n.getLocale()==="ru"')){
      assert.match(Object.fromEntries(labels).ER,/Согласие за суверенитет/);
      assert.match(Object.fromEntries(labels).LDPR,/Национальный круг/);
   }
   log('game party labels',labels);
   await evalUi('$.querySelector("#ready").click()');
   await until('$.querySelector("#ready").getAttribute("aria-pressed")==="true" && $.querySelector("#launch").disabled','host waiting for guest',20);
   await evalUi('const t=$.querySelector("#chat-text");t.value="Да, готов!";t.dispatchEvent(new Event("input"));t.dispatchEvent(new KeyboardEvent("keydown",{key:"Enter"}))');
   peer.input({kind:'lobby',action:'ready',value:true,choice:{key:'804',party:'SN'}});
   await until('!$.querySelector("#launch").disabled && $.querySelectorAll("#messages article").length===2','all ready and chat',30);
   assert.ok(await evalUi('return $.querySelector("#chat-send").offsetWidth>0 && [...$.querySelectorAll("#messages article")].every(a=>a.querySelector(".chat-actions").offsetHeight>0)'));
   assert.equal(chat.at(-1)?.text,'Да, готов!');
   await wait(220);
   await until('$.querySelectorAll("#players img.flag").length===2 && [...$.querySelectorAll("#players img.flag")].every(i=>i.naturalWidth) && !!$.querySelector("#invite-copy")','flags and invite',12);
   const pingVisible='$.querySelector("#tab").dataset.connection==="good" && parseInt($.querySelector("#tab-ping").textContent)>0 && $.querySelector("#tab-ping").offsetWidth>0';
   await until(pingVisible,'host sees guest ping',20);
   await capture('lobby');
   if(process.argv.includes('--tools')){
      for(const [name,index] of [['room',1],['team',2],['talk',3],['map',4],['archive',5],['network',6]] as any){
         const data=await evalUi('$.querySelectorAll("#gc-nav button")['+index+'].click();const body=$.querySelector("#gc-body");return [body.hidden,body.textContent.length,body.scrollWidth,body.clientWidth]');
         assert.ok(!data[0]&&data[1]>5&&data[2]<=data[3]+3,name+' '+JSON.stringify(data));
         await capture(name);
      }
      await evalUi('$.querySelectorAll("#gc-nav button")[0].click()');
      assert.ok(await evalUi('return $.querySelector("#channel").options.length>=4'));
      log('PASS all multiplayer tabs, channel selector, layout');
   }
   const bounds=()=>evalUi('const b=$.querySelector("#room-window"),r=b.getBoundingClientRect();return [r.x,r.y,r.width,r.height]');
   const drag=async(x:number,y:number,dx:number,dy:number)=>{
     await mouse('mousePressed',x,y,1);await mouse('mouseMoved',x+dx,y+dy,1);await wait(60);await mouse('mouseReleased',x+dx,y+dy,0);
     await wait(150);
   };
   const [x,y]=await bounds();
   await drag(x+90,y+36,x>75?-55:55,0);
   const [left,top,w,h]=await bounds();
   assert.ok(Math.abs(left-x)>30,'lobby drag');
   await drag(left+w-9,top+h-9,-56,-20);
   const resized=await bounds();
   assert.ok(resized[2]<w-25,'lobby resize '+JSON.stringify({left,top,w,h,resized}));
   const settings=await evalUi('const slider=$.querySelector("#opacity");slider.value="83";slider.dispatchEvent(new Event("input"));return [getComputedStyle($.querySelector("#room-window")).opacity,JSON.parse(localStorage.getItem("geoplanetical-coop.windows.v5")).room.width]');
   assert.ok(settings[0]==='0.83'&&settings[1]>200);
   const key=(code:string)=>evalUi('window.dispatchEvent(new KeyboardEvent("keydown",{code:"Key'+code+'",ctrlKey:true,shiftKey:true}));return getComputedStyle($.querySelector("#tab")).visibility');
   assert.equal(await key("H"),"hidden");assert.equal(await key("H"),"visible");await key("R");
   log('window drag, resize, preferences, hide, reset');
   await evalUi('$.querySelector("#launch").click()');
   await until('sim?.readView("shell")?.playerKey==="643"','host shell Russia',190);
   for(let i=0;i<70&&!latest?.live;i++)await wait(300);
   assert.ok(latest?.live);
   const guest=await request('session.boot',{playerKey:'804',playerControl:{partyId:'SN'},viewSubscriptions:[{viewId:'shell'},{viewId:'player.control'}]});
   assert.equal(guest.status.views['player.control'].countryKey,'804');
   assert.equal(guestDay,guest.status.day);
   log('guest online');
   peer.input({kind:'lobby',action:'chat',text:'Мы на карте.'});
   await until('$.querySelector("#tab").dataset.unread==="1"','unread badge',30);
   await capture('overview');
   await evalUi('$.querySelector("#tab").click()');
   await until('$.querySelector("#messages").textContent.includes("Мы на карте.") && !$.querySelector("#tab").dataset.unread','in-game chat',25);
   await evalUi('$.querySelector("#tab").click()');
   await until(pingVisible,'ping on map',16);
   assert.ok(await evalUi('return !$.querySelector("#mini,#show-mini") && $.querySelector("#room-window").hidden && getComputedStyle($.querySelector("#tab svg")).color===getComputedStyle($.querySelector("#tab-ping")).color'));
   await capture('button');
   if(process.argv.includes('--tools')){
     await evalUi('$.querySelector("#tab").click();$.querySelectorAll("#gc-nav button")[4].click()');
     await until('!$.querySelector("#gc-body").hidden && !!btn("Координаты в чат")','map tools',15);
     const cam=await evalUi('btn("Координаты в чат").click();return window.__geo.globe.observationCamera()');
     await wait(450);
     assert.ok(chat.some(m=>m.point&&Math.abs(m.point[0]-cam[0])<0.05));
     await capture('map-tools');
     await capture('campaign');
     await evalUi('$.querySelectorAll("#gc-nav button")[0].click();$.querySelector("#tab").click()');
     log('PASS coordinates sent to peer');
   }
   await evalUi('$.querySelector("#make-backup").click()');
   await until('window.desktop.saves.list().then(a=>a.saves?.some(s=>s.id.startsWith("Coop-D") && s.bytes>0))','host .gsav backup',42);
   if(process.argv.includes('--rotate')){
     const names=()=>evalUi('return window.desktop.saves.list().then(a=>a.saves.map(s=>s.id))');
     const [first]=await names();
     for(let i=0;i<3;i++){
       await until('!$.querySelector("#make-backup").disabled','ready for next backup',55);
       await evalUi('$.querySelector("#make-backup").click()');
       await until('!$.querySelector("#make-backup").disabled','backup on disk',55);
     }
     const kept=await names();
     log('rotation',kept,await evalUi('return JSON.parse(localStorage.getItem("geoplanetical-coop.backups.v5")).slots?.length'));
     assert.ok(kept.length===4&&kept.includes(first)&&kept.every((id:string)=>id.startsWith('Coop-D')));
     log('PASS manual host backups excluded from rotation');
   }
   const offer=await request('domain.call',{methodId:'proposePeace',args:['643',[]]});assert.ok(offer.result?.pending);
   await until('!!btn("Принять")','peace card visible',50);
   await capture('peace');
   if (process.argv.includes('--counter')) {
      await evalUi('btn("Предложить свои условия").click()');
      const action = (name:string) => 'document.querySelector("#peace-overlay [data-pc='+name+']")';
      await until(action('propose')+'?.disabled===false', 'counter draft open', 38);
      await capture('counter');
      await evalUi(action('propose')+'.click()');
      await until(action('sign')+'?.disabled===false','counter review',38);
      await evalUi(action('sign')+'.click()');
      await until('!!btn("Отозвать предложение")','counter delivered',45);
      const incoming=(await request('coop.info')).offers[0];
      assert.ok(incoming.received && incoming.counter);
      assert.notEqual(incoming.id,offer.result.id);
      await evalUi('btn("Отозвать предложение").click()');
      await until('!btn("Отозвать предложение")','withdrawn in UI',45);
      const late=await request('coop.answer',{offer:incoming.id,decision:'accept'});
      assert.equal(late.result.ok,false);
      assert.equal((await request('view.snapshot',{viewId:'shell'})).wars.length,1);
      const fresh=await request('domain.call',{methodId:'proposePeace',args:['643',[]]});
      assert.ok(fresh.result.pending);
      await until('!!btn("Принять")','new card after withdrawal',45);
   }
   await evalUi('btn("Принять").click()');
   await until('sim?.readView("shell")?.wars?.length===0','war ended for host',50);
   const other=await request('view.snapshot',{viewId:'shell'});assert.equal(other.wars.length,0);
   const r=await evalUi('return sim.command("setPartyAutoFundraise",[false])');
   assert.equal(r.partyId,'ER');
   const before=await request('clock.pulse',{dtSeconds:0});
   assert.ok(Number.isInteger(before.day));
   await evalUi('return sim.setSpeed(2,{manual:true}).then(()=>true)');
   await until('sim?.day>='+(before.day+2),'host clock running',70);
   await evalUi('return sim.setSpeed(0,{manual:true}).then(()=>true)');
   await wait(1000);
   const day=await evalUi('return sim.day');
   for(let i=0;i<100&&guestDay!==day&&!syncError;i++)await wait(100);
   if(syncError)throw syncError;
   assert.equal(guestDay,day,'guest followed host clock-sync without a manual refresh');
   const status=await request('clock.pulse',{dtSeconds:0});
   assert.equal(day,status.day);log('same calendar',day);
   const snapshot=await evalUi('return sim.saveSnapshot().then(s=>s.artifact.parts.map(p=>[p.id,p.bytes instanceof ArrayBuffer,p.bytes.byteLength]))');
   assert.ok(snapshot.length===8&&snapshot.every((p:any)=>p[1]&&p[2]>0));
   log('PASS renderer, LAN, command, peace, time, save');
 }finally{peer.close();child.stdin.end()}
}
module.exports={check};
