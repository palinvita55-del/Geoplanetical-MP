// The host is the sole source of time. A participant must apply the current
// day before the simulation may open the next one. Ping and HUD telemetry
// are deliberately independent of these acknowledgements.
const {randomUUID}=require('node:crypto');
type Receipt={day:number,tick:string,ready:boolean,since:number,reminded:number};
function timeline(seats:Map<string,any>,now=()=>performance.now()){
    const receipts=new WeakMap<object,Receipt>();
    const playing=(s:any)=>s.id!=='0'&&!s.observer&&!s.waiting&&!s.choice?.observer&&
        Boolean(s.key||s.booting||(s.ready&&s.choice?.key));
    function current(seat:any,day:number){
        let item=receipts.get(seat);
        if(!item||item.day!==day){
            const since=now();
            item={day,tick:randomUUID(),ready:false,since,reminded:since};
            receipts.set(seat,item);
        }
        return item;
    }
    function confirm(seat:any,day:number,msg:any){
        const r=receipts.get(seat);
        if(!r||!seat.online||!seat.key||seat.reopen||!playing(seat)||r.ready||
           r.day!==day||msg.day!==day||msg.tick!==r.tick)return false;
        r.ready=true;
        return true;
    }
    function blocked(s:any,day:number){
        return playing(s)&&(!s.online||s.reopen||s.booting||!s.key||!current(s,day).ready);
    }
    function first(day:number,delay=0){
        for(const s of seats.values()){
            if(blocked(s,day)&&(!delay||now()-current(s,day).since>=delay))return s;
        }
    }
    function remind(day:number,send:(seat:any)=>void){
        const t=now();
        for(const s of seats.values()){
            if(!playing(s)||!s.key||s.reopen||!s.online||s.booting)continue;
            const r=current(s,day);
            if(!r.ready&&t-r.reminded>=2000){r.reminded=t;send(s)}
        }
    }
    return {
        first,confirm,remind,playing,blocked,
        tick:(s:any,day:number)=>current(s,day).tick,
        reset:(s:any)=>receipts.delete(s)
    };
}
module.exports={timeline};
