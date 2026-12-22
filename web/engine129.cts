// Geoplanetical 1.2.9, Steam build 27575788. All offsets are resolved on
// pristine bytes. No file in the Steam library is ever opened for writing.
const {join} = require('node:path');
const {readFileSync} = require('node:fs');
const {hash} = require('node:crypto');
const {Script} = require('node:vm');

const checksum = '0b0a8fb54fefd5e93ad741b1053d277c4a50c639af363ba196e9a5c8c252d1b5';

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
        throw Error('Эта версия мода требует Geoplanetical 1.2.9, сборку 27575788. Проверьте обновления игры и запустите «Обновить.cmd» в папке мода.');
    }
    const source = raw.toString('utf8');
    // Match the affected instructions with unique surrounding context.
    // The full-bundle checksum protects against an ambiguous version.
    const fixes = [
        ['runtime', '', 'var MMr=typeof self', runtimeModules()+'var MMr=typeof self'],
        ['dispatch', 'async dispatch(t,r={}){', 'switch(t){',
            'if(t==="coop.request")return coopRequest(this,r);switch(t){'],
        ['countries', 'function zs(e){let t=SAn(e,Wu);', 'return t?[t]:[]',
            'return t?coopCountries(e,t):[]'],
        ['actor', 'function re(e,t=Wu){', 'return t===Wu?kje(e):null',
            'return t===Wu?kje(e):coopCountry(e,t)'],
        ['party', 'function h_e(e,t,r){let a=Fv(e,t);', 'return!!a&&ce(e,a)&&Nn(a)===String(r)',
            'return!!a&&(coopOwns(e,a.key,r)||ce(e,a)&&Nn(a)===String(r))'],
        // Keep native player and party checks local. Count other cabinets for AI scheduling
        // and for requests addressed to them, never for command authority.
        ['government', 'playerControlsGovernment(t=re(this)){', 'return efe(this,t)',
            'return efe(this,t)||coopGovernment(this,t)'],
        ['decision-view', 'function Sne(e){let t=[];for(let r of zs(e)){', 'let a=re(e,r.id);',
            'if(r.id!==Wu)continue;let a=re(e,r.id);'],
        ['decision-handoff', 'function _Ma(e){let t=jB(e),', 'r=Sne(e);',
            'r=coopDayActors(e,Sne(e));'],
        ['defense-preview', 'return[...a.values()].map(o=>', 'e.playerControlsGovernment(o.memberKey)?',
            '(e.playerControlsGovernment(o.memberKey)||coopGovernment(e,o.memberKey,true))?'],
        ['defense-call', 'if(e.militaryCalls.set(p.id,p),i.push(p),', 'e.playerControlsGovernment(u))',
            'e.playerControlsGovernment(u)||coopGovernment(e,u,true))'],
        // Reject collisions before diplomacy, mobilization or coalition edits.
        ['declare', 'lr(e,c?.key,l.key)||', 'e.wars?.has(l.key)',
            'e.wars?.has(l.key)||!coopWarSlot(e,l.key)'],
        ['counter-declare', 'lr(e,A.key,s.key)||', 'e.wars?.has(t)',
            'e.wars?.has(t)||coopWarBusy(e,t)'],
        ['create-war', 'function kBr(e,t,r,a){if(!t||!r||', 'e.wars?.has(r.key)',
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
        ['declaration-score', 'function Umi(e,t,r,a){', 'let o=V(e);tFe(e,o,t,r,a),t.warScore=0,kc(e,t,o,-100),kc(e,o,t,-100),t.warCb=r',
            'let o=V(e),slot=coopWarSlot(e,t.key)===o.key?o:t;tFe(e,o,t,r,a),slot.warScore=0,kc(e,t,o,-100),kc(e,o,t,-100),slot.warCb=r'],
        ['war-defense', 'qDe(e,', '"player:"+l.key,c.key,l.key,"detailed",{preview:d}',
            'g.id,c.key,l.key,"detailed",{preview:d}'],
        ['war-event', 'Z(e,"war.player_declared",{warId:', '"player:"+l.key',
            'g.id'],
        ['war-cost', 'qFe(e,c.key,E,', '"player:"+l.key,r),KNe(e,c.key,f,"war_backlash","player:"+l.key,l.key)',
            'g.id,r),KNe(e,c.key,f,"war_backlash",g.id,l.key)'],
        ['war-event-sides', 'function EMa(e,t,r){if(!Ds(e))return;', 'let a=o=>[...r.coalitions?.[o]?.members||[]].map(String);',
            'let flip=coopMirrored.has(r)||coopReverseOnInsert.has(r),a=o=>[...r.coalitions?.[flip?qye(o):o]?.members||[]].map(String);'],
        ['war-federation', 'let A=[...e.wars||[]].find(([,l])=>l===n)?.[0],', 's=A!=null?e.countries.get(A):null;s&&(rK(e,s,"white",{},n),o++)',
            's=e.countries.get(n.sideBKey??A);s&&(rK(e,s,"white",{},n),o++)'],
        // The target country may also be fighting on another front.
        ['war-score-peace', 'let c=i==="A"?1:-1,u=mJ(e,n),', 'd=c*(u?u.total:s.warScore||0)',
            'd=c*(u?u.total:coopScore(e,n))'],
        ['war-score-view', 'warScore:', 'c?.total??(A?.warScore||0)*(n?-1:1)',
            'c?.total??coopScore(e,r)*(n?-1:1)'],
        ['war-score-country', '...Dt(e,c),warScore:', 'yI(c.warScore)',
            'yI(coopViewScore(e,c))'],
        ['war-score-force', 'atWar:!!t.atWar,warScore:', 'nr(t.warScore)',
            'nr(coopViewScore(e,t))'],
        // Saved decision keys are global. A player uses the local key of the same ID.
        ['peace-preview', 'function Ibo(e,t){return jFe(e,', 'String(t.sourceRef.warKey||"")',
            'coopDecisionKey(e,t.sourceRef)'],
        ['peace-pending', 'function f4r(e,t){let r=', 'String(t.sourceRef.warKey||"")',
            'coopDecisionKey(e,t.sourceRef)'],
        ['peace-resolve', 'resolve(e,t,r){return Sbo(e,', 'String(t.sourceRef.warKey||"")',
            'coopDecisionKey(e,t.sourceRef)'],
        ['peace-id', 'function rK(e,t,r,a,o=null){let n=t?t.key:null,', 'i=n&&e.wars?e.wars.get(n):null,A=i||(o&&o.enemyKey===n?o:null)',
            'i=o?(e.conflicts?.get(o.id)===o?o:null):n&&e.wars?e.wars.get(n):null,A=o||i'],
        ['peace-release', 'u.warScore=-u.warScore}if(', 't&&(t.warScore=0),A&&Ia(e,Jye(A)),i?sP(e,i):n&&',
            'coopResetScore(e,A,t),A&&Ia(e,Jye(A)),i?sP(e,i):!o&&n&&'],
        ['war-report', '', 'e._onWarEnd&&e._onWarEnd(u)',
            'gcReport(e,A,u)'],
        // Do not redistribute another conflict's occupation even on capitulation.
        ['peace-provinces', 'let s=String(A.__provKey);', '(o?!J2r(t,r,a,s)',
            'if(A.__occupier&&lMa(e,s,t.id))continue;(o?!J2r(t,r,a,s)'],
        ['peace-goals', '.filter(c=>o||e.world?.provByKey?.get?.(c)?.__countryKey===a)', '.filter(c=>s||$3t(e,t,c,r))',
            '.filter(c=>(s||$3t(e,t,c,r))&&!lMa(e,c,t.id))'],
        ['remaining-targets', 'i.targetProvinceKeys=[],r++)}}', 'return{releasedProvinceIds:',
            'coopWarTargets(e);return{releasedProvinceIds:'],
        // Use the canonical theatre for formations, flights and supply.
        ['front-assignment', 'for(let n of Ve(t,a))for(let i of rt(e,e.countries.get(n))){', 'if(i.domain!=="land"||i.type==="reserve")continue;let A=We(e,i);',
            'if(i.domain!=="land"||i.type==="reserve"||i.assignment?.conflictId&&i.assignment.conflictId!==t.id)continue;let A=We(e,i);'],
        ['air-ceasefire', '!l||!o.has(s.owner)||!(', 'l.warKey===t.id||l.warKey===t.enemyKey||s.assignment?.conflictId===t.id',
            'coopAirMission(t,l,s)'],
        ['air-roster', 'let s=A.airMission;if(s&&', 's.warKey===t&&o>=s.startDay',
            'coopAirMission(a,s,A)&&o>=s.startDay'],
        ['air-target-0', 'for(let m of i){let Q=e.countries.get(m);if(Q)for(let f of rt(e,Q)){let g=f.airMission;if(!g||', 'g.warKey!==t.enemyKey',
            '!coopAirMission(t,g,f)'],
        ['air-target-1', 'for(let m of A){let Q=e.countries.get(m);if(Q)for(let f of rt(e,Q)){let g=f.airMission;if(!g||', 'g.warKey!==t.enemyKey',
            '!coopAirMission(t,g,f)'],
        ['air-view', 'for(let b of Jbo(e,f.key))', 'o.push(Dn(b));for(let b of Zbo(e,f.key))n.push(Dn(b))',
            'o.push(Dn(coopMissionView(g,b,f.key)));for(let b of Zbo(e,f.key))n.push(Dn(coopMissionView(g,b,f.key)))'],
        ['front-supply', 'function VRa(e){', 'let t=Ve(e,"A"),r=Ve(e,"B"),a=',
            'let t=Ve(e,coopMirrored.has(e)?"B":"A"),r=Ve(e,coopMirrored.has(e)?"A":"B"),a='],
        ['front-arrows', 'function Uar(e,t,r,a=12){let o=d7(e,t),', 'n=r==="A"||r===1?1:2',
            'n=((r==="A"||r===1)!==coopMirrored.has(t))?1:2'],
        // Side labels are mirrored, but the terrain arrays remain canonical.
        ['front-field', 'if(!o||!o._contact)continue;', 'let n=oK(e,a)==="B",i=lPi(a)',
            'let n=(oK(e,a)==="B")!==coopMirrored.has(a),i=lPi(a)'],
        ['objective-progress', 'n=oK(e,t),i=new Set(Ve(t,n)),A=o&&o.tot?', 'n==="B"?1-o.att/o.tot',
            '(n==="B")!==coopMirrored.has(t)?1-o.att/o.tot'],
        // The native AI can create offers on the monthly tick or load them
        // from an earlier save. A human war uses only the co-op ledger.
        ['ai-offer', 'function z8t(e,t,{noContact:r=!1}={}){let a=Kg(e,t);', 'if(!a.ok||a.w.status==="ended")',
            'if(!a.ok||a.w.status==="ended"||gcHumanWar(e,a.w))'],
        ['ai-card', 'function jFe(e,t){let r=Kg(e,t);', 'if(!r.ok||r.w.status==="ended")',
            'if(!r.ok||r.w.status==="ended"||gcHumanWar(e,r.w))'],
        ['ai-peace', 'function t9t(e,t,r=[]){let a=Kg(e,t);', 'if(!a.ok||!Array.isArray(r)',
            'if(!a.ok||gcHumanWar(e,a.w)||!Array.isArray(r)'],
        ['ai-terms', 'function g4r(e,t,r){let a=X7t(e,t);', 'if(!a.ok)return{ok:!1,reasonId:a.reasonId};',
            'if(!a.ok)return{ok:!1,reasonId:a.reasonId};if(gcHumanWar(e,a.w))return{ok:!1,reasonId:"use_negotiation"};'],
        ['ceasefire', 'let d=bL(i,u.addressedSide);return ', 'ce(e,d)&&e.playerControlsGovernment(d)&&!ce(e,n)',
            '(coopGovernment(e,d,true)||ce(e,d)&&e.playerControlsGovernment(d)&&!ce(e,n))'],
        ['last-province', 'if(c.length){', 'let p=l4r(e,d);',
            'if(gcLastProvince(e,d.moves))return{ok:!1,reasonId:"coop_last_province"};let p=l4r(e,d);'],
        // OPEC uses the same cartel object for every member. Read the
        // preference of the member being evaluated during the world tick.
        ['cartel-member', 'var Jvt=(e,t)=>', 'al(e,t);',
            'al(e,t)||coopGovernment(e,t);'],
        ['cartel-stance', 'function TTo(e,t,r,a){if(Jvt(e,r))return ', 'zp(t._playerStance||0,-1,1)',
            'zp(coopCartelChoice(e,t,r).stance||0,-1,1)'],
        ['cartel-vote', 'for(let l of vHe(e,t))', 'al(e,l)&&VV(s.proposal,{key:l,yes:NTo(e,t,s.proposal)',
            'Jvt(e,l)&&VV(s.proposal,{key:l,yes:NTo(e,{_playerStance:coopCartelChoice(e,t,l).stance},s.proposal)'],
        ['cartel-quota', 'Jvt(e,m)&&', 't._playerQuotaTarget!=null&&(C=xTo(t._playerQuotaTarget,h,y))',
            'coopCartelChoice(e,t,m).quotaTarget!=null&&(C=xTo(coopCartelChoice(e,t,m).quotaTarget,h,y))'],
        ['cartel-leader', 'let m=Ece(t,o),Q=Jvt(e,o)&&', 't._playerQuotaTarget!=null',
            'coopCartelChoice(e,t,o).quotaTarget!=null'],
        ['cartel-flood', 'Xvt(s)<1&&!(Jvt(e,o)&&', 't._playerQuotaTarget!=null',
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
