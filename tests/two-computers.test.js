'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createUdpServer}=require('../server/core');
const {createWebBridge}=require('../bridge/core');
const sleep=t=>new Promise(r=>setTimeout(r,t));
const inTime=async(get,predicate,description,ms=6000)=>{
  const end=Date.now()+ms;
  while(Date.now()<end){const state=await get();if(predicate(state))return state;await sleep(80);}
  throw Error('Timeout: '+description);
};
function makeBrowser(base){
  let cookie='';
  return {
    async get(){
      const r=await fetch(base+'/api/state',{headers:cookie?{Cookie:cookie}:{}});
      assert.equal(r.status,200);
      if(!cookie) cookie=(r.headers.get('set-cookie')||'').split(';')[0];
      return r.json();
    },
    async post(route,data={}){
      const r=await fetch(base+'/api/'+route,{method:'POST',headers:{'Content-Type':'application/json',Cookie:cookie},body:JSON.stringify(data)});
      const body=await r.json();
      return {status:r.status,...body};
    }
  };
}
const roomName=()=>`T${Math.random().toString(36).slice(2,7).toUpperCase()}`;
async function connectBrowser(browser,port){
  await browser.get();
  const res=await browser.post('connect',{host:'127.0.0.1',port});
  assert.equal(res.status,200);
  return inTime(()=>browser.get(),s=>s.serverSeen===true,'UDP PONG');
}
async function startSystem(t,{separateBridges=false,hostMode=false}={}){
  const server=createUdpServer({host:'127.0.0.1',port:0,log:()=>{}});
  const bound=await server.start();
  const b1=createWebBridge({webHost:'127.0.0.1',webPort:0,mode:hostMode?'lan-link':'direct',defaultUdpPort:bound.port,log:()=>{}});
  const w1=await b1.start();
  let b2=b1,w2=w1;
  if(separateBridges){b2=createWebBridge({webHost:'127.0.0.1',webPort:0,defaultUdpPort:bound.port,log:()=>{}});w2=await b2.start();}
  t.after(async()=>{if(separateBridges)await b2.stop();await b1.stop();await server.stop();});
  return {server,udpPort:bound.port,one:makeBrowser('http://127.0.0.1:'+w1.port),two:makeBrowser('http://127.0.0.1:'+w2.port)};
}
async function runGame(t,options){
  const {one,two,udpPort,server}=await startSystem(t,options);
  await connectBrowser(one,udpPort);await connectBrowser(two,udpPort);
  const room=roomName();
  let a=await one.post('action',{type:'CREATE',name:'Phú',room});assert.equal(a.status,200);
  await inTime(()=>one.get(),s=>s.game?.status==='waiting'&&s.game?.you==='X','create room');
  a=await two.post('action',{type:'JOIN',name:'Phát',room});assert.equal(a.status,200);
  await inTime(()=>one.get(),s=>s.game?.players?.O==='Phát'&&s.game?.status==='playing','X receives JOIN');
  await inTime(()=>two.get(),s=>s.game?.you==='O'&&s.game?.status==='playing','O joins room');
  // Moves: X 0, O 3, X 1, O 4, X 2 => X wins.
  for(const [who,cell,mark] of [[one,0,'X'],[two,3,'O'],[one,1,'X'],[two,4,'O'],[one,2,'X']]){
    const prev=(await who.get()).game.revision;
    a=await who.post('action',{type:'MOVE',cell});assert.equal(a.status,200);
    await inTime(()=>one.get(),s=>s.game?.revision>prev&&s.game?.board[cell]===mark,'X state move '+cell);
    await inTime(()=>two.get(),s=>s.game?.revision>prev&&s.game?.board[cell]===mark,'O state move '+cell);
  }
  assert.equal((await one.get()).game.winner,'X');
  assert.equal((await two.get()).game.winner,'X');
  a=await two.post('action',{type:'RESET'});assert.equal(a.status,200);
  await inTime(()=>one.get(),s=>s.game?.status==='playing'&&s.game.board.every(v=>!v),'new game broadcast X');
  await inTime(()=>two.get(),s=>s.game?.status==='playing'&&s.game.board.every(v=>!v),'new game broadcast O');
  assert.ok(server.stats.received>=10);
}
test('LAN link mode: two independent browsers share a Mac host, different UDP sessions',async t=>runGame(t,{hostMode:true}),{timeout:25000});
test('Direct UDP mode: two distinct Node clients play a whole game',async t=>runGame(t,{separateBridges:true}),{timeout:25000});
test('Invalid room and no response are handled without false success',async t=>{
  const {one,udpPort}=await startSystem(t);
  await connectBrowser(one,udpPort);
  const a=await one.post('action',{type:'JOIN',name:'Phát',room:'NOTHERE'});
  assert.equal(a.status,200);
  await sleep(250);
  const state=await one.get();assert.equal(state.game,null);
},{timeout:10000});
