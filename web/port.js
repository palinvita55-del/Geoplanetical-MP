// One local channel per campaign. Native request numbers restart after a load.
// The bridge's sequence never restarts, so a late reply cannot reach a new map.
function connectGamePort({room, output, display, notice, onResult}) {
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

    function release(link) {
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
        if (command === 'session.shutdown') {
            deliver(link, requestId, {closed: true});
            // The room remembers a guest's exit until the host confirms it.
            if (state.live && (guest || state.link)) forward(link, command, {});
            release(link);
            return;
        }

        if (command === 'clock.pulse' && link.last) {
            const now = performance.now();
            if (!guest && state.link) link.elapsed += Math.max(0, Number(args.dtSeconds) || 0);
            if (!state.link || now < link.nextSync) {
                deliver(link, requestId, link.last);
                return;
            }
            args = {...args, dtSeconds: guest ? 0 : Math.min(link.elapsed, 0.25)};
            link.elapsed = 0;
            link.nextSync = now + (guest ? (document.hidden||state.economy ? 1050 : link.last.speedIdx===0 ? 520 : 280) : 85);
        }

        if (guest && command === 'session.boot' && args.savePayload) {
            const reason = 'В общую игру сохранения загружает ведущий. Для одиночной игры выйдите из лобби.';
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
            notice('Не удалось подключить сетевой режим. Вернитесь в меню.');
            return;
        }
        if (current) release(current);
        const link = {
            port: channel.port1, calls: new Map(), nextSync: 0, elapsed: 0,
            last: null, epoch: 0, revision: null, deciding: false
        };
        current = link;
        link.port.onmessage = ({data}) => {
            if (link === current && Number.isSafeInteger(data?.requestId)) processInput(link, data);
        };
        native.close();
        window.desktop.simulation.stop(data.id);
    }

    function receive(message) {
        const link = current;
        if (!link) return;
        if (message.type === 'event') {
            link.port.postMessage(message);
            return;
        }
        const ticket = link.calls.get(message.requestId);
        if (!ticket) return;
        link.calls.delete(message.requestId);
        const heartbeat = ticket.command === 'clock.pulse';
        if (!message.ok && heartbeat && link.last && message.error?.interrupted) {
            deliver(link, ticket.original, link.last);
            return;
        }
        const body = message.payload;
        const status = (heartbeat || ticket.command === 'clock.setSpeed') ? body : body?.status;
        if (message.ok && ticket.method === 'proposePeace' && body?.result?.pending) {
            if (ticket.replyTo && ticket.replyTo === link.revision?.id) link.revision = null;
            if (ticket.note === room().peaceNote) room().peaceNote = '';
        }
        if (status?.coop) {
            const {views, delta, ...brief} = status;
            link.last = {...brief, changed: false, delta: null};
            if (link.revision && Array.isArray(status.coop.offers) &&
                !status.coop.offers.some(card => card.received && card.id === link.revision.id)) link.revision = null;
            display(status.coop);
        }
        if (!message.ok) notice(message.error?.message || 'Ведущий отклонил действие.');
        if (ticket.original === null) {
            link.deciding = false;
            if (status) window.__geo?.getSim()?.client?.applyStatus?.(status);
            link.nextSync = 0;
        } else {
            link.port.postMessage({...message, requestId: ticket.original});
        }
        if (ticket.method === 'declareWarPlan' && body?.coopWarNotice) notice(body.coopWarNotice);
        if (body?.result) onResult(ticket.command, body.result);
    }

    return {
        receive,
        repair(){
            if(!current)return;
            // Do not resend writes. Unblock native promises that lost a reply.
            for(const [id,ticket] of current.calls){
                if(Date.now()-ticket.at<15000||ticket.command==='save.snapshot'||ticket.command==='session.boot')continue;
                current.calls.delete(id);
                if(ticket.original!=null){
                    if(ticket.command==='clock.pulse'&&current.last)deliver(current,ticket.original,current.last);
                    else deliver(current,ticket.original,null,'Ответ потерян. Проверьте результат команды.');
                }
            }
            current.deciding=[...current.calls.values()].some(ticket=>ticket.command==='coop.answer');
            current.nextSync=0;
        },
        listen(enable) {
            if (listening === enable) return;
            listening = enable;
            if (enable) window.addEventListener('message', attach, true);
            else window.removeEventListener('message', attach, true);
        },
        resume() {
            if (current) current.nextSync = 0;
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
                notice('Переговоры сейчас недоступны. Проверьте полномочия и состояние войны.');
            }
        }
    };
}
