// Google → Lampa for Windows. No account credentials or private list URLs in this file.
(function () {
'use strict'
if (window.googleLampaImport) return
const L = window.Lampa
const norm = s => String(s || '').toLowerCase().replace(/ё/g,'е').replace(/[^a-zа-я0-9]+/g,' ').trim()
const wait = ms => new Promise(resolve => setTimeout(resolve,ms))
function choose(title,results) {
    const key=norm(title)
    const exact=results.filter(c=>key && [c.name,c.title,c.original_name,c.original_title].some(n=>norm(n)===key))
    return exact.length===1 ? exact[0] : null
}
function search(title) {
    return new Promise(resolve=>{
        const timer=setTimeout(()=>resolve(null),16000)
        function finish(x){clearTimeout(timer);resolve(x)}
        try {
            L.Api.sources.tmdb.get('search/multi',{query:encodeURIComponent(title),langs:'ru-RU'},data=>{
                finish((data.results||[]).filter(c=>c.id && ['movie','tv'].includes(c.media_type)))
            },()=>finish(null))
        } catch(e){finish(null)}
    })
}
const labels={unknown:'Пропустить',wath:'Позже',history:'История просмотров'}
function apply(card,status) {
    const flags=L.Favorite.check(card)
    if(!['history','wath'].includes(status))return 'Пропущено'
    if(flags[status])return 'Уже есть'
    if(status==='history'?flags.wath:flags.history||flags.viewed)return 'Конфликт меток'
    L.Favorite.add(status,card)
    return L.Favorite.check(card)[status]?'Добавлено':'Отправлено, проверьте синхронизацию'
}
function open(){
    if(document.getElementById('lg-import')) return
    const box=document.createElement('div')
    box.id='lg-import'
    box.style.cssText='position:fixed;inset:4%;z-index:2147483647;background:#141a24;color:white;padding:24px;overflow:auto;font:16px/1.5 Segoe UI;border-radius:20px;box-shadow:0 0 0 100vw #000b;user-select:text'
    document.body.append(box)
    function el(tag,text,parent=box){
        const e=document.createElement(tag);e.textContent=text;parent.append(e)
        if(['button','input','select'].includes(tag))e.style.cssText='background:#30425a;color:white;font:inherit;border:0;border-radius:8px;padding:7px;margin:4px;max-width:100%;cursor:pointer'
        return e
    }
    function btn(name,fn,parent){const b=el('button',name,parent);b.onclick=fn;return b}
    function select(values,value,fn,parent){
        const s=el('select','',parent)
        for(const [k,v] of Object.entries(values))el('option',v,s).value=k
        s.value=value;s.onchange=()=>fn(s.value);return s
    }
    let rows=[],busy=false,stop=false
    const head=el('div','')
    head.style.cssText='position:sticky;top:-24px;background:#141a24;padding:12px 0;z-index:1'
    btn('Закрыть',()=>{if(busy){stop=true;return}box.remove()},head).style.float='right'
    el('h2','Google → Lampa',head)
    el('div','Запустите start.cmd и нажмите «Подключить Google и начать». Войдите в Google в Chrome. JSON можно загрузить отдельно. Для поиска названия передаются в TMDB через Lampa. При включённой синхронизации закладки попадут в CUB.')
    btn('Открыть Google Сохранённые',()=>window.open('https://www.google.com/interests/saved?hl=ru','_blank','noopener'))
    const file=el('input','');file.type='file';file.accept='.json';file.multiple=true
    el('p','История может сократиться до 100 записей при следующем воспроизведении. Даты и прогресс просмотра не переносятся.')
    const msg=el('div','Выберите файл',head)
    const controls=el('div','',head), list=el('div','')
    function summary(){
        msg.textContent='Всего '+rows.length+'  ·  Найдено '+rows.filter(r=>r.card).length+'  ·  Выбрано '+rows.filter(r=>r.card&&r.status!=='unknown').length+'  ·  Без статуса '+rows.filter(r=>r.status==='unknown').length
    }
    function draw(r){
        const d=r.node;d.replaceChildren()
        d.style.cssText='display:grid;grid-template-columns:30% 33% 21% 16%;align-items:center;border-bottom:1px solid #ffffff22;padding:5px 0;overflow-wrap:anywhere'
        const left=el('div','',d)
        const input=el('input','',left);input.value=r.title;input.placeholder='Введите название';input.style.width='70%'
        input.onchange=()=>{r.title=input.value.trim();r.card=null;r.options=[];r.note='Повторите поиск';draw(r);summary()}
        if(r.year)el('span',r.year,left)
        if(r.url)btn('↗',()=>window.open(r.url,'_blank','noopener'),left)
        const options={'-1':'Выберите карточку'}
        r.options.forEach((c,i)=>options[i]=(c.media_type==='tv'?'Сериал · ':'Фильм · ')+(c.name||c.title)+' · '+(c.release_date||c.first_air_date||'').slice(0,4))
        select(options,String(r.options.indexOf(r.card)),i=>{r.card=r.options[i]||null;r.note='';draw(r);summary()},d)
        select(labels,r.status,s=>{r.status=s;summary()},d)
        el('span',r.note,d)
    }
    const auto=el('input','',controls);auto.type='checkbox'
    el('span','Сразу добавить точные совпадения с годом',controls)
    let poll,automatic=false
    btn('Подключить Google и начать',async()=>{
        if(busy)return
        clearInterval(poll)
        const id=Array.from(crypto.getRandomValues(new Uint8Array(24)),v=>v.toString(16).padStart(2,'0')).join('')
        const read=async()=>{const r=await fetch('http://127.0.0.1:38473/job',{headers:{'X-Lampa-Job':id},cache:'no-store'});if(!r.ok)throw Error();return r.json()}
        try{
            await read()
            window.open('https://www.google.com/interests/saved?hl=ru#lampa-'+id,'_blank')
            msg.textContent='Ожидаю Chrome. Нужен скрипт Google → Lampa Windows в Tampermonkey.'
            poll=setInterval(async()=>{
                if(!box.isConnected){clearInterval(poll);return}
                try{
                    const result=await read()
                    if(result.message)msg.textContent=result.message
                    if(result.format==='lampa-google-1'){
                        clearInterval(poll)
                        await load([new Blob([JSON.stringify(result)])])
                        if(rows.length){automatic=auto.checked;lookup.click()}
                    }
                }catch(e){msg.textContent='Связь с помощником прервана'}
            },3000)
        }catch(e){msg.textContent='Сначала запустите start.cmd на компьютере'}
    },controls)
    file.onchange=()=>{clearInterval(poll);load(file.files)}
    async function load(files){
        if(busy)return
        try{
            const items=[]
            for(const f of files){
                const data=JSON.parse(await f.text())
                if(data.format!=='lampa-google-1'||!Array.isArray(data.items))throw Error()
                items.push(...data.items)
            }
            if(!items.length||items.length>10000)throw Error()
            rows=items.map(x=>({title:String(x.title||'').slice(0,300),url:/^https:\/\/www\.google\.com\/search\?/.test(x.url)?x.url:null,status:x.status==='viewed'?'history':x.status==='wath'?'wath':'unknown',year:String(x.year||''),card:null,options:[],note:''}))
            list.replaceChildren();rows.forEach(r=>{r.node=el('div','',list);draw(r)});summary()
        }catch(e){msg.textContent='Ошибка файла. Выберите JSON экспорта Google → Lampa.'}
    }
    function lock(v){busy=v;file.disabled=v;list.inert=v;stop=false}
    btn('Назначить без статуса',()=>{
        if(busy)return
        for(const r of rows)if(r.status==='unknown'){r.status=batch.value;draw(r)}
        summary()
    },controls)
    const batch=select(labels,'unknown',()=>{},controls)
    const lookup=btn('Найти в TMDB',async()=>{
        if(busy||!rows.length)return
        lock(true)
        try{
            let failed=0
            for(const [i,r] of rows.entries()){
                if(stop||failed>=4)break
                if(r.card||!r.title||r.status==='unknown')continue
                msg.textContent='Поиск '+(i+1)+' / '+rows.length+' · '+r.title
                const found=await search(r.title)
                failed=found?0:failed+1
                r.options=found||[];r.card=choose(r.title,r.options.filter(c=>!r.year||(c.first_air_date||c.release_date||'').startsWith(r.year)))
                if(automatic&&(!r.year||!r.options.every(c=>(c.release_date||c.first_air_date))))r.card=null
                r.note=!found?'Ошибка TMDB':!found.length?'Нет результатов':r.card?'Сверьте год':'Выберите вручную'
                draw(r);await wait(300)
            }
            summary();if(failed>=4)msg.textContent+=' · Проверьте доступ Lampa к TMDB'
            if(automatic&&!stop&&failed<4&&rows.some(r=>r.card&&r.status!=='unknown')){
                lock(false);await write(true)
            }
        }finally{automatic=false;lock(false)}
    },controls)
    btn('Стоп',()=>{stop=true},controls)
    btn('Записать выбранные',()=>write(false),controls)
    async function write(autoMode){
        if(busy)return
        const plan=rows.filter(r=>r.card&&r.status!=='unknown')
        if(!plan.length){msg.textContent='Нужны карточки и статусы';return}
        if(!autoMode&&!confirm('Передать в закладки Lampa '+plan.length+' записей? Проверьте годы и категории.'))return
        lock(true)
        const counts={},seen=new Map()
        try{
            for(const r of plan.reverse()){
                if(stop)break
                const c=r.card
                try{
                    const duplicate=seen.get(c.id)
                    if(duplicate && (duplicate.status!==r.status||duplicate.card.media_type!==c.media_type))r.note='Конфликт ID'
                    else if(duplicate)r.note='Повтор'
                    else{seen.set(c.id,r);r.note=apply(c,r.status)}
                }catch(e){r.note='Ошибка записи'}
                counts[r.note]=(counts[r.note]||0)+1;draw(r)
                msg.textContent=Object.entries(counts).map(([k,v])=>k+' '+v).join(' · ')
                await wait(350)
            }
        }finally{lock(false)}
    }
}
window.googleLampaImport=open
function start(){
    if(L.SettingsApi?.addParam)L.SettingsApi.addParam({component:'interface',param:{name:'google_import',type:'button'},field:{name:'Google → Lampa'},onChange:open})
    document.addEventListener('keydown',e=>{if(e.ctrlKey&&e.altKey&&e.code==='KeyG')open()})
    if(!localStorage.getItem('lg-intro')){open();localStorage.setItem('lg-intro','1')}
}
if(window.appready)start()
else L.Listener.follow('app',e=>{if(e.type==='ready')start()})
})()
