const signature=require('./state.js'),crypto=require('node:crypto'),v8=require('node:v8');
function resetView(seat:any){
    seat.stamp=null;seat.signature='';seat.hashes=new Map();
    seat.sample=new Map();seat.parts={};seat.errors=[];seat.shell=null;seat.control=null;
    seat.misses=0;seat.behind=0;seat.ack=null;seat.lastAck=Date.now();
}
function filterViews(seat:any,status:any,full=false){
    if(!status?.coop)return;
    const views=status.views;
    if(!seat.hashes)resetView(seat);
    if(views?.shell)seat.shell=views.shell;
    if(views?.['player.control'])seat.control=views['player.control'];
    if(views&&Object.keys(views).length){
        for(const [id,value] of Object.entries(views)){
            if(/^(shell|hud|globe\.(structure|visual)|military(\.|$)|diplomacy(\.|$))/.test(id))seat.sample.set(id,value);
        }
        seat.parts=signature.parts((id:string)=>seat.sample.get(id));
        const proof=signature(seat.shell,seat.control);
        const fingerprint=JSON.stringify(seat.parts);if(fingerprint!==seat.fingerprint||proof!==seat.signature||full||seat.stamp==null){
            seat.stamp=(seat.stampCounter||0)+1;seat.stampCounter=seat.stamp;
            seat.fingerprint=fingerprint;seat.signature=proof;
        }
    }
    status.coop.stamp=seat.stamp;
    if(!views)return;
    // The game merges status.views into the current subscription map.
    // Avoid sending identical cached country, flag and map views repeatedly.
    for(const [key,value] of Object.entries(views)){
       let hash;
       try{hash=crypto.hash('sha256',v8.serialize(value))}catch{seat.hashes.delete(key);continue}
       if(!full && seat.hashes.get(key)===hash)delete views[key];
       else seat.hashes.set(key,hash);
    }
}
function check(seat:any,report:any,day:number,now=Date.now()){
    if(!seat.key || !seat.online || !report || !Number.isInteger(report.day))return {};
    seat.lastAck=now;
    seat.ack=report.day;
    const lag=Math.max(0,day-report.day);
    const same=seat.stamp!=null && report.stamp===seat.stamp;
    const bad=same&&report.parts?Object.entries(seat.parts||{}).filter(([id,v]:any)=>v.hash!==report.parts[id]?.hash):[];
    const identity=same&&seat.signature&&report.proof!==seat.signature;
    const stale=identity||bad.length>0;
    const views=[...new Set(bad.flatMap(([,v]:any)=>v.ids).filter(id=>seat.sample.has(id)))];
    if(same)seat.errors=[...(identity?['роль или война']:[]),...bad.map(([k])=>k)];
    seat.misses=stale?(seat.misses||0)+1:0;
    seat.behind=lag>=3?(seat.behind||0)+1:0;
    const repair=seat.misses>=2 || seat.behind===2;
    const critical=seat.behind>=3 || lag>=7;
    return {repair,critical,lag,views:identity||lag>=3?[]:views};
}
module.exports={resetView,filterViews,check};
