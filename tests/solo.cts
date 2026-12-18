// Start the unmodified game with a fresh temporary profile. Copy only the
// .gsav created by this self-test. No room, network bridge or mod is mounted.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const assert=require('node:assert/strict');
const d=require('../web/desktop.cts');
async function reload(game:string,party:string){
    const first=process.env.APPDATA!;
    const root=path.dirname(first);
    assert.equal(path.dirname(root),path.resolve(os.tmpdir()));
    assert.match(path.basename(root),/^geocoop-check-[a-zA-Z0-9]+$/);
    const saved=path.join(first,'Geoplanetical','saves');
    const slots=fs.readdirSync(saved).filter((file:string)=>file.endsWith('.gsav'));
    assert.equal(slots.length,1);
    const next=path.join(root,'Offline');
    const target=path.join(next,'Geoplanetical','saves');
    fs.mkdirSync(target,{recursive:true});
    fs.copyFileSync(path.join(saved,slots[0]),path.join(target,slots[0]),fs.constants.COPYFILE_EXCL);
    console.error('TEST .gsav bytes',fs.statSync(path.join(target,slots[0])).size);
    process.env.APPDATA=next;
    const page=await d.launch(game,true);
    const read=async(s:string)=>(await page.evaluate('(()=>{const sim=window.__geo?.getSim?.();'+s+'})()')).value;
    async function until(expression:string,label:string){
        for(let i=0;i<150;i++){
            if(await read('return '+expression)){console.error('TEST',label);return}
            await d.wait(450);
        }
        throw Error('timeout '+label+' '+JSON.stringify(await read('return [document.querySelector(".screen.active")?.id,sim?.day,document.querySelector("#modal")?.textContent?.trim().slice(0,160)]')));
    }
    try{
        await until('document.querySelector("#screen-menu")?.classList.contains("revealed")&&!!document.querySelector("#resume-card:not(.hidden)")','standalone menu with local slot');
        assert.equal(await read('return !!document.querySelector("#geoplanetical-coop")||!!window.desktop?.mods?.snapshot?.mods?.some(x=>x.id==="geoplanetical-coop")'),false);
        await read('document.getElementById("resume-card").click()');
        await until('sim?.readView("shell")?.playerKey==="643"&&!!sim?.readView("player.control")?.partyId','solo game loaded as Russia');
        const state=await read('return [sim.day,sim.readView("player.control").partyId,sim.readView("shell").wars.length]');
        console.error('TEST standalone day, party, wars',JSON.stringify(state));
        assert.deepEqual(state,[1,party,party==='ER'?0:1]);
        await until('!!document.querySelector("#screen-game.active") && !!document.querySelector("#game-loading.hidden")','standalone map ready');
        const action=await read('return sim.command("setPartyAutoFundraise",[true])');
        assert.equal(action.partyId,party);
        console.error('TEST solo party action',action.partyId);
        await read('return sim.setSpeed(2,{manual:true}).then(()=>true)');
        await d.wait(1500);
        console.error('TEST solo clock',await read('return [sim.day,sim.speedIdx,document.hidden,sim.status?.clock?.reason,sim.client?.failure?.message]'));
        await until('sim.day>=2','solo time advanced without host');
        await read('return sim.setSpeed(0,{manual:true}).then(()=>true)');
        console.error('TEST PASS standalone .gsav',party);
    }finally{await page.finish();process.env.APPDATA=first}
}
module.exports={reload};
