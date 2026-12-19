// Compare only the client's own view at a given host revision.
function coopSignature(shell,control){
    if(!shell?.playerKey||!control?.partyId)return '';
    const wars=(shell.wars||[]).map(w=>[w.id,w.counterpartyKey,w.playerSide,!!w.ended]).sort();
    return JSON.stringify([shell.day,shell.playerKey,control.countryKey,control.partyId,
        !!control.controlsExecutive,control.parliamentaryRole,wars]);
}
// Fingerprints of public or subscribed data only. Normalize the numeric and
// missing values just like the JSON bridge. Never send the sampled fields back.
function coopParts(read,previous,changed){
    const result={};
    function record(group,ids,select){
        // Only the host knows which worker snapshots changed. Rebuild keys
        // in canonical order, including after a layer disappears or returns.
        if(previous&&changed&&!ids.some(id=>changed.has(id))){
            if(previous[group])result[group]=previous[group];
            return;
        }
        const value=select();
        if(value==null)return;
        let h=2166136261;
        const text=JSON.stringify(value,(_,v)=>ArrayBuffer.isView(v)?Array.from(v):typeof v==='bigint'?String(v):v);
        for(let i=0;i<text.length;i++)h=Math.imul(h^text.charCodeAt(i),16777619);
        result[group]={hash:h>>>0,ids};
    }
    const get=id=>{try{return read(id)}catch{return null}};
    const sh=get('shell'),hud=get('hud'),struct=get('globe.structure'),visual=get('globe.visual');
    if(sh){
        const countries=sh.countries||[];
        record('экономика',['shell','hud'],()=>[countries.map(c=>[c.key,c.gdp,c.treasury,c.debtRatio,c.growth,c.inflation]),hud?.treasuryCashBn,hud?.budgetBalancePct]);
        record('отношения',['shell'],()=>countries.map(c=>[c.key,c.relationPrincipalKey,c.sovereignKey,c.securitySponsorKey,c.administratorKey,c.atWar]));
        record('войны',['shell'],()=>sh.wars);
        record('население',['shell','globe.visual'],()=>[countries.map(c=>[c.key,c.pop]),visual?.provincePopulationM]);
    }
    record('территории',['globe.structure'],()=>struct?.provinces?.map?.(p=>[p?.id,p?.countryKey,p?.polityKey]));
    if(visual)record('базы',['globe.visual'],()=>visual.bases);
    for(const id of ['military.country','military.orders','military.formationInspector','military.baseRoom','diplomacy.country']){
        record(id,[id],()=>get(id));
    }
    return result;
}
coopSignature.parts=coopParts;
if(typeof module!=='undefined')module.exports=coopSignature;
