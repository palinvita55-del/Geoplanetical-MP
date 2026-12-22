const d=require('../web/desktop.cts'),assert=require('node:assert/strict');
const {spawn}=require('node:child_process'),path=require('node:path'),readline=require('node:readline');
const {createRoom}=require('../web/room.cts');
const log=(...s:any[])=>console.error('TEST',...s);
async function check(page:any,game:string,mods:any[]=[]){
 const evalUi=async(s:string)=>(await page.evaluate('(()=>{const $=document.getElementById("geoplanetical-coop").shadowRoot;const btn=text=>[...$.querySelectorAll("button")].find(b=>b.textContent===text); const sim=window.__geo?.getSim(); '+s+'})()')).value;
 const until=async(s:string,label:string,limit=120)=>{
   for(let i=0;i<limit;i++){
     if(await evalUi('return '+s)){log(label);return}
     await d.wait(450);
   }
   throw Error('timeout '+label+' '+JSON.stringify(await evalUi('return [document.querySelector(".screen.active")?.id,$.querySelector("#tab")?.textContent,$.querySelector("#toast")?.textContent, document.getElementById("btn-start")?.disabled,!!sim]')));
 };
 const child=spawn(path.join(__dirname,'..','Geoplanetical-Coop.exe'),['--transport'],{stdio:['pipe','pipe','inherit'],windowsHide:true});
 let latest:any, seq=0, pending=new Map<number,any>(),countries:any[]=[],history:any[]=[];
 const peer=createRoom(game,(msg:any)=>child.stdin.write(JSON.stringify(msg)+'\n'),(packet:any)=>{
   if(packet.kind==='room')latest=packet;
   if(packet.kind==='catalog')countries=packet.items;
   if(packet.kind==='chat')history.push(packet.row);
   if(packet.kind==='game'&&packet.msg.type==='response'){
     const m=packet.msg,fn=pending.get(m.requestId);if(fn){pending.delete(m.requestId);fn(m)}
   }
   if(packet.kind==='note')log('host note',packet.text);
 },{mods}); // Mirror the same active content on both local seats, as in live.cts.
 let socketId='',disconnected=false;
 readline.createInterface({input:child.stdout}).on('line',(s:string)=>{
   const e=JSON.parse(s);if(e.ev==='open')socketId=e.id;if(e.ev==='close')disconnected=true;
   peer.network(e);
 });
 const request=(command:string,payload:any={}):Promise<any>=>new Promise((yes,no)=>{
   const requestId=++seq,timer=setTimeout(()=>no(Error('No host answer '+command)),65000);
   pending.set(requestId,(m:any)=>{clearTimeout(timer);m.ok?yes(m.payload):no(Error(m.error?.message))});
   peer.input({kind:'game',msg:{command,payload,requestId}});
 });
 try{
   const observer=process.argv.includes('--observer');
   peer.input({kind:'host',ip:'127.0.0.1',name:'Ведущий',password:observer?'тест':'',visible:observer});
   for(let i=0;i<50&&!latest?.invite;i++)await d.wait(150);
   assert.ok(latest?.invite);
   const party=process.argv.includes('--opposition')?'KPRF':'ER';
   const country=party==='ER'?'804':'643';
   for(let i=0;i<100&&!countries.length;i++)await d.wait(200);
   assert.ok(countries.length>150);
   const pick={key:country,party:country==='804'?'SN':'ER'};
   peer.input({kind:'lobby',action:'pick',...pick});
   peer.input({kind:'lobby',action:'ready',value:true,choice:pick});
   peer.input({kind:'lobby',action:'chat',text:'Добро пожаловать!'});
   await until('document.querySelector("#screen-menu")?.classList.contains("revealed")','menu',80);
   const {address,code}=latest.invite;
   assert.match(code,/^[0-9A-F]{32}$/);assert.equal(address,'127.0.0.1:41941');
   if(observer){
     await evalUi('$.querySelector("#tab").click();btn("Войти").click();$.querySelector("#lan-search").click()');
     await until('!!$.querySelector(".servers .server:enabled")','visible LAN server',15);
     await evalUi('$.querySelector(".servers .server").click();const pass=$.querySelector("#join-password");pass.value="тест";pass.dispatchEvent(new Event("input"));const user=$.querySelector("#nick");user.value="Гость";user.dispatchEvent(new Event("input"));btn("Подключиться").click()');
   }else if(party==='KPRF'){
      assert.ok(latest.invite.combined.startsWith('GC5-'));
      await evalUi('$.querySelector("#tab").click();btn("Войти").click();const addr=$.querySelector("#address"),n=$.querySelector("#nick");addr.value="'+latest.invite.combined+'";addr.dispatchEvent(new Event("input"));n.value="Гость";n.dispatchEvent(new Event("input"));btn("Подключиться").click()');
   }else await evalUi('$.querySelector("#tab").click();btn("Войти").click();const inp=$.querySelectorAll(".auth input");for(const [i,v]of ["Гость","'+address+'","'+code+'"].entries()){inp[i].value=v;inp[i].dispatchEvent(new Event("input"))}btn("Подключиться").click()');
   await until('$.querySelector("#country")?.options.length>150 && $.querySelector("#messages").textContent.includes("Добро пожаловать!")','guest has countries and chat history',40);
   if(!observer)await evalUi('const c=$.querySelector("#country");c.value="643";c.dispatchEvent(new Event("change"))');
   if(!observer)await until('$.querySelector("#party").value==="ER" && !$.querySelector("#ready").disabled','country selected',20);
   if(!observer&&party==='KPRF'){
      await evalUi('const c=$.querySelector("#party");c.value="KPRF";c.dispatchEvent(new Event("change"))');
      await until('$.querySelector("#party").value==="KPRF"&&!$.querySelector("#ready").disabled','opposition selected',20);
   }
   if(observer){
      assert.ok(await evalUi('return !$.querySelector("#country").value && !$.querySelector("#party").value'));
      await evalUi('$.querySelector("#observer").click()');
      await until('$.querySelector("#players").textContent.includes("Наблюдатель") && !$.querySelector("#ready").disabled','observer role',18);
   }
   await evalUi('const t=$.querySelector("#chat-text");t.value="В игре";t.dispatchEvent(new Event("input"));$.querySelector("#chat-send").click();$.querySelector("#ready").click()');
   for(let i=0;i<100&&!latest.canStart;i++)await d.wait(150);
   assert.ok(latest.canStart);
   if(observer)assert.deepEqual(latest.people[1].choice,{observer:true});
   else assert.equal(latest.people[1].choice.party,party);
   assert.equal(history.at(-1)?.name,'Гость');
   assert.equal(history.at(-1)?.text,'В игре');
   peer.input({kind:'lobby',action:'start'});
   const host=await request('session.boot',{playerKey:country,playerControl:{partyId:pick.party},seed:424242,viewSubscriptions:[{viewId:'shell'},{viewId:'player.control'}]});
   log('host ready',host.status.day,country);
   if(!observer)await until('sim?.readView("shell")?.playerKey==="643"','guest shell',85);
   const pingVisible='$.querySelector("#tab").dataset.connection==="good" && parseInt($.querySelector("#tab-ping").textContent)>0 && $.querySelector("#tab-ping").offsetWidth>0';
   await until(pingVisible,'guest ping on map',25);
   assert.ok(await evalUi('return !$.querySelector("#mini,#show-mini") && $.querySelector("#tab").title.includes("Пинг до ведущего")'));
   if(observer){
      await require('./observer.cts').check({page,evalUi,until,request,latest,log,pingVisible});
      return;
   }
   const myParty=await evalUi('return sim.readView("player.control")?.partyId');
   assert.equal(myParty,party);
   const partyAction=await evalUi('return sim.command("setPartyAutoFundraise",[false])');
   assert.equal(partyAction.partyId,party);
   if(party==='KPRF'){
     const attempt=await evalUi('return sim.command("setDebtRollover",[false])');
     assert.equal(attempt.reason,'player_authority');
     const c=await request('view.snapshot',{viewId:'player.control'});assert.equal(c.partyId,'ER');
     log('independent authorities',c.partyId,myParty);
   }else{
     await evalUi('return window.__geo.ui.openPeaceDeal("804").then(()=>true)');
     const button=(v:string)=>'document.querySelector("#peace-overlay [data-pc='+v+']")';
     await until(button('propose')+'?.disabled===false','native proposal enabled',32);
     await evalUi(button('propose')+'.click()');
     await until(button('sign')+'?.disabled===false','native review',32);
     await evalUi(button('sign')+'.click()');
     await until('$.textContent.includes("Мир предложен")','native signed',40);
     const offer=(await request('coop.info')).offers[0];
     assert.ok(offer?.received);
     if(process.argv.includes('--reconnect')){
       const old=socketId;assert.ok(old);
       const color=()=>evalUi('return getComputedStyle($.querySelector("#tab svg")).color');
       // Loading a map can turn the globe amber before the forced disconnect.
       const beforeDrop=await color();
       child.stdin.write(JSON.stringify({cmd:'drop',id:old})+'\n');
       await until('$.querySelector("#tab").dataset.connection==="lost" && $.querySelector("#tab-ping").textContent==="— мс"','offline color and ping cleared',4);
       const disconnectedColor=await color();
       assert.notEqual(disconnectedColor,beforeDrop);
       for(let i=0;i<100&&(!disconnected||old===socketId||!latest.people[1]?.online);i++)await d.wait(200);
       assert.ok(disconnected&&socketId!==old&&latest.people[1]?.online);
       assert.equal((await request('coop.info')).offers[0].id,offer.id);
       await until('$.querySelectorAll("#messages article").length===2','restored chat, no duplicates',20);
       await until(pingVisible,'live ping after reconnect',24);
       const restoredColor=await color();
       assert.notEqual(restoredColor,disconnectedColor);
       log('ping colors before drop, offline, after reconnect',beforeDrop,disconnectedColor,restoredColor);
       log('real guest resumed with pending offer');
     }
     const answer=await request('coop.answer',{offer:offer.id,decision:'accept'});assert.equal(answer.result.accepted,true);
     await until('sim?.readView("shell")?.wars?.length===0','guest sees peace',60);
   }
   const checkSpeed=async(idx:number,label:string)=>{
     // Wait for the confirmed speed and both native HUD indicators.
     await until(`sim?.confirmedSpeedIdx===${idx}
       && document.querySelector(".spd.active")?.dataset.s==="${idx}"
       && document.body.classList.contains("sim-paused")===${idx===0}`,label,35);
     assert.equal((await request('clock.pulse',{dtSeconds:0})).speedIdx,idx);
   };
   await request('clock.setSpeed',{speedIdx:2,manual:true});
   await checkSpeed(2,'guest sees host speed 2');
   await evalUi('return sim.setSpeed(0,{manual:true}).then(()=>true)');
   await checkSpeed(0,'guest paused shared clock');
   await evalUi('return sim.setSpeed(1,{manual:true}).then(()=>true)');
   await checkSpeed(2,'guest resumed previous host speed');
   await request('clock.setSpeed',{speedIdx:0,manual:true});
   await checkSpeed(0,'guest sees host pause');
   const advance=async(target:number)=>{
     const deadline=Date.now()+30000;
     do{
       const result=await request('clock.advanceDays',{days:1});
       if(result.advanced===1){
         assert.equal(result.status.day,target);
         return;
       }
       assert.equal(result.advanced,0);
       assert.equal(result.status.day,target-1);
       await d.wait(150);
     }while(Date.now()<deadline);
     throw Error('timeout waiting for guest ACK for day '+(target-1));
   };
   await advance(1);
   await until('sim?.day===1','guest follows host clock',60);
   if(process.argv.includes('--personal')){
     const concurrent=process.argv.includes('--during-save');
     if(concurrent)peer.input({kind:'lobby',action:'rules',value:{bandwidth:3072}});
     const before=await request('coop.info');
     await evalUi('if($.querySelector("#room-window").hidden)$.querySelector("#tab").click()');
     await until('!!$.querySelector("#save-personal:not([hidden]):enabled")','personal button',15);
     await evalUi('$.querySelector("#save-personal").click()');
     await until('!!document.querySelector("#saves-overlay:not(.hidden) .mode-save")&&!document.querySelector("#saves-overlay").hasAttribute("aria-busy")','native save dialog',30);
     await evalUi('const bar=$.querySelector("#gc-progress progress");window.testTransfer=[];new MutationObserver(()=>window.testTransfer.push(bar.value)).observe(bar,{attributes:true,attributeFilter:["value"]})');
     await evalUi('document.getElementById("saves-name").value="SoloGuest";document.getElementById("saves-create").click()');
     if(concurrent){
       await until('window.testTransfer.some(x=>x>0&&x<100)','save in flight',55);
       await advance(2);
       await until('sim?.day===2&&!window.testTransfer.includes(100)','guest day 2 while receiving save',25);
       await advance(3); // the host accepted the actual renderer's ACK for day 2
       await until('sim?.day===3&&!window.testTransfer.includes(100)','guest day 3 while receiving save',25);
     }
     await until('!document.getElementById("saves-create").disabled && !document.getElementById("saves-overlay").hasAttribute("aria-busy")','native save finished',220);
     const progress=await evalUi('return window.testTransfer');
     assert.ok(progress.includes(100)&&progress.some((n:number)=>n>0&&n<100));
     log('save progress',progress.length,'steps');
     const files=await evalUi('return window.desktop.saves.list().then(x=>x.saves?.map(s=>[s.id,s.nation?.key,s.inGameDay,s.campaignId,s.corrupt]))');
     log('guest slots',JSON.stringify(files));
     assert.equal(files.length,1);
     assert.equal(files[0][1],'643');assert.equal(files[0][2],1);
     assert.match(files[0][3],/^solo-[a-f0-9]{32}$/);
     assert.ok(!files[0][4]);
     if(!concurrent)assert.deepEqual(await request('coop.info'),before);
     await evalUi('document.getElementById("saves-close").click()');
     const next=concurrent?4:2;
     await advance(next);
     await until('sim?.day==='+next,'live game continued to day '+next+' after local save',70);
   }
   log('PASS guest UI',party);
 }finally{peer.close();child.stdin.end()}
}
module.exports={check};
