'use strict';
const {createUdpServer}=require('../server/core');
const {createWebBridge}=require('../bridge/core');
const udpPort=Number(process.env.UDP_PORT||41234);
const webPort=Number(process.env.WEB_PORT||3001);
const udp=createUdpServer({host:'0.0.0.0',port:udpPort});
const web=createWebBridge({webHost:'0.0.0.0',webPort,defaultUdpHost:'127.0.0.1',defaultUdpPort:udpPort,mode:'lan-link'});
async function start(){
  await udp.start();
  try{await web.start();}catch(err){await udp.stop();throw err;}
  console.log('\n========== HƯỚNG DẪN =========');
  console.log(`Trên Mac:   http://127.0.0.1:${webPort}`);
  console.log(`Trên Phát:  http://IP-MAC:${webPort}  (dùng IP Wi-Fi Mac)`);
  console.log(`UDP Server: ${udpPort}. Chế độ gửi link: trình duyệt truyền HTTP qua LAN; UDP chạy tại Mac.`);
  console.log('Muốn UDP đi trực tiếp giữa HAI máy: chạy riêng npm run server + npm run client trên Mac, npm run client trên Windows.');
  console.log('===============================\n');
}
start().catch(err=>{console.error(`[HOST] Không khởi động được: ${err.code||''} ${err.message}`);console.error('Kiểm tra xem cổng UDP 41234 hoặc web 3001 đã có chương trình khác chạy chưa.');process.exitCode=1;});
let ending=false;
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,async()=>{if(ending)return;ending=true;await web.stop();await udp.stop();process.exit();});
