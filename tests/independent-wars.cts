// Run with the bundled Node runtime and the Geoplanetical install directory.
// The worker boots the real world. Snapshots stay in memory throughout.
const assert = require('node:assert/strict');
const {zstdDecompressSync} = require('node:zlib');
const {start} = require('../web/sim.cts');

const A = '792', B = '368', C = '364';
const seats = new Map([['0', A], ['1', C], ['2', B]]);
const reports: any[] = [];
const sim = start(process.argv[2], (_seat:string, event:any) => {
    if (event.eventId === 'war.report') reports.push(event.payload);
}, (message:string) => { throw Error(message); });

async function call(seat:string, command:string, data:any = {}) {
    const response = await sim.send(seat, command, data);
    if (!response.ok) throw Error(command + ' ' + JSON.stringify(response.error).slice(0, 1000));
    return response.payload;
}
const view = (seat:string, viewId:string, params:any = {}) =>
    call(seat, 'view.snapshot', {viewId, params});
const act = (seat:string, methodId:string, args:any[]) =>
    call(seat, 'domain.call', {methodId, args});

function reopen(snapshot:any) {
    const parts = snapshot.artifact.parts.map((part:any) => {
        if (part.compression !== 'zstd') return part;
        const bytes = Uint8Array.from(zstdDecompressSync(Buffer.from(part.bytes)));
        assert.equal(bytes.byteLength, part.rawBytes);
        return {id:part.id, bytes:bytes.buffer, rawBytes:bytes.byteLength, compression:'identity'};
    });
    return {meta:snapshot.meta, parts, formatVersion:3};
}

async function boot(day:number, savePayload?:any) {
    for (const [seat, playerKey] of seats) {
        const {status} = await call(seat, 'session.boot', {
            playerKey, seed:424242, savePayload:seat === '0' ? savePayload : undefined,
            viewSubscriptions:[{viewId:'shell'}, {viewId:'player.control'}]
        });
        const control = status.views['player.control'];
        assert.equal(control.countryKey, playerKey);
        assert.equal(control.controlsExecutive, true, playerKey);
        assert.equal(status.day, day);
        console.log('TEST seat', seat, playerKey, control.partyId, 'day', day);
    }
}

async function declare(seat:string, exclude?:number) {
    const preview = await view(seat, 'military.warDeclaration', {
        enemyKey:B, casusBelliId:'conquest', scopeId:'full_war'
    });
    assert.equal(preview.canDeclare, true);
    assert.equal(preview.defenseAuthorityKey, B);
    const province = preview.goalCandidates.find((p:any) => p.border && p.id !== exclude);
    assert.ok(province, 'A separate neighbouring goal is required');
    const args = [B, 'conquest', 'full_war', 'balanced', [province.id], null];
    const response = await act(seat, 'declareWarPlan', args);
    assert.equal(response.result, true, JSON.stringify(response.result));
    if (exclude !== undefined) assert.ok(response.coopWarNotice);
    console.log('TEST declaration', seats.get(seat), B, province.key, response.coopWarNotice || '');
    return {province:province.id, args};
}

async function checkWars(first:boolean, second:boolean) {
    const expected = new Map<string,Map<string,string>>();
    const occupied = new Map<number,string>();
    for (const key of seats.values()) expected.set(key, new Map());
    if (first) {
        expected.get(A)!.set(B, 'player:'+B);
        expected.get(B)!.set(A, 'player:'+B);
    }
    if (second) {
        expected.get(C)!.set(B, 'player:'+C);
        expected.get(B)!.set(C, 'player:'+C);
    }
    // Alternate viewpoints to catch mutation of a previously mirrored object.
    for (const seat of ['1','2','0','2','1']) {
        const key = seats.get(seat)!;
        const shell = await view(seat, 'shell');
        const rows = shell.wars.filter((w:any) => expected.has(w.counterpartyKey));
        const wanted = expected.get(key)!;
        assert.equal(rows.length, wanted.size, JSON.stringify(rows));
        for (const war of rows) {
            assert.equal(war.id, wanted.get(war.counterpartyKey));
            assert.equal(war.warKey, war.counterpartyKey);
            assert.equal(war.sideAKey, key);
            assert.equal(war.sideBKey, war.counterpartyKey);
            assert.equal(war.ended, false);
        }
        for (const [enemyKey, id] of wanted) {
            const peace = await view(seat, 'military.peace', {enemyKey, demands:[]});
            assert.equal(peace?.war?.id, id);
            assert.equal(peace.summary.counterpartyKey, enemyKey);
            assert.equal(peace.enemy.key, enemyKey);
            assert.equal(peace.playerKey, key);
            if (enemyKey === B) {
                for (const p of peace.occupied) {
                    if (occupied.has(p.id)) assert.equal(occupied.get(p.id), key, 'Duplicate claim on '+p.key);
                    occupied.set(p.id, key);
                }
            }
        }
    }
    const world = await call('0', 'coop.world', {version:-1});
    const pairs = world.wars.filter(([x,y]:string[]) => expected.has(x) && expected.has(y));
    assert.deepEqual(pairs.sort(), [...first ? [[A,B]] : [], ...second ? [[B,C]] : []].sort());
    if (first && second) console.log('TEST contested territory, eligible provinces', occupied.size);
}

