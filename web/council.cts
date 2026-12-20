// Authoritative session policy. Scope is computed on the host for every
// recipient. No role in this module can extend native game authority.
const {randomUUID,hash}=require('node:crypto');
const departments=['finance','defence','foreign','building','party','domestic'];
const trim=(x:any,n=200)=>typeof x==='string'?x.replace(/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g,' ').trim().slice(0,n):'';
// Reservations and quotas include choices. Team privileges use confirmed seats once live.
const selected=(s:any)=>s?.key||s?.choice?.key;
const watching=(s:any)=>!!(s?.observer||s?.choice?.observer);
const peaceActions=new Set(['proposePeace','acceptEnemyTerms','coop.answer','proposeCeasefire',
    'respondToCeasefire','proposeArmistice','respondToArmistice']);
const warActions=new Set(['declareWarPlan','declareWar','startWar','launchGlobalWar','resumeConflictHostilities']);
function treatyDecision(id:string,args:any[]=[]){
    return peaceActions.has(id)||warActions.has(id)||
        (id==='resolvePlayerDecision'&&typeof args?.[0]==='string'&&args[0].startsWith('war.peace_offer:'));
}
function department(id:string,args:any[]=[]){
    if(treatyDecision(id,args))return warActions.has(id)?'defence':'foreign';
    if(/Peace|Diplom|Foreign|Summit|Treaty|Sanction|Alliance|Embassy|Umbrella|Trade/i.test(id))return 'foreign';
    if(/Military|Army|Fleet|War|Missile|Nuclear|Troop|Strike|Mobiliz|Defen|Battal|Brigade|Weapon|Unit|Commander|Deploy|Invasion|Attack/i.test(id))return 'defence';
    if(/Construct|Build|Project|Housing|Infrastructure|Road|Renovat|Plant|Rail|Airport/i.test(id))return 'building';
    if(/Party|Elect|Campaign|Parliament|Coalition|Candidate|Vote/i.test(id))return 'party';
    if(/Debt|Tax|Rate|Spend|Budget|Econom|Financ|Money|Loan|Bank|Fund|Credit|Tariff|Fiscal|Currency|Price|Subsid|Bond|Wage|Treasury/i.test(id))return 'finance';
    return 'domestic';
}
function council(seats:Map<string,any>,dispatch:any,clock=Date.now){
    const rules:any={description:'',text:'',closed:false,approval:false,country:8,viewers:7,delay:0,bandwidth:0,
        protect:true,standby:'',period:30,reservations:[]};
    const rooms:any[]=[],tasks:any[]=[],pacts:any[]=[],audit:any[]=[],journal:any[]=[],votes:any[]=[],pins:any[]=[],markers:any[]=[];
    const locks=new Map(),policy=new Map(),leaders=new Map(),audience=new Map();
    let live=false,round=0;
    const all=()=>[...seats.values()];
    const key=(s:any)=>s&&!s.waiting&&!s.observer?(live?(s.party?s.key:undefined):selected(s)):undefined;
    const party=(s:any)=>live?s?.party:s?.party||s?.choice?.party;
    const spectator=(s:any)=>!!s&&!s.waiting&&(live?!!s.observer:watching(s));
    const peers=(s:any)=>all().filter(p=>key(s)&&key(p)===key(s));
    const first=new Map<string,string>();
    function leader(s:any){
        const k=key(s),team=peers(s);
        const fallback=team.find(p=>p.id===first.get(k))||team[0];
        if(live&&fallback)first.set(k,fallback.id);
        return team.find(p=>p.id===leaders.get(k))||fallback;
    }
    const record=(s:any,text:string,country?:string)=>{audit.unshift({at:clock(),by:s.name,text,country});audit.length=Math.min(120,audit.length)};
    const active=(list:any[])=>{for(let i=list.length-1;i>=0;i--)if(list[i].expires<=clock())list.splice(i,1)};
    const moderate=(s:any,target:any)=>s.id==='0'||(key(s)===key(target)&&leader(target)===s);
    // Keep individual grants through party changes, including a detour via the spectator seat.
    const grants=new WeakMap<object,Map<string,string[]>>();
    const restored=new Set<string>();
    function bind(s:any,rights?:any[]){
        const k=selected(s);
        let byCountry=grants.get(s);
        if(!byCountry){
            grants.set(s,byCountry=new Map());
            if(k&&Array.isArray(s.rights))byCountry.set(k,departments.filter(d=>s.rights.includes(d)));
        }
        if(k&&rights)byCountry.set(k,departments.filter(d=>rights.includes(d)));
        if(k&&byCountry.has(k))s.rights=byCountry.get(k);
        else delete s.rights;
    }
    const permission=(s:any)=>{bind(s);return s.rights||departments};
    function cancelVotes(s:any){
        for(let i=votes.length-1;i>=0;i--){
            const v=votes[i];
            if(!v.voters.includes(s.id))continue;
            votes.splice(i,1);
            record(s,'Состав команды изменился. Голосование отменено · '+v.method,v.key);
        }
    }
    function setLive(value:boolean){
        if(!live&&value)round++;
        live=value;
        if(!live)first.clear();
        for(const s of all()){
            bind(s);
            if(live&&key(s))leader(s);
            if(votes.some(v=>v.voters.includes(s.id)&&v.key!==key(s)))cancelVotes(s);
        }
        for(const [k,id] of first)if(key(seats.get(id))!==k)first.delete(k);
    }
    function route(s:any,id:any){
        if(s.waiting)return null;
        if(!id||id==='all')return {title:'Общий',ids:null};
        let group:any[]=[],title='';
        if(id==='country'||id==='party'){
            group=peers(s).filter(p=>id==='country'||party(s)===party(p));
            title=(id==='country'?'Страна · '+key(s):'Партия · '+party(s));
        }else if(id==='watch'&&spectator(s)){group=all().filter(spectator);title='Наблюдатели'}
        else if(typeof id==='string'&&id.startsWith('dm:')){
            const dest=seats.get(id.slice(3));if(!dest||dest.waiting||dest===s)return null;
            group=[s,dest];title=s.name+' → '+dest.name;
        }else{
            const r=rooms.find(g=>g.id===id&&g.ids.includes(s.id));if(!r)return null;
            return {title:r.title,ids:r.ids.filter((id:string)=>seats.has(id)&&!seats.get(id).waiting)};
        }
        return group.includes(s)?{title,ids:group.map(p=>p.id)}:null;
    }
    function send(group:any,msg:any,skip?:any){
        for(const p of all())if(p!==skip&&p.online&&!p.waiting&&(!group.ids||group.ids.includes(p.id)))dispatch(p,msg);
    }
    function visible(s:any,row:any){
        return audience.has(row.number)&&(!audience.get(row.number)||audience.get(row.number).includes(s.id));
    }
    function sameAudience(group:any,expected:any){
        const ids=all().filter(p=>!p.waiting&&(!group.ids||group.ids.includes(p.id))).map(p=>p.id).sort();
        return Array.isArray(expected)&&ids.length===expected.length&&ids.every((id,i)=>expected[i]===id);
    }
    function chat(s:any,m:any,lobby:any){
        const group=route(s,m.channel);
        if(!group)return 'Канал недоступен.';
        if(m.audience!==undefined&&!sameAudience(group,m.audience))return 'Состав канала изменился. Проверьте адресатов.';
        const {row,error}=lobby.message(s,m.text);
        if(error)return error;
        audience.set(row.number,group.ids);
        if(audience.size>100)audience.delete(audience.keys().next().value);
        const old=lobby.history().find((r:any)=>r.number===m.reply&&visible(s,r));
        if(old&&(!audience.get(old.number)||group.ids?.every((id:string)=>audience.get(old.number)?.includes(id))))row.reply=old.name+' · '+old.text.slice(0,80);
        if(group.ids){row.channel=group.title;row.scope=m.channel}
        if(m.channel==='country'||m.channel==='party')row.teamKey=key(s);
        if(m.channel==='party')row.partyId=party(s);
        if(validPoints([m.point]))row.point=m.point;
        send(group,{kind:'chat',row});
    }
    function validPoints(a:any){return Array.isArray(a)&&a.length>0&&a.length<=32&&a.every(p=>Array.isArray(p)&&
        p.length===3&&p.every(Number.isFinite)&&Math.abs(p[0])<=180&&Math.abs(p[1])<=90&&p[2]>=1&&p[2]<=20)}
    function transmit(s:any,m:any){
        const group=route(s,m.channel);
        if(!group||!s.online||(!s.key&&!s.observer&&m.action!=='voice'))return;
        if(m.action==='voice'){
            if(typeof m.audio!=='string'||m.audio.length>34000||!/^[\w+/=]+$/.test(m.audio)||clock()-(s.voiceAt||0)<55)return;
            s.voiceAt=clock();send(group,{kind:'voice',id:s.id,audio:m.audio},s);return;
        }
        if(!validPoints(m.points))return;
        const type=['cursor','camera','region','line','arrow','pin','rally','note','bookmark'].includes(m.type)?m.type:'pin';
        const background=type==='camera'||type==='cursor';
        if((background||m.audience!==undefined)&&!sameAudience(group,m.audience))return;
        // Background updates must never consume the cooldown for a player's click.
        const lane=type==='camera'?'cameraAt':type==='cursor'?'cursorAt':'markerAt';
        const at=clock();
        if(at-(s[lane]??-Infinity)<90)return;
        s[lane]=at;
        const marker={id:randomUUID(),type,by:s.id,name:s.name,points:m.points,text:background?'':trim(m.text,110),color:/^#[0-9a-f]{6}$/i.test(m.color)?m.color:'#e8bb72',
           expires:at+(type==='cursor'?1600:type==='camera'?3000:type==='bookmark'?86400000:Math.max(5,Math.min(3600,+m.seconds||30))*1000)};
        if(!background){
            active(markers);markers.push({...marker,ids:group.ids});if(markers.length>80)markers.shift();
        }
        // The sender cannot follow their own camera. A cursor or a manual mark
        // still needs its echo to appear on the sender's map.
        send(group,{kind:'marker',marker},type==='camera'?s:undefined);
    }
    function check(s:any,choice:any){
        if(s.waiting)return 'Дождитесь допуска ведущего.';
        if(!choice)return;
        if(choice.observer){
            if(all().filter(p=>p!==s&&watching(p)).length>=rules.viewers)return 'Все места наблюдателей заняты.';
        }else if(choice.key){
            if(all().filter(p=>p!==s&&selected(p)===choice.key).length>=rules.country)return 'Достигнут лимит игроков за эту страну.';
            if(rules.reservations.some((r:any)=>r.key===choice.key&&r.id!==s.id))return 'Страна забронирована другим участником.';
        }
    }
    function action(s:any,m:any,lobby:any){
        const t=seats.get(m.id),text=trim(m.text),host=s.id==='0';
        if(s.waiting)return 'Дождитесь допуска ведущего.';
        const deny='Недостаточно прав или неверные параметры.';
        switch(m.action){
            case 'rules':{
                if(!host||!m.value||typeof m.value!=='object')return deny;
                const r=m.value;
                for(const k of ['closed','approval','protect'])if(typeof r[k]==='boolean')rules[k]=r[k];
                for(const [k,min,max] of [['country',1,8],['viewers',0,7],['delay',0,300],['bandwidth',0,16384],['period',1,365]] as any){
                    if(Number.isInteger(r[k]))rules[k]=Math.max(min,Math.min(max,r[k]));
                }
                if(rules.bandwidth)rules.bandwidth=Math.max(128,rules.bandwidth);
                if('description'in r)rules.description=trim(r.description);
                if('text'in r)rules.text=trim(r.text,400);
                record(s,'Изменены правила комнаты');break;
            }
            case 'admit':if(!host||!t?.waiting)return deny;t.waiting=false;record(s,'Допуск · '+t.name);break;
            case 'reserve':
                if(!host||!t||!lobby.available().some((c:any)=>c.key===m.key))return deny;
                if(!m.clear&&all().some(p=>p!==t&&selected(p)===m.key))return 'Эта страна уже выбрана другим участником.';
                rules.reservations=rules.reservations.filter((r:any)=>r.key!==m.key);
                if(!m.clear)rules.reservations.push({key:m.key,id:t.id});
                record(s,'Бронь · '+m.key+' · '+(m.clear?'снята':t.name));break;
            case 'role':
                if(!t||!key(t)||!moderate(s,t)||!Array.isArray(m.rights))return deny;
                bind(t,m.rights);
                if(m.lead)leaders.set(key(t),t.id);
                record(s,t.name+' · '+t.rights.join(', ')+(m.lead?' · руководитель':''),key(t));break;
            case 'consent':{
                if(!key(s)||!moderate(s,s))return deny;
                const k=key(s),prior=policy.get(k);
                if(prior&&(prior.all!==!!m.all||prior.treaty!==!!m.treaty)){
                    for(let i=votes.length-1;i>=0;i--)if(votes[i].key===k)votes.splice(i,1);
                }
                policy.set(k,{all:!!m.all,treaty:!!m.treaty});
                record(s,'Согласование решений · '+k,k);break;
            }
            case 'vote':{
                active(votes);
                const v=votes.find(p=>p.id===m.id&&p.voters.includes(s.id)&&p.key===key(s));
                if(!v)return deny;
                if(!m.yes)votes.splice(votes.indexOf(v),1);
                else if(!v.yes.includes(s.id))v.yes.push(s.id);
                break;
            }
            case 'task':{
                if(!key(s))return deny;
                const task=tasks.find(p=>p.id===m.id&&p.key===key(s));
                if(task)task.done=!task.done;
                else if(text){tasks.unshift({id:randomUUID(),key:key(s),by:s.name,text,done:false});tasks.splice(120)}
                break;
            }
            case 'group':{
                if(!text||!Array.isArray(m.ids)||rooms.length>=32)return deny;
                const ids=all().filter(p=>!p.waiting&&(m.ids.includes(p.id)||p===s)).map(p=>p.id);
                if(ids.length<2)return 'Укажите хотя бы одного участника переговоров.';
                rooms.push({id:randomUUID(),owner:s.id,title:text.slice(0,42),ids});break;
            }
            case 'mediator':{
                const g=rooms.find(g=>g.owner===s.id&&g.id===m.group);
                if(!g||!t||t.waiting)return deny;
                if(!g.ids.includes(t.id))g.ids.push(t.id);break;
            }
            case 'pact':{
                const group=route(s,m.channel);
                if(!group?.ids||group.ids.length<2||!text)return deny;
                pacts.unshift({id:randomUUID(),by:s.name,title:group.title,ids:group.ids,text,signed:[s.id],date:clock()});
                pacts.splice(100);break;
            }
            case 'sign':{
                const p=pacts.find(p=>p.id===m.id&&p.ids.includes(s.id));
                if(!p||p.signed.includes(s.id))return deny;
                p.signed.push(s.id);break;
            }
            case 'pin':{
                if(!host)return deny;
                const row=lobby.history().find((r:any)=>r.number===m.number&&visible(s,r));
                if(!row)return deny;
                const i=pins.findIndex(p=>p.row.number===row.number);
                if(i>=0)pins.splice(i,1);
                else{pins.unshift({row,ids:audience.get(row.number)});pins.splice(5)}
                break;
            }
            default:return deny;
        }
    }
    function begin(s:any,cmd:string,p:any){
        const method=cmd==='domain.call'?p.methodId:cmd;
        const k=key(s),policyRow=policy.get(k);
        if(!k||!s.key||!s.party)return {error:'Сначала войдите в кампанию.'};
        const area=department(method,p?.args);
        if(!permission(s).includes(area))return {error:'Нет доступа к разделу «'+area+'». Обратитесь к руководителю страны.'};
        const treaty=treatyDecision(method,p?.args);
        const resource=k+'|'+(area==='party'?party(s):'')+'|'+(treaty?'diplomacy':method);
        const other=locks.get(resource);
        if(other)return {error:other.name+' уже меняет этот параметр. Обновите экран.',voting:other.id===s.id&&!!other.approved};
        let approval:any;
        if(policyRow?.all||policyRow?.treaty&&treaty){
            active(votes);
            // Offline seats retain their vote until release. A late join does not rewrite an open ballot.
            const signature=hash('sha256',JSON.stringify([round,s.id,k,party(s),cmd,p]));
            let pending=votes.find(v=>v.signature===signature);
            const voters=peers(s).filter(a=>a.key&&a.party).map(a=>a.id).sort();
            if(!pending&&voters.length>1){
                if(votes.length>=32)return {error:'Слишком много открытых голосований.'};
                pending={id:randomUUID(),signature,key:k,voters,yes:[s.id],by:s.name,method,detail:JSON.stringify(p).slice(0,600),expires:clock()+120000};
                votes.push(pending);
            }
            if(pending&&!pending.voters.every((id:string)=>pending.yes.includes(id)))return {error:'Решение на согласовании. После одобрения повторите ту же команду в течение двух минут.',voting:true};
            if(pending)approval=votes.splice(votes.indexOf(pending),1)[0];
        }
        const lease={id:s.id,name:s.name,approved:!!approval};locks.set(resource,lease);
        // A failed preflight may be retried. Once submitted, a worker error must not replay consent.
        return {commit:()=>{approval=undefined},finish:(ok:boolean)=>{
            if(locks.get(resource)!==lease)return;
            locks.delete(resource);
            if(!ok&&approval&&approval.expires>clock()&&policy.get(k)===policyRow&&
               approval.voters.every((id:string)=>key(seats.get(id))===k))votes.push(approval);
        }};
    }
    function result(s:any,method:string,requestId:number,day:number,ok:boolean,why:any,revision?:number){
        const row={round,author:s.id,by:s.name,key:key(s),method,requestId,day,at:clock(),ok,reason:trim(why,125),revision};
        journal.push(row);if(journal.length>1000)journal.shift();
        dispatch(s,{kind:'receipt',row});
    }
    function state(s:any){
        active(votes);active(markers);
        if(s.waiting)return {waiting:true,rules:{description:rules.description,text:rules.text}};
        const own=(r:any)=>r.key===key(s);
        const member=(r:any)=>!r.ids||r.ids.includes(s.id);
        return {rules,leader:leader(s)?.id,policy:policy.get(key(s)),roles:all().filter(p=>key(p)&&(s.id==='0'||key(p)===key(s)))
            .map(p=>({id:p.id,rights:permission(p),leader:leader(p)===p,waiting:p.waiting,panel:p.panel})),
            audit:audit.filter(r=>!r.country||s.id==='0'||r.country===key(s)).slice(0,20),
            votes:votes.filter(v=>own(v)&&v.voters.includes(s.id)).map(({signature,...v})=>v),tasks:tasks.filter(own),rooms:rooms.filter(member),
            pacts:pacts.filter(member),pins:pins.filter(member).map(p=>p.row),markers:markers.filter(member).map(({ids,...m})=>m)};
    }
    function restore(s:any,r:any){
        if(!r||!r.key||r.key!==key(s)||restored.has(s.id))return;
        restored.add(s.id);
        if(Array.isArray(r.rights))bind(s,r.rights);
        if(r.lead)leaders.set(key(s),s.id);
        if(r.policy)policy.set(key(s),{all:!!r.policy.all,treaty:!!r.policy.treaty});
    }
    function rows(){return all().map(s=>({...s,lead:leader(s)===s,policy:policy.get(key(s))}))}
    function revokeStandby(s:any){
        if(rules.standby===s.id)rules.standby='';
        s.trusted=false;s.replica=null;s.confirmed=undefined;s.confirmedId=undefined;
    }
    function forget(s:any){
        revokeStandby(s);
        cancelVotes(s);restored.delete(s.id);grants.delete(s);
        rules.reservations=rules.reservations.filter((r:any)=>r.id!==s.id);
        for(const [k,v] of leaders)if(v===s.id)leaders.delete(k);
        for(const [k,v] of locks)if(v.id===s.id)locks.delete(k);
        for(let i=rooms.length-1;i>=0;i--)if(rooms[i].owner===s.id)rooms.splice(i,1);
    }
    function clearRound(){
        markers.length=0;votes.length=0;locks.clear();first.clear();restored.clear();
        rules.standby='';
        for(const s of all()){revokeStandby(s);delete s.cursorAt;delete s.cameraAt;delete s.markerAt}
    }
    return {action,check,begin,result,rows,restore,state,chat,transmit,rules,forget,revokeStandby,clearRound,setLive,
        log:(s:any)=>journal.filter(r=>s.id==='0'||r.author===s.id),
        history:(s:any,lobby:any)=>lobby.history().filter((r:any)=>visible(s,r))};
}
module.exports={council,department,departments,treatyDecision};
