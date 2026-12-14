// ==UserScript==
// @name         Google → Lampa Windows
// @version      0.3.0
// @match        https://www.google.com/interests/saved*
// @match        https://www.google.com/search*
// @connect      127.0.0.1
// @grant        GM_xmlhttpRequest
// @grant        GM_setValue
// @grant        GM_getValue
// @run-at       document-idle
// ==/UserScript==
(async function(){
'use strict'
const start=location.hash.match(/^#lampa-([a-f0-9]{48})$/)
const key='lampaJobId'
if(start)sessionStorage.setItem(key,start[1])
const id=sessionStorage.getItem(key)
if(!id)return
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
let job=GM_getValue('queue',null)
const panel=document.createElement('div')
panel.style.cssText='position:fixed;bottom:20px;right:20px;background:#142037;color:white;padding:16px;z-index:2147483647;font:15px Arial;border-radius:12px;max-width:440px'
document.body.append(panel)
const info=document.createElement('span');panel.append(info)
function button(text,fn){const b=document.createElement('button');b.textContent=text;b.style.cssText='background:#3367c7;color:white;padding:9px;margin:6px;border:0;border-radius:7px;cursor:pointer';b.onclick=fn;panel.append(b)}
const save=()=>GM_setValue('queue',job)
function send(data){
    return new Promise((ok,fail)=>GM_xmlhttpRequest({url:'http://127.0.0.1:38473/job',method:'POST',anonymous:true,headers:{'X-Lampa-Job':id,'Content-Type':'application/json'},data:JSON.stringify(data),timeout:5000,onload:r=>r.status===200?ok():fail(),onerror:fail,ontimeout:fail}))
}
function exportFile(){
    const a=document.createElement('a')
    a.href=URL.createObjectURL(new Blob([JSON.stringify({format:'lampa-google-1',items:job.items})],{type:'application/json'}))
    a.download='google-lampa.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000)
}
let paused=false
function pause(){paused=true;sessionStorage.removeItem(key);info.textContent='Пауза. Для продолжения снова запустите импорт из Lampa.'}
async function finish(){
    pause();save()
    await send({format:'lampa-google-1',items:job.items})
    info.textContent='Передано в Lampa · '+job.items.length
}
async function go(){
    if(paused)return
    if(job.i>=job.items.length)return finish()
    const item=job.items[job.i]
    if(!item.title){job.i++;save();return go()}
    location.assign('https://www.google.com/search?hl=ru&q='+encodeURIComponent(item.title+' в ролях'))
}
async function scan(){
    const items=new Map()
    for(let page=0;page<100;page++){
        if(paused)return
        const links=[...document.querySelectorAll('a[aria-label][href*="/search"]')]
        for(const a of links)if(a.getClientRects().length && a.origin===location.origin && a.pathname==='/search' && a.search.includes('stick=')){
            items.set(a.href,{title:a.innerText.trim()||new URL(a.href).searchParams.get('q')||'',url:a.href,status:'unknown'})
        }
        const next=[...document.querySelectorAll('[aria-label="Следующая страница"],[aria-label="Next page"]')].find(a=>a.getClientRects().length)
        info.textContent='Собрано '+items.size
        if(!next||next.disabled||next.getAttribute('aria-disabled')==='true')break
        const old=location.href
        next.click()
        for(let i=0;i<60&&location.href===old;i++)await sleep(200)
        await sleep(1200)
        if(location.href===old)break
    }
    const total=document.body.innerText.match(/(\d+)\s+объект/)
    if(!items.size||total&&items.size!==Number(total[1]))throw Error('Не все страницы загружены. Откройте первую страницу подборки.')
    job={items:[...items.values()],i:0,misses:0};save();await go()
}
try{
    if(start){
        await send({message:'Chrome подключён. Откройте список просмотра.'})
        if(job&&job.i<job.items.length){info.textContent='Продолжить с '+(job.i+1)+' из '+job.items.length+'?'
            button('Продолжить',()=>{job.misses=0;save();go()})
            button('Заново',()=>{GM_setValue('queue',null);location.reload()})
            button('Передать собранное',finish);return}
    }
    if(location.pathname.startsWith('/interests/saved')){
        info.textContent='Откройте «Список просмотра в Поиске»'
        for(let i=0;i<40;i++){
            const a=[...document.links].find(a=>a.pathname.includes('/saved/list/')&&/Список просмотра в Поиске/i.test(a.getAttribute('aria-label')||a.innerText))
            if(a&&!location.pathname.includes('/saved/list/')){location.assign(a.href);return}
            if(location.pathname.includes('/saved/list/')&&document.querySelector('a[aria-label][href*="/search"]'))break
            await sleep(300)
        }
        if(!location.pathname.includes('/saved/list/')||!document.body.innerText.includes('Список просмотра в Поиске'))return
        button('Стоп',pause);await scan();return
    }
    const row=job?.items[job.i]
    if(!row||new URL(location.href).searchParams.get('q')!==row.title+' в ролях'){pause();return}
    info.textContent=(job.i+1)+' / '+job.items.length+' · '+row.title
    button('Пауза',pause);button('Передать сейчас',finish);button('JSON',exportFile)
    await sleep(2200)
    if(paused)return
    const norm=s=>s.toLowerCase().replace(/ё/g,'е').replace(/[^а-яa-z0-9]+/g,' ').trim()
    const lines=document.body.innerText.split('\n').map(s=>s.trim())
    const index=lines.findIndex((s,i)=>norm(s)===norm(row.title)&&/^\d{4}\s*г/.test(lines[i+1]||''))
    const buttons=[...document.querySelectorAll('[aria-pressed]')].filter(a=>a.getClientRects().length)
    const active=re=>buttons.some(a=>a.getAttribute('aria-pressed')==='true'&&re.test((a.innerText||a.getAttribute('aria-label')||'').trim()))
    if(index>=0&&document.body.innerText.includes("В ролях")){
        row.year=lines[index+1].slice(0,4)
        if(buttons.some(a=>a.getAttribute('aria-pressed')==='true'&&a.getAttribute('jscontroller')==='I5Flqd')||active(/^(уже )?(посмотрел[аи]?|смотрел[аи]?|просмотрено|посмотрено|вы посмотрели)\??$/i))row.status='viewed'
        else if(active(/^хочу посмотреть$/i))row.status='wath'
    }
    job.i++;job.misses=row.status==='unknown'?job.misses+1:0;save()
    await send({message:'Проверено '+job.i+' / '+job.items.length+' · '+row.title})
    if(job.misses>=5){pause();await send({message:'Пауза после 5 неизвестных статусов. Проверьте Chrome.'});return}
    await sleep(2500);await go()
}catch(err){pause();info.textContent='Проверьте помощник и Google. '+(err?.message||'Нет связи');if(job)button('JSON',exportFile)}
})()
