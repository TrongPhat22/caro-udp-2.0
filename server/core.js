'use strict';
const dgram = require('node:dgram');

const WINS = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
const CODE = /^[A-Z0-9]{4,8}$/;
const MAX_PACKET = 4096;
const ROOM_TTL = 45 * 60 * 1000;
const DEDUPE_TTL = 5 * 60 * 1000;

function determineWinner(board) {
  for (const [a,b,c] of WINS) if (board[a] && board[a] === board[b] && board[b] === board[c]) return board[a];
  return board.every(Boolean) ? 'DRAW' : null;
}
function validId(v) { return typeof v === 'string' && v.length >= 8 && v.length <= 100 && /^[\w-]+$/.test(v); }
function validName(v) { return typeof v === 'string' && v.trim().length >= 1 && [...v.trim()].length <= 24; }

function createUdpServer({host='0.0.0.0', port=41234, log=console.log}={}) {
  const socket = dgram.createSocket('udp4');
  const rooms = new Map();
  const memberships = new Map();
  const processed = new Map();
  let sweeper = null;
  let running = false;
  const stats = {received: 0, sent: 0, invalid: 0};
  function send(endpoint, packet) {
    if (!endpoint || !running) return;
    const bytes = Buffer.from(JSON.stringify({...packet, v: 2}));
    if (bytes.length > MAX_PACKET) return;
    socket.send(bytes, endpoint.port, endpoint.address, err=>{ if (err) log('[UDP] Lỗi gửi:',err.message); });
    stats.sent++;
  }
  function sendError(endpoint, packet, msg) {
    send(endpoint, {type:'ERROR', requestId:packet?.requestId, message:msg});
  }
  function recipientState(room, participant, requestId, message='') {
    return {
      type:'STATE', requestId, room:room.code, board:[...room.board],
      players:{X:room.x.name, O:room.o?.name||''}, you:participant.mark,
      turn:room.turn, winner:room.winner, status:room.status, revision:room.revision,
      message:message || ''
    };
  }
  function notify(room, callerId=null, requestId=null, message='') {
    for (const seat of [room.x,room.o]) {
      if (!seat) continue;
      send(seat.endpoint, recipientState(room,seat,seat.id === callerId ? requestId : undefined,message));
    }
  }
  function getSeat(room,id) {
    if (room.x.id === id) return room.x;
    if (room.o?.id === id) return room.o;
    return null;
  }
  function getRoom(id) { return rooms.get(memberships.get(id)); }
  function handler(packet, endpoint) {
    const {type,clientId,requestId} = packet;
    if (!validId(clientId) || !validId(requestId) || typeof type !== 'string') {
      stats.invalid++;
      return sendError(endpoint, packet, 'Gói tin thiếu clientId/requestId hợp lệ.');
    }
    let roomForClient = getRoom(clientId);
    if (roomForClient) {
      const seat = getSeat(roomForClient,clientId);
      if (seat) {seat.endpoint={address:endpoint.address,port:endpoint.port};seat.seenAt=Date.now();}
    }
    if (type === 'PING') {
      if(roomForClient)roomForClient.updatedAt=Date.now();
      send(endpoint,{type:'PONG',requestId, serverTime:Date.now()});
      // Periodic state replay lets players recover a missed broadcast.
      if(roomForClient){
        const seat=getSeat(roomForClient,clientId);
        if(seat)send(endpoint,recipientState(roomForClient,seat,undefined));
      }
      return;
    }
    if (!['CREATE','JOIN','MOVE','SYNC','RESET','LEAVE'].includes(type))
      return sendError(endpoint,packet,'Lệnh UDP không hỗ trợ.');
    const code = typeof packet.room === 'string' ? packet.room.trim().toUpperCase() : '';
    if (!CODE.test(code)) return sendError(endpoint,packet,'Mã phòng cần 4–8 ký tự A–Z hoặc 0–9.');
    const dedupeKey = `${clientId}:${requestId}`;
    const duplicate = processed.get(dedupeKey);
    if (duplicate) {
      if (duplicate.type === 'ERROR') return sendError(endpoint,packet,duplicate.message);
      const existing = rooms.get(duplicate.room);
      const participant = existing && getSeat(existing,clientId);
      if (participant) return send(endpoint,recipientState(existing,participant,requestId,'Đã nhận lại gói tin trước đó.'));
      return sendError(endpoint,packet,'Gói tin đã xử lý nhưng phòng không còn tồn tại.');
    }
    const remember = (room, kind='STATE', message='') => processed.set(dedupeKey,{room,type:kind,message,t:Date.now()});
    const reject = message => {remember(code,'ERROR',message);sendError(endpoint,packet,message);};
    let room=rooms.get(code);
    if (type === 'CREATE') {
      if (!validName(packet.name)) return reject('Tên người chơi phải từ 1–24 ký tự.');
      if (room) {
        if (room.x.id === clientId) {
          room.x.endpoint={address:endpoint.address,port:endpoint.port};
          remember(code);return send(endpoint,recipientState(room,room.x,requestId,'Bạn đã ở trong phòng này (X).'));
        }
        return reject('Mã phòng đã được sử dụng. Chọn mã mới hoặc tham gia phòng.');
      }
      if (roomForClient) return reject('Bạn đang ở phòng khác; hãy rời phòng cũ trước.');
      const x={id:clientId,mark:'X',name:packet.name.trim(),endpoint:{address:endpoint.address,port:endpoint.port},seenAt:Date.now()};
      room={code,x,o:null,board:Array(9).fill(''),turn:'X',winner:null,status:'waiting',revision:1,updatedAt:Date.now()};
      rooms.set(code,room);memberships.set(clientId,code);remember(code);
      log(`[UDP] CREATE ${code} - ${x.name} (${endpoint.address}:${endpoint.port})`);
      return notify(room,clientId,requestId,'Tạo phòng thành công. Đang chờ người chơi O.');
    }
    if (!room) return reject('Không tìm thấy phòng. Kiểm tra mã phòng và IP Server.');
    if (type === 'JOIN') {
      if (!validName(packet.name)) return reject('Tên người chơi phải từ 1–24 ký tự.');
      const current=getSeat(room,clientId);
      if (current) {remember(code);return send(endpoint,recipientState(room,current,requestId,'Đã kết nối lại phòng.'));}
      if (roomForClient) return reject('Bạn đang ở phòng khác; hãy rời phòng cũ trước.');
      if (room.o) return reject('Phòng đã đủ 2 người.');
      const o={id:clientId,mark:'O',name:packet.name.trim(),endpoint:{address:endpoint.address,port:endpoint.port},seenAt:Date.now()};
      room.o=o;room.status='playing';room.revision++;room.updatedAt=Date.now();memberships.set(clientId,code);
      remember(code);log(`[UDP] JOIN ${code} - ${o.name} (${endpoint.address}:${endpoint.port})`);
      return notify(room,clientId,requestId,'Hai người đã vào phòng. X đánh trước.');
    }
    const seat=getSeat(room,clientId);
    if (!seat) return reject('Bạn chưa tham gia phòng này.');
    if (type === 'SYNC') {remember(code);return send(endpoint,recipientState(room,seat,requestId,'Đã đồng bộ trạng thái.'));}
    if (type === 'LEAVE') {
      // Người X rời phòng => xóa phòng; người O rời => chờ người O mới.
      remember(code);memberships.delete(clientId);
      if (seat.mark === 'X') {
        rooms.delete(code);
        if(room.o){memberships.delete(room.o.id);send(room.o.endpoint,{type:'ROOM_CLOSED',room:code,message:'Chủ phòng đã rời phòng.'});}
      } else {
        room.o=null;room.board=Array(9).fill('');room.turn='X';room.winner=null;
        room.status='waiting';room.revision++;room.updatedAt=Date.now();notify(room,null,null,'Người chơi O đã rời phòng.');
      }
      return send(endpoint,{type:'LEFT',requestId,room:code,message:'Đã rời phòng.'});
    }
    if (type === 'RESET') {
      if(!room.o) return reject('Chưa đủ hai người chơi.');
      room.board=Array(9).fill('');room.turn='X';room.winner=null;room.status='playing';room.revision++;room.updatedAt=Date.now();
      remember(code);return notify(room,clientId,requestId,'Đã bắt đầu ván mới.');
    }
    // MOVE
    if(room.status!=='playing') return reject('Ván đấu chưa bắt đầu hoặc đã kết thúc.');
    if(seat.mark!==room.turn) return reject('Chưa đến lượt của bạn.');
    if(!Number.isInteger(packet.cell)||packet.cell<0||packet.cell>8||room.board[packet.cell]) return reject('Ô này không hợp lệ hoặc đã được đánh.');
    room.board[packet.cell]=seat.mark;room.winner=determineWinner(room.board);
    room.status=room.winner?'finished':'playing';
    if(!room.winner) room.turn=seat.mark==='X'?'O':'X';
    room.revision++;room.updatedAt=Date.now();remember(code);
    log(`[UDP] MOVE ${code}: ${seat.mark} -> ${packet.cell} (revision ${room.revision})`);
    return notify(room,clientId,requestId,room.winner ? `Ván đấu kết thúc: ${room.winner}`:`${seat.name} đã đánh ô ${packet.cell+1}.`);
  }
  socket.on('error',error=>log('[UDP SERVER] Lỗi socket:', error.code||error.message));
  socket.on('message',(buf,endpoint)=>{
    stats.received++;
    if(buf.length>MAX_PACKET) {stats.invalid++;return;}
    let packet;
    try{packet=JSON.parse(buf.toString('utf8'));}catch{stats.invalid++;return;}
    if(!packet||typeof packet!=='object'||Array.isArray(packet)) {stats.invalid++;return;}
    try{handler(packet,endpoint);}catch(err){log('[UDP] Lỗi xử lý:',err);sendError(endpoint,packet,'Lỗi nội bộ Server.');}
  });
  function sweep() {
    const now=Date.now();
    for (const [code,room] of rooms) if(now-room.updatedAt>ROOM_TTL){
      rooms.delete(code);memberships.delete(room.x.id);if(room.o)memberships.delete(room.o.id);
    }
    for (const [k,v] of processed) if(now-v.t>DEDUPE_TTL) processed.delete(k);
  }
  async function start(){
    if(running) return socket.address();
    await new Promise((resolve,reject)=>{
      const error=e=>{socket.off('listening',ready);reject(e);};
      const ready=()=>{socket.off('error',error);resolve();};
      socket.once('error',error);socket.once('listening',ready);socket.bind(port,host);
    });
    running=true;sweeper=setInterval(sweep,60000);sweeper.unref();
    log(`[UDP SERVER] Đang nghe ${host}:${socket.address().port} | Phòng chơi: ${rooms.size}`);
    return socket.address();
  }
  async function stop(){clearInterval(sweeper);if(!running)return;running=false;await new Promise(r=>socket.close(r));}
  return {start,stop,stats,roomCount:()=>rooms.size};
}
module.exports={createUdpServer,determineWinner};
