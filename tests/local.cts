// No game or Steam client is started. Only writes to a new temporary profile.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {install,locate}=require('../web/desktop.cts');
const {pack,unpack}=require('../web/wire.js');
const {managedRoom}=require('../web/steam.cts');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'geocoop-local-'));
try{
  process.env.APPDATA=tmp;
  const dir=path.join(tmp,'Geoplanetical');
  assert.equal(install(),true);
  const marker=path.join(dir,'mods','geoplanetical-coop','mod.json');
  const mod=JSON.parse(fs.readFileSync(marker,'utf8'));
  assert.equal(mod.id,'geoplanetical-coop');
  const current=fs.readFileSync(marker,'utf8');
  assert.equal(mod.version,require('../mod/mod.json').version);
  for(const rc of [10,11]){
    const old=current.replace('"version": "'+mod.version+'"','"version": "1.0.0-rc.'+rc+'"');
    assert.notEqual(current,old);
    fs.writeFileSync(marker,old+' ');
    assert.throws(()=>install(),/другая версия/);
    assert.equal(fs.readFileSync(marker,'utf8'),old+' ');
    fs.writeFileSync(marker,old);
    assert.equal(install(),true);
    assert.equal(fs.readFileSync(marker,'utf8'),current);
    console.log('PASS upgrade stock rc.'+rc+' marker and preserve customized files');
  }
  const prefs=path.join(dir,'mods.json');
  const user=JSON.stringify({order:['another'],version:1,disabled:[mod.id]});
  fs.writeFileSync(prefs,user);
  assert.equal(install(),false);
  assert.equal(fs.readFileSync(prefs,'utf8'),user);
  fs.writeFileSync(marker,'{"id":"different"}');
  assert.throws(()=>install(),/другой мод/);
  assert.equal(fs.readFileSync(marker,'utf8'),'{"id":"different"}');
  console.log('PASS isolated profile, enable/disable, preserve configuration');

  const example=path.join(tmp,'My Game');
  const file=path.join(example,'Geoplanetical.exe');
  fs.mkdirSync(path.join(example,'resources'),{recursive:true});
  fs.writeFileSync(file,'');fs.writeFileSync(path.join(example,'resources','app.asar'),'');
  const renderer=path.join(example,'resources','app.asar.unpacked','renderer');
  fs.mkdirSync(renderer,{recursive:true});
  fs.writeFileSync(path.join(renderer,'simulation-worker.bundle.js'),'unknown build');
  assert.throws(()=>require('../web/sim.cts').check(example),/1\.3\.0.*27629646/);
  console.log('PASS reject unknown simulation before boot');
  process.argv.push('--steam-launch',file);
  assert.equal(locate(),fs.realpathSync(example));
  process.argv[process.argv.length-1]='%command%';
  assert.throws(()=>locate(),/Steam/);
  process.argv.splice(-2,2,'--game',example);
  assert.equal(locate(),fs.realpathSync(example));
  process.argv[process.argv.length-1]=path.join(tmp,'absent');
  assert.throws(()=>locate(),/--game/);
  process.argv.splice(-2);
  console.log('PASS expanded launch path and failure on literal placeholder');

  const values={v:new Uint16Array([0,256,65535]),array:new Float32Array([1,0.5,-1]),list:new Set(['x']),time:new Date(1000),data:new Map([['q',3n]]),b:new Uint8Array([0,255,1]).buffer,n:NaN};
  assert.deepEqual(unpack(pack(values)),values);
  assert.throws(()=>unpack('{"__gc":"constructor","v":[]}'));
  console.log('PASS structured data and binary codec');

  let init=0;const commands:any[]=[],sent:any[]=[];
  const room=managedRoom(example,(c:any)=>commands.push(c),(m:any)=>sent.push(m),()=>{init++;throw Error('Unexpected online service')});
  room.input({kind:'join',address:'127.0.0.1:41941',code:'1'.repeat(32)});
  assert.equal(init,0);
  assert.equal(commands[0].cmd,'join');
  assert.equal(commands[0].address,'127.0.0.1:41941');
  room.close();console.log('PASS LAN independent from Steam networking');
}finally{
  fs.rmSync(tmp,{recursive:true,force:true});
}
