// The menu supplies localized names. The host supplies playable ids and
// their valid parties, so two clients may share a country or an exact role.
function createCampaignSelector(room, write, close, announce, i18n={locale:'ru',t:s=>s}) {
    const {t}=i18n;
    const countries = new Map();
    let entries=[];
    const normalize = s => String(s || '').toLocaleLowerCase(i18n.locale).replaceAll('ё','е').trim();
    function catalog(items) {
        entries=items;
        const regions = new Intl.DisplayNames([i18n.locale], {type:'region'});
        countries.clear();
        const features = new Map((window.__geo?.world?.features || []).map(f=>[String(f.__key),f]));
        for (const row of items) {
            const feature = features.get(String(row.key));
            if (!feature?.__playable) continue;
            const code = String(feature.__a2 || '').toUpperCase();
            const translated = /^[A-Z]{2}$/.test(code) ? regions.of(code) : '';
            const name = translated && translated !== code ? translated : feature.__name || row.key;
            const aliases = row.key==='643'?' РФ Россия Russia Российская Федерация Russian Federation':
                row.key==='804'?' Україна Ukraine':row.key==='840'?' США USA':row.key==='826'?' Британия UK':'';
            const terms = normalize([name, code, feature.__name, row.key, aliases].join(' '));
            countries.set(row.key, {...row, name, code, terms});
        }
    }
    // Match the native setup screen using this player's game language.
    function partyLabel(key, id) {
        const desc=countries.get(key)?.partyNames?.[id];
        if(desc?.customName)return desc.customName;
        const {t:gameText,getLocale}=window.__geo?.i18n||{};
        if(!desc?.noun || !gameText)return id;
        const noun=gameText('party.noun.'+desc.noun);
        let name=noun;
        if(desc.comp){
            const comp=gameText('party.comp.'+desc.comp);
            name=gameText('party.composeComplement',{noun,comp});
        }else if(desc.qual){
            const g=gameText('party.gender.'+desc.noun);
            const qual=gameText('party.qual.'+desc.qual,{g});
            name=gameText('party.compose',{noun,qual});
        }
        if(!name || name.includes('party.'))return id;
        return name[0].toLocaleUpperCase(getLocale?.())+name.slice(1);
    }
    function partyName(key, id) {
        const label=partyLabel(key,id);
        return countries.get(key)?.government === id ? t('Правительство · {0}',label) : label;
    }
    function options(query) {
        const needle=normalize(query);
        const words=needle.split(/\s+/);
        const score=c=>{
            if(!needle)return 0;
            if(c.key===needle || c.code.toLowerCase()===needle || normalize(c.name)===needle)return 0;
            const tokens=c.terms.split(/\s+/);
            if(tokens.includes(needle))return 1;
            if(c.terms.startsWith(needle))return 2;
            return tokens.some(word=>word.startsWith(needle))?3:4;
        };
        return [...countries.values()].filter(c => words.every(w=>c.terms.includes(w)))
            .sort((a,b)=>score(a)-score(b)||a.name.localeCompare(b.name, i18n.locale));
    }

    let launch = 0, authorizedClick = false;
    const sleep = ms => new Promise(resolve=>setTimeout(resolve,ms));
    const find = id => document.getElementById(id);
    async function begin(choice) {
        if(!choice || choice.observer)return;
        const request=++launch,initial=room();
        // A new connection or role can supersede an earlier setup animation.
        // The old callback must neither start nor cancel the new attempt.
        const matches=()=>{
            const s=room(),me=s.people?.find(p=>p.id===s.self);
            return request===launch && s.link && s.mode===initial.mode && s.self===initial.self &&
                s.round===initial.round && s.stage===initial.stage && me?.ready && !me.observer &&
                (!me.key||me.returning) && me.choice?.key===choice.key && me.choice.party===choice.party;
        };
        try {
            if (window.__geo?.getSim?.()) throw Error(t('Для смены кампании вернитесь в главное меню.'));
            if (!find('screen-setup')?.classList.contains('active')) {
                if (!find('screen-menu')?.classList.contains('active')) throw Error(t('Откройте главное меню игры.'));
                find('btn-new').click();
                await sleep(680);
            }
            if (!matches()) return;
            const ui=window.__geo.ui;
            const data=ui._suByKey?.get(choice.key);
            if(!data)throw Error(t('Выбранная страна недоступна на этом компьютере.'));
            ui._suPick(data);
            if(ui._suPreview?.governmentPartyId===choice.party)ui._suChooseRole('government');
            else {
                ui._suChooseRole('party');
                ui._suChooseParty(choice.party);
            }
            const start=find('btn-start');
            for(let attempt=0;attempt<24 && start?.disabled && matches();attempt++)await sleep(100);
            if(!matches())return;
            if(!start || start.disabled || ui.setupPlayerControlIntent()?.partyId!==choice.party)
                throw Error(t('Выбранная партия недоступна. Проверьте версии игры у участников.'));
            authorizedClick=true;
            close();
            start.click();
        } catch(error) {
            if(!matches())return;
            write({kind:'lobby',action:'failed'});
            announce(error.message);
        } finally {
            authorizedClick=false;
        }
    }

    // Do not allow the regular New Game button to bypass the lobby.
    find('btn-start')?.addEventListener('click',event=>{
        if (room().mode==='off' || authorizedClick) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        announce(t('Выберите роль и подтвердите готовность в окне «Мультиплеер».'));
    }, true);

    return {catalog, localize:()=>catalog(entries), options, countries, partyLabel, partyName, begin};
}
