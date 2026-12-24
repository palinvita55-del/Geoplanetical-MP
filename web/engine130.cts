// Geoplanetical 1.3.0, Steam build 27629646. All offsets are resolved on
// pristine bytes. No file in the Steam library is ever opened for writing.
const {join} = require('node:path');
const {readFileSync} = require('node:fs');
const {hash} = require('node:crypto');
const {Script} = require('node:vm');

const checksum = 'aff9b1c1399accc5d69e3d9eacbc6cbbc4290469de52f6f82a0c987b3e48d22a';

function runtimeModules():string {
    const permissions = require('./access.js');
    const agreements = require('./agreements.js');
    return [
        'const GCaccess = (' + String(permissions) + ')();',
        'const GCagreementFactory = (' + String(agreements) + ');',
        readFileSync(join(__dirname, 'diplomacy.js'), 'utf8'),
        readFileSync(join(__dirname, 'authority.js'), 'utf8'),
        ''
    ].join('\n');
}

function prepare(game:string) {
    const resources = join(game, 'resources', 'app.asar.unpacked');
    const assetRoot = join(resources, 'renderer');
    const bundle = join(assetRoot, 'simulation-worker.bundle.js');
    const raw = readFileSync(bundle);
    if (hash('sha256', raw) !== checksum) {
        throw Error('Эта версия мода требует Geoplanetical 1.3.0, сборку 27629646. Проверьте обновления игры и запустите «Обновить.cmd» в папке мода.');
    }
    const source = raw.toString('utf8');
    // Match the affected instructions with unique surrounding context.
    // The full-bundle checksum protects against an ambiguous version.
    const fixes = [
        ['runtime', '', 'var Hkr=typeof self', runtimeModules()+'var Hkr=typeof self'],
        ['dispatch', 'async dispatch(t,r={}){', 'switch(t){',
            'if(t==="coop.request")return coopRequest(this,r);switch(t){'],
        ['countries', 'function Vi(e){let t=K0n(e,zu);', 'return t?[t]:[]',
            'return t?coopCountries(e,t):[]'],
        ['actor', 'function re(e,t=zu){', 'return t===zu?vze(e):null',
            'return t===zu?vze(e):coopCountry(e,t)'],
        ['party', 'function X_e(e,t,r){let a=Vv(e,t);', 'return!!a&&ce(e,a)&&Ln(a)===String(r)',
            'return!!a&&(coopOwns(e,a.key,r)||ce(e,a)&&Ln(a)===String(r))'],
        // Keep native player and party checks local. Count other cabinets for AI scheduling
        // and for requests addressed to them, never for command authority.
        ['government', 'playerControlsGovernment(t=re(this)){', 'return Dfe(this,t)',
            'return Dfe(this,t)||coopGovernment(this,t)'],
        ['decision-view', 'function Zne(e){let t=[];for(let r of Vi(e)){', 'let a=re(e,r.id);',
            'if(r.id!==zu)continue;let a=re(e,r.id);'],
        ['decision-handoff', 'function LRa(e){let t=im(e),', 'r=Zne(e);',
            'r=coopDayActors(e,Zne(e));'],
        ['defense-preview', 'return[...a.values()].map(o=>', 'e.playerControlsGovernment(o.memberKey)?',
            '(e.playerControlsGovernment(o.memberKey)||coopGovernment(e,o.memberKey,true))?'],
        ['defense-call', 'if(e.militaryCalls.set(p.id,p),i.push(p),', 'e.playerControlsGovernment(u))',
            'e.playerControlsGovernment(u)||coopGovernment(e,u,true))'],
        // Reject collisions before diplomacy, mobilization or coalition edits.
        ['declare', 'lr(e,c?.key,l.key)||', 'e.wars?.has(l.key)',
            'e.wars?.has(l.key)||!coopWarSlot(e,l.key)'],
        ['counter-declare', 'lr(e,A.key,s.key)||', 'e.wars?.has(t)',
            'e.wars?.has(t)||coopWarBusy(e,t)'],
        ['create-war', 'function dgr(e,t,r,a){if(!t||!r||', 'e.wars?.has(r.key)',
            'e.wars?.has(r.key)||!coopWarSlot(e,r.key)'],
        ['adopt-war', 'let n=r==="A"?"B":"A";if(', 'e.wars?.has(a.coalitions[n].principalKey)',
            'e.wars?.has(a.coalitions[n].principalKey)||coopWarBusy(e,a.coalitions[n].principalKey,false)'],
        ['join-war', 's=e.countries?.get?.(A);if(!s||', 'e.wars?.has?.(A)',
            'e.wars?.has?.(A)||coopWarBusy(e,A)'],
        // Choose the native slot before registration. All references use the assigned conflict ID.
        ['declare-identity', 'e.wars||=new Map;', 'let o={id:`player:${r.key}`,mode:"operational",sideAKey:t.key',
            'let coopSlot=coopWarSlot(e,r.key),o={id:"player:"+coopSlot,mode:"operational",sideAKey:t.key'],
        ['insert-war', 'a.aiAggressorKey&&(o._aggressor=a.aiAggressorKey),', 'e.wars.set(r.key,o)',
            'coopRegisterWar(e,r.key,o,coopSlot)'],
        ['declaration-score', 'function n5i(e,t,r,a){', 'let o=J(e);hGe(e,o,t,r,a),t.warScore=0,Dc(e,t,o,-100),Dc(e,o,t,-100),t.warCb=r',
            'let o=J(e),slot=coopWarSlot(e,t.key)===o.key?o:t;hGe(e,o,t,r,a),slot.warScore=0,Dc(e,t,o,-100),Dc(e,o,t,-100),slot.warCb=r'],
        ['war-defense', 'wKe(e,', '"player:"+l.key,c.key,l.key,"detailed",{preview:d}',
            'g.id,c.key,l.key,"detailed",{preview:d}'],
        ['war-event', 'X(e,"war.player_declared",{warId:', '"player:"+l.key',
            'g.id'],
        ['war-cost', 'sFe(e,c.key,E,', '"player:"+l.key,r),aGe(e,c.key,f,"war_backlash","player:"+l.key,l.key)',
            'g.id,r),aGe(e,c.key,f,"war_backlash",g.id,l.key)'],
        ['war-event-sides', 'function Nwa(e,t,r){if(!Fs(e))return;', 'let a=o=>[...r.coalitions?.[o]?.members||[]].map(String);',
            'let flip=coopMirrored.has(r)||coopReverseOnInsert.has(r),a=o=>[...r.coalitions?.[flip?N4e(o):o]?.members||[]].map(String);'],
        ['war-federation', 'let A=[...e.wars||[]].find(([,l])=>l===n)?.[0],', 's=A!=null?e.countries.get(A):null;s&&(xK(e,s,"white",{},n),o++)',
            's=e.countries.get(n.sideBKey??A);s&&(xK(e,s,"white",{},n),o++)'],
        // The target country may also be fighting on another front.
        ['war-score-peace', 'let c=i==="A"?1:-1,u=oZ(e,n),', 'd=c*(u?u.total:s.warScore||0)',
            'd=c*(u?u.total:coopScore(e,n))'],
        ['war-score-view', 'warScore:', 'c?.total??(A?.warScore||0)*(n?-1:1)',
            'c?.total??coopScore(e,r)*(n?-1:1)'],
        ['war-score-country', '...Rt(e,c),warScore:', 'RI(c.warScore)',
            'RI(coopViewScore(e,c))'],
        ['war-score-force', 'atWar:!!t.atWar,warScore:', 'nr(t.warScore)',
            'nr(coopViewScore(e,t))'],
        // Saved decision keys are global. A player uses the local key of the same ID.
        ['peace-preview', 'function TMo(e,t){return uLe(e,', 'String(t.sourceRef.warKey||"")',
            'coopDecisionKey(e,t.sourceRef)'],
        ['peace-pending', 'function O8r(e,t){let r=', 'String(t.sourceRef.warKey||"")',
            'coopDecisionKey(e,t.sourceRef)'],
        ['peace-resolve', 'resolve(e,t,r){return KMo(e,', 'String(t.sourceRef.warKey||"")',
            'coopDecisionKey(e,t.sourceRef)'],
        ['peace-id', 'function xK(e,t,r,a,o=null){let n=t?t.key:null,', 'i=n&&e.wars?e.wars.get(n):null,A=i||(o&&o.enemyKey===n?o:null)',
            'i=o?(e.conflicts?.get(o.id)===o?o:null):n&&e.wars?e.wars.get(n):null,A=o||i'],
        ['peace-release', 'u.warScore=-u.warScore}if(', 't&&(t.warScore=0),A&&Sa(e,W4e(A)),i?MP(e,i):n&&',
            'coopResetScore(e,A,t),A&&Sa(e,W4e(A)),i?MP(e,i):!o&&n&&'],
        ['war-report', '', 'e._onWarEnd&&e._onWarEnd(u)',
            'gcReport(e,A,u)'],
        // Do not redistribute another conflict's occupation even on capitulation.
        ['peace-provinces', 'let s=String(A.__provKey);', '(o?!PQr(t,r,a,s)',
            'if(A.__occupier&&Dwa(e,s,t.id))continue;(o?!PQr(t,r,a,s)'],
        ['peace-goals', '.filter(c=>o||e.world?.provByKey?.get?.(c)?.__countryKey===a)', '.filter(c=>s||Q4t(e,t,c,r))',
            '.filter(c=>(s||Q4t(e,t,c,r))&&!Dwa(e,c,t.id))'],
        ['remaining-targets', 'i.targetProvinceKeys=[],r++)}}', 'return{releasedProvinceIds:',
            'coopWarTargets(e);return{releasedProvinceIds:'],
        // Use the canonical theatre for formations, flights and supply.
        ['front-assignment', 'for(let n of Ve(t,a))for(let i of rt(e,e.countries.get(n))){', 'if(i.domain!=="land"||i.type==="reserve")continue;let A=Ue(e,i);',
            'if(i.domain!=="land"||i.type==="reserve"||i.assignment?.conflictId&&i.assignment.conflictId!==t.id)continue;let A=Ue(e,i);'],
        ['air-ceasefire', '!l||!o.has(s.owner)||!(', 'l.warKey===t.id||l.warKey===t.enemyKey||s.assignment?.conflictId===t.id',
            'coopAirMission(t,l,s)'],
        ['air-roster', 'let s=A.airMission;if(s&&', 's.warKey===t&&o>=s.startDay',
            'coopAirMission(a,s,A)&&o>=s.startDay'],
        ['air-target-0', 'for(let m of i){let Q=e.countries.get(m);if(Q)for(let f of rt(e,Q)){let g=f.airMission;if(!g||', 'g.warKey!==t.enemyKey',
            '!coopAirMission(t,g,f)'],
        ['air-target-1', 'for(let m of A){let Q=e.countries.get(m);if(Q)for(let f of rt(e,Q)){let g=f.airMission;if(!g||', 'g.warKey!==t.enemyKey',
            '!coopAirMission(t,g,f)'],
        ['air-view', 'for(let b of x7o(e,f.key))', 'o.push(Tn(b));for(let b of _7o(e,f.key))n.push(Tn(b))',
            'o.push(Tn(coopMissionView(g,b,f.key)));for(let b of _7o(e,f.key))n.push(Tn(coopMissionView(g,b,f.key)))'],
        ['front-supply', 'function aKa(e){', 'let t=Ve(e,"A"),r=Ve(e,"B"),a=',
            'let t=Ve(e,coopMirrored.has(e)?"B":"A"),r=Ve(e,coopMirrored.has(e)?"A":"B"),a='],
        ['front-arrows', 'function qnr(e,t,r,a=12){let o=g7(e,t),', 'n=r==="A"||r===1?1:2',
            'n=((r==="A"||r===1)!==coopMirrored.has(t))?1:2'],
        // Side labels are mirrored, but the terrain arrays remain canonical.
        ['front-field', 'if(!o||!o._contact)continue;', 'let n=DK(e,a)==="B",i=mKi(a)',
            'let n=(DK(e,a)==="B")!==coopMirrored.has(a),i=mKi(a)'],
        ['objective-progress', 'n=DK(e,t),i=new Set(Ve(t,n)),A=o&&o.tot?', 'n==="B"?1-o.att/o.tot',
            '(n==="B")!==coopMirrored.has(t)?1-o.att/o.tot'],
        // The native AI can create offers on the monthly tick or load them
        // from an earlier save. A human war uses only the co-op ledger.
        ['ai-offer', 'function H9t(e,t,{noContact:r=!1}={}){let a=Yg(e,t);', 'if(!a.ok||a.w.status==="ended")',
            'if(!a.ok||a.w.status==="ended"||gcHumanWar(e,a.w))'],
        ['ai-card', 'function uLe(e,t){let r=Yg(e,t);', 'if(!r.ok||r.w.status==="ended")',
            'if(!r.ok||r.w.status==="ended"||gcHumanWar(e,r.w))'],
        ['ai-peace', 'function Zbt(e,t,r=[]){let a=Yg(e,t);', 'if(!a.ok||!Array.isArray(r)',
            'if(!a.ok||gcHumanWar(e,a.w)||!Array.isArray(r)'],
        ['ai-terms', 'function N8r(e,t,r){let a=zbt(e,t);', 'if(!a.ok)return{ok:!1,reasonId:a.reasonId};',
            'if(!a.ok)return{ok:!1,reasonId:a.reasonId};if(gcHumanWar(e,a.w))return{ok:!1,reasonId:"use_negotiation"};'],
        ['ceasefire', 'let d=XL(i,u.addressedSide);return ', 'ce(e,d)&&e.playerControlsGovernment(d)&&!ce(e,n)',
            '(coopGovernment(e,d,true)||ce(e,d)&&e.playerControlsGovernment(d)&&!ce(e,n))'],
        ['last-province', 'if(c.length){', 'let p=M8r(e,d);',
            'if(gcLastProvince(e,d.moves))return{ok:!1,reasonId:"coop_last_province"};let p=M8r(e,d);'],
        // OPEC uses the same cartel object for every member. Read the
        // preference of the member being evaluated during the world tick.
        ['cartel-member', 'var sIt=(e,t)=>', 'o0(e,t);',
            'o0(e,t)||coopGovernment(e,t);'],
        ['cartel-stance', 'function fGo(e,t,r,a){if(sIt(e,r))return ', 'rB(t._playerStance||0,-1,1)',
            'rB(coopCartelChoice(e,t,r).stance||0,-1,1)'],
        ['cartel-vote', 'for(let l of Bqe(e,t))', 'o0(e,l)&&gJ(s.proposal,{key:l,yes:hGo(e,t,s.proposal)',
            'sIt(e,l)&&gJ(s.proposal,{key:l,yes:hGo(e,{_playerStance:coopCartelChoice(e,t,l).stance},s.proposal)'],
        ['cartel-quota', 'sIt(e,m)&&', 't._playerQuotaTarget!=null&&(M=pGo(t._playerQuotaTarget,h,y))',
            'coopCartelChoice(e,t,m).quotaTarget!=null&&(M=pGo(coopCartelChoice(e,t,m).quotaTarget,h,y))'],
        ['cartel-leader', 'let m=Wce(t,o),Q=sIt(e,o)&&', 't._playerQuotaTarget!=null',
            'coopCartelChoice(e,t,o).quotaTarget!=null'],
        ['cartel-flood', 'cIt(s)<1&&!(sIt(e,o)&&', 't._playerQuotaTarget!=null',
            'coopCartelChoice(e,t,o).quotaTarget!=null']
    ];
    const ranges = fixes.map(([label, prefix, original, replacement]) => {
        const key = prefix + original;
        const match = source.indexOf(key);
        if (match < 0 || source.indexOf(key,match+1) >= 0) throw Error('Не найдена точка подключения '+label);
        const first = match + prefix.length;
        return {first, last: first+original.length, replacement};
    }).sort((a,b)=>a.first-b.first);

    const fragments:string[] = [];
    let cursor = 0;
    for (const region of ranges) {
        if (region.first < cursor) throw Error('Пересечение изменений движка.');
        fragments.push(source.slice(cursor, region.first), region.replacement);
        cursor = region.last;
    }
    fragments.push(source.slice(cursor));
    return {bundle, assetRoot, resources, script: fragments.join('')};
}

function boot(game:string, parentPort:any) {
    const {bundle, assetRoot, resources, script} = prepare(game);
    const platform = require(join(resources, 'electron', 'simulation-node-platform.js'));
    platform.installNodeSimulationPlatform({bundle, assetRoot, parentPort});
    new Script(script, {filename: bundle}).runInThisContext();
}

module.exports = {boot, check: (game:string) => prepare(game).script.length};
