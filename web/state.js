// Compare only the client's own view at a given host revision.
function coopSignature(shell,control){
    if(!shell?.playerKey||!control?.partyId)return '';
    const wars=(shell.wars||[]).map(w=>[w.id,w.counterpartyKey,w.playerSide,!!w.ended]).sort();
    return JSON.stringify([shell.day,shell.playerKey,control.countryKey,control.partyId,
        !!control.controlsExecutive,control.parliamentaryRole,wars]);
}
if(typeof module!=='undefined')module.exports=coopSignature;
