const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const {spawn}=require('node:child_process'),{createInterface}=require('node:readline');
const {vault}=require('../web/vault.cts');
async function server(){
    const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'coop-server-')),file=path.join(tmp,'server.json');
    const config={ip:'127.0.0.1',country:'643',party:'ER',speed:0,seed:42};
    fs.writeFileSync(file,JSON.stringify(config));
    try{
        const proc=spawn(path.join(__dirname,'..','Geoplanetical-Coop.exe'),['--server',file],{
            env:{...process.env,LOCALAPPDATA:tmp},stdio:['ignore','ignore','pipe'],windowsHide:true
        });
        let ready=false,saved=false;
        createInterface({input:proc.stderr}).on('line',(s:string)=>{
            if(s.startsWith('SERVER READY'))ready=true;
            if(s.startsWith('SERVER CHECKPOINT'))fs.writeFileSync(file,JSON.stringify({...config,stop:true}));
            if(s.startsWith('SERVER SAVED'))saved=true;
            if(/^(SERVER |Ошибка|Error|Simulation)/.test(s))console.log(s.slice(0,200));
        });
        const exit=await new Promise(ok=>proc.once('close',ok));
        assert.equal(exit,0);assert.ok(ready&&saved);
        const store=vault(path.join(tmp,'Geoplanetical Coop','Server')),rows=store.list();
        const snapshot=store.load(rows[0].id);
        assert.equal(snapshot.meta.saveVersion,'1.3.0');
        assert.equal(snapshot.parts.length,8);
        console.log('PASS dedicated host boot, checkpoint, graceful shutdown');
    }finally{fs.rmSync(tmp,{force:true,recursive:true})}
}
server().catch((e:any)=>{console.error(e);process.exitCode=1});
