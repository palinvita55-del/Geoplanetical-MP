// Adapter inside the installed simulation. All writes happen on its serial queue.
const GCdeals = GCagreementFactory({lifetime: 30, retryDelay: 30});

function gcGoverns(world, actor) {
    const country = world.countries.get(actor.key);
    if (!country) return false;
    const party = oR(country, actor.party);
    return Boolean(party && lBe(country, party, ore(country, party)).controlsExecutive);
}

function gcExecutive(world, countryKey, partyId) {
    for (const seat of coopRoom(world).players.values()) {
        if (seat.observer || seat.key !== countryKey || (partyId && seat.party !== partyId)) continue;
        if (gcGoverns(world, seat)) return seat;
    }
    return undefined;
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
            const party = gcExecutive(world, row.to)?.party ?? jt(target);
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
            sender: fn(world, world.countries.get(card.from)),
            recipient: fn(world, world.countries.get(card.to)),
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
    if (!Au(world) || !gcGoverns(world, author) || !Id(world, spec.authorityRequirement, country) ||
        !mJA(country, spec.id, args) || !spec.competencyDomains.every(domain => Ue(country, domain))) {
        return GCdeals.fail('mandate');
    }
    const match = Mf(world, opponent);
    if (!match.ok || match.w !== war || match.counterpartyKey !== opponent || match.proposerKey !== author.key) {
        return GCdeals.fail('war_changed');
    }
    const validation = xlr(world, war, opponent, args[1] ?? []);
    if (!validation.ok) return GCdeals.fail(validation.reasonId);
    const book = existing ?? gcLedger(world, war, true);
    const result=GCdeals.publish(book, [war.id, war.startDay], world.day, author, recipient, validation.demands, replyTo);
    if(result.ok&&typeof command.note==='string')book.current.note=command.note.replace(/[\x00-\x1f]/g,' ').slice(0,240);
    return result;
}

async function gcDecision(host, actor, request) {
    const world = host.sim;
    if (!Au(world) || !gcGoverns(world, actor)) return GCdeals.fail('mandate');
    for (const war of world.wars.values()) {
        const book = gcLedger(world, war);
        if (!book?.current || book.current.id !== request.offer) continue;
        const result=await GCdeals.decide(book, world.day, actor, request.offer, request.decision,
            async (origin, destination, terms) => {
                const signer = gcExecutive(world, origin.key, origin.party);
                if (!signer) return GCdeals.fail('absent');
                return coopAs(host, signer, () => {
                    const counterpart = destination.key;
                    const check = Mf(world, counterpart);
                    if (!check.ok || check.w !== war || check.counterpartyKey !== counterpart ||
                        check.proposerKey !== origin.key) return GCdeals.fail('war_changed');
                    const valid = xlr(world, war, counterpart, terms);
                    if (!valid.ok) return GCdeals.fail(valid.reasonId);
                    if (!hpo(world, counterpart, valid.demands)) return GCdeals.fail('settlement');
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
