// An opt-in announcement only answers the mod's small discovery query on
// the selected local subnet. No machine enumeration or port probing.
const dgram=require('node:dgram'),os=require('node:os'),net=require('node:net');
const crypto=require('node:crypto');
const port=41942, prefix='GPC5?',version=require('../mod/mod.json').version;
const number=(ip:string)=>ip.split('.').reduce((n,s)=>((n<<8)|Number(s))>>>0,0);
const format=(ip:number)=>[24,16,8,0].map(b=>(ip>>>b)&255).join('.');
function adapters(){
  const rows:any[]=[];
  for(const [name,entries] of Object.entries(os.networkInterfaces()) as any)for(const r of entries||[]){
    if(r.family!=='IPv4'||!net.isIPv4(r.netmask)||r.internal)continue;
    const mask=number(r.netmask),address=number(r.address);
    if(!mask||mask>=0xfffffffe)continue;
    rows.push({ip:r.address,name,mask,broadcast:format(address|~mask)});
  }
  return [...rows,{ip:'127.0.0.1',name:'Этот компьютер',mask:0xffffffff,broadcast:'127.0.0.1'}];
}
function checkCode(code:string,password:string){
  const token=String(code||'').trim().replace(/[ -]/g,'').toUpperCase();
  if(!/^[A-F0-9]{32}$/.test(token)||typeof password!=='string'||password.length>64)throw Error('Проверьте код сессии и пароль.');
  return token;
}
function key(code:string,password:string){
  const token=checkCode(code,password);
  return crypto.scryptSync(password,'Geoplanetical-Coop-5/'+token,16).toString('hex');
}
function invitation(address:string,code:string) {
  return 'GC5-'+Buffer.from(address+'|'+code,'ascii').toString('base64url');
}
function parseInvite(value:string){
  if(!/^GC5-[\w-]{30,130}$/.test(value))return null;
  const [address,code,extra]=Buffer.from(value.slice(4),'base64url').toString('ascii').split('|');
  if(extra!=null||!(/^[A-F0-9]{32}$/.test(code)))return null;
  if(!/^steam:7656\d{13}$/.test(address)&&!(/^[\d.]+:41941$/.test(address)&&net.isIPv4(address.split(':')[0])))return null;
  return {address,code};
}
function signature(mods:any[]=[]){
  const list=mods.filter(m=>m.id!=='geoplanetical-coop'&&m.status==='active')
    .map(m=>[m.id,m.version??'',m.fingerprint??'']).sort((a,b)=>String(a[0]).localeCompare(String(b[0]),'en'));
  return crypto.createHash('sha256').update(JSON.stringify(list)).digest('hex');
}
function announce(ip:string,info:()=>any,notice:(text:string)=>void){
  const row=adapters().find(a=>a.ip===ip);
  if(!row)return ()=>{};
  const socket=dgram.createSocket({type:'udp4',reuseAddr:true});
  let closed=false;
  const stop=()=>{if(!closed){closed=true;try{socket.close()}catch{}}};
  socket.on('error',()=>{stop();notice('Объявление LAN недоступно. Отправьте гостям приглашение.')});
  let tick=Date.now(),quota=24;
  socket.on('message',(buf:Buffer,peer:any)=>{
    if(closed||buf.length!==21||!net.isIPv4(peer.address))return;
    if((number(peer.address)&row.mask)!==(number(ip)&row.mask))return;
    const query=buf.toString('ascii');
    if(!/^GPC5\?[a-f0-9]{16}$/.test(query))return;
    if(Date.now()-tick>1000){tick=Date.now();quota=24}
    if(--quota<0)return;
    const card=info();
    if(card)socket.send(JSON.stringify({reply:query,version,ip,...card}),peer.port,peer.address);
  });
  socket.bind(port,'0.0.0.0');
  return stop;
}
function discover(report:(items:any[])=>void,only?:string){
  const seen=new Map(),sockets:any[]=[];
  const token=prefix+crypto.randomBytes(8).toString('hex');
  let done=false;
  const finish=(cancelled=false)=>{
    if(done)return;
    done=true;
    for(const s of sockets)try{s.close()}catch{}
    if(!cancelled)report([...seen.values()]);
  };
  for(const row of adapters()){
    if(only&&row.ip!==only)continue;
    const s=dgram.createSocket('udp4');sockets.push(s);
    s.on('error',()=>{try{s.close()}catch{}});
    let sent=0;
    s.on('message',(data:Buffer,r:any)=>{
      if(done||r.port!==port||data.length>1200||seen.size>=40)return;
      try{
        const v=JSON.parse(data.toString('utf8'));
        if(v.reply!==token||v.ip!==r.address||(number(r.address)&row.mask)!==(number(row.ip)&row.mask)||
          typeof v.title!=='string'||!Number.isInteger(v.limit)||v.limit<2||v.limit>8||
          !Number.isInteger(v.count)||v.count<1||v.count>v.limit||!/^[A-F0-9]{32}$/.test(v.code))return;
        const address=r.address+':41941';
        seen.set(address,{address,title:v.title.slice(0,40),code:v.code,count:v.count,limit:v.limit,
          locked:!!v.locked,live:!!v.live,ms:Math.max(1,Date.now()-sent),network:row.name,version:String(v.version).slice(0,16),
          protocol:v.protocol,mods:v.mods});
      }catch{}
    });
    s.bind(0,row.ip,()=>{
      if(done)return;
      try{
        s.setBroadcast(true);
        sent=Date.now();
        s.send(token,port,row.broadcast);
        if(row.ip!=='127.0.0.1')s.send(token,port,row.ip);
      }catch{}
    });
  }
  const timer=setTimeout(finish,1100);
  return ()=>{clearTimeout(timer);finish(true)};
}
module.exports={announce,discover,signature,key,checkCode,invitation,parseInvite};
