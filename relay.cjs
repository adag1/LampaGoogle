// Local relay for Lampa.exe and Tampermonkey. Node 20+.
const http=require('node:http')
const sessions=new Map()
const host='127.0.0.1:38473'
http.createServer((q,r)=>{
    const origin=q.headers.origin
    if(q.headers.host!==host || (origin && !['null','https://www.google.com'].includes(origin)))return r.writeHead(403).end()
    r.setHeader('Access-Control-Allow-Origin',origin||'null')
    r.setHeader('Access-Control-Allow-Headers','X-Lampa-Job, Content-Type')
    r.setHeader('Access-Control-Allow-Methods','POST, GET, OPTIONS')
    r.setHeader('Cache-Control','no-store')
    if(q.method==='OPTIONS')return r.writeHead(204).end()
    const id=q.headers['x-lampa-job']
    if(!/^[a-f0-9]{48}$/.test(id||'')||q.url!=='/job')return r.writeHead(403).end()
    if(q.method==='GET')return r.end(sessions.get(id)?.data||'{}')
    if(q.method!=='POST'||(!sessions.has(id)&&sessions.size>=12))return r.writeHead(400).end()
    let data=''
    q.setEncoding('utf8')
    q.on('data',s=>{data+=s;if(data.length>3000000)q.destroy()})
    q.on('end',()=>{
        try{JSON.parse(data)}catch{return r.writeHead(400).end()}
        sessions.set(id,{data,time:Date.now()})
        r.end('{}')
    })
}).listen(38473,'127.0.0.1',()=>console.log('Google → Lampa ready. Close this window to stop.'))
setInterval(()=>{for(const [id,s] of sessions)if(Date.now()-s.time>3600000)sessions.delete(id)},60000).unref()
