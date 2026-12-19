const d=require('./desktop.cts'),fs=require('node:fs'),path=require('node:path');
const {interfaces}=require('./room.cts');
const {managedRoom}=require('./steam.cts');
const wire=require('./wire.js');
const readline=require('node:readline');
const maintenance=require('./maintenance.cts');
const testing=process.argv.includes('--selftest');
let quit=false,restartRequested=false,restartFailed=false;
async function main(){
 // Resolve before delegation, since the selected launcher changes its working directory.
 for(const flag of ['--server','--relay','--import','--game']){
    const at=process.argv.indexOf(flag);
    if(at<0)continue;
    const file=process.argv[at+1];
    if(!file||file.startsWith('--'))throw Error('Укажите путь после '+flag+'.');
    process.argv[at+1]=path.resolve(__dirname,'..',file);
    if((flag==='--server'||flag==='--relay')&&!process.argv.includes('--here'))console.error('Настройки '+flag+' · '+process.argv[at+1]);
 }
 if(await maintenance.start(process.argv.slice(2)))return;
 if(process.argv.includes('--relay'))return require('./server.cts').relay();
 if(process.argv.includes('--import')){
    const filename=process.argv[process.argv.indexOf('--import')+1];
    require('./vault.cts').vault(path.join(process.env.LOCALAPPDATA,'Geoplanetical Coop')).importFile(filename);
    console.error('Проверено и добавлено в архив.');return;
 }
 const game=d.locate();
 if(process.argv.includes('--compatibility')){
    require('./sim.cts').check(game);
    const engine=require('./sim.cts').start(game,()=>{},()=>{});
    try{
       const reply=await engine.send('0','coop.catalog',{});
       if(!reply.ok||reply.payload.length<100)throw Error('Не удалось собрать список стран.');
       console.error('Игра совместима. Стран · '+reply.payload.length);
    }finally{await engine.stop()}
    return;
 }
 if(process.argv.includes('--server'))return require('./server.cts').dedicated(game);
 if(testing){
   const tmp=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'geocoop-check-'));
   process.env.APPDATA=path.join(tmp,'Roaming');process.env.LOCALAPPDATA=path.join(tmp,'Local');
   fs.mkdirSync(process.env.LOCALAPPDATA,{recursive:true});
   process.once('exit',()=>{try{fs.rmSync(tmp,{recursive:true,force:true})}catch{}});
 }
 if(!d.install()){
   console.error('Мультиплеер отключён. Включите мод в меню игры и перезапустите её.');
   return d.vanilla(game);
 }
 require('./sim.cts').check(game);
 const page=await d.launch(game,testing);
 let outbox=Promise.resolve(),chunks='',room:any;
 const send=(packet:any)=>{
   const text=wire.pack(packet);
   outbox=outbox.then(()=>page.post(text)).catch((e:any)=>{if(!quit)console.error('Не удалось передать данные в игру:',String(e.message).slice(0,200))});
 };
 const transport=(msg:any)=>process.stdout.write(JSON.stringify(msg)+'\n');
 const input=readline.createInterface({input:process.stdin,crlfDelay:Infinity});
 const close=()=>{if(quit)return;quit=true;room?.close();input.close();process.stdin.pause()};
 try{
   page.onClose(close);
   for(let i=0;;i++){
     if((await page.evaluate('!!globalThis.__geo?.ui && !!document.body')).value)break;
     if(i>=199)throw Error('Игра не успела подготовить интерфейс мультиплеера. Закройте игру и повторите запуск.');
     await d.wait(450);
   }
   const mods=(await page.evaluate('window.desktop?.mods?.snapshot?.mods?.map(({id,version,status,code,fingerprint})=>({id,version,status,code,fingerprint}))||[]')).value;
   if(!mods.some((m:any)=>m.id==='geoplanetical-coop'&&m.status==='active')){
     console.error('Мультиплеер отключён. Включите Geoplanetical MULTIPLAYER в управлении модами и заново запустите лаунчер.');
     if(testing)throw Error('Mod not active');
     return;
   }
   if(mods.some((m:any)=>m.code&&m.status==='active'))throw Error('Для сетевой сессии отключите сторонние скриптовые моды и перезапустите игру.');
   const read=(name:string)=>fs.readFileSync(path.join(__dirname,name),'utf8');
   const profile=require('./profile.cts').profile(path.join(process.env.LOCALAPPDATA,'Geoplanetical Coop'));
   room=managedRoom(game,transport,send,undefined,{profile,mods,pushClock:true,scanInterface:testing?'127.0.0.1':undefined});
   const menu="typeof window.__geo?.getSim==='function' && !window.__geo.getSim() && !!document.querySelector('#screen-menu.active.revealed:not([inert])')";
   const busy=()=>Error('Выйдите из комнаты и вернитесь в главное меню для обновления.');
   async function ready(){
      if(quit||!room.idle()||!(await page.evaluate(menu)).value||!room.idle())throw busy();
   }
   let closingForUpdate=false;
   async function restart(commit:()=>void){
      await outbox;
      if(quit||!room.idle())throw busy();
      closingForUpdate=true;
      try{
         // The last menu check and window.close run in one renderer task.
         // A cancelled or timed-out close must never forcibly end the game.
         const result=await page.evaluate('(()=>{if(!('+menu+'))return false;window.close();return true})()')
            .catch((e:any)=>{if(!quit&&!page.closed())throw e;return {value:true}});
         if(!result.value)throw busy();
         for(let i=0;!page.closed()&&i<100;i++)await d.wait(150);
         if(!page.closed())throw Error('Игра не закрылась. Повторите обновление из главного меню.');
         d.ensureClosed();
         commit();
         restartRequested=true;
      }catch(e:any){
         if(page.closed()||quit){console.error('Не удалось завершить установку. Запустите лаунчер снова.');restartFailed=true}
         throw e;
      }finally{closingForUpdate=false}
   }
   const updater=maintenance.interactive(send,ready,restart,testing);
   page.receive((part:string)=>{
     if(!part||!['0','1'].includes(part[0]))return;
     chunks+=part.slice(1);
     if(chunks.length>720*1024*1024){chunks='';throw Error('Слишком большое сохранение')}
     if(part[0]==='1')return;
     const data=chunks;chunks='';
     try{
        const packet=wire.unpack(data);
        if(quit||closingForUpdate||updater.input(packet))return;
        room.input(packet)
     }catch(e:any){console.error(String(e.message).slice(0,120))}
   });
   input.on('line',(line:string)=>{try{room.network(JSON.parse(line))}catch(e:any){console.error('Ошибка транспорта',e.message)}});
   input.on('close',()=>{if(!quit)process.exit(1)});
   const program='(()=>{\n'+['wire.js','language.js','state.js','port.js','button.js','windows.js','observer.js','backup.js','connect.js','setup.js','audio.js','map.js','desk.js','chat.js','lobby-view.js','panel.js'].map(read).join('\n')+'\nreturn mountCoop('+JSON.stringify(interfaces())+','+JSON.stringify(require('../mod/mod.json').version)+','+JSON.stringify(read('panel.css'))+');})()';
   if(testing)await page.evaluate("localStorage.setItem('gc.lang','ru')");
   await page.mount(program);
   send({kind:'recent',items:room.history()});
   updater.init();
   console.error('В окне игры нажмите «Мультиплеер».');
   if(testing)await require(process.argv.includes('--guest')?'../tests/guest.cts':'../tests/live.cts').check(page,game);
   else while(!page.closed()&&!quit)await d.wait(500);
   await updater.settled();
 }finally{close();if(testing)await page.finish()}
 if(testing&&process.argv.includes('--guest')&&process.argv.includes('--personal')){
   await require('../tests/solo.cts').reload(game,process.argv.includes('--opposition')?'KPRF':'ER');
 }
}
main().then(()=>process.exit(restartRequested?75:restartFailed?1:0)).catch((e:any)=>{
   const why=String(e.message||e).slice(0,560);
   if(!testing)maintenance.report('launcher',why);
   console.error('Ошибка:',why);process.exit(1)});
