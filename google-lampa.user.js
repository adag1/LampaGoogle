// ==UserScript==
// @name         Google → Lampa Windows
// @version      0.4.1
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
if(window.top!==window.self||!location.pathname.startsWith('/interests/saved'))return
const legacy=location.hash.match(/^#lampa-([a-f0-9]{48})$/)
if(!legacy)return
let job=GM_getValue('queue',null)
const info=document.createElement('div')
info.style.cssText='position:fixed;bottom:8px;right:8px;background:#142037;color:white;padding:10px;z-index:2147483647;font:14px Arial;border-radius:8px'
document.body.append(info)
let stop=false
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
const norm=s=>String(s||'').toLowerCase().replace(/ё/g,'е').replace(/[^а-яa-z0-9]+/g,' ').trim()
function notify(message){info.textContent='Lampa · '+message;info.title='Нажмите для паузы'}
info.onclick=()=>{stop=true;notify('Пауза')}
function send(payload){
    return new Promise((ok,fail)=>GM_xmlhttpRequest({url:'http://127.0.0.1:38473/'+ 'job',method:'POST',anonymous:true,headers:{'X-Lampa-Job':legacy[1],'Content-Type':'application/json'},data:JSON.stringify(payload),timeout:12000,onload:r=>r.status===200?ok():fail(Error('Помощник '+r.status)),onerror:()=>fail(Error('Нет связи')),ontimeout:()=>fail(Error('Таймаут'))}))
}
function parse(doc,row){
    const text=a=>(a.textContent||'').trim()
    const pressed=[...doc.querySelectorAll('[aria-pressed]')]
    const control=pressed.find(a=>a.getAttribute('jscontroller')==='I5Flqd'||/^(уже )?(посмотрел[аи]?|смотрел[аи]?|просмотрено|посмотрено|вы посмотрели)\??$/i.test(text(a)))
    const later=pressed.find(a=>a.getAttribute('jscontroller')==='TdUNyc'||/^хочу посмотреть$/i.test((a.getAttribute('aria-label')||text(a)).trim()))
    const fields=[...doc.querySelectorAll('[data-attrid="title"],[data-attrid="subtitle"],[role="heading"],h1,h2,span,div')].filter(a=>a.childElementCount<4&&a.textContent.length<250)
    const name=fields.find(a=>norm(text(a))===norm(row.title))
    const year=fields.find(a=>/^\d{4}\s*г\.?\s*[‧·•]/.test(text(a)))
    const title=doc.querySelector('[data-attrid="title"]')
    if(!control&&!later)return 'no-buttons'
    if(!name||title&&norm(text(title))!==norm(row.title))return 'different-title'
    if(!year)return 'no-year'
    row.year=text(year).slice(0,4)
    if(control?.getAttribute('aria-pressed')==='true')row.status='viewed'
    else if(later?.getAttribute('aria-pressed')==='true')row.status='wath'
    else return 'inactive'
    return 'matched'
}
async function run(){
    if(!job?.items?.length){
        const cards=new Map()
        for(let i=0;i<80;i++){
            const root=document.querySelector('h2')
            if(!root||!root.textContent.includes('Список просмотра в Поиске')){
                const a=[...document.links].find(a=>a.pathname.includes('/saved/list/')&&/Список просмотра в Поиске/i.test(a.getAttribute('aria-label')||a.innerText))
                if(a&&a.origin===location.origin){a.click();await sleep(1300);continue}
                await sleep(500);continue
            }
            for(const a of document.querySelectorAll('a[aria-label][href*="/search"]')){
                if(a.origin===location.origin&&a.pathname==='/search'&&a.search.includes('stick=')&&a.getClientRects().length)cards.set(a.href,{title:a.innerText.trim(),url:a.href,status:'unknown'})
            }
            const next=[...document.querySelectorAll('[aria-label="Следующая страница"]')].find(a=>a.getClientRects().length)
            if(!next||next.disabled)break
            next.click();await sleep(1500)
        }
        if(!cards.size)throw Error('Список не загружен')
        job={items:[...cards.values()],i:0}
    }
    const rows=job.items
    let misses=0
    async function report(message,done=false){
        GM_setValue('queue',job)
        notify(message)
        const data={message}
        Object.assign(data,{items:rows,position:job.i})
        if(done)data.format='lampa-google-1'
        await send(data)
    }
    await report('Проверка очереди '+rows.length)
    for(let i=0;i<rows.length;i++){
        if(stop)return
        const row=rows[i]
        if(row.status!=='unknown'&&row.year)continue
        if(!row.title){row.reason='no-title';continue}
        const url=new URL('/search',location.origin)
        url.searchParams.set('hl','ru')
        url.searchParams.set('q',row.title+' в ролях')
        const r=await fetch(url,{credentials:'same-origin',signal:AbortSignal.timeout(25000)})
        if(!r.ok||new URL(r.url).pathname!=='/search')throw Error('Остановка Google '+r.status)
        const html=await r.text()
        if(/id=["']captcha-form|\/sorry\/index/.test(html))throw Error('Нужна проверка Google')
        const doc=new DOMParser().parseFromString(html,'text/html')
        row.reason=parse(doc,row)
        job.i=i+1
        misses=row.reason==='no-buttons'?misses+1:0
        await report('Проверено '+job.i+' / '+rows.length+' · '+row.reason)
        if(misses>=7)throw Error('Google не вернул кнопки для 7 карточек')
        await sleep(2200)
    }
    await report('Очередь проверена',true)
}
try{await navigator.locks.request('lampa-import',{ifAvailable:true},lock=>lock?run():notify('Уже выполняется'))}
catch(e){notify(e.message);await send({message:e.message,position:job?.i,items:job?.items}).catch(()=>{})}
})()
