// Google Takeout → Lampa for Windows. No account credentials or private list URLs in this file.
(function () {
'use strict'
if (window.googleTakeoutImport) return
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
async function unpack(file){
    if(!/\.zip$/i.test(file.name))return [{name:file.name,text:await file.text()}]
    const end=new DataView(await file.slice(Math.max(0,file.size-65557)).arrayBuffer())
    let p=end.byteLength-22
    while(p>=0&&end.getUint32(p,true)!==0x06054b50)p--
    if(p<0)throw Error('Повреждён ZIP')
    const off=end.getUint32(p+16,true),size=end.getUint32(p+12,true)
    if(size>16000000||off+size>file.size)throw Error('Выберите небольшой ZIP без ZIP64')
    const dir=new DataView(await file.slice(off,off+size).arrayBuffer())
    const decode=b=>new TextDecoder().decode(b)
    const out=[]
    let total=0
    for(let i=0;i<size;){
        if(dir.getUint32(i,true)!==0x02014b50)throw Error('Ошибка каталога ZIP')
        const n=dir.getUint16(i+28,true),method=dir.getUint16(i+10,true)
        const len=dir.getUint32(i+20,true),raw=dir.getUint32(i+24,true),at=dir.getUint32(i+42,true)
        const name=decode(new Uint8Array(dir.buffer,i+46,n)).split('/').pop()
        i+=46+n+dir.getUint16(i+30,true)+dir.getUint16(i+32,true)
        if(!wanted(name))continue
        if((total+=raw)>32000000)throw Error('Слишком большой экспорт')
        const header=new DataView(await file.slice(at,at+30).arrayBuffer())
        const start=at+30+header.getUint16(26,true)+header.getUint16(28,true)
        const part=file.slice(start,start+len)
        if(method!==0&&method!==8)throw Error('Неподдерживаемое сжатие')
        const reader=(method?part.stream().pipeThrough(new DecompressionStream('deflate-raw')):part.stream()).getReader()
        let count=0,chunks=[]
        for(;;){
            const {done,value}=await reader.read()
            if(done)break
            count+=value.length
            if(count>raw)throw Error('Неверный размер файла')
            chunks.push(value)
        }
        if(count!==raw)throw Error('Неполный файл')
        out.push({name,text:await new Blob(chunks).text()})
    }
    return out
}
function wanted(name){
    return /^(?:watched|просмотренные|просмотрено|просмотренные фильмы|уже просмотрено).*\.json$/i.test(name)||/^(?:watchlist|search watchlist|watchlist in search|список просмотра в поиске|список просмотра)\.csv$/i.test(name)
}
function csv(text){
    let rows=[],row=[],field='',q=false
    for(let i=0;i<=text.length;i++){
        const c=text[i]||'\n'
        if(c==='"'){
            if(q&&text[i+1]==='"'){field+='"';i++}
            else q=!q
        }else if(!q&&(c===','||c==='\n')){
            row.push(field.trim());field=''
            if(c==='\n'){rows.push(row);row=[]}
        }else field+=c
    }
    return rows
}
function mergeGoogle(files){
    const watched=[],saved=[]
    for(const f of files){
        if(/\.csv$/i.test(f.name)){
            const lines=csv(f.text)
            const h=lines.findIndex(r=>r.some(k=>/^(url|ссылка|адрес|url-адрес)$/i.test(k)))
            if(h<0)continue
            const col=lines[h].findIndex(k=>/^(title|название|заголовок)$/i.test(k))
            for(const line of lines.slice(h+1)){
                const link=line.find(k=>/^https:\/\/www\.google\.com\/search\?/i.test(k))
                if(!link)continue
                const title=line[col]||new URL(link).searchParams.get('q')||''
                saved.push({title,url:link,status:'wath'})
            }
        }else if(/\.json$/i.test(f.name)){
            const data=JSON.parse(f.text.replace(/^\uFEFF/,''))
            if(data.format==='lampa-google-1'&&Array.isArray(data.items)){
                for(const r of data.items)saved.push({...r,status:r.status==='unknown'?'wath':r.status})
                continue
            }
            if(!wanted(f.name))continue
            const entries=Array.isArray(data)?data:Object.values(data).find(Array.isArray)||[data]
            for(const r of entries){
                const key=Object.keys(r).find(k=>/^(search[ _]?query|поисковый запрос|запрос)$/i.test(k))
                if(key&&typeof r[key]==='string'&&r[key].trim())watched.push(r[key].trim())
            }
        }
    }
    const items=[...new Map(saved.map((r,i)=>[r.url||i,r])).values()]
    const key=s=>String(s||'').trim().toLowerCase().replace(/ё/g,'е').replace(/\s+/g,' ')
    const names=new Set(watched.map(key))
    const counts=new Map()
    for(const r of items)counts.set(key(r.title),(counts.get(key(r.title))||0)+1)
    for(const r of items){
        const k=key(r.title)
        if(!k||counts.get(k)>1)r.status='unknown'
        else if(names.has(k))r.status='viewed'
    }
    for(const title of new Set(watched))if(!counts.has(key(title))){items.push({title,status:'viewed'});counts.set(key(title),1)}
    if(!watched.length)throw Error('Не найден список просмотренных. Выберите Watched.json или ZIP с данными о просмотренных фильмах.')
    if(!items.length)throw Error('Нет записей')
    return items
}

function open(){
    if(document.getElementById('lg-takeout')) return
    const box=document.createElement('div')
    box.id='lg-takeout'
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
    el('h2','Google Takeout → Lampa',head)
    el('div','Выберите ZIP из Google Takeout или файлы Watched.json и списка просмотра вместе. Сверьте категории и год перед записью. Названия ищутся через TMDB, закладки могут синхронизироваться с CUB.')
    btn('Открыть Google Takeout',()=>window.open('https://takeout.google.com/','_blank','noopener'))
    const file=el('input','');file.type='file';file.accept='.json,.csv,.zip';file.multiple=true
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
    file.onchange=async()=>{
        if(busy)return
        lock(true)
        try{
            const files=[]
            for(const f of file.files)files.push(...await unpack(f))
            const items=mergeGoogle(files)
            rows=items.map(x=>({title:String(x.title||'').slice(0,300),url:/^https:\/\/www\.google\.com\/search\?/.test(x.url)?x.url:null,status:x.status==='viewed'?'history':x.status==='wath'?'wath':'unknown',year:String(x.year||''),card:null,options:[],note:''}))
            list.replaceChildren();rows.forEach(r=>{r.node=el('div','',list);draw(r)});summary()
            msg.textContent+=' · В историю '+rows.filter(r=>r.status==='history').length+' · Позже '+rows.filter(r=>r.status==='wath').length
        }catch(e){rows=[];list.replaceChildren();msg.textContent=e.message}
        finally{lock(false)}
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
                r.note=!found?'Ошибка TMDB':!found.length?'Нет результатов':r.card?'Сверьте год':'Выберите вручную'
                draw(r);await wait(300)
            }
            summary();if(failed>=4)msg.textContent+=' · Проверьте доступ Lampa к TMDB'
        }finally{lock(false)}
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
window.googleTakeoutImport=open
function start(){
    if(L.SettingsApi?.addParam)L.SettingsApi.addParam({component:'interface',param:{name:'google_takeout',type:'button'},field:{name:'Google Takeout → Lampa'},onChange:open})
    document.addEventListener('keydown',e=>{if(e.ctrlKey&&e.altKey&&e.code==='KeyT')open()})
    if(!localStorage.getItem('lg-takeout-intro')){open();localStorage.setItem('lg-takeout-intro','1')}
}
if(window.appready)start()
else L.Listener.follow('app',e=>{if(e.type==='ready')start()})
})()
