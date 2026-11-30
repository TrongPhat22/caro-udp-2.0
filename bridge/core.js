'use strict';
const http=require('node:http');
const dgram=require('node:dgram');
const dns=require('node:dns').promises;
const crypto=require('node:crypto');
const fs=require('node:fs').promises;
const path=require('node:path');
const PUBLIC=path.resolve(__dirname,'../web');
const STATIC={'/':['index.html','text/html; charset=utf-8'],'/style.css':['style.css','text/css; charset=utf-8'],'/app.js':['app.js','text/javascript; charset=utf-8']};
const MAX_PACKET=4096;
function createWebBridge({webHost='127.0.0.1',webPort=3001,defaultUdpHost='127.0.0.1',defaultUdpPort=41234,mode='direct',log=console.log}={}) {
  const sessions=new Map();
  let running=false;
  let cleanupInterval=null;
  const emit=(s,payload)=>{
    for(const res of s.listeners){try{res.write(`event: update\ndata: ${JSON.stringify(payload)}\n\n`);}catch{s.listeners.delete(res);}}
  };
  const notify=(s,message,severity='info')=>{
    s.notice=message;
    emit(s,{kind:'notice',message,severity,time:Date.now()});
    if(severity==='error')log(`[CLIENT ${s.sid.slice(0,5)}] ${message}`);
  };
  const healthy=s=> Boolean(s.socket && s.socketReady && (Date.now()-s.lastPong<10000));
  const snapshot=s=>({kind:'snapshot',mode,ready:!!s.socketReady,serverSeen:healthy(s),
    host:s.host,port:s.port,udpLocalPort:s.socketReady?s.socket.address().port:null,
    defaultUdpHost,defaultUdpPort,game:s.game,notice:s.notice});
  function createSession(){
    const s={sid:crypto.randomUUID(),clientId:crypto.randomUUID(),socket:null,socketReady:false,host:null,port:null,
      lastPong:0,game:null,notice:'Chưa kiểm tra UDP Server.',listeners:new Set(),pending:new Map(),pingPending:null,
      timer:null,updated:Date.now(),sequence:0};
    sessions.set(s.sid,s);return s;
  }
  function clearPending(s){for(const p of s.pending.values())clearTimeout(p.timer);s.pending.clear();s.pingPending=null;}
  function closeUdp(s){
    clearPending(s);clearInterval(s.timer);s.timer=null;
    if(s.socket){const old=s.socket;s.socket=null;try{old.close();}catch{}}
    s.socketReady=false;s.lastPong=0;s.host=null;s.port=null;s.game=null;
    emit(s,snapshot(s));
  }
  const newRequestId=s=>`${s.sid.slice(0,8)}-${Date.now()}-${++s.sequence}`;
  function acknowledge(s,id){
    const item=s.pending.get(id);if(!item)return;
    clearTimeout(item.timer);s.pending.delete(id);
    if(item.type==='PING'&&s.pingPending===id)s.pingPending=null;
  }
  function send(s,packet,{retry=true,quiet=false}={}){
    if(!s.socketReady||!s.socket)throw Error('Client UDP chưa mở Socket.');
    const bytes=Buffer.from(JSON.stringify({...packet,v:2,clientId:s.clientId}),'utf8');
    if(bytes.length>MAX_PACKET)throw Error('Gói UDP quá lớn.');
    const attempt=()=>s.socket?.send(bytes,s.port,s.host,err=>{if(err)notify(s,`Không gửi được UDP: ${err.message}`,'error');});
    attempt();
    if(!quiet)notify(s,`Đã gửi ${packet.type}; đang chờ Server xác nhận...`);
    if(!retry)return;
    let tries=1;
    const retryLater=()=>{
      const p=s.pending.get(packet.requestId);if(!p)return;
      p.timer=setTimeout(()=>{
        if(!s.pending.has(packet.requestId))return;
        if(tries>=4){
          s.pending.delete(packet.requestId);
          if(p.type==='PING'){
            s.pingPending=null;
            if(!healthy(s)){notify(s,'Không nhận được PONG: Server chưa phản hồi. Kiểm tra IP/Wi-Fi/tường lửa/UDP 41234.','error');emit(s,snapshot(s));}
          } else notify(s,`Không nhận được phản hồi cho ${packet.type} sau ${tries} lần gửi. Kiểm tra mạng và bấm Đồng bộ.`, 'error');
          return;
        }
        tries++;attempt();retryLater();
      },950);
    };
    s.pending.set(packet.requestId,{type:packet.type,timer:null});retryLater();
  }
  function ping(s){
    if(!s.socketReady||s.pingPending)return;
    const requestId=newRequestId(s);s.pingPending=requestId;
    send(s,{type:'PING',requestId},{quiet:true});
  }
  function handleIncoming(s,bytes,endpoint){
    if(endpoint.address!==s.host||endpoint.port!==s.port)return;
    let p;try{p=JSON.parse(bytes.toString('utf8'));}catch{return;}
    if(!p||typeof p!=='object')return;
    if(!['PONG','ERROR','STATE','LEFT','ROOM_CLOSED'].includes(p.type))return;
    acknowledge(s,p.requestId);
    // Receiving any valid UDP datagram from the configured server is evidence of reachability.
    s.lastPong=Date.now();
    if(p.type==='PONG'){
      if(!s.pongAnnounced){s.pongAnnounced=true;notify(s,'UDP Server đã phản hồi PONG: kết nối hoạt động.','success');}
    }else if(p.type==='ERROR')notify(s,p.message||'Server từ chối yêu cầu.','error');
    else if(p.type==='LEFT'||p.type==='ROOM_CLOSED'){
      s.game=null;notify(s,p.message||'Đã rời phòng.');emit(s,{kind:'game',game:null});
    }else{
      const revision=Number(p.revision);
      if(!Array.isArray(p.board)||p.board.length!==9)return;
      if(s.game?.room===p.room&&Number.isFinite(revision)&&revision<s.game.revision)return;
      s.game={room:String(p.room||''),board:p.board.map(x=>x==='X'||x==='O'?x:''),
        players:{X:String(p.players?.X||''),O:String(p.players?.O||'')},
        you:p.you==='X'||p.you==='O'?p.you:null,
        turn:p.turn==='X'||p.turn==='O'?p.turn:null,
        winner:['X','O','DRAW'].includes(p.winner)?p.winner:null,
        status:['waiting','playing','finished'].includes(p.status)?p.status:'waiting',
        revision:Number.isFinite(revision)?revision:0};
      emit(s,{kind:'game',game:s.game});if(p.message)notify(s,String(p.message).slice(0,200),'success');
    }
    emit(s,{kind:'connection',serverSeen:healthy(s),ready:s.socketReady,host:s.host,port:s.port,
      udpLocalPort:s.socketReady?s.socket.address().port:null});
  }
  async function connect(s,host,port){
    if(typeof host!=='string'||!host.trim()||host.length>250)throw Error('Bạn cần nhập IP máy UDP Server.');
    const n=Number(port);if(!Number.isInteger(n)||n<1||n>65535)throw Error('Cổng UDP phải từ 1 đến 65535.');
    const resolved=await dns.lookup(host.trim(),{family:4});
    closeUdp(s);s.host=resolved.address;s.port=n;s.pongAnnounced=false;
    const sock=dgram.createSocket('udp4');s.socket=sock;
    sock.on('message',(buffer,endpoint)=>{if(s.socket===sock)handleIncoming(s,buffer,endpoint);});
    sock.on('error',err=>{if(s.socket!==sock)return;notify(s,`Lỗi Socket UDP: ${err.code||err.message}`,'error');closeUdp(s);});
    try{await new Promise((resolve,reject)=>{
      const fail=e=>{sock.off('listening',success);reject(e);};
      const success=()=>{sock.off('error',fail);resolve();};
      sock.once('error',fail);sock.once('listening',success);sock.bind(0,'0.0.0.0');
    });}catch(e){closeUdp(s);throw e;}
    s.socketReady=true;s.timer=setInterval(()=>ping(s),3500);
    notify(s,`Đã mở UDP Socket cổng ${sock.address().port}; đang kiểm tra ${s.host}:${s.port}...`);
    emit(s,snapshot(s));ping(s);
    return snapshot(s);
  }
  function action(s,input){
    if(!s.socketReady)throw Error('Hãy mở Socket UDP trước.');
    if(!healthy(s))throw Error('Chưa có phản hồi PONG từ UDP Server. Kiểm tra IP/cổng/mạng trước khi chơi.');
    const type=String(input.type||'').toUpperCase();
    if(!['CREATE','JOIN','MOVE','RESET','SYNC','LEAVE'].includes(type))throw Error('Lệnh không hỗ trợ.');
    const packet={type,requestId:newRequestId(s)};
    if(type==='CREATE'||type==='JOIN'){
      const name=String(input.name||'').trim();const room=String(input.room||'').trim().toUpperCase();
      if(!name||[...name].length>24)throw Error('Tên phải từ 1–24 ký tự.');
      if(!/^[A-Z0-9]{4,8}$/.test(room))throw Error('Mã phòng phải gồm 4–8 ký tự A–Z hoặc 0–9.');
      packet.name=name;packet.room=room;
    } else {
      if(!s.game?.room)throw Error('Bạn chưa ở trong phòng.');
      packet.room=s.game.room;
      if(type==='MOVE'){
        const cell=Number(input.cell);
        if(!Number.isInteger(cell)||cell<0||cell>8)throw Error('Ô cờ không hợp lệ.');
        if(s.game.status!=='playing'||s.game.turn!==s.game.you||s.game.board[cell])
          throw Error('Chưa đến lượt hoặc ô đã được đánh.');
        packet.cell=cell;
      }
    }
    send(s,packet);return {ok:true,requestId:packet.requestId};
  }
  async function readJson(req){
    const parts=[];let size=0;
    for await(const part of req){size+=part.length;if(size>8192)throw Error('Dữ liệu quá lớn.');parts.push(part);}
    if(!size)return{};
    try {return JSON.parse(Buffer.concat(parts).toString('utf8'));}catch{throw Error('JSON không hợp lệ.');}
  }
  function respond(res,status,data){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(data));}
  function getSession(req,res){
    const cookie=(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('carosid='));
    const sid=cookie?.slice('carosid='.length);
    let s=sid?sessions.get(sid):null;
    if(!s){
      if(sessions.size>=128)return null;
      s=createSession();res.setHeader('Set-Cookie',`carosid=${s.sid}; HttpOnly; Path=/; SameSite=Lax`);
    }
    s.updated=Date.now();return s;
  }
  const web=http.createServer(async(req,res)=>{
    const pathname=new URL(req.url,'http://localhost').pathname;
    const s=getSession(req,res);
    if(!s)return respond(res,503,{error:'Quá nhiều người truy cập; thử lại sau.'});
    if(req.method==='GET'&&pathname==='/api/state')return respond(res,200,snapshot(s));
    if(req.method==='GET'&&pathname==='/api/events'){
      res.writeHead(200,{'Content-Type':'text/event-stream; charset=utf-8','Cache-Control':'no-cache, no-transform',Connection:'keep-alive','X-Content-Type-Options':'nosniff'});
      res.write(`event: update\ndata: ${JSON.stringify(snapshot(s))}\n\n`);
      s.listeners.add(res);
      const keepalive=setInterval(()=>{try{res.write(': keepalive\n\n');}catch{clearInterval(keepalive);s.listeners.delete(res);}},15000);
      req.on('close',()=>{clearInterval(keepalive);s.listeners.delete(res);});return;
    }
    if(req.method==='GET'&&Object.hasOwn(STATIC,pathname)){
      const [file,mime]=STATIC[pathname];
      try{const content=await fs.readFile(path.join(PUBLIC,file));res.writeHead(200,{'Content-Type':mime,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(content);}catch{respond(res,500,{error:'Không tìm thấy file giao diện.'});}
      return;
    }
    if(req.method==='POST'&&pathname.startsWith('/api/')){
      // Browser-only on local/LAN: basic CSRF protection (do not expose to Internet).
      const origin=req.headers.origin;
      if(origin){try{if(new URL(origin).host!==req.headers.host)return respond(res,403,{error:'Origin không hợp lệ.'});}catch{return respond(res,403,{error:'Origin không hợp lệ.'});}}
      try{
        const data=await readJson(req);
        if(pathname==='/api/connect')return respond(res,200,await connect(s,data.host||defaultUdpHost,data.port||defaultUdpPort));
        if(pathname==='/api/disconnect'){closeUdp(s);notify(s,'Đã ngắt UDP Socket.');return respond(res,200,snapshot(s));}
        if(pathname==='/api/action')return respond(res,200,action(s,data));
        return respond(res,404,{error:'API không tồn tại.'});
      }catch(err){return respond(res,400,{error:err.message});}
    }
    respond(res,404,{error:'Không tìm thấy trang.'});
  });
  web.on('error',err=>log(`[WEB] Không mở được ${webHost}:${webPort} (${err.code||err.message}). Cổng có thể đang được sử dụng.`));
  async function start(){
    if(running)return web.address();
    await new Promise((resolve,reject)=>{
      const fail=e=>{web.off('listening',ok);reject(e);};const ok=()=>{web.off('error',fail);resolve();};
      web.once('error',fail);web.once('listening',ok);web.listen(webPort,webHost);
    });
    running=true;cleanupInterval=setInterval(()=>{
      const now=Date.now();
      for(const [id,s] of sessions) if(now-s.updated>75*60*1000){closeUdp(s);for(const res of s.listeners)res.end();sessions.delete(id);}
    },300000);cleanupInterval.unref();
    log(`[WEB ${mode}] Mở giao diện: http://127.0.0.1:${web.address().port}`);
    if(webHost==='0.0.0.0')log(`[WEB LAN] Máy khác mở http://IP-MAC:${web.address().port} (KHÔNG dùng 127.0.0.1 của máy khác)`);
    return web.address();
  }
  async function stop(){clearInterval(cleanupInterval);for(const s of sessions.values()){closeUdp(s);for(const res of s.listeners)res.end();}sessions.clear();if(running){running=false;await new Promise(r=>web.close(r));}}
  return {start,stop};
}
module.exports={createWebBridge};
