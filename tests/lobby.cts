const {test}=require('node:test');
const {strict:assert}=require('node:assert');
const {createLobby}=require('../web/lobby.cts');
const office={key:'643',party:'ER'}, other={key:'643',party:'KPRF'};
function fixture(){
    let now=1000;
    const host:any={id:'0',name:'А',online:true}, guest:any={id:'1',name:'Б',online:true};
    const seats=new Map([['0',host],['1',guest]]);
    const lobby=createLobby(seats,()=>now);
    lobby.install([{key:'643',government:'ER',parties:['ER','KPRF']}]);
    for(const seat of [host,guest]){
        assert.equal(lobby.choose(seat,office.key,office.party),undefined);
        assert.equal(lobby.mark(seat,true,office),undefined);
    }
    return {lobby,host,guest,advance:()=>now+=5000};
}
test('only the host can start and every choice must be current',()=>{
    const {lobby,host,guest}=fixture();
    assert.equal(lobby.snapshot().canStart,true);
    assert.ok(lobby.launch(guest));
    assert.ok(lobby.choose(guest,'804','ER'));
    assert.equal(lobby.choose(guest,other.key,other.party),undefined);
    assert.equal(lobby.snapshot().canStart,false);
    assert.ok(lobby.mark(guest,true,office));
    assert.ok(lobby.launch(host));
    lobby.mark(guest,true,other);
    guest.online=false;
    assert.ok(lobby.launch(host));
    guest.online=true;
    assert.equal(lobby.launch(host),undefined);
    assert.ok(lobby.choose(host,'643','KPRF'));
    assert.equal(lobby.authorizeBoot(host,{playerKey:'643',playerControl:{partyId:'ER'}}),undefined);
    lobby.joined(host,office);
    assert.equal(lobby.phase(),'live');
    assert.ok(lobby.authorizeBoot(guest,{playerKey:'643',playerControl:{partyId:'ER'}}));
    assert.equal(lobby.authorizeBoot(guest,{playerKey:'643',playerControl:{partyId:'KPRF'}}),undefined);
    lobby.joined(guest,other);
    assert.ok(lobby.mark(guest,false,other));
    lobby.leaveMap(host);
    assert.equal(lobby.phase(),'waiting');
    assert.equal(guest.ready,false);
});
test('chat messages are bounded, attributed by the host and never contain resume tokens',()=>{
    const {lobby,guest,advance}=fixture();
    guest.ticket='secret';guest.conn='not public';
    assert.ok(!JSON.stringify(lobby.snapshot()).includes('secret'));
    assert.ok(lobby.message(guest,'  ').error);
    assert.ok(lobby.message(guest,'a'.repeat(321)).error);
    for(let i=0;i<20;i++){
        for(let j=0;j<5;j++)assert.ok(lobby.message(guest,'строка\n'+j).row);
        assert.ok(lobby.message(guest,'burst').error);
        advance();
    }
    const rows=lobby.history();
    assert.equal(rows.length,80);
    assert.equal(rows[79].number,100);
    assert.equal(rows[79].text,'строка 4');
    assert.equal(rows[0].author,'1');
    assert.equal(rows[0].name,guest.name);
    assert.ok(!JSON.stringify(rows).includes(guest.ticket));
});
test('loading a save does not also trigger the selected new campaign',()=>{
    const {lobby,host,guest}=fixture();
    lobby.mark(guest,false,office);
    assert.ok(lobby.authorizeBoot(host,{savePayload:{}}));
    lobby.mark(guest,true,office);
    assert.equal(lobby.authorizeBoot(host,{savePayload:{}}),undefined);
    assert.equal(lobby.snapshot().restoring,true);
    assert.equal(lobby.snapshot().canStart,false);
    lobby.cancel(host);
    assert.equal(lobby.snapshot().restoring,false);
    lobby.mark(host,true,office);
    assert.equal(lobby.launch(host),undefined);
    assert.equal(lobby.snapshot().restoring,false);
});
test('country search prioritizes exact aliases over internal substrings',()=>{
    const file=require('node:path').join(__dirname,'..','web','setup.js');
    const features=[{__key:'574',__a2:'NF',__playable:true},{__key:'643',__a2:'RU',__playable:true}];
    const context={window:{__geo:{world:{features}}},document:{getElementById:()=>null}};
    const setup=require('node:vm').runInNewContext(require('node:fs').readFileSync(file,'utf8')+'\ncreateCampaignSelector',context);
    const ui=setup();
    ui.catalog([{key:'574'},{key:'643'}]);
    for (const q of ['РФ','россия','RU','643','российская фед'])assert.equal(ui.options(q)[0]?.key,'643');
    assert.equal(ui.options('Норфолк')[0]?.key,'574');
});
test('party choices keep their IDs and use game labels when available',()=>{
    const file=require('node:path').join(__dirname,'..','web','setup.js');
    const features=[{__key:'643',__a2:'RU',__playable:true},{__key:'804',__a2:'UA',__playable:true}];
    const context={window:{__geo:{world:{features}}},document:{getElementById:()=>null}};
    const setup=require('node:vm').runInNewContext(require('node:fs').readFileSync(file,'utf8')+'\ncreateCampaignSelector',context);
    const ui=setup(null,null,null,null,require('../web/i18n.js')('ru'));
    ui.catalog([{key:'643',government:'ER',parties:['ER','KPRF']},{key:'804',government:'SN',parties:['SN','ES']}]);
    assert.equal(ui.partyName('643','ER'),'Правительство · ER');
    assert.equal(ui.partyName('643','KPRF'),'KPRF');
    assert.equal(ui.partyName('804','ES'),'ES');
    const words:Record<string,string>={
        'party.noun.concord':'согласие','party.comp.sovereignty':'за суверенитет',
        'party.noun.circle':'круг','party.gender.circle':'m'
    };
    Object.assign(context.window.__geo,{i18n:{getLocale:()=>'ru',t:(key:string,args:any)=>{
        if(key==='party.composeComplement')return args.noun+' '+args.comp;
        if(key==='party.compose')return args.qual+' '+args.noun;
        if(key==='party.qual.national' && args.g==='m')return 'национальный';
        return words[key]||key;
    }}});
    const partyNames={ER:{noun:'concord',comp:'sovereignty',qual:'national'},LDPR:{noun:'circle',qual:'national'},SR:{customName:'Имя игрока'}};
    ui.catalog([{key:'643',government:'ER',parties:['ER','LDPR','SR'],partyNames}]);
    assert.equal(ui.partyName('643','ER'),'Правительство · Согласие за суверенитет');
    assert.equal(ui.partyName('643','LDPR'),'Национальный круг');
    assert.equal(ui.partyName('643','SR'),'Имя игрока');
    assert.equal(ui.countries.get('643').government,'ER');
});
test('a spectator is a lobby member without country, party, boot or player authority',()=>{
    const {lobby,host,guest}=fixture();
    assert.ok(lobby.choose(host,undefined,undefined,true));
    assert.equal(lobby.choose(guest,office.key,office.party,true),undefined);
    assert.deepEqual(guest.choice,{observer:true});
    assert.equal(guest.ready,false);
    assert.ok(lobby.mark(guest,true,{...office,observer:true}));
    lobby.choose(guest,undefined,undefined);
    assert.equal(guest.choice,null);
    assert.ok(lobby.mark(guest,true,office));
    lobby.choose(guest,undefined,undefined,true);
    assert.equal(lobby.mark(guest,true,{observer:true}),undefined);
    assert.equal(lobby.launch(host),undefined);
    assert.equal(lobby.authorizeBoot(host,{playerKey:'643',playerControl:{partyId:'ER'}}),undefined);
    lobby.joined(host,office);
    lobby.enterObservers();
    const row=lobby.snapshot().people[1];
    assert.ok(row.inGame&&row.observer&&!row.key&&!row.party);
    assert.ok(lobby.authorizeBoot(guest,{playerKey:'643',playerControl:{partyId:'ER'}}));
    assert.ok(lobby.choose(guest,other.key,other.party));
    lobby.leaveMap(guest);
    assert.equal(guest.ready,false);
    assert.equal(lobby.choose(guest,other.key,other.party),undefined);
    assert.deepEqual(guest.choice,other);
    assert.equal(lobby.snapshot().people[1].observer,false);
});
