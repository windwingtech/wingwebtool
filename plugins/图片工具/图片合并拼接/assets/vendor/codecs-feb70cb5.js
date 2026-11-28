/* Small browser codecs: GIF87a/89a, PNG-backed ICO and JPEG EXIF inspection.
 * Original implementation for this toolkit. No server processing. */
(function(){'use strict';
const tick=()=>new Promise(r=>setTimeout(r,0));
function lzwDecode(min,bytes,expected){
 const clear=1<<min,end=clear+1;let bit=0,bits=min+1,next=end+1,prev=null,dict=[],out=new Uint8Array(expected),p=0;
 function reset(){dict=Array.from({length:clear},(_,i)=>[i]);bits=min+1;next=end+1;prev=null}
 function read(){if(bit+bits>bytes.length*8)return -1;let code=0;for(let i=0;i<bits;i++)code|=((bytes[(bit+i)>>3]>>((bit+i)&7))&1)<<i;bit+=bits;return code}
 reset();while(p<expected){let code=read();if(code<0||code===end)break;if(code===clear){reset();continue}let entry=dict[code];if(!entry&&code===next&&prev)entry=prev.concat(prev[0]);if(!entry)throw Error('GIF LZW 数据损坏');for(const v of entry){if(p<expected)out[p++]=v}if(prev&&next<4096){dict[next++]=prev.concat(entry[0]);if(next===(1<<bits)&&bits<12)bits++}prev=entry}
 if(p!==expected)throw Error('GIF 帧数据不完整');return out;
}
function lzwEncode(indices,min=8){
 const clear=1<<min,end=clear+1;let dict=new Map(),next=end+1,bits=min+1,buffer=0,nbits=0,out=[];
 function write(code){buffer|=code<<nbits;nbits+=bits;while(nbits>=8){out.push(buffer&255);buffer>>>=8;nbits-=8}}
 write(clear);let prefix=indices[0];
 for(let i=1;i<indices.length;i++){let k=indices[i],key=prefix*256+k;if(dict.has(key)){prefix=dict.get(key);continue}write(prefix);if(next>(1<<bits)-1&&bits<12)bits++;if(next<4096)dict.set(key,next++);else{write(clear);dict.clear();next=end+1;bits=min+1}prefix=k}
 write(prefix);if(next>(1<<bits)-1&&bits<12)bits++;write(end);if(nbits)out.push(buffer&255);return new Uint8Array(out);
}
async function decodeGIF(buffer){
 const a=new Uint8Array(buffer);let p=0,total=0;
 const byte=()=>{if(p>=a.length)throw Error('GIF 文件不完整');return a[p++]};const word=()=>byte()|(byte()<<8);
 const take=n=>{if(p+n>a.length)throw Error('GIF 文件不完整');let r=a.slice(p,p+n);p+=n;return r};
 const header=String.fromCharCode(...take(6));if(!/^GIF8[79]a$/.test(header))throw Error('请选择 GIF 文件');
 const width=word(),height=word();if(!width||!height||width*height>16000000)throw Error('GIF 尺寸过大');
 let packed=byte(),bgIndex=byte();byte();let global=packed&128?take(3*(1<<((packed&7)+1))):null;
 const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;const ctx=canvas.getContext('2d');
 let gce={delay:100,disposal:0,transparent:-1},frames=[],loop=-1;
 function blocks(){let all=[],n;while((n=byte()))all.push(...take(n));return new Uint8Array(all)}
 while(p<a.length){const token=byte();if(token===0x3b)break;
  if(token===0x21){const type=byte();if(type===0xf9){if(byte()!==4)throw Error('GIF 控制块损坏');let f=byte(),d=word(),tr=byte();byte();gce={delay:Math.max(20,d*10||100),disposal:(f>>2)&7,transparent:f&1?tr:-1}}
   else {const data=blocks();if(type===0xff&&data.length>=14&&String.fromCharCode(...data.slice(0,11))==='NETSCAPE2.0')loop=data[12]|data[13]<<8}continue}
  if(token!==0x2c)throw Error('无法识别 GIF 数据块');
  const x=word(),y=word(),w=word(),h=word(),f=byte();if(!w||!h||w*h>16000000||x+w>width||y+h>height)throw Error('GIF 帧尺寸异常');
  const palette=f&128?take(3*(1<<((f&7)+1))):global;if(!palette)throw Error('GIF 缺少调色板');const min=byte();if(min<2||min>8)throw Error('GIF 编码参数无效');const indices=lzwDecode(min,blocks(),w*h);
  if(!frames.length&&gce.transparent<0&&global){ctx.fillStyle=`rgb(${global[bgIndex*3]},${global[bgIndex*3+1]},${global[bgIndex*3+2]})`;ctx.fillRect(0,0,width,height)}
  const before=gce.disposal===3?ctx.getImageData(0,0,width,height):null;
  let patch=ctx.getImageData(x,y,w,h),rows=[];if(f&64){for(const [start,step]of [[0,8],[4,8],[2,4],[1,2]])for(let row=start;row<h;row+=step)rows.push(row)}else for(let row=0;row<h;row++)rows.push(row);
  for(let row=0;row<h;row++)for(let col=0;col<w;col++){const index=indices[row*w+col];if(index===gce.transparent)continue;const j=(rows[row]*w+col)*4;if(index*3+2>=palette.length)throw Error('GIF 调色板索引错误');patch.data[j]=palette[index*3];patch.data[j+1]=palette[index*3+1];patch.data[j+2]=palette[index*3+2];patch.data[j+3]=255}
  ctx.putImageData(patch,x,y);total+=width*height;if(total>60000000||frames.length>=300)throw Error('GIF 帧数或总像素过大，请使用更小的文件');
  frames.push({image:ctx.getImageData(0,0,width,height),delay:gce.delay});
  if(gce.disposal===2){ctx.clearRect(x,y,w,h);if(gce.transparent<0&&global){ctx.fillStyle=`rgb(${global[bgIndex*3]},${global[bgIndex*3+1]},${global[bgIndex*3+2]})`;ctx.fillRect(x,y,w,h)}}else if(before)ctx.putImageData(before,0,0);
  gce={delay:100,disposal:0,transparent:-1};if(frames.length%10===0)await tick();
 }
 if(!frames.length)throw Error('GIF 中没有图像帧');return{width,height,frames,loop};
}
async function encodeGIF(frames,width,height,{loop=0,colors=256}={}){
 if(!frames.length)throw Error('没有可编码的帧');frames=frames.flatMap(f=>{let out=[],delay=f.delay;while(delay>655350){out.push({...f,delay:655350});delay-=655350}out.push({...f,delay});return out});if(width>65535||height>65535)throw Error('GIF 尺寸无效');
 let parts=[],head=[];const w=(a,n)=>a.push(n&255,n>>8&255);head.push(...new TextEncoder().encode('GIF89a'));w(head,width);w(head,height);const min=colors===64?6:8;head.push(0x80|0x70|(min-1),0,0);
 for(let i=0;i<colors;i++){if(colors===64)head.push(((i>>4)&3)*85,((i>>2)&3)*85,(i&3)*85);else head.push(Math.round((i>>5)*255/7),Math.round(((i>>2)&7)*255/7),(i&3)*85)}
 if(loop>=0){head.push(0x21,0xff,11,...new TextEncoder().encode('NETSCAPE2.0'),3,1);w(head,loop);head.push(0)}parts.push(new Uint8Array(head));
 for(let k=0;k<frames.length;k++){
  const frame=frames[k],data=frame.image.data,idx=new Uint8Array(width*height);for(let i=0,j=0;i<data.length;i+=4,j++){idx[j]=colors===64?(Math.round(data[i]/85)<<4)|(Math.round(data[i+1]/85)<<2)|Math.round(data[i+2]/85):(Math.round(data[i]*7/255)<<5)|(Math.round(data[i+1]*7/255)<<2)|Math.round(data[i+2]/85)}
  let f=[0x21,0xf9,4,4];w(f,Math.min(65535,Math.max(2,Math.round(frame.delay/10))));f.push(0,0,0x2c);w(f,0);w(f,0);w(f,width);w(f,height);f.push(0,min);parts.push(new Uint8Array(f));
  const compressed=lzwEncode(idx,min);for(let i=0;i<compressed.length;i+=255){const sub=compressed.slice(i,i+255);parts.push(new Uint8Array([sub.length]),sub)}parts.push(new Uint8Array([0]));await tick();
 }
 parts.push(new Uint8Array([0x3b]));return new Blob(parts,{type:'image/gif'});
}
async function ico(entries){let header=new ArrayBuffer(6+entries.length*16),v=new DataView(header);v.setUint16(2,1,true);v.setUint16(4,entries.length,true);let offset=header.byteLength,parts=[header];for(let i=0;i<entries.length;i++){let{size,blob}=entries[i],p=6+i*16;v.setUint8(p,size===256?0:size);v.setUint8(p+1,size===256?0:size);v.setUint16(p+4,1,true);v.setUint16(p+6,32,true);v.setUint32(p+8,blob.size,true);v.setUint32(p+12,offset,true);offset+=blob.size;parts.push(blob)}return new Blob(parts,{type:'image/x-icon'})}
function exif(buffer){
 const v=new DataView(buffer),out={};if(v.byteLength<4||v.getUint16(0)!==0xffd8)return out;let p=2;
 while(p+4<=v.byteLength){if(v.getUint8(p)!==255)break;let marker=v.getUint8(p+1);if(marker===0xda||marker===0xd9)break;let len=v.getUint16(p+2);if(len<2||p+2+len>v.byteLength)break;
 if(marker===0xe1&&len>10&&v.getUint32(p+4)===0x45786966){let base=p+10,end=p+2+len,le=v.getUint16(base)===0x4949;const u16=x=>v.getUint16(x,le),u32=x=>v.getUint32(x,le);if(u16(base+2)!==42)break;
 const labels={0x010f:'相机厂商',0x0110:'相机型号',0x0112:'方向标记',0x0131:'软件',0x0132:'修改时间',0x9003:'拍摄时间',0x829a:'曝光秒数',0x829d:'光圈',0x8827:'ISO',0x920a:'焦距 mm',0xa002:'EXIF 宽度',0xa003:'EXIF 高度'};let visited=new Set();
 function ifd(rel,gps=false,depth=0){let q=base+rel;if(depth>3||visited.has(q)||q<base||q+2>end)return;visited.add(q);let n=Math.min(u16(q),256);for(let i=0;i<n;i++){let e=q+2+i*12;if(e+12>end)break;let tag=u16(e),type=u16(e+2),count=u32(e+4),sz=({1:1,2:1,3:2,4:4,5:8,7:1,9:4,10:8})[type];if(!sz||count>10000)continue;let d=count*sz<=4?e+8:base+u32(e+8);if(d<base||d+count*sz>end)continue;if(tag===0x8769||tag===0x8825){ifd(u32(e+8),tag===0x8825,depth+1);continue}let val;if(type===2)val=new TextDecoder().decode(new Uint8Array(buffer,d,count)).replace(/\0/g,'');else{let arr=[];for(let j=0;j<Math.min(count,32);j++){const z=d+j*sz;arr.push(type===3?u16(z):type===4?u32(z):type===5?u32(z)/(u32(z+4)||1):v.getUint8(z))}val=arr.length===1?arr[0]:arr}if(gps&&[1,2,3,4,6].includes(tag))out['GPS '+({1:'纬度方向',2:'纬度度分秒',3:'经度方向',4:'经度度分秒',6:'海拔'})[tag]]=val;else if(labels[tag])out[labels[tag]]=val}}
 try{ifd(u32(base+4))}catch(_){out['EXIF 提示']='部分元数据无法解析'}break}p+=2+len}
 return out;
}
window.RITCodecs={encodeGIF,decodeGIF,ico,exif,lzwDecode,lzwEncode};
})();
