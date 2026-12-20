// One local channel per campaign. Native request numbers restart after a load.
// The bridge's sequence never restarts, so a late reply cannot reach a new map.
function connectGamePort({room, output, display, notice, onResult, translate=s=>s}) {
    let current = null;
    let sequence = 0;
    let listening = false;
    const channelType = 'geo-simulation-port';

    function deliver(link, requestId, payload, error) {
        const response = {
            type: 'response', requestId, protocolVersion: 2,
            sessionEpoch: link.last?.sessionEpoch ?? link.epoch,
            commitRevision: link.last?.commitRevision ?? 0,
            ok: !error
        };
        if (error) response.error = {message: error};
        else response.payload = payload;
        link.port.postMessage(response);
    }

    function forward(link, command, payload, original = null) {
        const requestId = ++sequence;
        link.calls.set(requestId, {command, original, at:Date.now(), method:payload?.methodId,
            note:payload?.note, replyTo:payload?.replyTo});
        output({kind: 'game', msg: {command, requestId, payload}});
    }

    function older(status, previous) {
        if (!status || !previous) return false;
        for (const [a,b] of [[status.sessionEpoch, previous.sessionEpoch], [status.day, previous.day],
            [status.coop?.version, previous.coop?.version], [status.commitRevision, previous.commitRevision]]) {
            if (Number.isFinite(a) && Number.isFinite(b) && a !== b) return a < b;
        }
        return false;
    }

    function remember(link, status) {
        const {views, delta, ...brief} = status;
        link.last = {...brief, changed:false, delta:null};
        if (link.revision && Array.isArray(status.coop.offers) &&
            !status.coop.offers.some(card => card.received && card.id === link.revision.id)) link.revision = null;
        display(status.coop);
    }

    // Native replies are already delivered by MessagePort in FIFO order.
    // For pushes and panel decisions we post a local marker on the same port.
    // Hold later replies (including cached pulses) until this marker is applied.
    function postStatus(link, status, decision = false) {
        const id = ++sequence;
        link.frame = {id, status, decision, round:room().round, mode:room().mode};
        link.port.postMessage({type:'coop-day',id});
    }
    function drain(link) {
        while (link === current && !link.frame && link.after.length) link.after.shift()();
        syncClock(link);
    }
    function applyFrame(link, id) {
        const frame = link.frame;
        if (current !== link || frame?.id !== id) return;
        try {
            const state = room();
            if (!state.link || !state.live || state.mode !== frame.mode || state.round !== frame.round) return;
            const sim = window.__geo?.getSim?.(), client = sim?.client;
            if (!client || client.closed || client.failure || sim.failure || sim.status?.fault) return;
            if (older(frame.status, sim.status)) return;
            try {
                client.applyStatus(frame.status);
            } catch {
                // A filtered follow-up may omit the views which failed here.
                // Keep the last good brief and wait for a fresh server baseline.
                link.recovering = state.mode === 'join';
                if (!link.recovering) link.nextSync = 0;
                output({kind:'resync'});
                return;
            }
            if (current === link && link.frame === frame) remember(link, frame.status);
        } finally {
            if (link.frame === frame) {
                if (frame.decision) link.deciding = false;
                link.frame = null;
                drain(link);
            }
        }
    }

    // The port receives a packet before the game's client processes it. Only
    // acknowledge the day once applyStatus has installed the views and clock.
    function syncClock(link) {
        if (link !== current || !link.last || link.frame || link.recovering) return;
        const state = room();
        if (!state.link || !state.live) return;
        const tick = link.last.coop?.syncTick;
        const waiting = state.mode === 'join' && typeof tick === 'string' && tick && link.ack !== tick && link.oldTick !== tick;
        if (!waiting && !link.pull) return;
        const sim = window.__geo?.getSim?.();
        const client = sim?.client;
        if (client?.closed || client?.failure || sim?.failure || sim?.status?.fault) return;
        if (!client || !sim.status?.coop) {
            // During boot the first status can arrive before getSim is exposed.
            if (!link.timer) link.timer = setTimeout(() => {
                link.timer = null;
                syncClock(link);
            }, 100);
            return;
        }
        if (waiting) {
            if (link.client !== client) {
                link.offStatus?.();
                link.client = client;
                // The native status event also fires while the window is hidden.
                link.offStatus = client.on('status', () => syncClock(link));
            }
            if (sim.status.coop.syncTick === tick && sim.day === link.last.day && Number.isInteger(sim.day)) {
                link.ack = tick;
                output({kind:'day-ready', day:sim.day, tick});
            }
        }
        if (!link.pull || link.pulling) return;
        for (const call of link.calls.values()) {
            if (call.command === 'clock.pulse' || call.command === 'clock.setSpeed') return;
        }
        // Use the native request queue so refreshes are ordered with in-flight
        // port replies. A burst of notifications needs at most one follow-up.
        link.pull = false;
        const pull = link.pulling = {generation:link.generation};
        client.request('clock.pulse', {dtSeconds:0, syncPull:true}).then(status => {
            if (current === link && pull.generation === link.generation && !link.recovering &&
                !client.closed && window.__geo?.getSim?.() === sim &&
                status?.coop && !older(status, sim.status)) client.applyStatus(status);
        }).catch(() => {
            if (current === link) link.nextSync = 0;
        }).finally(() => {
            link.pulling = false;
            syncClock(link);
        });
    }

    function release(link) {
        if (link.timer) clearTimeout(link.timer);
        link.frame = null;
        link.after.length = 0;
        link.offStatus?.();
        link.calls.clear();
        link.port.onmessage = null;
        link.port.close();
        if (current === link) {
            current = null;
            display(null);
        }
    }

    function processInput(link, input) {
        const {command, requestId} = input;
        const state = room();
        const guest = state.mode === 'join';
        let args = input.payload ?? {};
        if (input.sessionEpoch != null) link.epoch = input.sessionEpoch;
        if (link.frame && (command === 'clock.pulse' || command === 'clock.setSpeed' && args.manual !== true)) {
            link.after.push(()=>processInput(link,input));
            return;
        }
        if (command === 'session.shutdown') {
            deliver(link, requestId, {closed: true});
            // The room remembers a guest's exit until the host confirms it.
            if (state.live && (guest || state.link)) forward(link, command, {});
            release(link);
            return;
        }

        if (guest && command === 'clock.setSpeed' && link.last) {
            // Space, the pause button and speed keys are manual. Opening a
            // dialog or loading the map must never stop the shared campaign.
            if (args.manual !== true || !state.link) {
                deliver(link, requestId, link.last);
                return;
            }
            if (args.speedIdx > 0 && link.last.speedIdx > 0 && args.speedIdx !== link.last.speedIdx) {
                notice(translate('Скорость выбирает ведущий. Пробел ставит игру на паузу и снимает её.'));
            }
        }
        if (command === 'clock.pulse' && link.last) {
            const now = performance.now();
            const forced = args.syncPull === true && link.pulling;
            // A native request may have waited behind a save across a reconnect.
            // Scope the reply to the connection which actually dispatched it.
            if (forced) forced.generation = link.generation;
            if (!guest && state.link && !forced) link.elapsed += Math.max(0, Number(args.dtSeconds) || 0);
            if (!state.link || (!forced && (link.pulling || now < link.nextSync))) {
                deliver(link, requestId, link.last);
                return;
            }
            args = forced ? {dtSeconds:0} : {...args, dtSeconds: guest ? 0 : Math.min(link.elapsed, 0.25)};
            if (!forced) link.elapsed = 0;
            link.nextSync = now + (guest ? (document.hidden||state.economy ? 1050 : link.last.speedIdx===0 ? 520 : 280) : 85);
        }

        if (guest && command === 'session.boot' && args.savePayload) {
            const reason = translate('В общую игру сохранения загружает ведущий. Для одиночной игры выйдите из лобби.');
            notice(reason);
            deliver(link, requestId, null, reason);
            return;
        }
        if (command === 'save.snapshot') args = {};
        if (command === 'domain.call' && args.methodId === 'proposePeace') {
            if(state.peaceNote)args={...args,note:state.peaceNote};
            const other = String(args.args?.[0]);
            const draft = link.revision;
            if (draft && (!draft.dialog || draft.dialog !== window.__geo?.ui?._peaceDeal ||
                draft.dialog.key !== other || draft.country !== other)) link.revision = null;
            if (link.revision) {
                // A vote or a validation error may require the same counteroffer
                // to be submitted again while the original is still pending.
                args = {...args, replyTo: link.revision.id};
            }
        }
        forward(link, command, args, requestId);
    }

    function attach(event) {
        const data = event.data;
        if (!data || data.type !== channelType || event.source !== globalThis) return;
        if (typeof data.id !== 'string' || event.ports.length !== 1) return;
        const state = room();
        if (state.mode === 'off') return;
        const native = event.ports[0];
        const channel = new MessageChannel();
        // Substitute only the port of this single startup event. Keep the
        // original event, origin and game-generated id. No synthetic broadcasts.
        const bound = Reflect.defineProperty(event, 'ports', {
            value: Object.freeze([channel.port2]), configurable: true
        });
        if (!bound) {
            channel.port1.close();
            channel.port2.close();
            notice(translate('Не удалось подключить сетевой режим. Вернитесь в меню.'));
            return;
        }
        if (current) release(current);
        const link = {
            port: channel.port1, calls: new Map(), nextSync: 0, elapsed: 0,
            last: null, epoch: 0, revision: null, deciding: false,
            pull: false, pulling: false, ack: null, oldTick: null,
            generation: 0, frame: null, after: [], recovering: false
        };
        // Consume markers before the native listener sees them.
        channel.port2.addEventListener('message', event => {
            if (event.data?.type !== 'coop-day') return;
            event.stopImmediatePropagation();
            applyFrame(link,event.data.id);
        });
        current = link;
        link.port.onmessage = ({data}) => {
            if (link === current && Number.isSafeInteger(data?.requestId)) processInput(link, data);
        };
        native.close();
        window.desktop.simulation.stop(data.id);
    }

    function receive(message, generation=current?.generation) {
        const link = current;
        if (!link) return;
        if (link.frame) {
            link.after.push(()=>receive(message,generation));
            return;
        }
        if (message.type === 'event') {
            if (generation === link.generation) link.port.postMessage(message);
            return;
        }
        const ticket = link.calls.get(message.requestId);
        if (!ticket) return;
        link.calls.delete(message.requestId);
        const heartbeat = ticket.command === 'clock.pulse';
        if (!message.ok && heartbeat && link.last && message.error?.interrupted) {
            deliver(link, ticket.original, link.last);
            syncClock(link);
            return;
        }
        const body = message.payload;
        const direct = heartbeat || ticket.command === 'clock.setSpeed';
        let status = direct ? body : body?.status;
        const stale = generation !== link.generation || link.recovering;
        if (status?.coop && link.last && (stale || older(status, link.last))) {
            status = link.last;
            message = {...message, sessionEpoch:status.sessionEpoch, commitRevision:status.commitRevision,
                payload:direct ? status : {...body,status}};
        }
        if (message.ok && ticket.method === 'proposePeace' && body?.result?.pending) {
            if (ticket.replyTo && ticket.replyTo === link.revision?.id) link.revision = null;
            if (ticket.note === room().peaceNote) room().peaceNote = '';
        }
        if (!message.ok) {
            const reason=translate(message.error?.message || 'Ведущий отклонил действие.');
            notice(reason);
            if(message.error)message={...message,error:{...message.error,message:reason}};
        }
        if (ticket.original === null) {
            if (status?.coop && !stale && status !== link.last) postStatus(link, status, true);
            else link.deciding = false;
            link.nextSync = 0;
        } else {
            if (status?.coop && status !== link.last) remember(link, status);
            link.port.postMessage({...message, requestId: ticket.original});
        }
        if (ticket.method === 'declareWarPlan' && body?.coopWarNotice) notice(translate(body.coopWarNotice));
        if (body?.result) onResult(ticket.command, body.result);
        syncClock(link);
    }

    function pushClock(status, generation = current?.generation) {
        const link = current, state = room();
        if (!link?.last || generation !== link.generation || link.recovering || state.mode !== 'join' || !state.link || !state.live ||
            !status?.coop?.syncTick || status.coop.syncTick === link.oldTick || older(status, link.last) ||
            status.sessionEpoch !== link.last.sessionEpoch ||
            status.coop.key !== link.last.coop?.key || status.coop.party !== link.last.coop?.party) return;
        if (link.frame) {
            link.after.push(()=>pushClock(status,generation));
            return;
        }
        link.pull = false;
        link.nextSync = performance.now() + (document.hidden || state.economy ? 1050 : status.speedIdx===0 ? 520 : 280);
        postStatus(link, status);
    }
    return {
        receive,pushClock,
        pullClock(retry = false) {
            if (!current) return;
            if (current.recovering) {
                if(retry)output({kind:'resync'});
                return;
            }
            if (retry) current.ack = null;
            current.pull = true;
            syncClock(current);
        },
        repair(){
            if(!current)return;
            if(current.recovering){current.recovering=false;current.pull=true}
            // Do not resend writes. Unblock native promises that lost a reply.
            for(const [id,ticket] of current.calls){
                if(Date.now()-ticket.at<15000||ticket.command==='save.snapshot'||ticket.command==='session.boot')continue;
                current.calls.delete(id);
                if(ticket.original!=null){
                    if(ticket.command==='clock.pulse'&&current.last)deliver(current,ticket.original,current.last);
                    else deliver(current,ticket.original,null,translate('Ответ потерян. Проверьте результат команды.'));
                }
            }
            current.deciding=[...current.calls.values()].some(ticket=>ticket.command==='coop.answer');
            current.nextSync=0;
            syncClock(current);
        },
        listen(enable) {
            if (listening === enable) return;
            listening = enable;
            if (enable) window.addEventListener('message', attach, true);
            else window.removeEventListener('message', attach, true);
        },
        resume() {
            if (!current) return;
            current.generation++;
            if (current.frame?.decision) current.deciding = false;
            current.frame = null;
            current.recovering = false;
            current.oldTick = current.last?.coop?.syncTick;
            current.nextSync = 0;
            current.pull = true;
            drain(current);
        },
        answer(id, decision) {
            if (!current || current.deciding || !room().link) return;
            current.deciding = true;
            forward(current, 'coop.answer', {offer: id, decision});
        },
        async counter(card) {
            const link = current;
            if (!link || link.deciding || !room().link) return;
            const draft = {id: card.id, country: card.from, dialog: null};
            link.revision = draft;
            try {
                await window.__geo.ui.openPeaceDeal(card.from);
                if (current !== link || link.revision !== draft) return;
                draft.dialog = window.__geo.ui._peaceDeal;
                if (draft.dialog?.key !== card.from) throw Error();
            } catch {
                if (current !== link || link.revision !== draft) return;
                link.revision = null;
                notice(translate('Переговоры сейчас недоступны. Проверьте полномочия и состояние войны.'));
            }
        }
    };
}
