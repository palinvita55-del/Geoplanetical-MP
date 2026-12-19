const {test} = require('node:test');
const {strict: check} = require('node:assert');
const policy = require('../web/access.js')();
const deals = require('../web/agreements.js')({lifetime: 30, retryDelay: 30});
const one = Object.freeze({key:'643',party:'ER'});
const two = Object.freeze({key:'804',party:'SN'});
const opposition = Object.freeze({key:'643',party:'KPRF'});
const war = ['first',0];
const terms = [{type:'truce',years:5}];
const stay = () => true;
const unreachable = () => { throw Error('A rejected request reached the game'); };

test('only an occupied seat may issue gameplay commands', () => {
    const guest = {host:false,seated:true,active:true};
    const route = (command:string, payload:any={}) => policy.route(guest,command,payload);
    check.equal(route('clock.setSpeed'), 'read-clock');
    check.equal(route('clock.setSpeed',{speedIdx:0,manual:false}), 'read-clock');
    check.equal(route('clock.setSpeed',{speedIdx:0,manual:true}), 'pause');
    check.equal(route('clock.setSpeed',{speedIdx:3,manual:true}), 'pause');
    check.equal(route('clock.setSpeed',{speedIdx:99,manual:true}), 'unknown');
    check.equal(policy.route({...guest,observer:true},'clock.setSpeed',{speedIdx:0,manual:true}), 'observer');
    check.equal(route('clock.advanceDays',{host:true}), 'owner');
    check.equal(route('save.snapshot'), 'allow');
    check.equal(route('session.boot',{playerKey:'643',savePayload:{}}),'owner');
    check.equal(route('coop.release'),'unknown');
    check.equal(route('coop.resume'),'unknown');
    check.equal(route('session.boot',{playerKey:'643',playerControl:{partyId:'ER'}}),'allow');
    guest.seated=false;
    check.equal(route('save.snapshot'), 'seat');
    check.equal(route('domain.call',{playerKey:'643'}),'seat');
    check.equal(route('coop.answer'),'seat');
});

test('native descriptors govern access, including initially unknown commands', () => {
    const desc = (kind:string, internal=false) => ({internal, id:'example', authorityRequirement:{kind}});
    check.equal(policy.permits(desc('party'), []), true);
    check.equal(policy.permits(desc('party',true), []), false);
    check.equal(policy.permits(desc('none'), []), false);
    check.equal(policy.permits(desc('new_capability'), []), false);
    check.equal(policy.permits(null, []), false);
    check.equal(policy.permits(desc('cabinet'), 'bad'), false);
});

test('the first 30 days are inclusive of the issue date, expiry is exclusive', () => {
    const book=deals.fresh();
    deals.publish(book,war,10,one,two,terms);
    deals.advance(book,39,stay);
    check.equal(deals.preview(book,two).until,39);
    deals.advance(book,40,stay);
    check.equal(deals.preview(book,one),null);
    check.equal(book.history.at(-1).outcome,'expired');
});

test('a government change ends an outstanding mandate and hides the offer', async () => {
    const book=deals.fresh();
    const draft=deals.publish(book,war,1,one,two,terms);
    check.equal(deals.preview(book,opposition),null);
    check.equal((await deals.decide(book,2,opposition,draft.id,'withdraw',unreachable)).ok,false);
    deals.advance(book,3,(actor:any)=>actor.party!=='ER');
    check.equal(book.current,null);
    check.equal(book.history.at(-1).outcome,'mandate-ended');
    check.equal((await deals.decide(book,3,two,draft.id,'accept',unreachable)).ok,false);
});

test('refusal blocks one side only and the deadline survives serialization', async () => {
    const before=deals.fresh();
    const first=deals.publish(before,war,1,one,two,[]);
    await deals.decide(before,2,two,first.id,'refuse',unreachable);
    const book=JSON.parse(JSON.stringify(before));
    check.equal(deals.publish(book,war,31,one,two,[]).until,32);
    const back=deals.publish(book,war,31,two,one,[]);
    check.equal(back.ok,true);
    await deals.decide(book,31,two,back.id,'withdraw',unreachable);
    deals.advance(book,32,stay);
    check.equal(deals.publish(book,war,32,one,two,[]).ok,true);
});

test('the terms are isolated and a rejected settlement does not consume an offer', async () => {
    const original=[{type:'annex',provIds:[1,2]}];
    const book=deals.fresh();
    const draft=deals.publish(book,war,3,one,two,original);
    original[0].provIds[0]=91;
    deals.preview(book,one).demands[0].provIds[0]=99;
    const rejected=await deals.decide(book,4,two,draft.id,'accept', (_a:any,_b:any,copy:any[])=>{
        check.deepEqual(copy[0].provIds,[1,2]);
        copy[0].provIds.length=0;
        return deals.fail('occupation');
    });
    check.equal(rejected.reasonId,'occupation');
    check.deepEqual(deals.preview(book,two).demands[0].provIds,[1,2]);
    check.equal((await deals.decide(book,5,two,draft.id,'accept',()=>({ok:true}))).accepted,true);
    check.equal((await deals.decide(book,5,two,draft.id,'accept',unreachable)).ok,false);
});

test('revisions are bounded, do not collide, and belong to the correct side', async () => {
    const book=deals.fresh(),known=new Set();
    let author=one,receiver=two;
    for(let i=0;i<100;i++){
        const token=book.current?.id;
        const result=deals.publish(book,war,4,author,receiver,terms,token);
        check.ok(result.pending && !known.has(result.id));
        known.add(result.id);
        check.equal(deals.publish(book,war,4,author,receiver,terms,result.id).ok,false);
        if(token)check.equal((await deals.decide(book,4,author,token,'accept',unreachable)).ok,false);
        [author,receiver]=[receiver,author];
    }
    check.equal(book.history.length,12);
});
