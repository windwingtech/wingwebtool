(() => {
'use strict';
const NS='http://www.w3.org/2000/svg', MAX=2*1024*1024;
const example='<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">\n  <defs>\n    <linearGradient id="g" x2="1" y2="1">\n      <stop stop-color="#0d6efd"/>\n      <stop offset="1" stop-color="#6f42c1"/>\n    </linearGradient>\n  </defs>\n  <rect x="40" y="40" width="432" height="432" rx="96" fill="url(#g)"/>\n  <path d="M200 180l-76 76 76 76m112-152 76 76-76 76m-28-170-56 196" fill="none" stroke="white" stroke-width="24" stroke-linecap="round" stroke-linejoin="round"/>\n</svg>';
const serialize=n=>new XMLSerializer().serializeToString(n);
function parse(source){
 if(!source.trim())throw Error('请上传或输入 SVG 源码。');
 if(new Blob([source]).size>MAX)throw Error('SVG 源码超过 2 MB。');
 if(/<!DOCTYPE|<!ENTITY|<\?xml-stylesheet/i.test(source))throw Error('不支持 DTD、实体声明或外部样式表，请移除后重试。');
 const doc=new DOMParser().parseFromString(source,'image/svg+xml');
 if(doc.querySelector('parsererror'))throw Error('SVG XML 语法错误：'+doc.querySelector('parsererror').textContent.slice(0,240));
 const svg=doc.documentElement;if(svg.localName!=='svg'||(svg.namespaceURI&&svg.namespaceURI!==NS))throw Error('根元素必须是 SVG。');
 svg.setAttribute('xmlns',NS);
 const forbidden=new Set(['script','foreignobject','animate','animatetransform','animatemotion','set','discard']);
 for(const node of [svg,...svg.querySelectorAll('*')]){
  if(forbidden.has(node.localName.toLowerCase()))throw Error('当前工具支持静态 SVG，请移除 '+node.localName+' 元素。');
  if(node.namespaceURI&&node.namespaceURI!==NS)throw Error('不支持 SVG 以外的嵌入元素。');
  for(const attr of [...node.attributes]){
   if(/^on/i.test(attr.localName))throw Error('SVG 包含事件属性 '+attr.name+'，请移除。');
   if(attr.localName==='href'&&!/^(#|data:image\/(png|jpeg|webp);base64,)/i.test(attr.value.trim()))throw Error('请将外部图片/引用嵌入 SVG 后重试：'+attr.name);
   if(attr.name==='xml:base')throw Error('不支持 xml:base 外部基址。');
   checkCSS(attr.value);
  }
  if(node.localName==='style')checkCSS(node.textContent);
 }
 return {doc,svg};
}
function checkCSS(value){
 if(/@import|@font-face|\\|\/\*/i.test(value))throw Error('不支持外部字体、CSS 导入或转义/注释形式的资源引用。');
 for(const m of value.matchAll(/url\s*\(([^)]*)\)/gi))if(!/^#[^\s]*$/.test(m[1].trim().replace(/^['"]|['"]$/g,'')))throw Error('仅支持 SVG 内部 url(#id) 引用。');
}
function dimensions(svg){
 const vb=(svg.getAttribute('viewBox')||'').trim().split(/[\s,]+/).map(Number);const ratio=vb.length===4&&vb.every(Number.isFinite)&&vb[2]>0&&vb[3]>0?vb[2]/vb[3]:null;
 const px=v=>{const m=(v||'').trim().match(/^([\d.]+)(px|pt|pc|in|cm|mm)?$/);return m?Number(m[1])*({px:1,pt:96/72,pc:16,in:96,cm:96/2.54,mm:96/25.4}[m[2]||'px']):0;};
 let w=px(svg.getAttribute('width')),h=px(svg.getAttribute('height'));
 if(!w&&!h){w=ratio?vb[2]:300;h=ratio?vb[3]:150;}else if(!w)w=ratio?h*ratio:300;else if(!h)h=ratio?w/ratio:150;
 if(!Number.isFinite(w)||!Number.isFinite(h)||w<=0||h<=0||w>16384||h>16384)throw Error('SVG 尺寸需大于 0 且不超过 16384px。');
 return {w,h};
}
function prettify(svg){
 function walk(n,depth,preserve){
  if(n.nodeType!==1)return serialize(n);
  if(preserve||['text','tspan','textPath','style'].includes(n.localName)||n.getAttribute('xml:space')==='preserve'||[...n.childNodes].some(c=>c.nodeType===3&&c.textContent.trim()))return serialize(n);
  const children=[...n.childNodes].filter(c=>c.nodeType!==3||c.textContent.trim());if(!children.length)return serialize(n);
  const shell=n.cloneNode(false),str=serialize(shell),open=str.endsWith('/>')?str.slice(0,-2)+'>':str.slice(0,str.indexOf('>')+1);
  return open+'\n'+children.map(c=>'  '.repeat(depth+1)+walk(c,depth+1,false)).join('\n')+'\n'+'  '.repeat(depth)+'</'+n.tagName+'>';
 }
 return walk(svg,0,false);
}
for(const root of document.querySelectorAll('[data-svg-tool]')){
 if(root.dataset.ready)continue;root.dataset.ready='1';const $=s=>root.querySelector(s);
 let cm=null,timer,revision=0,current=null,url=null,name='image',exporting=false,ratio=1;
 const message=(s,error=false)=>{const n=$('[data-status]');n.textContent=s;n.classList.toggle('text-danger',error);n.classList.toggle('text-muted',!error);};
 if(window.CodeMirror)cm=CodeMirror.fromTextArea($('[data-source]'),{mode:'application/xml',theme:'material-darker',lineNumbers:true,lineWrapping:true,indentUnit:2,tabSize:2,extraKeys:{Tab:cm=>cm.replaceSelection('  '),'Ctrl-S':()=>downloadSVG(),'Cmd-S':()=>downloadSVG()}});
 const get=()=>cm?cm.getValue():$('[data-source]').value;
 const set=s=>{if(cm)cm.setValue(s);else{$('[data-source]').value=s;changed();}};
 function invalidate(){current=null;$('[data-image]').hidden=true;$('[data-placeholder]').hidden=false;$('[data-image]').removeAttribute('src');$('[data-uri]').value='';$('[data-dimensions]').textContent='';if(url){URL.revokeObjectURL(url);url=null;}}
 function changed(){clearTimeout(timer);revision++;invalidate();$('[data-size]').textContent=(new Blob([get()]).size/1024).toFixed(1)+' KB';timer=setTimeout(render,250);}
 async function render(){const ticket=revision;try{
  const {svg}=parse(get()),d=dimensions(svg);const copy=svg.cloneNode(true);copy.setAttribute('width',d.w);copy.setAttribute('height',d.h);
  const candidate=URL.createObjectURL(new Blob([serialize(copy)],{type:'image/svg+xml;charset=utf-8'}));const img=new Image();
  try{await load(img,candidate);}catch(e){URL.revokeObjectURL(candidate);throw e;}
  if(ticket!==revision){URL.revokeObjectURL(candidate);return;}if(url)URL.revokeObjectURL(url);url=candidate;current={svg,d};ratio=d.w/d.h;
  $('[data-image]').src=url;$('[data-image]').hidden=false;$('[data-placeholder]').hidden=true;
  $('[data-width]').value=Math.max(1,Math.round(d.w));$('[data-height]').value=Math.max(1,Math.round(d.h));$('[data-svg-width]').value=Math.max(1,Math.round(d.w));$('[data-svg-height]').value=Math.max(1,Math.round(d.h));
  $('[data-dimensions]').textContent=d.w.toFixed(0)+' × '+d.h.toFixed(0);zoom();uri();message('SVG 有效，预览已更新。');
 }catch(e){if(ticket===revision){invalidate();message(e.message,true);}}}
 function load(img,src){return new Promise((resolve,reject)=>{const timeout=setTimeout(()=>{img.src='';reject(Error('图片渲染超时'));},15000);img.onload=()=>{clearTimeout(timeout);resolve();};img.onerror=()=>{clearTimeout(timeout);reject(Error('SVG 无法渲染，请检查资源与浏览器支持。'));};img.src=src;});}
 function zoom(){if(!current)return;const img=$('[data-image]'),v=$('[data-zoom]').value;img.dataset.fit=String(v==='fit');img.style.width=current.d.w*(v==='fit'?1:Number(v))+'px';img.style.height=current.d.h*(v==='fit'?1:Number(v))+'px';}
 function uri(){if(!current)return;const source=serialize(current.svg);let data;if($('[data-uri-type]').value==='base64'){const bytes=new TextEncoder().encode(source);let binary='';for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));data='data:image/svg+xml;base64,'+btoa(binary);}else data='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(source).replace(/'/g,'%27').replace(/\(/g,'%28').replace(/\)/g,'%29');const wrapper=$('[data-uri-wrapper]').value;$('[data-uri]').value=wrapper==='css'?'background-image: url("'+data+'");':wrapper==='html'?'<img src="'+data+'" alt="">':data;}
 async function copy(text){try{if(!text)throw Error('没有可复制内容。');if(navigator.clipboard&&window.isSecureContext)await navigator.clipboard.writeText(text);else{const input=document.createElement('textarea');input.value=text;root.append(input);input.select();const ok=document.execCommand('copy');input.remove();if(!ok)throw Error('复制失败，请手动选择并复制。');}message('已复制。');}catch(e){message(e.message,true);}}
 function download(blob,filename){const u=URL.createObjectURL(blob),link=document.createElement('a');link.href=u;link.download=filename;document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(u),30000);}
 function downloadSVG(){try{const {svg}=parse(get());download(new Blob([serialize(svg)],{type:'image/svg+xml;charset=utf-8'}),name+'.svg');message('SVG 已生成。');}catch(e){message(e.message,true);}}
 async function upload(file){if(!file)return;const ticket=++revision;clearTimeout(timer);invalidate();if(file.size>MAX){message('文件超过 2 MB。',true);return;}try{const bytes=new Uint8Array(await file.arrayBuffer());let encoding='utf-8';if(bytes[0]===255&&bytes[1]===254)encoding='utf-16le';else if(bytes[0]===254&&bytes[1]===255)encoding='utf-16be';else{const head=new TextDecoder().decode(bytes.slice(0,180));encoding=head.match(/<\?xml[^>]*encoding\s*=\s*['"]([^'"]+)/i)?.[1]||encoding;}const text=new TextDecoder(encoding,{fatal:true}).decode(bytes);if(ticket!==revision)return;name=file.name.replace(/\.svg$/i,'').replace(/[\\/:*?"<>|]/g,'_')||'image';set(text);}catch(e){if(ticket===revision)message('无法读取 SVG：'+e.message,true);}}
 if(cm){cm.on('change',changed);cm.on('cursorActivity',()=>{const c=cm.getCursor();$('[data-cursor]').textContent='第 '+(c.line+1)+' 行，第 '+(c.ch+1)+' 列';});}else{$('[data-source]').addEventListener('input',changed);message('CodeMirror 加载失败，已使用文本框。',true);}
 $('[data-upload]').onclick=()=>$('[data-file]').click();$('[data-file]').onchange=e=>{upload(e.target.files[0]);e.target.value='';};
 root.addEventListener('dragover',e=>{if([...e.dataTransfer.types].includes('Files'))e.preventDefault();});root.addEventListener('drop',e=>{if(e.dataTransfer.files.length){e.preventDefault();upload(e.dataTransfer.files[0]);}});
 root.addEventListener('svg-library-select',e=>{
 try{const selected=parse(e.detail.svg).svg;if(get().trim()&&!confirm('载入图标将替换当前源码，是否继续？')){e.preventDefault();return;}name=e.detail.name;selected.setAttribute('width','256');selected.setAttribute('height','256');set(prettify(selected));}
 catch(error){e.preventDefault();message('图标载入失败：'+error.message,true);}
 });
 $('[data-sample]').onclick=()=>{name='example';set(example);};$('[data-clear]').onclick=()=>{name='image';set('');};
 $('[data-format]').onclick=()=>{try{set(prettify(parse(get()).svg));}catch(e){message(e.message,true);}};
 $('[data-compact]').onclick=()=>{try{const {svg}=parse(get());const before=new Blob([get()]).size;const walker=document.createTreeWalker(svg,128);const comments=[];while(walker.nextNode())comments.push(walker.currentNode);comments.forEach(n=>n.remove());const result=serialize(svg);set(result);message('已移除 '+comments.length+' 条注释，'+before+' → '+new Blob([result]).size+' 字节；可 Ctrl/Cmd+Z 撤销。');}catch(e){message(e.message,true);}};
 $('[data-copy-source]').onclick=()=>copy(get());$('[data-download-svg]').onclick=downloadSVG;
 $('[data-settings-toggle]').onclick=e=>{const b=e.currentTarget,open=b.getAttribute('aria-expanded')!=='true';b.setAttribute('aria-expanded',String(open));$('[data-settings]').classList.toggle('d-none',!open);};
 $('[data-preview-bg]').onchange=e=>$('[data-stage]').dataset.bg=e.target.value;$('[data-theme]').onchange=e=>cm?.setOption('theme',e.target.value);$('[data-zoom]').onchange=zoom;
 $('[data-apply-size]').onclick=()=>{try{const {svg}=parse(get());const w=Number($('[data-svg-width]').value),h=Number($('[data-svg-height]').value);if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||w>16384||h>16384)throw Error('请输入 1–16384 的整数尺寸。');svg.setAttribute('width',w);svg.setAttribute('height',h);set(serialize(svg));}catch(e){message(e.message,true);}};
 const tabs=[...root.querySelectorAll('[data-tab]')];tabs.forEach((b,i)=>{b.id='svg-tab-'+i;b.setAttribute('aria-controls','svg-panel-'+i);b.tabIndex=i===0?0:-1;const panel=root.querySelector('[data-panel="'+b.dataset.tab+'"]');panel.id='svg-panel-'+i;panel.setAttribute('aria-labelledby',b.id);b.onclick=()=>{tabs.forEach(t=>{const active=t===b;t.classList.toggle('active',active);t.setAttribute('aria-selected',String(active));t.tabIndex=active?0:-1;});root.querySelectorAll('[data-panel]').forEach(p=>p.classList.toggle('d-none',p.dataset.panel!==b.dataset.tab));};b.onkeydown=e=>{if(!['ArrowRight','ArrowLeft','Home','End'].includes(e.key))return;e.preventDefault();const n=e.key==='Home'?0:e.key==='End'?tabs.length-1:(i+(e.key==='ArrowRight'?1:-1)+tabs.length)%tabs.length;tabs[n].click();tabs[n].focus();};});
 $('[data-uri-type]').onchange=uri;$('[data-uri-wrapper]').onchange=uri;$('[data-copy-uri]').onclick=()=>copy($('[data-uri]').value);
 $('[data-width]').oninput=e=>{if($('[data-lock]').checked&&Number(e.target.value)>0)$('[data-height]').value=Math.max(1,Math.round(Number(e.target.value)/ratio));};$('[data-height]').oninput=e=>{if($('[data-lock]').checked&&Number(e.target.value)>0)$('[data-width]').value=Math.max(1,Math.round(Number(e.target.value)*ratio));};
 $('[data-quality]').oninput=e=>$('[data-quality-label]').value=e.target.value;
 $('[data-export]').onclick=async()=>{if(exporting)return;exporting=true;$('[data-export]').disabled=true;let u,canvas;try{const {svg}=parse(get());const w=Number($('[data-width]').value),h=Number($('[data-height]').value),type=$('[data-raster-type]').value,quality=Number($('[data-quality]').value)/100,background=$('[data-background]').value,color=$('[data-color]').value,filename=name;
  if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||w>8192||h>8192||w*h>24000000)throw Error('导出尺寸需为正整数，单边不超过 8192px，总计不超过 2400 万像素。');
  svg.setAttribute('width',w);svg.setAttribute('height',h);u=URL.createObjectURL(new Blob([serialize(svg)],{type:'image/svg+xml;charset=utf-8'}));const img=new Image();await load(img,u);canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;const ctx=canvas.getContext('2d');if(!ctx)throw Error('无法创建 Canvas，请减小导出尺寸。');if(background==='color'||type==='image/jpeg'){ctx.fillStyle=background==='color'?color:'#ffffff';ctx.fillRect(0,0,w,h);}ctx.drawImage(img,0,0,w,h);
  const blob=await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('图片编码失败')),type,quality));if(blob.type!==type)throw Error('浏览器不支持此导出格式，请改用 PNG。');download(blob,filename+'.'+({'image/png':'png','image/jpeg':'jpg','image/webp':'webp'}[type]));message('已生成 '+w+' × '+h+' 图片，'+(blob.size/1024).toFixed(1)+' KB。');
 }catch(e){message(e.message,true);}finally{if(u)URL.revokeObjectURL(u);if(canvas)canvas.width=canvas.height=1;exporting=false;$('[data-export]').disabled=false;}};
 window.addEventListener('pagehide',()=>{if(url)URL.revokeObjectURL(url);clearTimeout(timer);});changed();
}
})();
