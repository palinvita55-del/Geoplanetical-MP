'use strict';

// One compact, serializable negotiation per war. The game adapter decides
// eligibility and applies the terms. This module has no game or network API.
module.exports = function createAgreementBook(rules) {
    const {lifetime, retryDelay} = rules;
    if (![lifetime, retryDelay].every(value => Number.isSafeInteger(value) && value > 0)) {
        throw new RangeError('Некорректный срок переговоров.');
    }
    const fail = (reasonId, detail = {}) => ({ok: false, reasonId, ...detail});
    const same = (a, b) => a.key === b.key && a.party === b.party;
    const clone = terms => terms.map(term => term.provIds
        ? {...term, provIds: Array.from(term.provIds)} : {...term});

    function fresh() {
        return {schema: 2, sequence: 0, current: null, blocked: [], history: []};
    }

    function close(book, day, outcome) {
        const {id, author, recipient} = book.current;
        book.history.push({id, day, outcome, from: author.key, to: recipient.key,terms:clone(book.current.terms),note:book.current.note||''});
        if (book.history.length > 12) book.history.shift();
        book.current = null;
    }

    function advance(book, day, inOffice) {
        const proposal = book.current;
        if (proposal) {
            if (day >= proposal.expires) close(book, day, 'expired');
            else if (!inOffice(proposal.author) || !inOffice(proposal.recipient)) {
                close(book, day, 'mandate-ended');
            }
        }
        if (book.blocked.some(rule => day >= rule.until)) {
            book.blocked = book.blocked.filter(rule => rule.until > day);
        }
    }

    function preview(book, actor) {
        const p = book.current;
        if (!p || !(same(actor, p.author) || same(actor, p.recipient))) return null;
        return {
            id: p.id, from: p.author.key, to: p.recipient.key,
            until: p.expires - 1, received: same(actor, p.recipient),
            history:book.history.slice(-8),note:p.note||'',demands: clone(p.terms), revision: book.sequence, counter: p.counter
        };
    }

    function publish(book, warId, day, author, recipient, terms, replaces) {
        if (author.key === recipient.key || !author.party || !recipient.party) return fail('mandate');
        const prior = book.current;
        if (replaces != null) {
            if (!prior || replaces !== prior.id) return fail('superseded');
            if (!same(author, prior.recipient) || !same(recipient, prior.author)) return fail('wrong_side');
        } else if (prior) return fail('pending');

        const wait = book.blocked.find(rule => rule.key === author.key && rule.until > day);
        if (wait) return fail('cooldown', {until: wait.until});
        const token = JSON.stringify([warId, day, book.sequence + 1, author.key, recipient.key]);
        const next = {
            id: token, author: {key: author.key, party: author.party},
            recipient: {key: recipient.key, party: recipient.party},
            opened: day, expires: day + lifetime, counter: Boolean(prior), terms: clone(terms)
        };
        // Finish validating the replacement before changing the old draft.
        if (prior) close(book, day, 'countered');
        book.sequence += 1;
        book.current = next;
        return {ok: true, pending: true, id: token, counter: next.counter};
    }

    async function decide(book, day, actor, token, action, settle) {
        const draft = book.current;
        if (!draft || draft.id !== token) return fail('superseded');
        if (day >= draft.expires) {
            close(book, day, 'expired');
            return fail('expired');
        }
        if (action === 'withdraw' && same(actor, draft.author)) {
            close(book, day, 'withdrawn');
            return {ok: true, accepted: false, withdrawn: true};
        }
        if (!same(actor, draft.recipient)) return fail('wrong_side');
        if (action === 'refuse') {
            book.blocked = book.blocked.filter(rule => rule.key !== draft.author.key);
            book.blocked.push({key: draft.author.key, until: day + retryDelay});
            close(book, day, 'refused');
            return {ok: true, accepted: false};
        }
        if (action !== 'accept') return fail('decision');
        // The simulation worker serializes all requests. A failed native
        // validation must leave the offer available for revision or withdrawal.
        const result = await settle(draft.author, draft.recipient, clone(draft.terms));
        if (!result.ok) return result;
        close(book, day, 'signed');
        return {ok: true, accepted: true};
    }

    return Object.freeze({fresh, advance, publish, preview, decide, fail});
};
