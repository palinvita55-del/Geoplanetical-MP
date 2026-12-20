// Renderer regression tests use the stock UI functions in memory. No game,
// microphone, browser or network is started.
const test=require('node:test'),assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const {createLobby}=require('../web/lobby.cts'),wire=require('../web/wire.js');
const coopSignature=require('../web/state.js');
const createLanguage=require('../web/i18n.js');
const noop=()=>{};
function load(file:string,name:string,env:any={}){
    const text=fs.readFileSync(path.join(__dirname,'..','web',file),'utf8');
    return vm.runInNewContext(text+'\n'+name,env,{filename:file});
}

test('sample the applied day, detect a new view on idle ticks and recheck in-place changes',()=>{
    const sample=load('panel.js','coopTelemetry',{coopSignature})();
    const views:any={
        shell:{day:3,playerKey:'643',countries:[],wars:[]},
        'player.control':{countryKey:'643',partyId:'ER'},
        'globe.structure':{provinces:[{id:1,countryKey:'643'}]}
    };
    const sim:any={day:3,status:{coop:{day:3,stamp:1}},readView:(id:string)=>views[id]};
    const first=sample(sim);
    assert.equal(first.stamp,1);
    views['globe.structure'].provinces[0].countryKey='804';
    views['military.orders']={ids:[1,2]};
    const idle=sample(sim);
    assert.deepEqual(Object.keys(idle.parts),['military.orders']);
    assert.equal(idle.proof,first.proof);
    const full=sample(sim);
    assert.notEqual(full.parts['территории'].hash,first.parts['территории'].hash);
    assert.deepEqual(full.parts,coopSignature.parts(sim.readView));
    sim.status.coop.stamp++;
    assert.deepEqual(sample(sim).parts,full.parts);
    sim.day++;
    assert.equal(sample(sim),undefined);
    sim.status.coop.day=sim.day;
    assert.ok(sample(sim).parts['территории']);
    assert.equal(sample(null),undefined);
    assert.ok(sample(sim).parts['территории']);
});

