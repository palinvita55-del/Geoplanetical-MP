// A single FIFO owns the simulation. The game may emit events before the
// response, so commands run one at a time and retain their originating seat.
const threads = require('node:worker_threads');
const engine = require('./engine127.cts');

type Job = {
    sequence: number;
    seat: string;
    operation: string;
    data: unknown;
    resolve: (value:any) => void;
    reject: (problem:Error) => void;
};

function start(game:string, onEvent:(seat:string, event:any)=>void, onFault:(message:string)=>void) {
    const worker = new threads.Worker(__filename, {
        workerData: {game}, stdout: true, stderr: true,
        resourceLimits: {maxOldGenerationSizeMb:4200}
    });
    // stdout is reserved for the launcher protocol.
    worker.stdout.pipe(process.stderr, {end:false});
    worker.stderr.pipe(process.stderr, {end:false});

    const backlog:Job[] = [];
    let running:Job | undefined;
    let counter = 0;
    let stopped:Error | undefined;

    function finish(cause:Error, unexpected:boolean) {
        if (stopped) return;
        stopped = cause;
        running?.reject(cause);
        running = undefined;
        for (const waiting of backlog.splice(0)) waiting.reject(cause);
        if (unexpected) onFault(cause.message);
    }

    function dispatch() {
        while (!stopped && !running && backlog.length) {
            const next = backlog.shift()!;
            running = next;
            const envelope = {
                type:'request', protocolVersion:2, requestId:next.sequence, sessionEpoch:0,
                command:'coop.request',
                payload:{command:next.operation, payload:next.data, id:next.seat}
            };
            try {
                worker.postMessage(envelope);
            } catch (problem:any) {
                running = undefined;
                next.reject(problem);
            }
        }
    }

    worker.on('message', (message:any) => {
        if (stopped) return;
        if (message.type === 'event') {
            onEvent(running?.seat ?? '0', message);
            return;
        }
        const job = running;
        if (!job || job.sequence !== message.requestId) return;
        running = undefined;
        job.resolve(message);
        dispatch();
    });
    worker.once('error', (error:Error) => finish(error, true));
    worker.once('exit', (code:number) => finish(Error('Симуляция завершилась с кодом '+code), true));

    function send(seat:string, operation:string, data:unknown = {}) {
        return new Promise<any>((resolve,reject) => {
            if (stopped) return reject(stopped);
            backlog.push({sequence:++counter, seat, operation, data, resolve, reject});
            dispatch();
        });
    }
    function stop() {
        finish(Error('Сессия закрыта.'), false);
        return worker.terminate();
    }
    return {send, stop};
}

if (threads.isMainThread) module.exports = {start, check:engine.check};
else engine.boot(threads.workerData.game, threads.parentPort);
