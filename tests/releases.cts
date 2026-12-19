const {test}=require('node:test');
const assert=require('node:assert/strict'),child=require('node:child_process');
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {validTag,newer,selectRelease,latest,download}=require('../web/releases.cts');
const slug='palinvita55-del/Geoplanetical-Coop',api='https://api.github.com/repos/'+slug;
const repo={id:1502410204,private:true,full_name:slug};
const bytes=Buffer.from('local archive fixture');
const digest='sha256:'+crypto.hash('sha256',bytes);
const stable=release('v0.5.1'),preview=release('v1.0.0-rc.4');
function release(tag:string){
    const name='Geoplanetical-Coop-'+tag.slice(1)+'-win64.zip';
    return {tag_name:tag,prerelease:tag.includes('-rc.'),draft:false,
        assets:[{id:712,state:'uploaded',size:bytes.length,digest,name}]};
}
const item=selectRelease([preview],'preview');

test('strict tags and numeric stable/RC ordering',()=>{
    for(const bad of ['1.2.3','v1.0','v2.a.3','v1.2.3-rc','v1.2.3-rc.01','v01.2.3','v1.02.3','v1.2.03',
        'v1.2.3-alpha.1','v1.2.3.zip','v1.2.3/../','v1.0.0\n','v1.0.9007199254740992',null]){
        assert.equal(validTag(bad),false);
    }
    const ordered=['v0.5.1','v1.0.0-rc.2','v1.0.0-rc.10','v1.0.0','v1.0.1-rc.1','v1.2.0','v1.10.0','v2.0.0'];
    for(const [i,a] of ordered.entries()){
        assert.ok(validTag(a));
        for(const [j,b] of ordered.entries()){
            assert.equal(newer(a,b.slice(1)),i>j);
            assert.equal(newer(a.slice(1),b),i>j);
        }
    }
    assert.equal(newer('v1.0.0','unknown'),false);
});
test('channels and complete release assets only',()=>{
    assert.equal(selectRelease([preview],'stable'),null);
    assert.equal(selectRelease([preview,stable],'stable').tag,stable.tag_name);
    assert.equal(selectRelease([stable,preview],'preview').tag,preview.tag_name);
    assert.equal(selectRelease([preview,release('v1.0.0')],'preview').tag,'v1.0.0');
    assert.equal(selectRelease([{...preview,draft:true},{...preview,prerelease:false},{...stable,prerelease:true}],'preview'),null);
    const asset=preview.assets[0];
    for(const invalid of [{id:0},{id:1.2},{state:'new'},{size:-1},{size:300*1024*1024},{digest:null},
        {digest:'sha256:x'},{name:'Geoplanetical-Coop-1.0.0-rc.4-source.zip'}]){
        assert.equal(selectRelease([{...preview,assets:[{...asset,...invalid}]}],'preview'),null);
    }
    assert.equal(selectRelease([{...preview,assets:[asset,asset]}],'preview'),null);
});

