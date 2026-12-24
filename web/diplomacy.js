// Adapter inside the installed simulation. All writes happen on its serial queue.
const GCdeals = GCagreementFactory({lifetime: 30, retryDelay: 30});

function gcGoverns(world, actor) {
    const country = world.countries.get(actor.key);
    if (!country) return false;
    const party = U_(country, actor.party);
    return Boolean(party && xfe(country, party, Vne(country, party)).controlsExecutive);
}

function gcExecutive(world, countryKey, partyId) {
    for (const seat of coopRoom(world).players.values()) {
        if (seat.observer || seat.key !== countryKey || (partyId && seat.party !== partyId)) continue;
        if (gcGoverns(world, seat)) return seat;
    }
    return undefined;
}

function gcHumanWar(world, war) {
    const room = coopSessions.get(world);
    if (!war || !room || room.players.size < 2) return false;
    const a = bBo(war, 'A'), b = bBo(war, 'B');
    return !!(a && b && a !== b && gcExecutive(world, a) && gcExecutive(world, b));
}

function gcRemoveAiOffers(world) {
    for (const war of world.wars.values()) {
        if (!gcHumanWar(world, war)) continue;
        // Keep the mod ledger, refusals and no-contact markers.
        if (war.peaceOffers?.some(item => item?.kind === U4e)) {
            war.peaceOffers = war.peaceOffers.filter(item => item?.kind !== U4e);
        }
        Sa(world, W4e(war));
    }
}

// Until the room supports changing a defeated seat in place, refuse a treaty
// that would remove a seated country. This also covers a player in opposition.
// Check the complete set of transfers, including grants to coalition allies.
function gcLastProvince(world, moves) {
    const room = coopSessions.get(world);
    if (!room || room.players.size < 2 || !moves?.length) return false;
    const transfers = new Map();
    for (const {provIds, to} of moves) {
        for (const id of provIds) transfers.set(id, to);
    }
    // Resolve the complete exchange before checking whether a seat disappears.
    const receiving = new Set(transfers.values());
    for (const seat of room.players.values()) {
        if (seat.observer || receiving.has(seat.key)) continue;
        const provinces = W5(world, seat.key);
        if (provinces.length && provinces.every(p =>
            transfers.has(p.__provId) && transfers.get(p.__provId) !== seat.key)) return true;
    }
    return false;
}

function gcCheckTreaty(world, war, author, opponent, demands) {
    const valid = Sgr(world, war, opponent, demands);
    if (!valid.ok || valid.demands.some(t => t.type === 'operation_end')) return valid;
    const terms = vgr(world, war, author, opponent, valid.demands);
    const check = f4t(world, war, author, opponent, terms);
    if (!check.ok) return check;
    const moves = check.terms.filter(t => t.type === 'territorial_transfer').map(t => ({
        to: t.toKey, provIds: t.provinceKeys.map(key => world.world.provByKey.get(key).__provId)
    }));
    return gcLastProvince(world, moves) ? GCdeals.fail('coop_last_province') : valid;
}

// Geoplanetical persists this list in its normal save format. Keep all entries
// owned by the game. Store our state under one namespaced key, even after many
// rounds. Import the pending agreement from a Coop 0.1.0 save only once.
function gcLedger(world, war, create = false) {
    const entries = war.peaceOffers;
    if (entries != null && !Array.isArray(entries)) throw Error('Неверные данные переговоров.');
    let book = entries?.find(entry => entry?.geoCoopAccord)?.geoCoopAccord;
    if (!book) {
        const previous = entries?.filter(row => typeof row?.coopId === 'string') ?? [];
        if (!create && previous.length === 0) return null;
        book = GCdeals.fresh();
        for (const row of previous) {
            book.sequence += 1;
            if (row.state === 'refused' && Number.isInteger(row.responded)) {
                book.blocked.push({key: row.from, until: row.responded + 30});
            }
            if (row.state !== 'waiting' || row.until < world.day) continue;
            const target = world.countries.get(row.to);
            if (!target || !Array.isArray(row.demands)) continue;
            const party = gcExecutive(world, row.to)?.party ?? Da(target);
            book.current = {
                id: row.coopId, author: {key: row.from, party: row.fromParty},
                recipient: {key: row.to, party}, terms: row.demands,
                opened: row.until - 30, expires: row.until + 1, counter: false
            };
        }
        war.peaceOffers = [...(entries || []).filter(row => typeof row?.coopId !== 'string'), {geoCoopAccord: book}];
    }
    if (book.schema !== 2) throw Error('Неизвестный формат соглашений.');
    GCdeals.advance(book, world.day, actor => gcGoverns(world, actor));
    return book;
}

function gcCards(world, viewer) {
    const cards = [];
    if (!gcGoverns(world, viewer)) return cards;
    for (const war of world.wars.values()) {
        const book = gcLedger(world, war);
        const card = book && GCdeals.preview(book, viewer);
        if (!card) continue;
        const land = card.demands.find(item => item.type === 'annex');
        cards.push({
            ...card,
            sender: Fn(world, world.countries.get(card.from)),
            recipient: Fn(world, world.countries.get(card.to)),
            provinces: (land?.provIds ?? []).map(id => world.world.provinces[id]?.__name || String(id))
        });
    }
    return cards;
}