test('unrelated room publications preserve metrics, hidden receipts create no nodes',()=>{
    const host={id:'0',name:'Host',online:true};
    const guest={id:'1',name:'Player',online:true,ping:57,jitter:14,lost:2,key:'643'};
    const viewer={id:'2',name:'Observer',online:true,ping:325,observer:true};
    const lobby=createLobby(new Map([host,guest,viewer].map(p=>[p.id,p])));
    let panel:any,toggle:any,desk:any,indicator:any,log:any,more:any,display:any;
    let created=0,updates=0,stats='';
    function element():any{
        const children:any[]=[];
        const el:any={children,classList:{add:noop,toggle:noop},setAttribute:noop,addEventListener:noop,
            querySelector:element,querySelectorAll:()=>[],attachShadow:element,appendChild:noop,before:noop,dispatchEvent:noop,contains:()=>false,
            append(...items:any[]){
                children.push(...items);
                if(items[0]?.className==='gc-list'){log=items[0];more=items[1]}
            },
            get childElementCount(){return children.length},
            get lastElementChild(){return {remove(){children.pop()}}},
            prepend:(item:any)=>children.unshift(item),
            replaceChildren(...rows:any[]){
                children.splice(0,children.length,...rows);
                const row=rows.find(p=>p.textContent?.startsWith('Player'));
                if(row)stats=row.textContent;
            }};
        return el;
    }
    const make=load('desk.js','commandDesk'),read=load('button.js','multiplayerConnection');
    const mount=load('panel.js','mountCoop',{
        coopLabels:()=>createLanguage('ru'),coopWire:()=>wire,__gcSend:noop,
        document:{createElement(){created++;return element()},body:element()},CustomEvent:class{},
        setInterval:noop,localStorage:{getItem:noop},
        mountMultiplayerButton:(root:any,pane:any,fn:any)=>{
            toggle=fn;panel=pane;
            return {button:element(),layout:noop,connection:(s:any)=>indicator=read(s)};
        },
        createCampaignSelector:()=>({}),createRoomChat:()=>({release:noop,read:noop,update:noop}),
        coopWindows:()=>({updates:{refresh:noop},fit:noop}),coopLogin:()=>({joined:noop}),
        coopBackups:()=>({tick:noop}),sharedMap:()=>({reset:noop,restore:noop,checkSharing:noop}),
        worldObserver:()=>({active:()=>false}),commandDesk:(t:any)=>desk=make(t),
        connectGamePort:(tools:any)=>{display=tools.display;return {listen:noop}},
        buildLobby:()=>({metrics:noop,update:()=>updates++})
    });
    const rx=mount([],'test',''),send=(m:any)=>rx(wire.pack(m),false);
    const room=(text:string)=>send({kind:'room',mode:'host',self:'0',link:true,live:true,
        ...lobby.snapshot(),board:{rules:{text}}});
    room('A');desk.open('network');
    send({kind:'metrics',records:[{id:'1',ms:57,jitter:14,lost:2,lag:0,errors:['shell']}]});
    assert.match(stats,/57 мс.*14 мс.*разрывов 2.*shell/);
    const before=stats;
    room('B');
    assert.equal(stats,before);
    assert.match(indicator.hint,/325 мс.*Observer/);
    const translated=read({mode:'host',link:true,self:'0',people:[host,guest,viewer]},createLanguage('en').t);
    assert.match(translated.hint,/325 ms · Observer \(spectator\)/);
    display({day:3,party:'A',key:'643'});
    const n=updates;
    display({day:4,party:'A',key:'643'});
    assert.equal(updates,n);
    const row=(requestId:number)=>({requestId,ok:true,method:'demo'});
    send({kind:'log',rows:Array.from({length:1000},(_,i)=>row(i+1))});
    assert.equal(log.children.length,100);
    more.onclick();assert.equal(log.children.length,200);
    created=0;send({kind:'receipt',row:row(1001)});
    assert.equal(created,1);assert.equal(log.children.length,200);
    toggle();assert.ok(panel.hidden);
    created=0;send({kind:'receipt',row:row(1002)});send({kind:'perf'});
    assert.equal(created,0);
    toggle();
    assert.match(log.children[0].textContent,/#1002/);
    for(let i=0;i<8;i++)more.onclick();
    assert.ok(more.hidden);
    assert.equal(log.children.length,1000);assert.match(log.children.at(-1).textContent,/#3 /);
    guest.online=false;room('C');
    assert.match(stats,/нет связи/);assert.doesNotMatch(stats,/57 мс|14 мс|shell/);
});

test('cursor frames reuse static artwork and a stationary camera only sends heartbeats',()=>{
    let now=0,tick:any,paint:any,enable:any;
    const layers:any[]=[],sent:any[]=[];
    const matrix={clone:()=>matrix,equals:()=>true,copy:noop};
    const xyz:any={x:1,y:0,z:0,set:()=>xyz,clone:()=>xyz,normalize:()=>xyz,length:()=>2,
        cross:()=>xyz,dot:()=>1,multiplyScalar:()=>xyz,project:()=>xyz};
    const position=[1,2,3],globe={observationCamera:()=>position,camera:{position:xyz,
        matrixWorldInverse:matrix,projectionMatrix:matrix},sphere:{geometry:{parameters:{radius:1}}}};
    const state={link:true,live:true,self:'0',people:['0','1'].map(id=>({id,inGame:true}))};
    const root={host:{inert:false},prepend:noop};
    const node=(name:string)=>{
        const ctx={clears:0,setTransform:noop,clearRect(){this.clears++},beginPath:noop,
            arc:noop,fill:noop,stroke:noop,strokeText:noop,fillText:noop};
        const el={style:{},ctx,getContext:()=>ctx,querySelector:()=>({}),after:noop,
            remove:()=>layers.splice(layers.indexOf(el),1)};
        if(name==='canvas')layers.push(el);
        return el;
    };
    const create=load('map.js','sharedMap',{document:{},localStorage:{getItem:noop},
        performance:{now:()=>now},setInterval:(fn:any)=>tick=fn,requestAnimationFrame:(fn:any)=>{paint=fn;return 1},
        window:{__geo:{globe},innerWidth:100,innerHeight:100,addEventListener:noop}});
    const i18n=createLanguage('ru');
    const map=create({t:i18n.t,i18n,el:root,node,btn:noop,line:noop,announce:noop,room:()=>state,send:(m:any)=>sent.push(m),
        chat:{channel:{value:'all',selectedOptions:[],addEventListener:noop},muted:new Set(),available:()=>true}});
    map.render({append:noop},{field:noop,select:noop,toggle:(key:string,val:any,fn:any)=>{enable=fn;return node('input')}});
    enable(true);
    for(let i=0;i<5;i++){now+=650;tick()}
    assert.deepEqual(sent.map(m=>m.type),['camera','camera']);
    position[0]++;now+=650;tick();assert.equal(sent.length,3);
    state.people.pop();position[0]++;now+=650;tick();assert.equal(sent.length,3);
    const mark=(id:string,type:string,expires:number)=>map.receive({id,type,points:[[3,2,2]],by:'1',expires},0);
    mark('a','pin',30000);paint();
    mark('b','cursor',1600);paint();mark('c','cursor',1600);paint();
    assert.equal(layers[0].ctx.clears,1);assert.equal(layers[1].ctx.clears,2);
    now+=1601;paint();
    assert.equal(layers.length,1);assert.equal(layers[0].ctx.clears,1);
});
