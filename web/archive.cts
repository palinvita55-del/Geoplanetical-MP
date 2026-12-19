// A single FIFO owns background archive work for this process. A submitted
// message is cloned (or transferred) immediately, before the next game action.
const {Worker, parentPort, workerData, isMainThread}=require('node:worker_threads');
const path=require('node:path');
type Task={resolve:(value:any)=>void,reject:(err:Error)=>void};
type Queue={worker:any,tasks:Map<number,Task>};
let queue:Queue|undefined,serial=0;
const writes=new Map<string,number>();
function directory(folder:string){
    const resolved=path.resolve(folder);
    return process.platform==='win32'?resolved.toLowerCase():resolved;
}
function ensureIdle(folder:string){
    if(writes.has(directory(folder)))throw Error('Дождитесь записи контрольной точки.');
}
function start():Queue{
    const worker=new Worker(__filename,{workerData:{archive:true}});
    const tasks=new Map<number,Task>();
    worker.on('message',({id,result,error}:any)=>{
        const job=tasks.get(id);
        if(!job)return;
        tasks.delete(id);
        if(!tasks.size)worker.unref();
        if(error)job.reject(error);
        else job.resolve(result);
    });
    function stop(error:Error){
        if(queue?.worker===worker)queue=undefined;
        for(const job of tasks.values())job.reject(error);
        tasks.clear();
    }
    worker.once('error',stop);
    worker.once('exit',(code:number)=>stop(Error('Поток архива завершился с кодом '+code)));
    return {worker,tasks};
}
async function run(folder:string,args?:any[],transfer:ArrayBuffer[]=[]){
    const {worker,tasks}=queue??=start();
    const id=++serial,key=directory(folder);
    if(args)writes.set(key,(writes.get(key)||0)+1);
    try{
        return await new Promise((resolve,reject)=>{
            worker.ref();
            tasks.set(id,{resolve,reject});
            try{worker.postMessage({id,folder:path.resolve(folder),args},transfer)}
            catch(err){
                tasks.delete(id);
                if(!tasks.size)worker.unref();
                reject(err);
            }
        });
    }finally{
        if(args){
            const left=writes.get(key)!-1;
            if(left)writes.set(key,left);
            else writes.delete(key);
        }
    }
}
module.exports={run,ensureIdle};

if(!isMainThread&&workerData?.archive&&require.main===module){
    const {vault}=require('./vault.cts');
    parentPort.on('message',({id,folder,args}:any)=>{
        try{
            // The caller already created the folder. A late read must never
            // recreate an expired temporary profile during shutdown.
            const store=vault(folder,false);
            const result=args?store.capture(...args):store.list();
            parentPort.postMessage({id,result});
        }catch(error){parentPort.postMessage({id,error})}
    });
}
