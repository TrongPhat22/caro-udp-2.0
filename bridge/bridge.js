'use strict';
const {createWebBridge}=require('./core');
const webPort=Number(process.env.WEB_PORT||3001);
const bridge=createWebBridge({webHost:'127.0.0.1',webPort,defaultUdpHost:process.env.UDP_HOST||'127.0.0.1',defaultUdpPort:Number(process.env.UDP_PORT||41234),mode:'direct'});
bridge.start().catch(err=>{console.error(`[WEB] Không thể chạy Client: ${err.code} ${err.message}`);console.error('Nếu EADDRINUSE: client đã chạy, hãy dùng tab trình duyệt hiện tại hoặc tắt chương trình cũ.');process.exitCode=1;});
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,async()=>{await bridge.stop();process.exit();});
