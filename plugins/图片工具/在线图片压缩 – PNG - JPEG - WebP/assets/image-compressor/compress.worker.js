/* Local-only image processing worker. */
self.window = self;
let pngReady = false, oxi;
function png() { if (!pngReady) { importScripts('vendor/pako.min.js', 'vendor/UPNG.js'); pngReady = true; } }
function inspect(buffer) {
 const b=new Uint8Array(buffer), d=new DataView(buffer), s=(i,n)=>String.fromCharCode(...b.slice(i,i+n));
 if (b.length>=24 && s(0,8)==='\x89PNG\r\n\x1a\n') {
  const w=d.getUint32(16),h=d.getUint32(20); check(w,h);
  for(let i=8;i+12<=b.length;) {const n=d.getUint32(i);if(i+n+12>b.length)throw Error('PNG 文件不完整');if(s(i+4,4)==='acTL')throw Error('暂不支持 APNG 动画');i+=n+12;}
  return {type:'image/png',w,h};
 }
 if(b.length>=12 && s(0,4)==='RIFF' && s(8,4)==='WEBP') {
  for(let i=12;i+8<=b.length;) {const n=d.getUint32(i+4,true), t=s(i,4);if(i+8+n>b.length)throw Error('WebP 文件不完整');if(t==='ANIM'||t==='ANMF'||(t==='VP8X'&&(b[i+8]&2)))throw Error('暂不支持动态 WebP');i+=8+n+(n%2);}
  let w,h;const t=s(12,4);if(t==='VP8X'&&b.length>=30){w=1+b[24]+b[25]*256+b[26]*65536;h=1+b[27]+b[28]*256+b[29]*65536;}else if(t==='VP8 '&&b.length>=30){w=d.getUint16(26,true)&16383;h=d.getUint16(28,true)&16383;}else if(t==='VP8L'&&b.length>=25){const v=d.getUint32(21,true);w=(v&16383)+1;h=((v>>>14)&16383)+1;}else throw Error('无法读取 WebP 尺寸');check(w,h);return {type:'image/webp'};
 }
 if(b[0]===255&&b[1]===216) {
  for(let i=2;i+3<b.length;){if(b[i++]!==255)throw Error('JPEG 结构无效');while(b[i]===255)i++;const m=b[i++];if(m===217||m===218)break;if(m===1||(m>=208&&m<=215))continue;const len=d.getUint16(i);if(len<2||i+len>b.length)throw Error('JPEG 文件不完整');if([192,193,194,195,197,198,199,201,202,203,205,206,207].includes(m)){check(d.getUint16(i+5),d.getUint16(i+3));return {type:'image/jpeg'};}i+=len;}
  throw Error('无法读取 JPEG 尺寸');
 }
 throw Error('仅支持静态 PNG、JPEG、WebP');
}
function check(w,h) {if(!w||!h||w*h>24000000||w>16000||h>16000)throw Error('图片超过 2400 万像素或单边 16000px 限制');}
self.onmessage=async ({data:{buffer,options:o}})=>{
 try {
  const info=inspect(buffer);let type=o.format==='original'?info.type:o.format, out,w=info.w,h=info.h;
  if(info.type==='image/png'&&type==='image/png'&&o.mode==='lossless') {
   if(o.maxWidth)throw Error('无损 PNG 模式不支持缩放，请选择智能压缩');
   oxi ||= await import('./vendor/oxipng/squoosh_oxipng.js');await oxi.default();
   out=new Blob([oxi.optimise(new Uint8Array(buffer),2,false,false)],{type});
  } else {
   if(typeof OffscreenCanvas==='undefined'||typeof createImageBitmap==='undefined')throw Error('浏览器不支持后台图片编码，请使用新版 Chrome、Edge、Firefox 或 Safari');
   const bitmap=await createImageBitmap(new Blob([buffer],{type:info.type}));w=bitmap.width;h=bitmap.height;
   try {check(w,h);const ratio=o.maxWidth?Math.min(1,o.maxWidth/w):1;w=Math.max(1,Math.round(w*ratio));h=Math.max(1,Math.round(h*ratio));
    const canvas=new OffscreenCanvas(w,h),ctx=canvas.getContext('2d');
    if(type==='image/jpeg'){ctx.fillStyle=o.background;ctx.fillRect(0,0,w,h);}
    ctx.drawImage(bitmap,0,0,w,h);
    if(type==='image/png'){png();out=new Blob([UPNG.encode([ctx.getImageData(0,0,w,h).data.buffer],w,h,o.colors)],{type});}
    else {out=await canvas.convertToBlob({type,quality:o.quality});if(out.type!==type)throw Error('当前浏览器不支持该输出格式');}
    canvas.width=canvas.height=1;
   } finally {bitmap.close();}
  }
  const kept=o.format==='original'&&!o.maxWidth&&out.size>=buffer.byteLength;
  if(kept)out=new Blob([buffer],{type:info.type});
  self.postMessage({ok:true,blob:out,w,h,kept});
 }catch(e){self.postMessage({ok:false,error:e.message||'图片处理失败'});}
};
