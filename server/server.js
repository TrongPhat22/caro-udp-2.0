'use strict';
const {createUdpServer}=require('./core');
const port=Number(process.env.UDP_PORT||41234);
const server=createUdpServer({port});
server.start().catch(error=>{
  console.error(`[UDP SERVER] Không mở được cổng ${port}: ${error.code||''} ${error.message}`);
  console.error('Nếu EADDRINUSE: Server khác đang chạy. Không chạy hai Server cùng lúc.');
  process.exitCode=1;
});
process.on('SIGINT',async()=>{await server.stop();process.exit();});
process.on('SIGTERM',async()=>{await server.stop();process.exit();});
