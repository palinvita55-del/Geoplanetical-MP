// HTTPS only. The renderer never supplies URLs, credentials or archive paths.
const fs=require('node:fs/promises'),path=require('node:path');
const child=require('node:child_process'),crypto=require('node:crypto');
const repo='palinvita55-del/Geoplanetical-Coop',repoId=1502410204;
const api='https://api.github.com/repos/'+repo;
const maxZip=200*1024*1024,maxJson=8*1024*1024;
const assetHosts=new Set(['release-assets.githubusercontent.com','objects.githubusercontent.com',
    'github-releases.githubusercontent.com','github-production-release-asset-2e65be.s3.amazonaws.com']);
type Channel='stable'|'preview';
type Asset={tag:string,name:string,id:number,size:number,digest:string};

function parts(input:string){
    if(typeof input!=='string'||input.length>64)return null;
    const match=/^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-rc\.(0|[1-9]\d*))?$/.exec(input);
    if(!match)return null;
    const numbers=match.slice(1).map(n=>n===undefined?Infinity:Number(n));
    return numbers.every((n,i)=>Number.isSafeInteger(n)||match[i+1]===undefined)?numbers:null;
}
function validTag(tag:string){
    return typeof tag==='string'&&tag.startsWith('v')&&!!parts(tag);
}
function newer(a:string,b:string){
    const left=parts(a),right=parts(b);
    if(!left||!right)return false;
    for(let i=0;i<4;i++)if(left[i]!==right[i])return left[i]>right[i];
    return false;
}
function validAsset(item:Asset){
    return !!item&&validTag(item.tag)&&item.name==='Geoplanetical-Coop-'+item.tag.slice(1)+'-win64.zip'
       &&Number.isSafeInteger(item.id)&&item.id>0&&Number.isSafeInteger(item.size)&&item.size>0&&item.size<=maxZip
       &&typeof item.digest==='string'&&/^sha256:[0-9a-f]{64}$/.test(item.digest);
}
function selectRelease(releases:any[],channel:Channel):Asset|null{
    let best:Asset|null=null;
    for(const release of releases){
        const tag=release?.tag_name;
        if(!validTag(tag)||release.draft!==false||!Array.isArray(release.assets))continue;
        const preview=tag.includes('-rc.');
        if(release.prerelease!==preview||preview&&channel!=='preview'||best&&!newer(tag,best.tag))continue;
        const name='Geoplanetical-Coop-'+tag.slice(1)+'-win64.zip';
        const matches=release.assets.filter((asset:any)=>asset?.name===name);
        if(matches.length!==1||matches[0].state!=='uploaded')continue;
        const {id,digest,size}=matches[0],item={tag,name,id,digest,size};
        if(validAsset(item))best=item;
    }
    return best;
}

class ReleaseError extends Error {}
class Denied extends Error {}

// Neither helper can open a sign-in prompt. Ignore its stderr, never pass
// secrets via arguments and keep the result local to one operation.
function credential(git:boolean):Promise<string>{
    const env={...process.env,GIT_TERMINAL_PROMPT:'0',GCM_INTERACTIVE:'Never',GH_PROMPT_DISABLED:'1'};
    const args=git?['-c','credential.interactive=false','credential','fill']:['auth','token','--hostname','github.com'];
    return new Promise(resolve=>{
        const proc=child.execFile(git?'git.exe':'gh.exe',args,{
            cwd:process.env.SystemRoot||process.cwd(),env,windowsHide:true,
            timeout:12000,maxBuffer:16384,encoding:'utf8'
        },(error:any,output:string)=>{
            if(error)return resolve('');
            const token=git?/^password=([^\r\n]+)$/m.exec(output)?.[1]:output.trim();
            resolve(token&&/^[!-~]{1,8192}$/.test(token)?token:'');
        });
        proc.stdin?.on('error',()=>{});
        proc.stdin?.end(git?'protocol=https\nhost=github.com\npath='+repo+'.git\n\n':'');
    });
}

