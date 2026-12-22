// Exercise the launcher's update protocol without GitHub, files, timers or a game.
const test=require('node:test');
const assert=require('node:assert/strict');
const {controller}=require('../web/updater.cts');

const current='1.0.0-rc.5',preview={tag:'v1.0.0-rc.6',id:101},stable={tag:'v1.0.0',id:102};
const tick=()=>new Promise<void>(resolve=>setImmediate(resolve));
const check={kind:'update-check'};
const settings=(enabled:boolean,channel='stable')=>({kind:'update-settings',enabled,channel});
const install=(tag=stable.tag)=>({kind:'update-install',tag});

function setup(enabled=false){
    const sent:any[]=[],writes:any[]=[],calls:string[]=[],checks:string[]=[];
    const io={
        current,previous:'v0.5.1',
        read:()=>({enabled,channel:'stable'}),
        write:(value:any)=>writes.push(value),
        send:(packet:any)=>sent.push(packet),
        latest:async (channel:string):Promise<any>=>{
            checks.push(channel);
            return channel==='preview'?preview:stable;
        },
        newer:(a:string,b:string)=>b===current&&(a===preview.tag||a===stable.tag),
        ready:async()=>{calls.push('ready')},
        stage:async (item:any,progress:(value:number)=>void)=>{
            calls.push('stage '+item.id);
            progress(42.8);progress(106);progress(-1);
        },
        activate:async (tag:string)=>{calls.push('activate '+tag)}
    };
    const updater=controller(io);
    return {io,updater,sent,writes,calls,checks,last:()=>sent.at(-1)};
}

test('manual checks are optional, coalesced and never offer the installed version',async()=>{
    const {updater,io,last,checks,calls}=setup();
    io.latest=async(channel:string)=>{checks.push(channel);return {tag:'v'+current}};
    updater.init();
    assert.deepEqual(checks,[]);
    assert.equal(last().phase,'idle');
    assert.equal(last().current,current);
    assert.equal(last().previous,'v0.5.1');
    assert.equal(updater.input({kind:'join'}),false);
    assert.equal(updater.input(check),true);
    updater.input(check);
    assert.equal(last().phase,'checking');
    await tick();
    assert.deepEqual(checks,['stable']);
    assert.equal(last().phase,'current');
    assert.equal(last().tag,'');
    updater.input(install());
    assert.deepEqual(calls,[]);
});

test('late replies and failures from another channel cannot overwrite the current offer',async()=>{
    for(const rejected of [false,true]){
        const {updater,io,last,writes,calls,sent}=setup(true);
        const old=Promise.withResolvers<any>();
        io.latest=async(channel:string)=>channel==='stable'?old.promise:preview;
        updater.init();
        assert.equal(last().phase,'checking');
        updater.input(settings(true,'preview'));
        await tick();
        assert.deepEqual(writes,[{enabled:true,channel:'preview'}]);
        assert.equal(last().tag,preview.tag);
        const count=sent.length;
        if(rejected)old.reject(Error('offline'));
        else old.resolve(stable);
        await tick();
        assert.equal(sent.length,count);
        updater.input(install(stable.tag));
        assert.deepEqual(calls,[]);
        assert.equal(last().phase,'available');
        assert.equal(last().channel,'preview');
    }
});

test('disabling an ongoing startup check clears its offer and manual checks remain possible',async()=>{
    const {updater,io,last,writes}=setup(true);
    const old=Promise.withResolvers<any>();
    io.latest=()=>old.promise;
    updater.init();
    updater.input(settings(false));
    old.resolve(stable);
    await tick();
    assert.equal(last().phase,'idle');
    assert.equal(last().tag,'');
    updater.input(settings(true,'nightly'));
    updater.input({...settings(true),enabled:'yes'});
    assert.deepEqual(writes,[{enabled:false,channel:'stable'}]);
    updater.input(check);
    await tick();
    assert.equal(last().phase,'available');
    assert.equal(last().enabled,false);
});

test('only the exact offer can install, in order, with duplicate clicks ignored',async()=>{
    const {updater,calls,checks,writes,sent,io}=setup(true);
    const activate=Promise.withResolvers<void>();
    io.activate=async(tag:string)=>{calls.push('activate '+tag);await activate.promise};
    updater.input(install());
    updater.init();
    updater.input(install());
    await tick();
    updater.input(install('v99.0.0'));
    updater.input(install(preview.tag));
    assert.deepEqual(calls,[]);
    sent.length=0;
    updater.input({...install(),id:999,channel:'preview',url:'https://invalid.invalid/'});
    assert.equal(updater.installing(),true);
    await tick();
    assert.deepEqual(calls,['ready','stage 102','ready','activate v1.0.0']);
    assert.deepEqual(sent.map(p=>[p.phase,p.progress]),[
        ['downloading',0],['downloading',42],['downloading',100],['installing',-1],['restarting',-1]
    ]);
    assert.ok(sent.every(p=>p.kind==='update-status'&&p.tag===stable.tag&&!('id' in p)));
    updater.input(install());
    updater.input(check);
    updater.input(settings(false,'preview'));
    activate.resolve();
    await updater.settled();
    updater.input(install());
    assert.equal(updater.installing(),false);
    assert.deepEqual(checks,['stable']);
    assert.deepEqual(writes,[]);
    assert.deepEqual(calls,['ready','stage 102','ready','activate v1.0.0']);
});

test('a session already open or joined during download blocks the restart',async()=>{
    for(const openAtStart of [true,false]){
        const {updater,io,calls,last}=setup(true);
        const download=Promise.withResolvers<void>();
        let open=openAtStart;
        io.ready=async()=>{calls.push('ready');if(open)throw Error('Закройте комнату.')};
        io.stage=async()=>{calls.push('stage');await download.promise};
        updater.init();
        await tick();
        updater.input(install());
        await tick();
        if(!openAtStart){
            assert.deepEqual(calls,['ready','stage']);
            updater.input(install());
            open=true;
        }
        download.resolve();
        await updater.settled();
        assert.equal(last().phase,'error');
        assert.equal(updater.installing(),false);
        assert.deepEqual(calls,openAtStart?['ready']:['ready','stage','ready']);
    }
});

test('check, download and activation failures keep secrets private and allow a retry',async()=>{
    const {updater,io,sent,last,calls}=setup(true);
    const {latest,stage,activate}=io;
    io.latest=async()=>{throw Error('Ошибка https://example.invalid/?token=sign-secret')};
    updater.init();
    await tick();
    assert.equal(last().phase,'error');
    assert.equal(last().tag,'');
    io.latest=latest;
    updater.input(check);
    await tick();
    io.stage=async()=>{throw Error('Сбой example-token-for-tests')};
    updater.input(install());
    await updater.settled();
    assert.equal(last().phase,'error');
    assert.equal(updater.installing(),false);
    assert.deepEqual(calls,['ready']);
    io.stage=stage;
    io.activate=async()=>{throw Error('Ошибка C:\\Users\\private-user\\profile')};
    updater.input(install());
    await updater.settled();
    assert.equal(last().phase,'error');
    assert.doesNotMatch(JSON.stringify(sent),/sign-secret|example\.invalid|example-token-for-tests|private-user/);
    io.activate=activate;
    updater.input(install());
    await updater.settled();
    assert.equal(last().phase,'restarting');
    assert.equal(calls.at(-1),'activate '+stable.tag);
});
