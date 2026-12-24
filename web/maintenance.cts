const {log:localLog,language}=require('./language.cts');
// Release maintenance stays outside the Steam installation. Only a fixed
// public repository is consulted. LAN use never requires GitHub access.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),os=require('node:os');
const {execFile,spawnSync}=require('node:child_process');
const extract=require('node:util').promisify(execFile);
const releases=require('./releases.cts');
const local=path.resolve(__dirname,'..'),current=require('../mod/mod.json').version;
// A selected release lives in <base>/versions/<tag>. Keep the full
// installation history anchored to <base> across successive updates.
const delegated=releases.validTag(path.basename(local))&&path.basename(path.dirname(local))==='versions';
const root=delegated?path.dirname(path.dirname(local)):local;
const baseVersion=delegated?require(path.join(root,'mod','mod.json')).version:current;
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
async function stageArchive(archive:string,digest:string,tag:string){
    if(!releases.validTag(tag)||!/^sha256:[a-f0-9]{64}$/.test(digest)||'sha256:'+hash(archive)!==digest)throw Error('Проверка релизного архива не пройдена.');
    const home=path.join(root,'versions');fs.mkdirSync(home,{recursive:true});
    const tmp=fs.mkdtempSync(path.join(home,'stage-'));
    const ps=path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe');
    const script="$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.IO.Compression.FileSystem; $z=[IO.Compression.ZipFile]::OpenRead($env:GC_ZIP);try{if($z.Entries.Count -gt 1000 -or ($z.Entries|Measure-Object -Property Length -Sum).Sum -gt 450MB){throw 'Size'};foreach($e in $z.Entries){if($e.FullName -match '(^[\\\\/]|:|\\.\\.)'){throw 'Path'}}}finally{$z.Dispose()};[IO.Compression.ZipFile]::ExtractToDirectory($env:GC_ZIP,$env:GC_OUT)";
    let moved=false;
    try{
        await extract(ps,['-NoProfile','-NonInteractive','-Command',script],{timeout:60000,windowsHide:true,env:{...process.env,GC_ZIP:archive,GC_OUT:tmp}});
        let src=tmp;
        if(!fs.existsSync(path.join(src,'SHA256SUMS.txt'))){
            const names=fs.readdirSync(tmp);if(names.length!==1)throw Error('Неверная структура архива.');
            src=paths(tmp,names[0]);
        }
        verify(src);
        const mod=JSON.parse(fs.readFileSync(path.join(src,'mod','mod.json'),'utf8').replace(/^\uFEFF/,''));
        if('v'+mod.version!==tag||mod.id!=='geoplanetical-coop')throw Error('Версия мода в архиве не совпадает с релизом.');
        const dst=paths(home,tag);
        if(!fs.existsSync(dst)){fs.renameSync(src,dst);moved=src===tmp}
        else if(hash(path.join(dst,'SHA256SUMS.txt'))!==hash(path.join(src,'SHA256SUMS.txt')))throw Error('Папка этой версии уже занята.');
        verify(dst);return dst;
    }finally{
        // Clean only the stage created by this call, including an empty ZIP wrapper.
        if(!moved&&path.dirname(tmp)===home&&path.basename(tmp).startsWith('stage-')){
            try{fs.rmSync(tmp,{recursive:true,force:true,maxRetries:3})}
            catch(e:any){localLog(language.t('Не удалось убрать временную папку обновления · ')+tmp+' · '+e.code)}
        }
    }
}
const stateFile=path.join(root,'versions','active.json');
const journal=stateFile+'.switch';
const marker=()=>path.join(process.env.APPDATA,'Geoplanetical','mods','geoplanetical-coop','mod.json');
const profile=()=>path.join(folder(),'network-v5.json');
const legacy='v0.5.1';
function replaceFile(file:string,bytes:Buffer|string){
    const tmp=file+'.'+crypto.randomUUID()+'.tmp';
    try{
        fs.writeFileSync(tmp,bytes,{flag:'wx',mode:0o600});
        fs.renameSync(tmp,file);
    }finally{fs.rmSync(tmp,{force:true})}
}
function snapshot(id:string,kind:'modern'|'legacy'){
    if(typeof id!=='string'||!/^[a-f0-9-]{36}$/.test(id))throw Error('Неверный номер копии профиля.');
    return profile()+'.'+kind+'.'+id+'.bak';
}
function saveProfileCopy(kind:'modern'|'legacy'){
    const file=profile(),bytes=fs.readFileSync(file);
    const prefix=path.basename(file)+'.'+kind+'.';
    // Repeated rollbacks should reuse an identical snapshot. Keep every
    // distinct revision, and never write over an existing backup.
    for(const entry of fs.readdirSync(folder(),{withFileTypes:true})){
        if(!entry.isFile()||!entry.name.startsWith(prefix))continue;
        const match=/^([a-f0-9-]{36})\.bak$/.exec(entry.name.slice(prefix.length));
        if(!match)continue;
        const candidate=snapshot(match[1],kind);
        try{
            if(fs.statSync(candidate).size===bytes.length&&bytes.equals(fs.readFileSync(candidate)))return match[1];
        }catch{ /* an unavailable backup must not prevent a new copy */ }
    }
    const id=crypto.randomUUID();
    fs.copyFileSync(file,snapshot(id,kind),fs.constants.COPYFILE_EXCL);
    return id;
}
function identity(file:string){
    // 0.5.1 resets the identity if its size limit is reached or JSON starts with a BOM.
    if(fs.statSync(file).size>=2*1024*1024)throw Error('Профиль слишком велик для 0.5.1. Версия не переключена.');
    const data=JSON.parse(fs.readFileSync(file,'utf8'));
    if(typeof data?.identity!=='string'||!/^[a-f0-9]{40}$/.test(data.identity))throw Error('Не удалось подтвердить профиль. Файлы оставлены на месте.');
    return data.identity;
}
function state(){
    if(!fs.existsSync(stateFile))return {active:'base',previous:null};
    const s=JSON.parse(fs.readFileSync(stateFile,'utf8'));
    if(![s.active,s.previous].every(v=>typeof v==='string'&&(v==='base'||releases.validTag(v))))throw Error('Некорректная запись версии.');
    return s;
}
function versionDir(v:string){return v==='base'?root:paths(path.join(root,'versions'),v)}
// active.json is the commit point. An interrupted switch only undoes files
// still matching our own writes, never subsequent edits by the player.
function recover(){
    if(!fs.existsSync(journal))return;
    const j=JSON.parse(fs.readFileSync(journal,'utf8')),active=state().active;
    if(active!==j.to){
        if(active!==j.from)throw Error('Не удалось определить версию после прерывания переключения.');
        function restore(file:string,original:Buffer,applied:string){
            const bytes=fs.readFileSync(file);
            if(bytes.equals(original))return;
            if(crypto.hash('sha256',bytes)!==applied)throw Error('Файл изменён после переключения и сохранён без изменений: '+file);
            replaceFile(file,original);
        }
        if(j.profile)restore(profile(),fs.readFileSync(snapshot(j.profile,'legacy')),j.appliedProfile);
        if(j.marker)restore(marker(),Buffer.from(j.marker,'base64'),j.appliedMarker);
    }
    fs.unlinkSync(journal);
}
function switchVersion(next:string){
    recover();
    const old=state(),prev=old.active;
    if(!next||next===prev)return;
    const b=versionDir(next);verify(b);
    const target=fs.readFileSync(path.join(b,'mod','mod.json'));
    const mod=JSON.parse(target.toString('utf8').replace(/^\uFEFF/,''));
    if(mod.id!=='geoplanetical-coop'||(next!=='base'&&'v'+mod.version!==next))throw Error('Неверная версия в целевой папке.');
    const change:any={from:prev,to:next},record:any={active:next,previous:prev,markerHash:crypto.hash('sha256',target)};
    if(fs.existsSync(marker())){
        const before=fs.readFileSync(marker());
        if(!before.equals(target)){
            // A missing active folder must not prevent recovery to a verified release.
            const source=path.join(versionDir(prev),'mod','mod.json');
            const expected=old.markerHash||(fs.existsSync(source)?hash(source):null);
            const actual=crypto.hash('sha256',before);
            const priorRC=prev==='base'&&[
                '5a2ad0c413f02d3dfe12f87e2c1bfabd07fce7ab4275f8a9a7ee151f9feded83',
                'ccdd559e425aab26f975b674554c7fd257c39dd3d1f61688a606bddac35ed61f',
                '1b1807fd3ad855cc384a36e29874d58ae990871976c56281d0f864feeced5d70',
                'c8a30a0f693b8a59a69119568f3da84cdb2d56325008ef137b3996e457780814',
                'f76a9e0bc23eb90f2ab81fe0a4b468f9bceb14a39310f690bcce27c091cdbfbb',
                '5c5104b7ba148bc277f7e765e586ebb6b933fa33dc8b4eb4e364bf36cc699f77',
                '1e7e6818453d0f743cd9afd9144e31aa53f0e3cf5241f2a14a09a72d9e802ed0',
                '4cd05c40a1e52356cf9ad5c575e115855b8750858f51502c9f2cafb8063c6c8b',
                'c56a1151600c52a3175072ffb5a1b10591798cd26081ece15ca4c2f2a6d1e8d2',
                'fc57cd7e18b62e0c4aac466bd6ca3716832020258f3d0b581c0764597fe46fdc',
                'e6c2fd8c46f17f48938db3c25cb4701c433bfcecac8728992982985d4fc96c03'
            ].includes(actual);
            const priorStable=prev===legacy&&actual==='1b0d686a81e4929153e547a4e5e0a30f6dc969cd9e9a313d5a3eaadf830ffe84';
            if(actual!==expected&&!priorRC&&!priorStable)throw Error('Неизвестный или изменённый mod.json оставлен без изменений. Версия не переключена.');
            change.marker=before.toString('base64');change.appliedMarker=record.markerHash;
        }
    }
    if(next===legacy&&fs.existsSync(profile())){
        identity(profile());
        record.profileCopy=saveProfileCopy('modern');
        record.profileHash=hash(snapshot(record.profileCopy,'modern'));
    }else if(prev===legacy&&old.profileCopy){
        const saved=snapshot(old.profileCopy,'modern');
        if(hash(saved)!==old.profileHash)throw Error('Копия исходного профиля изменилась. Восстановление остановлено.');
        if(identity(saved)!==identity(profile()))throw Error('Сменился профиль игрока. Оба профиля сохранены без изменений.');
        if(hash(saved)!==hash(profile())){
            change.profile=saveProfileCopy('legacy');
            change.appliedProfile=old.profileHash;
        }
    }
    replaceFile(journal,JSON.stringify(change));
    try{
        if(change.marker)replaceFile(marker(),target);
        if(change.profile)replaceFile(profile(),fs.readFileSync(snapshot(old.profileCopy,'modern')));
        replaceFile(stateFile,JSON.stringify(record));
    }finally{
        recover();
    }
    if(change.profile)localLog(language.t('Сохранена отдельная копия профиля 0.5.1 · ')+snapshot(change.profile,'legacy'));
}
const settingsFile=()=>path.join(folder(),'updates.json');
function preferences(){
    if(fs.existsSync(settingsFile())){
        try{
            const saved=JSON.parse(fs.readFileSync(settingsFile(),'utf8'));
            if(typeof saved.enabled==='boolean'&&['stable','preview'].includes(saved.channel))return {enabled:saved.enabled,channel:saved.channel};
        }catch{}
        report('settings','Повреждены настройки обновления. Проверка при запуске отключена.');
        return {enabled:false,channel:'stable'};
    }
    // A previous opt-in applied only to stable releases. New preview builds
    // follow the preview channel until the player chooses a different one.
    return {enabled:true,channel:versionName(state().active).includes('-rc.')&&!fs.existsSync(path.join(folder(),'auto-check'))?'preview':'stable'};
}
function preference(value:any){
    if(typeof value?.enabled!=='boolean'||!['stable','preview'].includes(value.channel))throw Error('Неизвестный канал обновлений.');
    fs.mkdirSync(folder(),{recursive:true});
    replaceFile(settingsFile(),JSON.stringify({enabled:value.enabled,channel:value.channel}));
}
function versionName(version:string){
    return version==='base'?baseVersion:version?.slice(1)||'';
}
function unchanged(active:string){
    if(state().active!==active)throw Error('Активная версия изменилась. Перезапустите лаунчер.');
}
async function stage(active:string,item:any,progress:(n:number)=>void){
    unchanged(active);
    if(!releases.newer(item.tag,versionName(active)))throw Error('Обновление устарело.');
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'coop-update-'));
    try{
        const zip=path.join(dir,item.name);
        await releases.download(item,zip,progress);
        progress(-1);
        unchanged(active);
        await stageArchive(zip,item.digest,item.tag);
    }finally{
        try{fs.rmSync(dir,{recursive:true,force:true,maxRetries:3})}catch{report('update','Не удалён временный архив.')}
    }
}
function checkSwitch(active:string,tag:string){
    unchanged(active);
    verify(versionDir(active));
    verify(versionDir(tag));
    if(fs.existsSync(marker())&&hash(marker())!==hash(path.join(versionDir(active),'mod','mod.json'))){
        throw Error('Запись активного мода была изменена. Проверьте её перед обновлением.');
    }
}
function interactive(send:any,ready:any,restart:any,testing=false){
    const {active,previous}=state();
    if(active!==(delegated?path.basename(local):'base'))throw Error('Запустите мод из основной папки.');
    return require('./updater.cts').controller({
        current,previous:versionName(previous),send,
        read:()=>testing?{channel:'stable',enabled:false}:preferences(),
        write:preference,latest:releases.latest,newer:releases.newer,ready,
        stage:(item:any,progress:any)=>stage(active,item,progress),
        activate:async(tag:string)=>{
            checkSwitch(active,tag);
            await restart(()=>{
                unchanged(active);
                switchVersion(tag);
            });
        }
    });
}
async function update(args:string[],active:string){
    const channel=args.includes('--preview')?'preview':args.includes('--stable')?'stable':preferences().channel;
    const release=await releases.latest(channel);
    localLog(language.t('Канал · ')+(channel==='preview'?language.t('стабильные и тестовые'):language.t('стабильные'))+' · '+(release?.tag||language.t('нет выпусков')));
    if(!args.includes('--update'))return;
    if(!release||!releases.newer(release.tag,versionName(active))){
        localLog('В этом канале нет более новой версии.');return;
    }
    const desktop=require('./desktop.cts');
    desktop.ensureClosed();
    let last=-1;
    await stage(active,release,n=>{
        if(n<0)localLog('Проверка и распаковка…');
        else if(n===100||n>=last+10){localLog(language.t('Загрузка · ')+n+'%');last=n}
    });
    desktop.ensureClosed();
    unchanged(active);
    switchVersion(release.tag);
    localLog(language.t('Установлено ')+release.tag+language.t('. Предыдущая версия сохранена. Запустите мод снова.'));
}
async function start(args:string[]){
    recover();
    const active=state().active;
    if(args.includes('--verify')){
        let failed=false;
        for(const v of active==='base'?['base']:['base',active]){
            const label=(v==='base'?language.t('База ')+baseVersion:v)+(active===v?language.t(' (активна)'):'');
            try{
                const count=verify(versionDir(v));
                localLog(label+' · '+(count?language.t('Проверено файлов · ')+count:language.t('рабочая копия без ведомости')));
            }catch(e:any){failed=true;localLog(label+' · '+language.message(e.message))}
        }
        if(failed)throw Error('Проверка файлов не пройдена.');
        return true;
    }
    verify();
    if(args.includes('--update')||args.includes('--check')){await update(args,active);return true}
    if(args.includes('--rollback')){
        require('./desktop.cts').ensureClosed();
        const before=state().previous;if(!before)throw Error('Предыдущей установки нет.');
        switchVersion(before);localLog('Возвращена предыдущая версия.');return true;
    }
    if(delegated){
        if(!args.includes('--here')||active!==path.basename(local)||'v'+current!==active)throw Error('Запустите мод из основной папки.');
        return false;
    }
    if(active!=='base'){
        const service=args.find(flag=>['--compatibility','--server','--relay','--import'].includes(flag));
        if(service&&active.startsWith('v0.'))throw Error(language.t('Версия ')+active+language.t(' не поддерживает ')+service+language.t('. Игра не запускалась.'));
        const dir=versionDir(active);
        try{verify(dir)}catch(e:any){throw Error(language.t('Повреждена активная версия ')+active+language.t('. Используйте --rollback. ')+language.message(e.message))}
        const child=spawnSync(path.join(dir,'Geoplanetical-Coop.exe'),['--here',...args],{cwd:dir,stdio:['ignore','ignore','inherit'],windowsHide:true});
        if(child.status===75)process.exit(75);
        if(child.status!==0)throw Error('Обновлённый мод не запустился. Для возврата используйте --rollback.');
        return true;
    }
    return false;
}
module.exports={start,interactive,verify,report,stageArchive};
