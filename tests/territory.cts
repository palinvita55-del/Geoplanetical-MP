// Run with the bundled Node runtime and the Geoplanetical install directory.
// Load the exact production worker in an isolated thread. No campaign, disk
// save, user profile or test endpoint in the shipped mod is required.
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {createRequire, stripTypeScriptTypes} = require('node:module');
const {dirname, join} = require('node:path');
const {compileFunction, Script} = require('node:vm');
const threads = require('node:worker_threads');

async function loadSimulation(game:string) {
    // Expose the private preparation function in this local copy only. Its
    // version check and all production substitutions must succeed unchanged.
    const file = require.resolve('../web/engine129.cts');
    const source = stripTypeScriptTypes(readFileSync(file, 'utf8'));
    const load = compileFunction(source+'\nreturn prepare;', ['module','require','__dirname'], {filename:file});
    const prepare = load({}, createRequire(file), dirname(file));
    const {script, bundle, assetRoot, resources} = prepare(game);
    const point = 'var MMr=typeof self';
    const index = script.indexOf(point);
    assert.ok(index >= 0 && script.lastIndexOf(point) === index);
    const probe = 'globalThis.__territoryProbe={register:UUn,occupy:TC,eligible:uL,'+
        'capitulated:cL,terms:Rle,validate:eht,release:srr,mirror:coopMirror};\n';
    const platform = require(join(resources, 'electron', 'simulation-node-platform.js'));
    platform.installNodeSimulationPlatform({bundle, assetRoot, parentPort:threads.parentPort});
    const worker = new Script(script.slice(0,index)+probe+script.slice(index), {filename:bundle});
    await worker.runInThisContext();
    const api = (globalThis as any).__territoryProbe;
    delete (globalThis as any).__territoryProbe;
    assert.ok(api, 'Worker did not reach the temporary probe');
    return api;
}

function check(api:any, reversed:boolean) {
    const A = '792', B = '368', C = '364';
    const keys = ['border','capital','interior'];
    const provinces = keys.map((key,id) => ({
        __provId:id, __provKey:key, __countryKey:B, __isCapital:key==='capital', __occupier:null
    }));
    const sim = {
        day:3, world:{provinces, provByKey:new Map(provinces.map(p => [p.__provKey,p]))},
        countries:new Map([A,B,C].map(key => [key,{key}])),
        formations:new Map([['guard',{owner:B,domain:'land',type:'infantry',manpowerK:1}]]),
        conflicts:new Map(), wars:new Map()
    };
    const war = (a:string,b:string,attacker:string) => {
        const goals = [{type:'territorial', actorKey:attacker, beneficiaryKey:attacker,
            targetCountryKey:B, targetProvinceKeys:[...keys], status:'active'}];
        const state = api.register({
            id:'player:'+b, mode:'operational', sideAKey:a, sideBKey:b, aggressorKey:attacker,
            occupied:new Set(), lost:new Set(), enemyKey:b,
            warGoals:attacker===a ? {A:goals,B:[]} : {A:[],B:goals}
        });
        sim.wars.set(b,state);
        sim.conflicts.set(state.id,state);
        return state;
    };
    const ordinary = war(A,B,A), flipped = war(B,C,C);
    const [neighbour,current] = reversed ? [ordinary,flipped] : [flipped,ordinary];
    const first = neighbour.aggressorKey, winner = current.aggressorKey;
    const eligible = (w:any) => api.eligible(sim,w,w.aggressorKey,B).map((p:any) => p.key).sort();
    const verifyTerms = (expected:string[]) => {
        const terms = api.terms(sim,current,winner,B);
        assert.deepEqual(terms,[{type:'territorial_transfer',fromKey:B,toKey:winner,provinceKeys:expected}]);
        const valid = api.validate(sim,current,winner,B,terms);
        assert.equal(valid.ok,true);
        assert.equal(valid.totalAnnexation,false);
        const conflicting = [{...terms[0],provinceKeys:['border',...expected]}];
        const invalid = api.validate(sim,current,winner,B,conflicting);
        assert.equal(invalid.ok,false);
        assert.equal(invalid.reasonId,'territory');
    };

    assert.ok(api.occupy(sim,neighbour,'border',first).ok);
    const duplicate = api.occupy(sim,current,'border',winner);
    assert.equal(duplicate.ok,false);
    assert.equal(duplicate.reasonId,'claimed');
    assert.equal(duplicate.claim.conflictId,neighbour.id);
    assert.equal(api.occupy(sim,current,'border',null).reasonId,'foreign_claim');
    assert.equal(provinces[0].__occupier,first);
    assert.equal(current.occupationCredit.border,undefined);
    assert.ok(api.occupy(sim,current,'capital',winner).ok);
    assert.equal(api.capitulated(sim,current,B,winner),false);
    assert.deepEqual(eligible(neighbour),['border']);
    assert.deepEqual(eligible(current),['capital']);
    verifyTerms(['capital']);

    // With no defending units and the capital held, the engine relaxes
    // occupation requirements on unoccupied claims, never on a foreign claim.
    sim.formations.clear();
    assert.equal(api.capitulated(sim,current,B,winner),true);
    assert.equal(api.capitulated(sim,neighbour,B,first),false);
    assert.deepEqual(eligible(current),['capital','interior']);
    verifyTerms(['capital','interior']);
    if (reversed) {
        api.mirror(sim,current);
        assert.equal(current.sideAKey,winner);
        assert.deepEqual(eligible(current),['capital','interior']);
        verifyTerms(['capital','interior']);
        api.mirror(sim,current);
    }
    api.release(sim,current);
    assert.equal(provinces[1].__occupier,null);
    assert.equal(provinces[0].__occupier,first);
    assert.equal(neighbour.occupationCredit.border,first);
    assert.deepEqual(eligible(neighbour),['border']);
    api.release(sim,neighbour);
    assert.equal(provinces[0].__occupier,null);
    assert.ok(api.occupy(sim,current,'border',winner).ok);
    assert.equal(provinces[0].__occupier,winner);
}

if (threads.isMainThread) {
    const worker = new threads.Worker(__filename,{workerData:process.argv[2]});
    let passed = false;
    worker.on('message',(event:any) => { if (event === 'territory-ok') passed = true; });
    worker.on('error',(error:Error) => { console.error(error.message); process.exitCode = 1; });
    worker.on('exit',(code:number) => {
        if (code !== 0 || !passed) process.exitCode = 1;
        else console.log('PASS competing occupations, capitulation, treaty validation and release in both orientations');
    });
} else {
    loadSimulation(threads.workerData).then(api => {
        check(api,false);
        check(api,true);
        threads.parentPort.postMessage('territory-ok');
    }).catch((error:any) => {
        console.error('FAIL',String(error.stack).split('\n').map(l => l.slice(0,400)).join('\n'));
        process.exitCode = 1;
    }).finally(() => threads.parentPort.close());
}
