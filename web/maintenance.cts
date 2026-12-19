// Release maintenance stays outside the Steam installation. Only a fixed
// private repository is consulted. LAN use never requires GitHub access.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),os=require('node:os');
const {execFileSync,spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'..'),repo='palinvita55-del/Geoplanetical-Coop';
const current=require('../mod/mod.json').version;
const folder=()=>path.join(process.env.LOCALAPPDATA,'Geoplanetical Coop');
const hash=(file:string)=>crypto.hash('sha256',fs.readFileSync(file));
const paths=(base:string,name:string)=>{
    const dest=path.resolve(base,name);
    if(!dest.startsWith(path.resolve(base)+path.sep)||name.includes(':')||name.includes('..'))throw Error('Недопустимый путь в архиве.');
    return dest;
};
function verify(base=root){
    const file=path.join(base,'SHA256SUMS.txt');
    if(!fs.existsSync(file)&&base===root&&fs.existsSync(path.join(root,'.git')))return 0;
    const entries=new Set<string>();
    for(const line of fs.readFileSync(file,'utf8').replace(/^\uFEFF/,'').trim().split(/\r?\n/)){
        const pair=/^([a-f0-9]{64})  (.+)$/.exec(line);
        if(!pair)throw Error('Повреждён список файлов мода.');
        const name=pair[2].replace(/\\/g,'/');
        if(entries.has(name)||hash(paths(base,name))!==pair[1])throw Error('Не совпадает контрольная сумма · '+name);
        entries.add(name);
    }
    for(const f of ['Geoplanetical-Coop.exe','runtime/node.exe','mod/mod.json','web/main.cts','web/authority.js','web/room.cts']){
        if(!entries.has(f))throw Error('Файл отсутствует в ведомости · '+f);
    }
    for(const name of fs.readdirSync(path.join(base,'web')))if(!entries.has('web/'+name))throw Error('Неизвестный модуль · '+name);
    return entries.size;
}
function report(area:string,reason:string){
    try{
       const dir=folder();fs.mkdirSync(dir,{recursive:true});
       const log=path.join(dir,'diagnostics.jsonl');
       const text=String(reason).replace(/(?:[a-z]:[\\/]|\\\\)[^\r\n]*/ig,'[путь]').replace(/\b\d+\.\d+\.\d+\.\d+(?::\d+)?\b/g,'[адрес]')
          .replace(/GC5-[\w-]+|[0-9a-f]{24,}|\b7656\d{13}\b/gi,'[скрыто]').replace(/(password|token|key|ticket|secret|code|пароль)\s*[=:]\s*[^,\s]+/gi,'[скрыто]').slice(0,200);
       const row={time:new Date().toISOString(),version:current,platform:process.platform,node:process.versions.node,area,text};
       if(fs.existsSync(log)&&fs.statSync(log).size>500000)fs.renameSync(log,log+'.old');
       fs.appendFileSync(log,JSON.stringify(row)+'\n');
    }catch{}
}
const opts={encoding:'utf8',timeout:15000,windowsHide:true,stdio:['ignore','pipe','pipe'],env:{...process.env,GIT_TERMINAL_PROMPT:'0',GCM_INTERACTIVE:'Never',GH_PROMPT_DISABLED:'1'}};
const stable=(tag:string)=>/^v\d+\.\d+\.\d+$/.test(tag);
function newer(a:string,b:string){
    const right=b.replace(/^v/,'').split('-')[0].split('.').map(Number);
    const left=a.replace(/^v/,'').split('.').map(Number);
    for(let i=0;i<3;i++)if(left[i]!==right[i])return left[i]>right[i];
    return b.includes('-');
}
function latest(){
    const refs=execFileSync('git.exe',['ls-remote','--tags','--refs','https://github.com/'+repo+'.git'],opts);
    const list=refs.trim().split(/\r?\n/).map((s:string)=>s.split('/').pop()).filter(stable);
    return list.sort((a:string,b:string)=>newer(a,b)?-1:newer(b,a)?1:0)[0];
}
function archiveInstall(archive:string,digest:string,tag:string){
    if(!stable(tag)||!/^sha256:[a-f0-9]{64}$/.test(digest)||'sha256:'+hash(archive)!==digest)throw Error('Проверка релизного архива не пройдена.');
    const home=path.join(root,'versions');fs.mkdirSync(home,{recursive:true});
    const tmp=fs.mkdtempSync(path.join(home,'stage-'));
    const ps=path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe');
    const script="$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.IO.Compression.FileSystem; $z=[IO.Compression.ZipFile]::OpenRead($env:GC_ZIP);try{if($z.Entries.Count -gt 1000 -or ($z.Entries|Measure-Object -Property Length -Sum).Sum -gt 450MB){throw 'Size'};foreach($e in $z.Entries){if($e.FullName -match '(^[\\\\/]|:|\\.\\.)'){throw 'Path'}}}finally{$z.Dispose()};[IO.Compression.ZipFile]::ExtractToDirectory($env:GC_ZIP,$env:GC_OUT)";
    execFileSync(ps,['-NoProfile','-NonInteractive','-Command',script],{...opts,timeout:60000,env:{...opts.env,GC_ZIP:archive,GC_OUT:tmp}});
    let src=tmp;
    if(!fs.existsSync(path.join(src,'SHA256SUMS.txt'))){
        const names=fs.readdirSync(tmp);if(names.length!==1)throw Error('Неверная структура архива.');
        src=paths(tmp,names[0]);
    }
    verify(src);
    const mod=JSON.parse(fs.readFileSync(path.join(src,'mod','mod.json'),'utf8'));
    if('v'+mod.version!==tag||mod.id!=='geoplanetical-coop')throw Error('Версия мода в архиве не совпадает с релизом.');
    const dst=paths(home,tag);
    if(!fs.existsSync(dst))fs.renameSync(src,dst);
    else if(hash(path.join(dst,'SHA256SUMS.txt'))!==hash(path.join(src,'SHA256SUMS.txt')))throw Error('Папка этой версии уже занята.');
    switchVersion(tag);return dst;
}
const stateFile=path.join(root,'versions','active.json');
function state(){
    if(!fs.existsSync(stateFile))return {active:'base',previous:null};
    const s=JSON.parse(fs.readFileSync(stateFile,'utf8'));
    if(![s.active,s.previous].every(v=>v==='base'||stable(v)))throw Error('Некорректная запись версии.');
    return s;
}
function versionDir(v:string){return v==='base'?root:paths(path.join(root,'versions'),v)}
function switchVersion(next:string){
    const prev=state().active;
    if(!next||next===prev)return;
    const a=versionDir(prev),b=versionDir(next);verify(a);verify(b);
    const marker=path.join(process.env.APPDATA,'Geoplanetical','mods','geoplanetical-coop','mod.json');
    if(fs.existsSync(marker)&&hash(marker)===hash(path.join(a,'mod','mod.json'))){
        fs.copyFileSync(path.join(b,'mod','mod.json'),marker+'.next',fs.constants.COPYFILE_EXCL);
        fs.renameSync(marker+'.next',marker);
    }
    const tmp=stateFile+'.new';fs.writeFileSync(tmp,JSON.stringify({active:next,previous:prev}));fs.renameSync(tmp,stateFile);
}
function update(){
    try{
       const tag=latest(),version=state().active;
       if(tag&&!newer(tag,version==='base'?current:version)){console.error('Уже установлена актуальная версия.');return}
    }catch{ /* GH CLI can still check for a release without a Git client. */ }
    // GitHub CLI handles its own login. No account password, Git credentials
    // or API keys pass through the mod.
    const gh=(args:string[],timeout=20000)=>execFileSync('gh.exe',args,{...opts,timeout});
    const privateRepo=JSON.parse(gh(['api','repos/'+repo,'--jq','{id:.id,private:.private}']));
    if(!privateRepo.private||privateRepo.id!==1502410204)throw Error('Недоступен исходный приватный репозиторий.');
    const release=JSON.parse(gh(['api','repos/'+repo+'/releases/latest']));
    const tag=release.tag_name;
    if(!stable(tag)||release.draft||release.prerelease)throw Error('Нет стабильной версии.');
    const previous=state().active;
    if(!newer(tag,previous==='base'?current:previous)){console.error('Уже установлена актуальная версия.');return}
    const name='Geoplanetical-Coop-'+tag.slice(1)+'-win64.zip';
    const item=release.assets.find((a:any)=>a.name===name);
    if(!item?.digest)throw Error('Нет подтверждённой контрольной суммы релиза.');
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'coop-update-'));
    try{
        gh(['release','download',tag,'--repo',repo,'--pattern',name,'--dir',dir],180000);
        archiveInstall(path.join(dir,name),item.digest,tag);
        console.error('Установлено '+tag+'. Предыдущая версия сохранена. Запустите мод снова.');
    }finally{fs.rmSync(dir,{recursive:true,force:true})}
}
function start(args:string[]){
    const n=verify();
    if(args.includes('--verify')){console.error('Проверено файлов · '+n);return true}
    if(args.includes('--update')){update();return true}
    if(args.includes('--rollback')){
        const before=state().previous;if(!before)throw Error('Предыдущей установки нет.');
        switchVersion(before);console.error('Возвращена предыдущая версия.');return true;
    }
    if(args.includes('--check')){
        const tag=latest();console.error('Последний стабильный релиз · '+(tag||'не найден'));return true;
    }
    if(!args.includes('--here')&&state().active!=='base'){
        const dir=versionDir(state().active);verify(dir);
        const child=spawnSync(path.join(dir,'Geoplanetical-Coop.exe'),['--here',...args],{cwd:dir,stdio:['ignore','ignore','inherit'],windowsHide:true});
        if(child.status!==0)throw Error('Обновлённый мод не запустился. Для возврата используйте --rollback.');
        return true;
    }
    return false;
}
function automatic(notify:any){
    if(!fs.existsSync(path.join(folder(),'auto-check')))return;
    const cp=require('node:child_process').execFile;
    cp('git.exe',['ls-remote','--tags','--refs','https://github.com/'+repo+'.git'],opts,(err:any,text:string)=>{
        if(err)return;
        const tags=text.trim().split(/\r?\n/).map(s=>s.split('/').pop()).filter(stable);
        if(tags.some(tag=>newer(tag,current)))notify({kind:'note',text:'В приватном GitHub доступно обновление. Закройте игру и запустите «Обновить.cmd».'});
    });
}
function preference(value:boolean){
    fs.mkdirSync(folder(),{recursive:true});const f=path.join(folder(),'auto-check');
    if(value)fs.writeFileSync(f,'on');else if(fs.existsSync(f))fs.unlinkSync(f);
}
module.exports={start,automatic,preference,verify,newer,report,archiveInstall};
