// Standalone overlay test with no installed game, Steam, or multiplayer server.
const {test}=require('node:test');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {spawnSync}=require('node:child_process'),{pathToFileURL}=require('node:url');
const browser=[process.env.CHROME_BIN,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
].find(file=>file&&fs.existsSync(file));

test('switch languages in the login form and a live lobby',{skip:!browser},()=>{
  const tmp=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'gc-overlay-'));
  try{
    const js=require('../web/overlay.cts')([{ip:'127.0.0.1',name:'Этот компьютер'}],'en');
    const page=path.join(tmp,'index.html');
    fs.writeFileSync(page,`<!doctype html><meta charset="utf-8"><body><script>
      const sent=[];
      let uiError;
      window.onerror=message=>{uiError=message};
      window.__gcSend=part=>sent.push(JSON.parse(part.slice(1)));
      window.__geo={world:{features:[{__key:'643',__a2:'RU',__playable:true}]}};
      function check(ok,what){if(!ok)throw Error(what)}
      try{
        const receive=${js};
        const post=p=>receive(JSON.stringify(p),false);
        const root=document.querySelector('#geoplanetical-coop');
        const find=s=>root.shadowRoot.querySelector(s);
        function input(id,value){
          const field=find(id);field.value=value;field.dispatchEvent(new Event('input'));
        }
        function change(code){
          const menu=find('#language');menu.value=code;menu.dispatchEvent(new Event('change'));
          check(!uiError,uiError);
          check(root.lang===code && sent.at(-1)?.code===code,'language preference');
        }
        find('#tab').click();find('#options').click();
        check(find('#connect').textContent==='Open session','initial locale');
        input('#nick','Готов');input('#password','abc');
        change('de');
        post({kind:'update-status',channel:'stable',enabled:false,phase:'checking',message:'Проверяем выпуски на GitHub…'});
        check(find('[data-update=status]').textContent==='GitHub-Versionen werden geprüft…','update status');
        check(find('#connect').textContent==='Sitzung öffnen','German submit');
        check(find('#nick').value==='Готов'&&find('#password').value==='abc','login fields');
        check(find('#adapter').selectedOptions[0].text.includes('Dieser Computer'),'adapter');
        post({kind:'catalog',items:[{key:'643',government:'ER',parties:['ER'],partyNames:{ER:{customName:'Согласие'}}}]});
        post({kind:'room',mode:'host',link:true,self:'0',server:{title:'Готов'},
          board:{rules:{reservations:[]},roles:[],tasks:[],audit:[],rooms:[],pacts:[],votes:[]},
          people:[{id:'0',online:true,name:'Готов',choice:{key:'643',party:'ER'}}]});
        post({kind:'chat',row:{author:'0',number:1,name:'Готов',text:'Свернуть',time:1000,
          channel:'Партия · ER',scope:'party',teamKey:'643',partyId:'ER'}});
        const sendButton=find('#chat-send'),actions=find('#messages .chat-actions');
        check(sendButton.offsetHeight>0 && sendButton.disabled,'send visible with an empty draft');
        check(actions.offsetHeight>0 && actions.querySelector('button').offsetWidth>0,'message actions visible without hover');
        input('#chat-text','Гость');input('#search','RU');
        check(sendButton.offsetHeight>0 && !sendButton.disabled,'send enabled with a draft');
        post({kind:'progress',value:25,label:'Получение сохранения'});
        for(const [code,country,send] of [['zh','俄罗斯','发送'],['ru','Россия','Отправить'],['en','Russia','Send']]){
          change(code);
          check(find('#country').options[1].text===country+' · 1','country '+code);
          check(find('#search').value==='RU','country search');
          check(find('#chat-send').textContent===send,'send '+code);
          check(find('#messages [data-channel-label]').textContent.endsWith(' · Согласие'),'party channel '+code);
          check(find('#chat-text').value==='Гость'&&find('#messages p').textContent==='Свернуть','chat');
          check(find('#players strong').textContent.startsWith('Готов'),'player');
        }
        check(find('#gc-progress').textContent.includes('Receiving save'),'progress');
        post({kind:'note',text:'Сессия завершена.'});
        check(find('#toast').textContent==='The session has ended.','notification');
        check(sent.every(p=>p.kind==='language'),'unexpected action');
        for(const [tab,caption] of [['Room','Host settings'],['Team','Shared tasks'],['Negotiations','Private group'],['Map','world map'],['Archive','checkpoints'],['Connection','Command history']]){
          const buttons=()=>Array.from(root.shadowRoot.querySelectorAll('#gc-nav button'));
          buttons().find(b=>b.textContent===tab).click();
          check(!uiError,uiError);
          check(find('#gc-body').textContent.includes(caption),tab+' '+find('#gc-body').textContent);
          change('zh');change('en');
          check(find('#gc-body').textContent.includes(caption),tab+' after switching');
        }
        post({kind:'perf',flow:{queued:1024,flight:2048,window:4096}});
        post({kind:'log',rows:Array.from({length:101},(_,requestId)=>({
          requestId,day:1,by:'Готов',method:'demo',reason:'Обновите список архива.'
        }))});
        check(find('#gc-body').textContent.includes('In flight · 2 KiB'),'queue statistics');
        check(find('#gc-body .gc-list').children.length===100,'initial page');
        change('de');
        const more=Array.from(root.shadowRoot.querySelectorAll('#gc-body button')).find(b=>b.textContent==='Mehr anzeigen');
        more.click();
        check(find('#gc-body .gc-list').children.length===101 && more.hidden,'second page');
        check(find('#gc-body .gc-list').lastElementChild.textContent.includes('Aktualisiere die Archivliste.'),'localized reason');
        change('zh');
        check(find('#gc-body').textContent.includes('窗口 · 4 KiB'),'translated queue statistics');
        check(find('#gc-body .gc-list').children.length===101,'keep page on language change');
        document.body.textContent='PASS';
      }catch(e){document.body.textContent=e.stack}
    </script>`);
    const result=spawnSync(browser,['--headless','--disable-background-networking','--no-first-run',
      '--user-data-dir='+path.join(tmp,'profile'),'--dump-dom',pathToFileURL(page).href],
      {encoding:'utf8',timeout:30000,windowsHide:true});
    assert.equal(result.status,0,result.stderr);
    assert.match(result.stdout,/<body>PASS<\/body>/);
  }finally{fs.rmSync(tmp,{recursive:true,force:true,maxRetries:5})}
});
