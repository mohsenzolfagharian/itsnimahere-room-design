const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const {randomUUID} = require('node:crypto');
const dir = process.env.DATA_DIR || path.join(__dirname,'data');
fs.mkdirSync(dir,{recursive:true});
const db = path.join(dir,'room.json');
const types = ['bunk','bed','desk','chair','tv','sofa','shelf','drawer','rug','custom'];
const initial = {room:{width:310,length:370,closetDepth:60,clearance:75,doorWidth:80,windowX:95,windowWidth:165},items:[
{id:'bed1',type:'bunk',name:'تخت دوطبقه',x:0,y:90,w:100,h:205},
{id:'desk1',type:'desk',name:'میز مشترک',x:165,y:110,w:65,h:130},
{id:'chair1',type:'chair',name:'صندلی ۱',x:175,y:60,w:45,h:45},
{id:'chair2',type:'chair',name:'صندلی ۲',x:175,y:245,w:45,h:45},
{id:'tv1',type:'tv',name:'تلویزیون دیواری',x:300,y:130,w:10,h:105}]};
function validate(p){
 const num=(n,min,max)=>typeof n==='number'&&Number.isFinite(n)&&n>=min&&n<=max&&Math.round(n)===n;
 if(!p||typeof p!=='object'||!p.room||!Array.isArray(p.items)||p.items.length>100)throw Error('Invalid plan');
 const r=p.room;
 for(const [key,min,max] of [['width',150,1500],['length',150,1500],['closetDepth',0,150],['clearance',0,150],['doorWidth',0,150],['windowX',0,1500],['windowWidth',0,1500]])if(!num(r[key],min,max))throw Error('Invalid room: '+key);
 if(r.windowX+r.windowWidth>r.width||r.doorWidth>Math.min(r.width,r.length)||r.clearance>r.length)throw Error('Room opening outside bounds');
 const ids=new Set();
 const items=p.items.map(i=>{
 if(!i||typeof i.id!=='string'||! /^[a-zA-Z0-9_-]{1,64}$/.test(i.id)||ids.has(i.id)||!types.includes(i.type)||typeof i.name!=='string'||!i.name.trim()||i.name.length>80)throw Error('Invalid furniture');
 ids.add(i.id);
 if(!num(i.w,5,r.width)||!num(i.h,5,r.length)||!num(i.x,0,r.width-i.w)||!num(i.y,0,r.length-i.h))throw Error('Furniture outside room');
 return {id:i.id,type:i.type,name:i.name.trim(),x:i.x,y:i.y,w:i.w,h:i.h};
 });
 return {room:Object.fromEntries(['width','length','closetDepth','clearance','doorWidth','windowX','windowWidth'].map(k=>[k,r[k]])),items};
}
let state;
function persist(s){const tmp=db+'.'+randomUUID()+'.tmp';fs.writeFileSync(tmp,JSON.stringify(s,null,2),{mode:0o600});fs.renameSync(tmp,db);}
if(fs.existsSync(db)){const s=JSON.parse(fs.readFileSync(db,'utf8'));if(!Number.isSafeInteger(s.version)||s.version<1)throw Error('Invalid saved version');state={version:s.version,plan:validate(s.plan)};}else{state={version:1,plan:initial};persist(state);}
const assets={'/':['index.html','text/html; charset=utf-8'],'/index.html':['index.html','text/html; charset=utf-8'],'/app.js':['app.js','text/javascript; charset=utf-8'],'/style.css':['style.css','text/css; charset=utf-8']};
function json(res,status,body){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(body));}
const server=http.createServer(async(req,res)=>{
 res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','same-origin');res.setHeader('X-Frame-Options','DENY');res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'");
 const url=req.url.split('?')[0];
 if(url==='/api/plan'){
  if(req.method==='GET')return json(res,200,state);
  if(req.method!=='PUT'){res.setHeader('Allow','GET, PUT');return json(res,405,{error:'Method not allowed'});}
  // No login by design. Reject browser cross-origin writes, not anonymous direct clients.
  if(req.headers.origin){try{if(new URL(req.headers.origin).host!==req.headers.host)return json(res,403,{error:'Cross-origin write denied'});}catch{return json(res,403,{error:'Invalid origin'});}}
  if(!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']||''))return json(res,415,{error:'JSON required'});
  let chunks=[],size=0;
  try{for await(const chunk of req){size+=chunk.length;if(size>65536){json(res,413,{error:'Request too large'});return;}chunks.push(chunk);}
   const payload=JSON.parse(Buffer.concat(chunks).toString('utf8'));if(!Number.isSafeInteger(payload.version))return json(res,400,{error:'Invalid version'});
   const plan=validate(payload.plan);
   if(payload.version!==state.version)return json(res,409,state);
   const next={version:state.version+1,plan};persist(next);state=next;return json(res,200,state);
  }catch(e){if(!res.headersSent)return json(res,e.code?500:400,{error:e.code?'Cannot save plan':e.message});return;}
 }
 if(url==='/healthz'&&req.method==='GET')return json(res,200,{ok:true});
 if(!assets[url]||!['GET','HEAD'].includes(req.method))return json(res,404,{error:'Not found'});
 const [file,mime]=assets[url];res.writeHead(200,{'Content-Type':mime,'Cache-Control':'no-cache'});res.end(req.method==='HEAD'?undefined:fs.readFileSync(path.join(__dirname,'public',file)));
});
server.requestTimeout=15000;server.headersTimeout=10000;server.listen(Number(process.env.PORT||3000),'0.0.0.0',()=>console.log('Room Planner ready'));
