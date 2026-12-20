const fs=require('node:fs'),path=require('node:path');
const read=(file:string)=>fs.readFileSync(path.join(__dirname,file),'utf8');

module.exports=function overlay(adapters:any[],language:string|null){
  const scripts=['wire.js','i18n.js','language.js','state.js','port.js','button.js','windows.js','observer.js',
    'backup.js','connect.js','setup.js','audio.js','map.js','desk.js','chat.js','lobby-view.js','panel.js'];
  const args=[adapters,require('../mod/mod.json').version,read('panel.css'),language];
  return '(()=>{\n'+scripts.map(read).join('\n')+'\nreturn mountCoop(...'+JSON.stringify(args)+');})()';
};
