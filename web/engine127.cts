// Geoplanetical 1.2.7, Steam build 27483098. All offsets are resolved on
// pristine bytes. No file in the Steam library is ever opened for writing.
const {join} = require('node:path');
const {readFileSync} = require('node:fs');
const {hash} = require('node:crypto');
const {Script} = require('node:vm');

const checksum = 'bc75e9e229e5c2ece7f350aa0383176d4c6a9db6bc5fd14a92fbbddb5b0a00fb';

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
        throw Error('Эта версия мода требует Geoplanetical 1.2.7, сборку 27483098. Файлы игры не изменены.');
    }
    const source = raw.toString('utf8');
    // Match only the affected instruction in the named native function.
    // The full-bundle checksum protects against an ambiguous version.
    const fixes = [
        ['runtime', '', 'var D5r=typeof self', runtimeModules()+'var D5r=typeof self'],
        ['dispatch', 'async dispatch(t,r={}){', 'switch(t){',
            'if(t==="coop.request")return coopRequest(this,r);switch(t){'],
        ['countries', 'function M1(e){let t=TWo(e,Bu);', 'return t?[t]:[]',
            'return t?coopCountries(e,t):[]'],
        ['actor', 'function oe(e,t=Bu){', 'return t===Bu?wLe(e):null',
            'return t===Bu?wLe(e):coopCountry(e,t)'],
        ['party', 'function UCe(e,t,r){let a=ub(e,t);', 'return!!a&&Ee(e,a)&&dA(a)===String(r)',
            'return!!a&&(coopOwns(e,a.key,r)||Ee(e,a)&&dA(a)===String(r))']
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