// Each test replaces both external helpers and the entire HTTP transport.
// No live account, Git client or network access required.
function mockApi(t:any,handler:(url:string,options:any)=>Response,githubCli=true){
    const helpers:string[]=[],calls:any[]=[];
    t.mock.method(child,'execFile',(cmd:string,args:string[],options:any,done:Function)=>{
        helpers.push(cmd);
        assert.equal(options.env.GIT_TERMINAL_PROMPT,'0');
        assert.equal(options.env.GCM_INTERACTIVE,'Never');
        assert.ok(options.windowsHide&&options.timeout>0);
        const git=cmd==='git.exe';
        if(!git)assert.deepEqual(args,['auth','token','--hostname','github.com']);
        return {stdin:{on(){},end(input:string){
            if(git)assert.equal(input,'protocol=https\nhost=github.com\npath='+slug+'.git\n\n');
            done(git||githubCli?null:Error('fixture'),git?'username=fixture\r\npassword=fixture-git\r\n':'fixture-cli\n');
        }}};
    });
    t.mock.method(globalThis,'fetch',async(url:string,options:any)=>{
        calls.push({url,options});
        assert.equal(options.redirect,'manual');
        assert.ok(options.signal instanceof AbortSignal);
        return handler(url,options);
    });
    return {helpers,calls};
}
async function destination(t:any){
    const dir=await fs.mkdtemp(path.join(os.tmpdir(),'coop-release-test-'));
    t.after(()=>fs.rm(dir,{force:true,recursive:true}));
    return path.join(dir,'archive.zip');
}
function serve(url:string){
    if(url===api)return Response.json(repo);
    if(url===api+'/releases/tags/'+item.tag)return Response.json(preview);
    return null;
}
test('fallback to Git and correct pagination for previews',async(t:any)=>{
    const {calls,helpers}=mockApi(t,(url)=>{
        if(url===api)return Response.json(repo);
        if(url===api+'/releases?per_page=100&page=1')return Response.json(Array(100).fill(stable));
        assert.equal(url,api+'/releases?per_page=100&page=2');
        return Response.json([preview]);
    },false);
    assert.deepEqual(await latest('preview'),item);
    assert.deepEqual(helpers,['gh.exe','git.exe']);
    assert.equal(calls.length,3);
    for(const {options} of calls)assert.equal(options.headers.Authorization,'Bearer fixture-git');
});
test('private repository identity must match, even with credentials',async(t:any)=>{
    let response:any;
    const {calls}=mockApi(t,()=>Response.json(response));
    for(response of [{...repo,private:false},{...repo,id:4},{...repo,full_name:'wrong'}]){
        await assert.rejects(latest('stable'),/неподтверждённого/);
    }
    assert.equal(calls.length,3);
});
test('download verifies bytes and never sends credentials to signed storage',async(t:any)=>{
    const file=await destination(t),progress:number[]=[];
    const link='https://release-assets.githubusercontent.com/asset?signature=fixture';
    const {calls,helpers}=mockApi(t,(url)=>{
        if(url===api+'/releases/assets/'+item.id)return Response.redirect(link);
        if(url===link)return new Response(new ReadableStream({start(c){
            c.enqueue(bytes.slice(0,4));c.enqueue(bytes.slice(4));c.close();
        }}));
        return serve(url)!;
    });
    await download(item,file,(p:number)=>progress.push(p));
    assert.deepEqual(helpers,['gh.exe']);
    assert.equal(calls.length,4);
    for(const c of calls.slice(0,3))assert.equal(c.options.headers.Authorization,'Bearer fixture-cli');
    assert.equal(calls.at(-1).options.headers.Authorization,undefined);
    assert.deepEqual(await fs.readFile(file),bytes);
    assert.deepEqual(progress,[0,Math.floor(4*100/bytes.length),99,100]);
});
test('metadata is pinned and hostile redirects do not get a request',async(t:any)=>{
    const file=await destination(t);
    let response=Response.json([]);
    const {calls}=mockApi(t,url=>serve(url)||response);
    await assert.rejects(download({...item,id:item.id+1},file),/Состав выпуска/);
    assert.equal(calls.length,2);
    for(const link of ['http://release-assets.githubusercontent.com/file','https://example.com/fixture',
        'https://release-assets.githubusercontent.com.attacker.invalid/a','https://objects.githubusercontent.com:8443/path']){
        response=Response.redirect(link);
        await assert.rejects(download(item,file),/Недопустимый адрес/);
    }
    assert.ok(calls.every(({url})=>url.startsWith(api)));
    assert.deepEqual(await fs.readdir(path.dirname(file)),[]);
});
test('corrupt, oversized and truncated downloads leave no files and preserve existing destinations',async(t:any)=>{
    const file=await destination(t);
    let data=bytes,existing=Buffer.from('previous');
    mockApi(t,url=>serve(url)||new Response(data));
    for(data of [Buffer.alloc(bytes.length),Buffer.alloc(bytes.length+1),bytes.slice(0,5)]){
        await assert.rejects(download(item,file),/размер/);
        assert.deepEqual(await fs.readdir(path.dirname(file)),[]);
    }
    await fs.writeFile(file,existing);
    await assert.rejects(download(item,file),/существует/);
    assert.deepEqual(await fs.readFile(file),existing);
});
test('raw network errors and response data are never shown to the user',async(t:any)=>{
    mockApi(t,()=>{throw Error('fixture-cli signed URL')});
    await assert.rejects(latest('stable'),(e:any)=>!e.message.includes('fixture-cli')&&e.message.includes('GitHub'));
});
