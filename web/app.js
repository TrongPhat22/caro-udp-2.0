'use strict';
const $=id=>document.getElementById(id);
const cells=[...document.querySelectorAll('.cell')];
let current={mode:'direct',ready:false,serverSeen:false,game:null,host:null,port:null,udpLocalPort:null};
let booted=false;
const times=()=>new Date().toLocaleTimeString('vi-VN',{hour12:false});
function log(message,severity='info'){
  const li=document.createElement('li');li.textContent=`[${times()}] ${message}`;
  if(severity==='error'||severity==='success')li.className=severity;
  $('log').prepend(li);while($('log').children.length>35)$('log').lastElementChild.remove();
}
function render(){
  const ok=Boolean(current.ready&&current.serverSeen);const opened=!!current.ready;
  $('dot').className='dot'+(ok?' ok':opened?'':' bad');
  $('connection-title').textContent=ok?'Server đã trả PONG':opened?'Socket mở · chờ PONG':'Chưa mở UDP Socket';
  $('connection-sub').textContent=ok?'Đường truyền UDP đang hoạt động':opened?'Đang thử gửi gói UDP':'Chưa kết nối';
  $('connect').disabled=opened;
  $('disconnect').disabled=!opened;
  $('create').disabled=!ok||!!current.game;
  $('join').disabled=!ok||!!current.game;
  $('reset').disabled=!ok||current.game?.status==='waiting'||!current.game;
  $('sync').disabled=!ok||!current.game;
  $('leave').disabled=!ok||!current.game;
  $('network-detail').textContent=`Server: ${current.host||'—'}:${current.port||'—'} · Cổng UDP Client: ${current.udpLocalPort||'—'}`;
  const game=current.game;
  $('room-title').textContent=game?game.room:'Chưa vào phòng';
  $('your-mark').textContent='Bạn: '+(game?.you||'—');
  $('player-x').textContent=game?.players?.X||'Đang chờ';
  $('player-o').textContent=game?.players?.O||'Đang chờ';
  const myTurn=ok&&game?.status==='playing'&&game.turn===game.you;
  for(const [i,cell] of cells.entries()){
    const value=game?.board?.[i]||'';
    cell.textContent=value;cell.className='cell'+(value?` ${value.toLowerCase()}`:'');
    cell.disabled=!myTurn||!!value;
    cell.setAttribute('aria-label',`Ô ${i+1}${value?', '+value:''}`);
  }
  let message='Nhập IP và nhấn “Kiểm tra kết nối UDP”.';
  if(opened&&!ok)message='Đã mở UDP Socket nhưng Server chưa phản hồi PONG. Kiểm tra IP, mạng và tường lửa.';
  if(ok&&!game)message='UDP hoạt động! Hãy tạo phòng (Phú) hoặc vào phòng (Phát).';
  if(game?.status==='waiting')message=`Đã tạo phòng ${game.room}. Đang chờ người thứ hai bấm VÀO PHÒNG.`;
  if(game?.status==='playing')message=myTurn?`ĐẾN LƯỢT BẠN (${game.you}) — nhấn vào ô trống.`:`Đang chờ người chơi ${game.turn} đánh...`;
  if(game?.winner==='DRAW')message='Hai người hòa nhau! Nhấn “Ván mới” để chơi tiếp.';
  else if(game?.winner)message=game.winner===game.you?'Chúc mừng! Bạn đã thắng 🎉':`Người chơi ${game.winner} chiến thắng.`;
  $('game-status').textContent=message;
}
function update(data){
  if(data.kind==='snapshot'){
    current={...current,...data};
    if(!booted){
      $('host').value=data.defaultUdpHost||'127.0.0.1';
      $('port').value=data.defaultUdpPort||41234;
      $('mode-name').textContent=data.mode==='lan-link'?'CHẾ ĐỘ MỞ LINK — Không cần cài Node trên máy Phát':'CHẾ ĐỘ UDP TRỰC TIẾP — Mỗi máy chạy Node Client';
      $('mode-detail').textContent=data.mode==='lan-link'
        ? 'Hai trình duyệt kết nối bằng HTTP qua LAN; các phiên game sử dụng UDP Socket tại máy chủ Mac.'
        : 'UDP đi qua mạng giữa Node Client trên mỗi máy và UDP Server.';
      $('host-help').textContent=data.mode==='lan-link'
        ? 'UDP Server đang chạy ngay trên máy Mac. Giữ IP này là 127.0.0.1.'
        : 'Trên máy Phát, thay IP 127.0.0.1 bằng IP Wi-Fi của Mac Phú.';
      booted=true;
      if(data.mode==='lan-link'&&!data.ready)call('connect',{host:'127.0.0.1',port:data.defaultUdpPort||41234});
    }
  } else if(data.kind==='connection')current={...current,...data};
  else if(data.kind==='game'){current.game=data.game;if(data.game?.room)$('room').value=data.game.room;}
  else if(data.kind==='notice')log(data.message,data.severity);
  render();
}
async function call(endpoint,body){
  try {
    const r=await fetch(`/api/${endpoint}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body||{})});
    const data=await r.json();if(!r.ok)throw Error(data.error||'Yêu cầu thất bại.');
    if(data.kind)update(data);
    return data;
  }catch(err){log(err.message||String(err),'error');return null;}
}
const identity=()=>({name:$('username').value.trim(),room:$('room').value.trim().toUpperCase()});
$('connect').addEventListener('click',()=>call('connect',{host:$('host').value,port:$('port').value}));
$('disconnect').addEventListener('click',()=>call('disconnect'));
$('create').addEventListener('click',()=>call('action',{type:'CREATE',...identity()}));
$('join').addEventListener('click',()=>call('action',{type:'JOIN',...identity()}));
$('sync').addEventListener('click',()=>call('action',{type:'SYNC'}));
$('reset').addEventListener('click',()=>call('action',{type:'RESET'}));
$('leave').addEventListener('click',()=>call('action',{type:'LEAVE'}));
$('clear-log').addEventListener('click',()=>$('log').replaceChildren());
$('room').addEventListener('input',()=>{$('room').value=$('room').value.toUpperCase().replace(/[^A-Z0-9]/g,'');});
for(const cell of cells)cell.addEventListener('click',()=>call('action',{type:'MOVE',cell:Number(cell.dataset.cell)}));
async function init(){
  try {const r=await fetch('/api/state');update(await r.json());}catch(e){log('Không truy cập được Node Client: '+e.message,'error');}
  const eventSource=new EventSource('/api/events');
  eventSource.addEventListener('update',event=>{try{update(JSON.parse(event.data));}catch(e){log('Không đọc được gói cập nhật: '+e.message,'error');}});
  eventSource.addEventListener('error',()=>log('Mất kết nối hiển thị trạng thái. Trình duyệt đang tự thử nối lại.','error'));
  setInterval(async()=>{
    // snapshot refresh ensures connectivity icon cannot stay green after long server silence.
    try{const r=await fetch('/api/state');if(r.ok)update(await r.json());}catch{}
  },5000);
}
init();render();
