// Geoplanetical 1.2.8, Steam build 27533061. All offsets are resolved on
// pristine bytes. No file in the Steam library is ever opened for writing.
const {join} = require('node:path');
const {readFileSync} = require('node:fs');
const {hash} = require('node:crypto');
const {Script} = require('node:vm');

const checksum = '8bf0e7fa365029b6397afc550296779d87eda99a2faa3f3292f31daf06419951';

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
        throw Error('Эта версия мода требует Geoplanetical 1.2.8, сборку 27533061. Проверьте обновления игры и запустите «Обновить.cmd» в папке мода.');
    }
    const source = raw.toString('utf8');
    // Match the affected instructions with unique surrounding context.
    // The full-bundle checksum protects against an ambiguous version.
    const fixes = [
        ['runtime', '', 'var q9r=typeof self', runtimeModules()+'var q9r=typeof self'],
        ['dispatch', 'async dispatch(t,r={}){', 'switch(t){',
            'if(t==="coop.request")return coopRequest(this,r);switch(t){'],
        ['countries', 'function G0(e){let t=MVo(e,hu);', 'return t?[t]:[]',
            'return t?coopCountries(e,t):[]'],
        ['actor', 'function oe(e,t=hu){', 'return t===hu?OWe(e):null',
            'return t===hu?OWe(e):coopCountry(e,t)'],
        ['party', 'function tke(e,t,r){let a=Gb(e,t);', 'return!!a&&de(e,a)&&mA(a)===String(r)',
            'return!!a&&(coopOwns(e,a.key,r)||de(e,a)&&mA(a)===String(r))'],
        // Keep native player and party checks local. Count other cabinets for AI scheduling
        // and for requests addressed to them, never for command authority.
        ['government', 'playerControlsGovernment(t=oe(this)){', 'return bpe(this,t)',
            'return bpe(this,t)||coopGovernment(this,t)'],
        ['decision-view', 'function uae(e){let t=[];for(let r of G0(e)){', 'let a=oe(e,r.id);',
            'if(r.id!==hu)continue;let a=oe(e,r.id);'],
        ['decision-handoff', 'function h7a(e){let t=Ep(e),', 'r=uae(e);',
            'r=coopDayActors(e,uae(e));'],
        ['defense-preview', 'return[...a.values()].map(o=>', 'e.playerControlsGovernment(o.memberKey)?',
            '(e.playerControlsGovernment(o.memberKey)||coopGovernment(e,o.memberKey,true))?'],
        ['defense-call', 'if(e.militaryCalls.set(B.id,B),A.push(B),', 'e.playerControlsGovernment(u))',
            'e.playerControlsGovernment(u)||coopGovernment(e,u,true))'],
        // Reject collisions before diplomacy, mobilization or coalition edits.
        ['declare', 'ur(e,c?.key,l.key)||', 'e.wars?.has(l.key)',
            'e.wars?.has(l.key)||!coopWarSlot(e,l.key)'],
        ['counter-declare', 'ur(e,i.key,s.key)||', 'e.wars?.has(t)',
            'e.wars?.has(t)||coopWarBusy(e,t)'],
        ['create-war', 'function Dao(e,t,r){let a=Z(e);if(!a||!t||', 'e.wars?.has(t.key)',
            'e.wars?.has(t.key)||!coopWarSlot(e,t.key)'],
        ['adopt-war', 'let n=r==="A"?"B":"A";if(', 'e.wars?.has(a.coalitions[n].principalKey)',
            'e.wars?.has(a.coalitions[n].principalKey)||coopWarBusy(e,a.coalitions[n].principalKey,false)'],
        ['join-war', 's=e.countries?.get?.(i);if(!s||', 'e.wars?.has?.(i)',
            'e.wars?.has?.(i)||coopWarBusy(e,i)'],
        // Choose the native slot before registration. All references use the assigned conflict ID.
        ['declare-identity', 'e.wars||=new Map;', 'let o={id:`player:${t.key}`,mode:"operational",sideAKey:a.key',
            'let coopSlot=coopWarSlot(e,t.key),o={id:"player:"+coopSlot,mode:"operational",sideAKey:a.key'],
        ['insert-war', 'r.aiAggressorKey&&(o._aggressor=r.aiAggressorKey),', 'e.wars.set(t.key,o)',
            'coopRegisterWar(e,t.key,o,coopSlot)'],
        ['declaration-score', 'function ulA(e,t,r,a){', 'let o=Z(e);eTe(e,o,t,r,a),t.warScore=0,Ec(e,t,o,-100),Ec(e,o,t,-100),t.warCb=r',
            'let o=Z(e),slot=coopWarSlot(e,t.key)===o.key?o:t;eTe(e,o,t,r,a),slot.warScore=0,Ec(e,t,o,-100),Ec(e,o,t,-100),slot.warCb=r'],
        ['war-defense', '_Re(e,', '"player:"+l.key,c.key,l.key,"detailed",{preview:d}',
            'g.id,c.key,l.key,"detailed",{preview:d}'],
        ['war-event', 'X(e,"war.player_declared",{warId:', '"player:"+l.key',
            'g.id'],
        ['war-cost', 'dTe(e,c.key,E,', '"player:"+l.key,r),DKe(e,c.key,f,"war_backlash","player:"+l.key,l.key)',
            'g.id,r),DKe(e,c.key,f,"war_backlash",g.id,l.key)'],
        ['war-event-sides', 'function t7a(e,t,r){if(!gu(e))return;', 'let a=o=>[...r.coalitions?.[o]?.members||[]].map(String);',
            'let flip=coopMirrored.has(r)||coopReverseOnInsert.has(r),a=o=>[...r.coalitions?.[flip?m3e(o):o]?.members||[]].map(String);'],
        ['war-federation', 'let i=[...e.wars||[]].find(([,l])=>l===n)?.[0],', 's=i!=null?e.countries.get(i):null;s&&(G_(e,s,"white",{},n),o++)',
            's=e.countries.get(n.sideBKey??i);s&&(G_(e,s,"white",{},n),o++)'],
        // The target country may also be fighting on another front.
        ['war-score-peace', 'let c=A==="A"?1:-1,u=n._score,', 'd=c*(u?u.total:s.warScore||0)',
            'd=c*coopScore(e,n)'],
        ['war-score-view', 'warScore:(', 'r._score?r._score.total:i&&i.warScore||0',
            'coopScore(e,r)'],
        ['war-score-country', '...Kt(e,c),warScore:', 'IS(c.warScore)',
            'IS(coopViewScore(e,c))'],
        ['war-score-force', 'atWar:!!t.atWar,warScore:', 'nr(t.warScore)',
            'nr(coopViewScore(e,t))'],
        // Saved decision keys are global. A player uses the local key of the same ID.
        ['peace-preview', 'function m3o(e,t){return VTe(e,', 'String(t.sourceRef.warKey||"")',
            'coopDecisionKey(e,t.sourceRef)'],
        ['peace-pending', 'function vQr(e,t){let r=', 'String(t.sourceRef.warKey||"")',
            'coopDecisionKey(e,t.sourceRef)'],
        ['peace-resolve', 'resolve(e,t,r){return p3o(e,', 'String(t.sourceRef.warKey||"")',
            'coopDecisionKey(e,t.sourceRef)'],
        ['peace-id', 'function G_(e,t,r,a,o=null){let n=t?t.key:null,', 'A=n&&e.wars?e.wars.get(n):null,i=A||(o&&o.enemyKey===n?o:null)',
            'A=o?(e.conflicts?.get(o.id)===o?o:null):n&&e.wars?e.wars.get(n):null,i=o||A'],
        ['peace-release', 'c.warScore=-c.warScore}if(', 't&&(t.warScore=0),i&&ba(e,y3e(i)),A?oM(e,A):n&&',
            'coopResetScore(e,i,t),i&&ba(e,y3e(i)),A?oM(e,A):!o&&n&&'],
        ['war-report', '', 'e._onWarEnd&&e._onWarEnd(c)',
            'gcReport(e,i,c)'],
        // Do not redistribute another conflict's occupation even on capitulation.
        ['peace-provinces', 'let s=String(i.__provKey);', '(o?!iur(t,r,a,s)',
            'if(i.__occupier&&Z8a(e,s,t.id))continue;(o?!iur(t,r,a,s)'],
        ['peace-goals', '.filter(c=>o||e.world?.provByKey?.get?.(c)?.__countryKey===a)', '.filter(c=>s||EQt(e,t,c,r))',
            '.filter(c=>(s||EQt(e,t,c,r))&&!Z8a(e,c,t.id))'],
        ['remaining-targets', 'A.targetProvinceKeys=[],r++)}}', 'return{releasedProvinceIds:',
            'coopWarTargets(e);return{releasedProvinceIds:'],
        // Use the canonical theatre for formations, flights and supply.
        ['front-assignment', 'for(let n of Ve(t,a))for(let A of at(e,e.countries.get(n))){', 'if(A.domain!=="land"||A.type==="reserve")continue;let i=He(e,A);',
            'if(A.domain!=="land"||A.type==="reserve"||A.assignment?.conflictId&&A.assignment.conflictId!==t.id)continue;let i=He(e,A);'],
        ['air-ceasefire', '!l||!o.has(s.owner)||!(', 'l.warKey===t.id||l.warKey===t.enemyKey||s.assignment?.conflictId===t.id',
            'coopAirMission(t,l,s)'],
        ['air-roster', 'let s=i.airMission;if(s&&', 's.warKey===t&&o>=s.startDay',
            'coopAirMission(a,s,i)&&o>=s.startDay'],
        ['air-target-0', 'for(let m of A){let Q=e.countries.get(m);if(Q)for(let f of at(e,Q)){let g=f.airMission;if(!g||', 'g.warKey!==t.enemyKey',
            '!coopAirMission(t,g,f)'],
        ['air-target-1', 'for(let m of i){let Q=e.countries.get(m);if(Q)for(let f of at(e,Q)){let g=f.airMission;if(!g||', 'g.warKey!==t.enemyKey',
            '!coopAirMission(t,g,f)'],
        ['air-view', 'for(let b of L3o(e,f.key))', 'o.push(Qn(b));for(let b of U3o(e,f.key))n.push(Qn(b))',
            'o.push(Qn(coopMissionView(g,b,f.key)));for(let b of U3o(e,f.key))n.push(Qn(coopMissionView(g,b,f.key)))'],
        ['front-supply', 'function Jva(e){', 'let t=Ve(e,"A"),r=Ve(e,"B"),a=',
            'let t=Ve(e,coopMirrored.has(e)?"B":"A"),r=Ve(e,coopMirrored.has(e)?"A":"B"),a='],
        ['front-arrows', 'function SXt(e,t,r,a=12){let o=b8(e,t),', 'n=r==="A"||r===1?1:2',
            'n=((r==="A"||r===1)!==coopMirrored.has(t))?1:2'],
        // Side labels are mirrored, but the terrain arrays remain canonical.
        ['front-field', 'if(!o||!o._contact)continue;', 'let n=IG(e,a)==="B",A=y5A(a)',
            'let n=(IG(e,a)==="B")!==coopMirrored.has(a),A=y5A(a)'],
        ['objective-progress', 'n=IG(e,t),A=new Set(Ve(t,n)),i=o&&o.tot?', 'n==="B"?1-o.att/o.tot',
            '(n==="B")!==coopMirrored.has(t)?1-o.att/o.tot'],
        // The native AI can create offers on the monthly tick or load them
        // from an earlier save. A human war uses only the co-op ledger.
        ['ai-offer', 'function fyt(e,t,{noContact:r=!1}={}){let a=Zf(e,t);', 'if(!a.ok||a.w.status==="ended")',
            'if(!a.ok||a.w.status==="ended"||gcHumanWar(e,a.w))'],
        ['ai-card', 'function VTe(e,t){let r=Zf(e,t);', 'if(!r.ok||r.w.status==="ended")',
            'if(!r.ok||r.w.status==="ended"||gcHumanWar(e,r.w))'],
        ['ai-peace', 'function D4t(e,t,r=[]){let a=Zf(e,t);', 'if(!a.ok||!Array.isArray(r)',
            'if(!a.ok||gcHumanWar(e,a.w)||!Array.isArray(r)'],
        ['ai-terms', 'function SQr(e,t,r){let a=R4t(e,t);', 'if(!a.ok)return{ok:!1,reasonId:a.reasonId};',
            'if(!a.ok)return{ok:!1,reasonId:a.reasonId};if(gcHumanWar(e,a.w))return{ok:!1,reasonId:"use_negotiation"};'],
        ['ceasefire', 'let d=aG(A,u.addressedSide);return ', 'de(e,d)&&e.playerControlsGovernment(d)&&!de(e,n)',
            '(coopGovernment(e,d,true)||de(e,d)&&e.playerControlsGovernment(d)&&!de(e,n))'],
        ['last-province', 'if(c.length){', 'let E=BQr(e,d);',
            'if(gcLastProvince(e,d.moves))return{ok:!1,reasonId:"coop_last_province"};let E=BQr(e,d);'],
        // OPEC uses the same cartel object for every member. Read the
        // preference of the member being evaluated during the world tick.
        ['cartel-member', 'var u8t=(e,t)=>', 'Ys(e,t);',
            'Ys(e,t)||coopGovernment(e,t);'],
        ['cartel-stance', 'function pwo(e,t,r,a){if(u8t(e,r))return ', 'gB(t._playerStance||0,-1,1)',
            'gB(coopCartelChoice(e,t,r).stance||0,-1,1)'],
        ['cartel-vote', 'for(let l of zGe(e,t))', 'Ys(e,l)&&lz(s.proposal,{key:l,yes:Qwo(e,t,s.proposal)',
            'u8t(e,l)&&lz(s.proposal,{key:l,yes:Qwo(e,{_playerStance:coopCartelChoice(e,t,l).stance},s.proposal)'],
        ['cartel-quota', 'u8t(e,m)&&', 't._playerQuotaTarget!=null&&(M=uwo(t._playerQuotaTarget,h,y))',
            'coopCartelChoice(e,t,m).quotaTarget!=null&&(M=uwo(coopCartelChoice(e,t,m).quotaTarget,h,y))'],
        ['cartel-leader', 'let m=Vie(t,o),Q=u8t(e,o)&&', 't._playerQuotaTarget!=null',
            'coopCartelChoice(e,t,o).quotaTarget!=null'],
        ['cartel-flood', 'E8t(s)<1&&!(u8t(e,o)&&', 't._playerQuotaTarget!=null',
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
