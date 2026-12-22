/* Backup route for phones that cannot reach the computer directly (mobile data, guest or mesh wifi).
   Passes messages between the big screen and the phones of one room; keeps nothing. */
import {createServer} from 'node:http';
import {WebSocketServer} from 'ws';
const rooms=new Map(),iid=Math.random().toString(36).slice(2,8);
const out=(w,m)=>{if(w&&w.readyState===1)w.send(typeof m==='string'?m:JSON.stringify(m))};
const server=createServer((q,r)=>{r.setHeader('cache-control','no-store');r.end('ok')});
const wss=new WebSocketServer({server,maxPayload:65536});
wss.on('connection',(w,req)=>{
 const q=new URL(req.url,'http://x').searchParams,code=q.get('r')||'',id=(q.get('id')||'').slice(0,40);
 w.on('error',()=>{});
 if(!/^[A-Z]{4}$/.test(code)||!id)return w.close(4000);
 if((q.get('have')||'').split('.').includes(iid)){out(w,{x:'dup'});return w.close(4003)}
 let R=rooms.get(code);
 if(q.get('role')==='h'){
  if(R&&R.key!==id)return w.close(4001);
  if(!R)rooms.set(code,R={key:id,hosts:[],ph:new Map()});
  R.hosts.push(w);out(w,{x:'ready',iid});
  w.on('message',b=>{let m;try{m=JSON.parse(b)}catch(e){return}if(m&&m.i)out(R.ph.get(m.i),m.close?{x:'bye'}:JSON.stringify({d:m.d}));else out(w,{x:'pong'})});
  w.on('close',()=>{R.hosts=R.hosts.filter(h=>h!==w);if(!R.hosts.length){rooms.delete(code);for(const p of R.ph.values())p.close(4004)}});
  return}
 if(!R){out(w,{x:'nohost',iid});return w.close(4004)}
 if(R.ph.size>=24)return w.close(4002);
 const host=()=>R.hosts[R.hosts.length-1];
 R.ph.set(id,w);out(w,{x:'ready',iid});
 w.on('message',b=>{let d;try{d=JSON.parse(b)}catch(e){return}out(host(),{i:id,d})});
 w.on('close',()=>{if(R.ph.get(id)===w){R.ph.delete(id);out(host(),{i:id,gone:1})}});
});
export default server;