async function request(url:string,token:string,asset:boolean,signal:AbortSignal){
    const headers:any={'User-Agent':'Geoplanetical-Coop','Accept-Encoding':'identity',
        Accept:asset?'application/octet-stream':'application/vnd.github+json'};
    if(token){
        if(!url.startsWith(api+'/')&&url!==api)throw new ReleaseError('Неизвестный адрес GitHub.');
        headers.Authorization='Bearer '+token;
    }
    const response=await fetch(url,{headers,signal,redirect:'manual'});
    if(response.status===200&&response.body)return response;
    await response.body?.cancel();
    if(token&&[401,403,404].includes(response.status))throw new Denied();
    if(asset&&[301,302,303,307,308].includes(response.status))return response;
    throw new ReleaseError('Ошибка GitHub · HTTP '+response.status+'. Повторите проверку позже.');
}
async function json(suffix:string,token:string,signal:AbortSignal){
    const res=await request(api+suffix,token,false,signal);
    let count=0;const chunks=[];
    for await(const bytes of res.body!){
        count+=bytes.length;
        if(count>maxJson)throw new ReleaseError('Слишком большой ответ GitHub.');
        chunks.push(bytes);
    }
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
async function authorized<T>(operation:(token:string,signal:AbortSignal)=>Promise<T>):Promise<T>{
    if(process.env.NODE_TLS_REJECT_UNAUTHORIZED==='0')throw new ReleaseError('Для обновления включите проверку сертификатов HTTPS.');
    for(const git of [false,true]){
        try{
            const token=await credential(git);
            if(!token)continue;
            const signal=AbortSignal.timeout(30000);
            const info=await json('',token,signal);
            if(info?.private!==true||info.id!==repoId||info.full_name!==repo){
                throw new ReleaseError('Остановлено обновление из неподтверждённого репозитория.');
            }
            return await operation(token,signal);
        }catch(e:any){
            if(e instanceof Denied)continue;
            if(e instanceof ReleaseError)throw e;
            if(e?.name==='TimeoutError'||e?.name==='AbortError')throw new ReleaseError('Время ожидания GitHub истекло.');
            // Never propagate a helper message, authorization header or signed download URL.
            throw new ReleaseError('Не удалось получить обновление с GitHub. Проверьте соединение и повторите попытку.');
        }
    }
    throw new ReleaseError('Нет доступа к приватному репозиторию. Войдите в GitHub через Git или GitHub CLI и проверьте права доступа.');
}
async function latest(channel:Channel):Promise<Asset|null>{
    return authorized(async(token,signal)=>{
        let best:Asset|null=null;
        for(let page=1;page<=10;page++){
            const data=await json('/releases?per_page=100&page='+page,token,signal);
            if(!Array.isArray(data))throw new ReleaseError('Неверный список выпусков GitHub.');
            const candidate=selectRelease(data,channel);
            if(candidate&&(!best||newer(candidate.tag,best.tag)))best=candidate;
            if(data.length<100)return best;
        }
        throw new ReleaseError('Список выпусков GitHub слишком большой.');
    });
}
async function archive(item:Asset,token:string){
    const signal=AbortSignal.timeout(180000);
    let response=await request(api+'/releases/assets/'+item.id,token,true,signal);
    for(let i=0;response.status!==200;i++){
        const next=new URL(response.headers.get('location')||'');
        if(i>=3||next.protocol!=='https:'||next.port||next.username||next.password||!assetHosts.has(next.hostname)){
            throw new ReleaseError('Недопустимый адрес загрузки архива GitHub.');
        }
        // A private release uses a signed CDN link. Never forward the API credential.
        response=await request(next.href,'',true,signal);
    }
    const length=response.headers.get('content-length');
    if(length!==null&&Number(length)!==item.size){
        await response.body?.cancel();
        throw new ReleaseError('Не совпадает размер архива GitHub.');
    }
    return response.body!;
}
async function download(item:Asset,destination:string,onProgress:(percent:number)=>void=()=>{}){
    if(!validAsset(item)||!path.isAbsolute(destination))throw new ReleaseError('Неверные параметры обновления.');
    // Pin the exact release selected in the launcher, even if a newer one appeared.
    const expected={...item};
    await authorized(async(token,signal)=>{
        const release=await json('/releases/tags/'+expected.tag,token,signal);
        const remote=selectRelease([release],'preview');
        if(!remote||remote.id!==expected.id||remote.tag!==expected.tag||remote.size!==expected.size||remote.digest!==expected.digest){
            throw new ReleaseError('Состав выпуска изменился. Проверьте обновления заново.');
        }
        const body=await archive(expected,token);
        let file,identity,complete=false;
        try{
            file=await fs.open(destination,'wx',0o600);
            identity=await file.stat({bigint:true});
            const hash=crypto.createHash('sha256');
            let size=0,progress=0;
            onProgress(0);
            for await(const bytes of body){
                size+=bytes.length;
                if(size>expected.size)throw new ReleaseError('Превышен размер архива обновления.');
                hash.update(bytes);await file.writeFile(bytes);
                const percent=Math.min(99,Math.floor(size*100/expected.size));
                if(progress!==percent){progress=percent;onProgress(progress)}
            }
            if(size!==expected.size||'sha256:'+hash.digest('hex')!==expected.digest){
                throw new ReleaseError('Архив повреждён. Не совпадает размер или контрольная сумма SHA-256.');
            }
            await file.close();file=null;
            complete=true;
            onProgress(100);
        }catch(e:any){
            if(e?.code==='EEXIST')throw new ReleaseError('Файл загрузки уже существует.');
            if(e?.code==='ENOSPC')throw new ReleaseError('Недостаточно места для обновления.');
            throw e;
        }finally{
            await body.cancel().catch(()=>{});
            if(file)await file.close().catch(()=>{});
            if(!complete&&identity){
                const current=await fs.lstat(destination,{bigint:true}).catch(()=>null);
                if(current&&current.dev===identity.dev&&current.ino===identity.ino)await fs.unlink(destination);
            }
        }
    });
}
module.exports={validTag,newer,selectRelease,latest,download};
