'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const dgram=require('node:dgram');
const crypto=require('node:crypto');
const {createUdpServer}=require('../server/core');
async function client(){
  const sock=dgram.createSocket('udp4');
  await new Promise(resolve=>sock.bind(0,'127.0.0.1',resolve));
  return sock;
}
function exchange(sock,port,payload){
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{sock.off('message',response);reject(Error('UDP timeout '+payload.type));},1200);
    function response(buffer){
      let p;try{p=JSON.parse(buffer.toString());}catch{return;}
      if(p.requestId!==payload.requestId)return;
      clearTimeout(timer);sock.off('message',response);resolve(p);
    }
    sock.on('message',response);
    sock.send(Buffer.from(JSON.stringify(payload)),port,'127.0.0.1');
  });
}
test('Duplicate UDP MOVE uses same requestId but does not move twice',async t=>{
  const server=createUdpServer({host:'127.0.0.1',port:0,log:()=>{}});
  const bound=await server.start();
  const x=await client(),o=await client();
  t.after(async()=>{x.close();o.close();await server.stop();});
  const xid=crypto.randomUUID(),oid=crypto.randomUUID(),room='DUP123';
  const packet=(type,clientId,requestId,more={})=>({type,clientId,requestId,room,...more});
  const create=await exchange(x,bound.port,packet('CREATE',xid,'create-001',{name:'Phu'}));
  assert.equal(create.type,'STATE');assert.equal(create.you,'X');
  const join=await exchange(o,bound.port,packet('JOIN',oid,'join-001',{name:'Phat'}));
  assert.equal(join.type,'STATE');assert.equal(join.you,'O');
  const move=packet('MOVE',xid,'move-001',{cell:0});
  const first=await exchange(x,bound.port,move);
  assert.equal(first.board[0],'X');assert.equal(first.turn,'O');
  const repeated=await exchange(x,bound.port,move);
  assert.equal(repeated.type,'STATE');
  assert.equal(repeated.revision,first.revision);
  assert.deepEqual(repeated.board,first.board);
  const illegal=await exchange(x,bound.port,packet('MOVE',xid,'move-002',{cell:1}));
  assert.equal(illegal.type,'ERROR');assert.match(illegal.message,/lượt/);
  const omove=await exchange(o,bound.port,packet('MOVE',oid,'move-003',{cell:4}));
  assert.equal(omove.board[4],'O');assert.equal(omove.turn,'X');
},{timeout:10000});
