const {test}=require('node:test');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {spawnSync}=require('node:child_process'),vm=require('node:vm');
const {preference}=require('../web/language.cts');
const create=require('../web/i18n.js');
const web=path.join(__dirname,'..','web');

test('all UI keys have complete translations with the same placeholders',()=>{
  const source=fs.readFileSync(path.join(web,'i18n.js'),'utf8');
  const messages=vm.runInNewContext(source+'\ncoopMessages');
  const slots=(s:string)=>(s.match(/\{\d+\}/g)||[]).sort();
  for(const [key,row] of Object.entries(messages) as any){
    for(const code of ['en','de','zh']){
      assert.ok(row[code]?.trim(),key);
      assert.deepEqual(slots(row[code]),slots(key),code+' '+key);
    }
  }
  for(const file of fs.readdirSync(web).filter((f:string)=>f.endsWith('.js'))){
    const text=fs.readFileSync(path.join(web,file),'utf8');
    for(const [,key] of text.matchAll(/\bt\('([^']+)'/g)){
      assert.ok(Object.hasOwn(messages,key),file+' '+key);
    }
  }
});

test('local language persists independently of the session and supports launch overrides',()=>{
  const folder=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'gc-language-'));
  try{
    const initial=preference(folder,[]);
    assert.equal(initial.language.locale,'ru');
    assert.equal(initial.save('de'),true);
    assert.equal(initial.save('__proto__'),false);
    assert.equal(preference(folder,['--lang','zh']).language.locale,'zh');
    assert.equal(preference(folder,['--lang','unknown']).language.locale,'de');
    assert.equal(preference(folder,[]).language.locale,'de');
    fs.writeFileSync(path.join(folder,'Geoplanetical Coop','language.txt'),'bad');
    assert.equal(preference(folder,[]).language.locale,'ru');
  }finally{fs.rmSync(folder,{recursive:true,force:true})}
});

test('notices are translated on the receiving side without substituting player text',()=>{
  const en=create('en'),de=create('de');
  const name='Готов $& {0}';
  const notice='Пауза. Игрок «'+name+'» отстаёт. Дождитесь синхронизации.';
  assert.equal(en.message(notice),'Paused. “'+name+'” is falling behind. Wait for synchronization.');
  assert.equal(de.t('Убрать {0}',name),name+' entfernen');
  assert.equal(en.message('Ошибка симуляции: Симуляция завершилась с кодом 4'),'Simulation error: Simulation exited with code 4');
  assert.equal(de.message('Unrecognized error 123'),'Unrecognized error 123');
  assert.equal(en.message('В сессии нет свободных мест.'),'The session is full.');
  assert.equal(create('zh').message('Получение сохранения'),'正在接收存档');
});

test('console startup diagnostics use the requested language before the game opens',(ctx:any)=>{
  const folder=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'gc-console-'));
  ctx.after(()=>fs.rmSync(folder,{recursive:true,force:true}));
  const env={...process.env,LOCALAPPDATA:folder,APPDATA:folder};
  for(const [code,prefix] of Object.entries({ru:'Ошибка:',en:'Error:',de:'Fehler:',zh:'错误：'})){
    const result=spawnSync(process.execPath,[path.join(web,'main.cts'),'--lang',code,'--steam-launch','invalid'],{encoding:'utf8',env});
    assert.equal(result.status,1);
    assert.equal(result.stdout,'');
    assert.ok(result.stderr.startsWith(prefix),result.stderr);
    assert.ok(result.stderr.includes('%command%'));
  }
});
