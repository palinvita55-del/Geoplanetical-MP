const {log:localLog}=require('./language.cts');
// Only the specific game process launched here is eligible. The debugger endpoint
// never travels over the game transport. All remote data are arguments, not scripts.
const fs=require('node:fs'),path=require('node:path'),net=require('node:net');
const {spawn,execFileSync}=require('node:child_process');
const wait=(n:number)=>new Promise(resolve=>setTimeout(resolve,n));
const win=(bin:string,...args:string[])=>execFileSync(path.join(process.env.SystemRoot,'System32',bin),args,{encoding:'utf8',windowsHide:true,stdio:['ignore','pipe','pipe']});
function locate(){
  const at=process.argv.indexOf('--game');
  const installed=(game:string)=>!!game&&fs.existsSync(path.join(game,'Geoplanetical.exe'))&&fs.existsSync(path.join(game,'resources','app.asar'));
  const wrapped=process.argv.indexOf('--steam-launch');
  if(wrapped>=0){
    const file=process.argv[wrapped+1]||'';
    if(!path.isAbsolute(file)||path.basename(file).toLowerCase()!=='geoplanetical.exe'||!fs.existsSync(file))
      throw Error('Проверьте параметры запуска в Steam. В конце строки требуется %command%.');
    const game=path.dirname(file);
    if(!fs.existsSync(path.join(game,'resources','app.asar')))throw Error('Не найдены ресурсы игры рядом с EXE.');
    return fs.realpathSync(game);
  }
  if(at>=0){
    const game=process.argv[at+1];
    if(!installed(game))throw Error('Не найдена установленная игра в папке после --game.');
    return fs.realpathSync(game);
  }
  let base=path.join(process.env['ProgramFiles(x86)']||'C:\\Program Files (x86)','Steam');
  try{base=win('reg.exe','query','HKCU\\Software\\Valve\\Steam','/v','SteamPath').split('REG_SZ').pop().trim()||base}catch{}
  const libs=[base];
  try{
    const raw=fs.readFileSync(path.join(base,'steamapps','libraryfolders.vdf'),'utf8');
    for(const entry of raw.matchAll(/"path"\s+"([^"]+)"/g))libs.push(entry[1].replace(/\\\\/g,'\\'));
  }catch{}
  for(const lib of new Set(libs)){
    const game=path.join(lib,'steamapps','common','Geoplanetical');
    if(installed(game))return fs.realpathSync(game);
  }
  throw Error('Игра не найдена. Укажите --game "путь к Geoplanetical"');
}
function install(){
  const src=path.join(__dirname,'..','mod','mod.json');
  const dir=path.join(process.env.APPDATA,'Geoplanetical','mods','geoplanetical-coop');
  fs.mkdirSync(dir,{recursive:true});
  const dst=path.join(dir,'mod.json');
  if(!fs.existsSync(dst))fs.copyFileSync(src,dst,fs.constants.COPYFILE_EXCL);
  const expected = require(src);
  const bytes = fs.readFileSync(dst);
  const marker = JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/,''));
  if (marker.id !== expected.id) throw Error('Уже установлен другой мод в '+dir);
  if (marker.version !== expected.version) {
    // Only exact stock markers from prior releases may be replaced.
    const hash = require('node:crypto').createHash('sha256').update(bytes).digest('hex');
    if (!['5a2ad0c413f02d3dfe12f87e2c1bfabd07fce7ab4275f8a9a7ee151f9feded83',
          'ccdd559e425aab26f975b674554c7fd257c39dd3d1f61688a606bddac35ed61f',
          '1b1807fd3ad855cc384a36e29874d58ae990871976c56281d0f864feeced5d70',
          'c8a30a0f693b8a59a69119568f3da84cdb2d56325008ef137b3996e457780814',
          'f76a9e0bc23eb90f2ab81fe0a4b468f9bceb14a39310f690bcce27c091cdbfbb',
          '5c5104b7ba148bc277f7e765e586ebb6b933fa33dc8b4eb4e364bf36cc699f77',
          '1e7e6818453d0f743cd9afd9144e31aa53f0e3cf5241f2a14a09a72d9e802ed0',
          '4cd05c40a1e52356cf9ad5c575e115855b8750858f51502c9f2cafb8063c6c8b',
          'c56a1151600c52a3175072ffb5a1b10591798cd26081ece15ca4c2f2a6d1e8d2',
          'fc57cd7e18b62e0c4aac466bd6ca3716832020258f3d0b581c0764597fe46fdc',
          'e6c2fd8c46f17f48938db3c25cb4701c433bfcecac8728992982985d4fc96c03',
          '1b0d686a81e4929153e547a4e5e0a30f6dc969cd9e9a313d5a3eaadf830ffe84',
          'fad9ac06dd065313c9b98cf95c9e9c15d09dd018305620cc3e78c048bda59d03',
          '3ba25cde7576829499483b3ea1c0333973f8f1c4b87d9fa0ae27934eb4acf44c',
          '4bf3bbde5fa67f99db875f35be8d4ce5c8373e55b9901a66fc3a638feadaac43',
          'b2b476a77f866d486c2f2ff16a7b03bcdac5e366536ab301234bf74c2b52622e',
          '4a8ac4cec07c7f61ca7a27a439abe807b213f452a4b1ad8b36fa85b0583b341f'].includes(hash)) {
      throw Error('В папке обнаружена другая версия мода. Ваш mod.json сохранён без изменений. '+dir);
    }
    const tmp = dst + '.' + process.pid + '.tmp';
    fs.copyFileSync(src, tmp, fs.constants.COPYFILE_EXCL);
    fs.renameSync(tmp, dst);
  }
  const prefs=path.join(dir,'..','..','mods.json');
  if(fs.existsSync(prefs)){
    const state=JSON.parse(fs.readFileSync(prefs,'utf8').replace(/^\uFEFF/,''));
    return !(state.disabled||[]).includes(marker.id);
  }
  return true;
}
async function freePort(){
  const s=net.createServer();
  return await new Promise<number>((ok,fail)=>{
    s.on('error',fail);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>ok(p))});
  });
}
function verifyLocal(port:number,pid:number){
  const found=win('netstat.exe','-ano','-p','TCP').split(/\r?\n/).map((l:string)=>l.trim().split(/\s+/))
    .filter((a:string[])=>a[0]==='TCP'&&a[1].endsWith(':'+port)&&a[2]==='0.0.0.0:0');
  if(!found.length)return false;
  if(found.some((a:string[])=>a[1]!=='127.0.0.1:'+port||Number(a.at(-1))!==pid))throw Error('Не удалось подтвердить локальный порт запущенной игры.');
  return true;
}
function ensureClosed(){
  if(/Geoplanetical\.exe/i.test(win('tasklist.exe','/FI','IMAGENAME eq Geoplanetical.exe','/NH')))throw Error('Закройте Geoplanetical перед запуском мода.');
}
async function vanilla(game:string){
  ensureClosed();
  const child=spawn(path.join(game,'Geoplanetical.exe'),[],{cwd:path.resolve(__dirname,'..','runtime'),stdio:'ignore'});
  return new Promise<void>((ok,no)=>{child.once('error',no);child.once('exit',()=>ok())});
}
async function launch(game:string,testing=false){
  ensureClosed();
  const port=await freePort();
  const args=['--no-steam-overlay','--remote-debugging-address=127.0.0.1','--remote-debugging-port='+port];
  if(testing)args.push('--user-data-dir='+path.join(process.env.APPDATA,'Geoplanetical'));
  const local=path.resolve(__dirname,'..','runtime');
  const child=spawn(path.join(game,'Geoplanetical.exe'),args,{cwd:local,windowsHide:testing,stdio:'ignore'});
  if(testing)child.on('exit',(c:number)=>localLog('Игра завершилась с кодом',c));
  let closed=false;
  child.once('error',(e:any)=>{localLog(e.message);closed=true});child.once('exit',()=>{closed=true});
  async function connect(){
    let info=null;
    for(let i=0;i<100&&!closed;i++){
      await wait(450);
      if(!verifyLocal(port,child.pid))continue;
      try{
        const res=await fetch('http://127.0.0.1:'+port+'/json/list',{signal:AbortSignal.timeout(2000)});
        const pages:any=await res.json();
        info=pages.find((p:any)=>p.type==='page'&&p.url.startsWith('file:///')&&/\/renderer\/index\.html(?:[?#]|$)/i.test(p.url));
        if(info)break;
      }catch{}
    }
    if(!info||!verifyLocal(port,child.pid))throw Error('Игра не открыла локальное окно управления. Проверьте запуск без мода.');
    const url=new URL(info.webSocketDebuggerUrl);
    if(url.protocol!=='ws:'||url.host!=='127.0.0.1:'+port||!url.pathname.startsWith('/devtools/page/'))throw Error('Неизвестный адрес интерфейса.');
    const ws=new WebSocket(url.href);
    await new Promise<void>((ok,fail)=>{ws.onopen=()=>ok();ws.onerror=()=>fail(Error('Не удалось связаться с игрой.'))});
    let seq=0,receiver=(data:string)=>{},onClosed=()=>{};
    const pending=new Map<number,any>();
    function send(method:string,params:any={}):Promise<any>{
      return new Promise((ok,no)=>{
        if(ws.readyState!==1)return no(Error('Окно игры закрыто.'));
        const id=++seq,timer=setTimeout(()=>{pending.delete(id);no(Error('Истекло время ожидания '+method))},90000);
        pending.set(id,{ok,no,timer});ws.send(JSON.stringify({id,method,params}));
      });
    }
    ws.onmessage=(ev:any)=>{
      const m=JSON.parse(ev.data);
      if(m.method==='Runtime.bindingCalled'&&m.params.name==='__gcSend'){receiver(m.params.payload);return}
      const q=pending.get(m.id);if(!q)return;
      clearTimeout(q.timer);pending.delete(m.id);
      if(m.error||m.result?.exceptionDetails)q.no(Error(m.error?.message||m.result.exceptionDetails.exception?.description||m.result.exceptionDetails.text));
      else q.ok(m.result);
    };
    ws.onclose=()=>{for(const q of pending.values()){clearTimeout(q.timer);q.no(Error('Закрыто'))}pending.clear();onClosed()};
    const evaluate=async(expression:string,byValue=true)=>(await send('Runtime.evaluate',{expression,returnByValue:byValue,awaitPromise:true})).result;
    await send('Runtime.enable');
    await send('Runtime.addBinding',{name:'__gcSend'});
    localLog('Установлено соединение с локальной игрой, PID',child.pid);
    let obj='';
    return {evaluate,send,closed:()=>closed,
      receive:(f:(s:string)=>void)=>{receiver=f},onClose:(f:()=>void)=>{onClosed=f},
      mount:async(source:string)=>{
        const installed=await evaluate(source,false);
        if(!installed?.objectId)throw Error('Не удалось подключить интерфейс.');
        obj=installed.objectId;
      },
      post:async(text:string)=>{
        const step=512*1024;
        for(let i=0;i<text.length;i+=step){
          await send('Runtime.callFunctionOn',{objectId:obj,functionDeclaration:'function(chunk,more){this(chunk,more)}',arguments:[{value:text.slice(i,i+step)},{value:i+step<text.length}],returnByValue:true});
        }
      },
      finish:async()=>{
        if(!testing)throw Error('Закрытие доступно только из теста');
        try{await evaluate('window.close()')}catch{}
        for(let i=0;!closed&&i<14;i++)await wait(300);
        if(!closed&&child.exitCode===null)child.kill();
        ws.close();
      }
    };
  }
  try{return await connect()}catch(e){if(!closed&&child.exitCode===null)child.kill();throw e}
}
module.exports={launch,locate,install,wait,vanilla,ensureClosed};