// The normal domain path still handles negotiations with the AI. A human
// proposal must pass the same campaign, political and treaty checks first.
function gcProposal(world, author, command, spec) {
    const {args, replyTo} = command;
    const opponent = args[0];
    if (typeof opponent !== 'string') return GCdeals.fail('invalid_target');
    const war = world.wars.get(opponent);
    const recipient = gcExecutive(world, opponent);
    const existing = war && gcLedger(world, war);
    if (!recipient) {
        if (replyTo != null || existing?.current) return GCdeals.fail('absent');
        return null;
    }
    if (spec.id !== 'proposePeace') return GCdeals.fail('use_negotiation');
    const country = world.countries.get(author.key);
    if (!Gu(world) || !gcGoverns(world, author) || !A1(world, spec.authorityRequirement, country) ||
        !uQA(country, spec.id, args) || !spec.competencyDomains.every(domain => Re(country, domain))) {
        return GCdeals.fail('mandate');
    }
    const match = Yg(world, opponent);
    if (!match.ok || match.w !== war || match.counterpartyKey !== opponent || match.proposerKey !== author.key) {
        return GCdeals.fail('war_changed');
    }
    const validation = gcCheckTreaty(world, war, author.key, opponent, args[1] ?? []);
    if (!validation.ok) return GCdeals.fail(validation.reasonId);
    const book = existing ?? gcLedger(world, war, true);
    const result=GCdeals.publish(book, [war.id, war.startDay], world.day, author, recipient, validation.demands, replyTo);
    if(result.ok&&typeof command.note==='string')book.current.note=command.note.replace(/[\x00-\x1f]/g,' ').slice(0,240);
    return result;
}

// HD also runs on the daily tick and after annexation. The conflict may have
// left both indexes already, and the request can belong to a third country.
function gcReport(world, war, report) {
    if (typeof world._onWarEnd !== 'function') return;
    if (!coopSessions.has(world)) return world._onWarEnd(report);
    if (!war?.id || !war.sideAKey || !war.sideBKey || war.sideAKey === war.sideBKey) return;
    const sideBKey = coopStoredOpponent(war);
    const sideAKey = sideBKey === war.sideBKey ? war.sideAKey : war.sideBKey;
    const reverse = pair => pair && {...pair, p: pair.e, e: pair.p};
    const reports = [sideAKey, sideBKey].map(playerKey => {
        const enemyKey = playerKey === sideAKey ? sideBKey : sideAKey;
        const enemy = world.countries.get(enemyKey) || world.graveyard?.get(enemyKey);
        const view = {
            ...report, conflictId: war.id, sideAKey, sideBKey, playerKey, enemyKey,
            enemyName: (enemy && Fn(world, enemy)) || (enemyKey === report.enemyKey && report.enemyName) || enemyKey
        };
        // HD can reverse the result for a defender, but its log always
        // describes the conflict in the current side-A orientation.
        if (playerKey === (report.enemyKey || war.sideBKey)) {
            view.outcome = ({victory: 'defeat', defeat: 'victory'})[report.outcome] || report.outcome;
            view.cas = reverse(report.cas);
            view.support = reverse(report.support);
            if (Number.isFinite(report.warScore)) view.warScore = -report.warScore;
        }
        if (playerKey === war.sideBKey && Array.isArray(report.timeline)) {
            view.timeline = report.timeline.map(row => ({
                ...row, enemyKey, side: row.side === 'p' ? 'e' : row.side === 'e' ? 'p' : row.side
            }));
        }
        if (war.campaign && report.campaign) {
            view.campaign = {...report.campaign, leadsLimitedCampaign: ole(war, playerKey), doctrine: aZ(war, playerKey)};
        }
        return [playerKey, view];
    });
    return world._onWarEnd({coopReports: reports});
}

async function gcDecision(host, actor, request) {
    const world = host.sim;
    if (!Gu(world) || !gcGoverns(world, actor)) return GCdeals.fail('mandate');
    for (const war of world.wars.values()) {
        const book = gcLedger(world, war);
        if (!book?.current || book.current.id !== request.offer) continue;
        const result=await GCdeals.decide(book, world.day, actor, request.offer, request.decision,
            async (origin, destination, terms) => {
                const signer = gcExecutive(world, origin.key, origin.party);
                if (!signer) return GCdeals.fail('absent');
                return coopAs(host, signer, () => {
                    const counterpart = destination.key;
                    const check = Yg(world, counterpart);
                    if (!check.ok || check.w !== war || check.counterpartyKey !== counterpart ||
                        check.proposerKey !== origin.key) return GCdeals.fail('war_changed');
                    const spec = pPt.descriptor('proposePeace'), country = world.countries.get(origin.key);
                    if (!spec || !A1(world, spec.authorityRequirement, country) ||
                        !spec.competencyDomains.every(domain => Re(country, domain))) return GCdeals.fail('mandate');
                    const valid = gcCheckTreaty(world, war, origin.key, counterpart, terms);
                    if (!valid.ok) return GCdeals.fail(valid.reasonId);
                    if (!NMo(world, counterpart, valid.demands)) return GCdeals.fail('settlement');
                    return {ok: true};
                });
            });
        if(result.accepted){
            const room=coopRoom(world);
            (room.signed??=[]).unshift({...book.history.at(-1),war:war.id});
            room.signed.splice(64);
        }
        return result;
    }
    return GCdeals.fail('superseded');
}
