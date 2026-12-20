const test=require('node:test');
const assert=require('node:assert/strict');
const {timeline}=require('../web/timeline.cts');

test('only the final active player unlocks each day, even with 3 s latency',()=>{
    let time=0;
    const host={id:'0',key:'643',online:true};
    const fast={id:'1',key:'643',online:true};
    const slow={id:'2',key:'804',online:true};
    const spectator={id:'3',observer:true,online:true,ready:true};
    const idle={id:'4',online:true,choice:{key:'036'}};
    const seats=new Map([host,fast,slow,spectator,idle].map(p=>[p.id,p]));
    const clock=timeline(seats,()=>time);
    const reminders:any[]=[];
    for(let day=0;day<50;day++){
        const a={day,tick:clock.tick(fast,day)},b={day,tick:clock.tick(slow,day)};
        assert.ok(clock.confirm(fast,day,a));
        assert.equal(clock.confirm(slow,day,a),false);
        assert.equal(clock.first(day,1200),undefined);
        for(let i=0;i<30;i++){
            time+=100;
            assert.equal(clock.first(day),slow);
            clock.remind(day,(p:any)=>reminders.push(p));
        }
        assert.equal(clock.first(day,1200),slow);
        assert.ok(clock.confirm(slow,day,b));
        assert.equal(clock.confirm(slow,day,b),false);
        assert.equal(clock.first(day),undefined);
        assert.equal(clock.confirm(slow,day+1,b),false);
    }
    assert.equal(reminders.length,50);
    assert.ok(reminders.every(p=>p===slow));
});

test('boot, disconnection, reconnect on the same day and leaving',()=>{
    const s:any={id:'1',online:true,choice:{key:'643'},ready:true};
    const seats=new Map([[s.id,s]]);
    const clock=timeline(seats,()=>0);
    assert.equal(clock.first(6),s);
    s.booting=true;
    const old={day:6,tick:clock.tick(s,6)};
    assert.equal(clock.confirm(s,6,old),false);
    s.key='643';s.booting=false;
    assert.ok(clock.confirm(s,6,old));
    s.online=false;
    assert.equal(clock.first(6),s);
    clock.reset(s);
    s.online=true;s.reopen=true;
    const next={day:6,tick:clock.tick(s,6)};
    assert.equal(clock.confirm(s,6,next),false);
    s.reopen=false;
    assert.equal(clock.confirm(s,6,old),false);
    assert.equal(clock.first(6),s);
    assert.ok(clock.confirm(s,6,next));
    assert.equal(clock.first(6),undefined);
    assert.equal(clock.first(7),s);
    seats.clear();
    assert.equal(clock.first(7),undefined);
});
