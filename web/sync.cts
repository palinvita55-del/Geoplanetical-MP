const signature=require('./state.js'),crypto=require('node:crypto'),v8=require('node:v8');
const identity='роль или война';
function updateErrors(seat:any){
    seat.errors=[...seat.mismatches.keys()];
}
function resetChecks(seat:any){
    seat.mismatches=new Map<string,number>();
    seat.checkedParts=seat.parts;
    seat.checkedSignature=seat.signature;
    updateErrors(seat);
}
function advanceChecks(seat:any){
    if(!seat.mismatches)return resetChecks(seat);
    // A new day changes the shell and stamp, but not necessarily a map layer.
    // Keep an outstanding mismatch only while its own reference is unchanged.
    for(const group of seat.mismatches.keys()){
        if(group===identity?seat.checkedSignature!==seat.signature:
            !seat.parts?.[group]||seat.checkedParts?.[group]?.hash!==seat.parts[group].hash){
            seat.mismatches.delete(group);
        }
    }
    seat.checkedSignature=seat.signature;
    seat.checkedParts=seat.parts;
    updateErrors(seat);
}
function repaired(seat:any,views:string[]){
    if(!seat.mismatches)return;
    for(const [group,count] of seat.mismatches){
        // Different groups may share a view, for example shell.
        if(count>=2&&seat.parts[group]?.ids.some((id:string)=>views.includes(id)))seat.mismatches.delete(group);
    }
    updateErrors(seat);
}
function resetView(seat:any){
    seat.stamp=null;seat.signature='';seat.hashes=new Map();
    seat.sample=new Map();seat.parts={};seat.shell=null;seat.control=null;
    resetChecks(seat);
    seat.behind=0;seat.ack=null;seat.lastAck=Date.now();
}
function filterViews(seat:any,status:any,full=false){
    if(!status?.coop)return;
    const views=status.views;
    if(!seat.hashes)resetView(seat);
    if(views?.shell)seat.shell=views.shell;
    if(views?.['player.control'])seat.control=views['player.control'];
    const entries=views&&Object.entries(views);
    if(entries?.length){
        // The game merges status.views into the current subscription map.
        // Reuse the same comparison for wire filtering and group signatures.
        const changed=new Map<string,string|undefined>();
        for(const [id,value] of entries){
            let hash;
            try{hash=crypto.hash('sha256',v8.serialize(value))}catch{hash=undefined}
            if(full||!hash||seat.hashes.get(id)!==hash)changed.set(id,hash);
            if(/^(shell|hud|globe\.(structure|visual)|military(\.|$)|diplomacy(\.|$))/.test(id))seat.sample.set(id,value);
        }
        seat.parts=signature.parts((id:string)=>seat.sample.get(id),full?null:seat.parts,changed);
        const proof=signature(seat.shell,seat.control);
        const fingerprint=JSON.stringify(seat.parts);if(fingerprint!==seat.fingerprint||proof!==seat.signature||full||seat.stamp==null){
            seat.stamp=(seat.stampCounter||0)+1;seat.stampCounter=seat.stamp;
            seat.fingerprint=fingerprint;seat.signature=proof;
            advanceChecks(seat);
        }
        for(const [id] of entries){
            const hash=changed.get(id);
            if(hash)seat.hashes.set(id,hash);
            else if(changed.has(id))seat.hashes.delete(id);
            else delete views[id];
        }
    }
    status.coop.stamp=seat.stamp;
}
function check(seat:any,report:any,day:number,now=Date.now()){
    if(!seat.key || !seat.online || !report || !Number.isInteger(report.day))return {};
    seat.lastAck=now;
    seat.ack=report.day;
    const lag=Math.max(0,day-report.day);
    // Day lag is independent of whether the two views can be compared.
    seat.behind=lag>=3?(seat.behind||0)+1:0;
    const critical=seat.behind>=3 || lag>=7;
    const confirmed=new Set<string>();
    if(seat.stamp!=null && report.stamp===seat.stamp){
        // A subscription can change between two status packets with the same stamp.
        advanceChecks(seat);
        const counts:Map<string,number>=seat.mismatches;
        const parts=seat.parts||{};
        function compare(group:string,equal:boolean){
            if(equal){counts.delete(group);return}
            const misses=(counts.get(group)||0)+1;
            counts.set(group,misses);
            if(misses>=2)confirmed.add(group);
        }
        if(seat.signature&&typeof report.proof==='string'&&report.proof)compare(identity,report.proof===seat.signature);
        for(const group of Object.keys(parts)){
            const hash=report.parts?.[group]?.hash;
            // Omitted groups in a partial report say nothing about earlier samples.
            if(Number.isInteger(hash)&&hash>=0&&hash<=0xffffffff)compare(group,hash===parts[group].hash);
        }
        updateErrors(seat);
    }
    const views=new Set<string>();
    if(lag<3&&!confirmed.has(identity)){
        for(const group of confirmed)for(const id of seat.parts[group].ids)if(seat.sample.has(id))views.add(id);
    }
    return {repair:confirmed.size>0||seat.behind===2,critical,lag,views:[...views]};
}
module.exports={resetView,filterViews,check,repaired};
