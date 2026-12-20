// Per-computer preference, separate from the network profile and saved games.
const fs=require('node:fs'),path=require('node:path');
const createLanguage=require('./i18n.js');

function preference(folder:string|undefined,args:string[]){
  const file=folder && path.join(folder,'Geoplanetical Coop','language.txt');
  const language=createLanguage();
  let initial:string|undefined;
  try{
    const code=file&&fs.readFileSync(file,'utf8').trim();
    if(code==='auto'||language.select(code))initial=code;
  }catch{}
  const at=args.indexOf('--lang');
  if(at>=0&&language.select(args[at+1]))initial=language.locale;
  function save(code:string,resolved?:string){
    if(!language.select(code==='auto'?resolved:code)||!file)return false;
    try{
      fs.mkdirSync(path.dirname(file),{recursive:true});
      fs.writeFileSync(file,code,'utf8');
      return true;
    }catch{return false}
  }
  return {language,initial,save};
}

// Live game tests use Russian captions and must not read or change the user's preference.
const current=process.argv.includes('--selftest')
  ? preference(undefined,['--lang','ru'])
  : preference(process.env.LOCALAPPDATA,process.argv.slice(2));
function log(...parts:any[]){
  console.error(...parts.map(value=>current.language.message(value)));
}
module.exports={...current,preference,log};
