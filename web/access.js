'use strict';

// Pure rules shared by the host gateway and the simulation adapter. The
// connection supplies the seat. A request can never supply its own role.
module.exports = function createAccessPolicy() {
    const permissions = new Map([
        ['session.boot', 'enter'],
        ['session.shutdown', 'leave'],
        ['view.snapshot', 'member'],
        ['view.subscribe', 'member'],
        ['domain.call', 'member'],
        ['coop.info', 'member'],
        ['coop.answer', 'member'],
        ['clock.pulse', 'member'],
        ['clock.setSpeed', 'clock'],
        ['clock.advanceDays', 'clock'],
        ['save.snapshot', 'member']
    ]);

    // Commands without a government requirement are closed by default.
    // These are normal UI operations with their own in-engine scope checks.
    const personal = new Set(['applyPlayerAction', 'reviewIntelligenceCases', 'customizePerson']);
    const roles = new Set([
        'party', 'office', 'cabinet', 'executive', 'power',
        'contest-office', 'argument-office', 'decision-assignee'
    ]);

    function route({host, seated, active, observer}, command, body) {
        const scope = permissions.get(command);
        if (!scope) return 'unknown';
        if (scope === 'leave') return 'allow';
        if (!active && !host) return 'loading';
        if (scope === 'enter') {
            if (host) return 'allow';
            if (body?.savePayload != null) return 'owner';
            if (typeof body?.playerKey !== 'string' || !/^[\w.-]{1,48}$/.test(body.playerKey)) return 'country';
            const party = body.playerControl?.partyId;
            if (party != null && (typeof party !== 'string' || !party || party.length > 128)) return 'party';
            const views = body.viewSubscriptions;
            if (views != null && (!Array.isArray(views) || views.length > 64)) return 'views';
            return 'allow';
        }
        if (!seated || !active) return 'seat';
        if (observer && ['domain.call','coop.answer','save.snapshot'].includes(command)) return 'observer';
        if (scope === 'clock' && !host) {
            if(observer)return 'observer';
            if(command!=='clock.setSpeed')return 'owner';
            // Opening a dialog or loading a save must not pause the room.
            if(body?.manual!==true)return 'read-clock';
            return Number.isInteger(body.speedIdx)&&body.speedIdx>=0&&body.speedIdx<=3?'pause':'unknown';
        }
        return 'allow';
    }

    function permits(descriptor, args) {
        if (!descriptor || descriptor.internal !== false || !Array.isArray(args)) return false;
        const requirement = descriptor.authorityRequirement?.kind;
        return requirement === 'none' ? personal.has(descriptor.id) : roles.has(requirement);
    }

    return Object.freeze({route, permits});
};
