// Lobby state belongs to a single host. Peers can change only their own row.
// Never serialize seats, connection handles, invitation codes or resume tickets.
const maxMessages = 80;
const limit = 320;
const clean = (text:string) => text.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, ' ')
    .replace(/\s+/g,' ').trim();
type Choice = {key:string,party:string,observer?:false} | {observer:true,key?:never,party?:never};
type PartyName = {customName?:string, noun?:string, comp?:string, qual?:string};
type Entry = {key:string, government:string, parties:string[], partyNames?:Record<string,PartyName>};

function createLobby(seats:Map<string,any>, now = Date.now) {
    const catalogue = new Map<string,Entry>();
    const timeline:any[] = [];
    let serial = 0;
    let stage = 'waiting';
    let restoring = false;
    let round = 0;

    function install(items:Entry[]) {
        catalogue.clear();
        for (const entry of items) catalogue.set(entry.key,entry);
    }
    function available() { return [...catalogue.values()]; }
    function readyToLaunch() {
        return stage === 'waiting' && catalogue.size > 0 && seats.size > 0 &&
            [...seats.values()].every(s => s.online && s.choice && s.ready);
    }
    function snapshot() {
        const people = [...seats.values()].map(s => ({
            id:s.id, name:s.name, online:s.online,waiting:!!s.waiting,trusted:!!s.trusted,confirmed:s.confirmed,confirmedId:s.confirmedId?.slice(0,10), key:s.key, party:s.party,
            choice:s.choice ? {...s.choice} : null, ready:!!s.ready, observer:!!(s.observer||s.choice?.observer),
            inGame:!!(s.key||s.observer), returning:!!s.reopen, ping:s.online?s.ping:undefined, lag:s.lag||0,
            jitter:s.online?s.jitter:undefined, lost:s.lost
        }));
        return {stage, round, restoring, people, canStart:readyToLaunch()};
    }
    function choose(s:any, key:string, party:string, observer=false) {
        if(observer && s.id==='0')return 'Ведущему нужно выбрать игровую роль.';
        if (s.key || s.observer || s.booting || stage === 'loading') return 'Сейчас роль менять нельзя.';
        if (observer) {
            if (!s.choice?.observer) s.ready=false;
            s.choice={observer:true};
            return;
        }
        if (!key && !party) {
            s.choice=null;s.ready=false;
            return;
        }
        const entry=catalogue.get(key);
        if (!entry || !entry.parties.includes(party)) return 'Выберите доступную страну и партию.';
        if (s.choice?.key!==key || s.choice?.party!==party || s.choice?.observer) {
            s.choice={key,party};
            s.ready=false;
        }
    }
    function mark(s:any, value:boolean, choice:Choice) {
        if (stage==='loading'||s.key||s.observer||s.booting) return 'Загрузка уже началась.';
        if (value !== true && value !== false) return 'Неизвестный статус готовности.';
        if (value && (!s.choice || s.choice.key!==choice?.key || s.choice.party!==choice?.party || !!s.choice.observer!==!!choice?.observer)) {
            return 'Подтвердите выбранную роль.';
        }
        s.ready=value;
    }
    function launch(s:any) {
        if (s.id!=='0') return 'Сессию запускает ведущий.';
        if (!readyToLaunch()) return 'Сначала все участники должны выбрать роль и нажать «Готов».';
        restoring=false;
        stage='loading';
        round++;
    }
    function enterObservers() {
        if(stage!=='live')return;
        for(const s of seats.values()){
            if(s.id!=='0' && s.online && s.choice?.observer && s.ready && !s.key)s.observer=true;
        }
    }
    function authorizeBoot(s:any, body:any) {
        if(s.observer||s.choice?.observer||body?.observer)return 'Наблюдатель не управляет страной.';
        if ((s.key && !s.reopen) || s.booting) return 'Сначала вернитесь в главное меню.';
        if (s.id==='0' && body?.savePayload) {
            if (stage!=='waiting' || [...seats.values()].some(p=>p.id!=='0' && (!p.online || !p.ready))) {
                return 'Перед загрузкой сохранения дождитесь готовности гостей.';
            }
            restoring=true;
            stage='loading';
            round++;
        } else {
            if ((s.id==='0' ? stage!=='loading' : stage!=='live') || !s.ready || !s.choice) {
                return 'Сначала подтвердите готовность в лобби.';
            }
            if (s.choice.key!==body?.playerKey || s.choice.party!==body?.playerControl?.partyId) {
                return 'Роль не совпадает с выбором в лобби.';
            }
        }
        s.booting=true;
    }
    function joined(s:any, actor:Choice) {
        s.booting=false;
        s.key=actor.key;
        s.party=actor.party;
        s.observer=false;
        s.choice={key:s.key,party:s.party};
        s.reopen=false;
        s.ready=true;
        if (s.id==='0') {stage='live';restoring=false}
    }
    function cancel(s:any) {
        s.booting=false;
        s.ready=false;
        if (s.id==='0' && stage==='loading') {stage='waiting';restoring=false}
    }
    function leaveMap(s:any) {
        for (const p of s.id==='0'?seats.values():[s]) {
            delete p.key;delete p.party;delete p.observer;delete p.reopen;
            p.ready=false;p.lag=0;
            p.booting=false;
        }
        if (s.id==='0') {stage='waiting';restoring=false}
    }
    function message(s:any, raw:unknown) {
        if (typeof raw!=='string') return {error:'Введите текст сообщения.'};
        const body=clean(raw);
        if (!body || body.length>limit) return {error:'Длина сообщения от 1 до 320 символов.'};
        const time=now();
        s.posted=(s.posted||[]).filter((t:number)=>t>time-4000);
        if (s.posted.length>=5) return {error:'Слишком много сообщений. Подождите несколько секунд.'};
        s.posted.push(time);
        const row = {number:++serial, time, author:s.id, name:s.name, text:body};
        timeline.push(row);
        if (timeline.length>maxMessages) timeline.shift();
        return {row};
    }
    return {install,available,snapshot,choose,mark,launch,authorizeBoot,joined,cancel,leaveMap,enterObservers,
        message,history:()=>timeline.slice(),phase:()=>stage};
}
module.exports={createLobby};