async function checkFronts() {
    const defender = await view('2', 'military.war');
    for (const seat of ['0','1']) {
        const key = seats.get(seat)!;
        const attacker = await view(seat, 'military.war');
        const front = attacker.fields.find((f:any) => f.key === B);
        const opposite = defender.fields.find((f:any) => f.key === key);
        assert.ok(front && opposite, 'Missing front for '+key);
        assert.deepEqual(front.bbox, opposite.bbox);
        assert.ok(front.gw > 0 && front.gh > 0);
        assert.equal(attacker.wars[B].id, defender.wars[key].id);
        assert.equal(attacker.summaries[B].warScore + defender.summaries[key].warScore, 0);
        console.log('TEST front', key, front.gw, front.gh);
    }
}

async function advance(day:number) {
    const {status} = await call('0', 'clock.advanceDays', {days:1});
    assert.equal(status.day, day);
    console.log('TEST day', day);
}

async function offer(seat:string) {
    const {result} = await act(seat, 'proposePeace', [B, []]);
    assert.equal(result.pending, true, JSON.stringify(result));
    return result.id;
}

async function accept(offer:string, attacker:string, id:string) {
    const before = reports.length;
    const {result} = await call('2', 'coop.answer', {offer, decision:'accept'});
    assert.equal(result.accepted, true, JSON.stringify(result));
    // The native worker posts the response before draining deferred events.
    // A round trip through its FIFO guarantees delivery without a timed wait.
    await call('2', 'coop.info');
    assert.equal(reports.length, before+1);
    const rows = reports[before].coopReports;
    assert.equal(rows.length, 2);
    const byCountry = new Map<string,any>(rows);
    for (const [key, enemy] of [[attacker, B], [B, attacker]]) {
        const report = byCountry.get(key);
        assert.equal(report?.playerKey, key);
        assert.equal(report.enemyKey, enemy);
        assert.equal(report.conflictId, id);
        assert.equal(report.outcome, 'white');
        assert.ok(report.timeline.every((row:any) => row.enemyKey === enemy));
    }
    console.log('TEST peace and reports', id, [...byCountry.keys()]);
}

async function run() {
    await boot(0);
    const first = await declare('0');
    await checkWars(true, false);
    const second = await declare('1', first.province);
    assert.equal((await act('1', 'declareWarPlan', second.args)).result, false);
    await checkWars(true, true);
    await advance(1);
    await checkWars(true, true);
    const left = await offer('0'), right = await offer('1');
    assert.notEqual(left, right);
    const snapshot = await call('0', 'save.snapshot');
    assert.equal(snapshot.meta.saveVersion,'1.2.9');
    await boot(1, reopen(snapshot));
    await checkWars(true, true);
    const pending = async () => (await call('2', 'coop.info')).offers.map((o:any) => o.id).sort();
    assert.deepEqual(await pending(), [left,right].sort());
    await advance(2);
    await checkWars(true, true);
    await checkFronts();
    await accept(right, C, 'player:'+C);
    await checkWars(true, false);
    assert.deepEqual(await pending(), [left]);
    await advance(3);
    await checkWars(true, false);
    await accept(left, A, 'player:'+B);
    await checkWars(false, false);
    assert.deepEqual(await pending(), []);
    console.log('PASS independent wars, reload, separate peace and reports');
}
run().catch((error:any) => {
    console.error('FAIL', String(error.stack).split('\n').map(l => l.slice(0, 500)).join('\n'));
    process.exitCode = 1;
}).finally(() => sim.stop());
