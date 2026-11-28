(() => {
'use strict';
for (const root of document.querySelectorAll('[data-ric]')) {
 if(root.dataset.ready)continue;root.dataset.ready='1';
 const $=s=>root.querySelector(s), assets=new URL(root.dataset.assets,location.href), items=[];
 let busy=false,worker=null,rejectJob=null,zipBusy=false,zipLoader=null;
 let batchTotal=0,batchDone=0;
 function updateProgress(label){const box=$('[data-batch-progress]'),bar=$('[data-progress-bar]'),track=$('[data-overall-progress]');box.hidden=!batchTotal;const percent=batchTotal?Math.floor(batchDone/batchTotal*100):0;bar.style.width=percent+'%';track.setAttribute('aria-valuenow',percent);$('[data-progress-label]').textContent=label;$('[data-progress-count]').textContent=batchDone+' / '+batchTotal+' · '+percent+'%';}
 function showValidation(text){const node=$('[data-validation]');node.hidden=!text;node.textContent=text;}
 const status=t=>$('[data-status]').textContent=t;
 const size=n=>n<1024?n+' B':n<1048576?(n/1024).toFixed(1)+' KB':(n/1048576).toFixed(2)+' MB';
 const el=(tag,cls,text)=>{const n=document.createElement(tag);n.className=cls||'';if(text!==undefined)n.textContent=text;return n;};
 const settings=$('[data-settings]'), toggle=$('[data-settings-toggle]'), main=$('[data-main]');
 settings.id='ric-settings-'+Array.from(document.querySelectorAll('[data-ric]')).indexOf(root);
 toggle.setAttribute('aria-controls',settings.id);
 toggle.onclick=()=>{const open=toggle.getAttribute('aria-expanded')!=='true';toggle.setAttribute('aria-expanded',String(open));settings.classList.toggle('d-none',!open);main.classList.toggle('col-lg-8',open);$('[data-settings-label]').textContent=open?'收起设置':'设置';};
 function refresh(){
  $('[data-start]').disabled=busy||zipBusy||!items.length;$('[data-cancel]').disabled=!busy;
  $('[data-zip]').disabled=busy||zipBusy||!items.some(t=>t.result);$('[data-clear]').disabled=busy||zipBusy;
  for(const n of root.querySelectorAll('.ric-settings input,.ric-settings select'))n.disabled=busy;
  $('[data-colors]').disabled=busy||$('[data-mode]').value==='lossless';
  const list=$('[data-list]');list.replaceChildren();
  $('[data-count]').textContent=items.length+' 张';
  const summary=$('[data-summary]'),ready=items.filter(t=>t.result);
  summary.hidden=!ready.length;
  if(ready.length){const before=ready.reduce((n,t)=>n+t.file.size,0),after=ready.reduce((n,t)=>n+t.result.size,0);summary.replaceChildren(el('span','',ready.length+' / '+items.length+' 张已完成'),el('span','',size(before)+' → '+size(after)+' · '+(before>=after?'节省 ':'增加 ')+size(Math.abs(before-after))));}
  if(!items.length){const empty=el('div','ric-empty'),icon=el('i','far fa-image');icon.setAttribute('aria-hidden','true');empty.append(icon,el('span','','还没有图片，添加一张开始吧。'));list.append(empty);}
  for(const t of items){
   const row=el('div','list-group-item ric-file-row'),info=el('div','ric-file-info'),identity=el('div','ric-file-identity'),thumb=el('img','ric-file-thumb');
   t.thumbUrl ||= URL.createObjectURL(t.file);thumb.src=t.thumbUrl;thumb.alt='';
   const name=el('div','ric-file-name');name.append(el('strong','',t.file.name),el('span','text-muted',t.state));identity.append(thumb,name);info.append(identity);
   const metrics=el('div','ric-file-metrics');
   for(const [label,value] of [['原始',size(t.file.size)],['压缩后',t.result?size(t.result.size):(t.state.startsWith('失败')||t.state==='已取消'?'未生成':t.state==='压缩中'?'处理中':'待处理')],['节省',t.result?((1-t.result.size/t.file.size)*100).toFixed(1)+'%':'—']]){const cell=el('div');cell.append(el('small','',label),el('span','',value));metrics.append(cell);}
   info.append(metrics);row.append(info);
   if(t.state==='压缩中'){const activity=el('div','ric-file-activity');activity.append(el('span','ric-working-dot'),el('span','','正在本地编码…'));info.append(activity);} 
   const actions=el('div','ric-file-actions');
   if(t.result){const link=el('a','btn btn-sm btn-outline-success','下载');link.href=t.url;link.download=t.name;actions.append(link);
    const preview=el('button','btn btn-sm btn-outline-secondary','对比');preview.type='button';preview.onclick=()=>{t.originalUrl ||= URL.createObjectURL(t.file);$('[data-before]').src=t.originalUrl;$('[data-after]').src=t.url;const d=$('[data-preview]');d.classList.remove('d-none');d.scrollIntoView({block:'nearest',behavior:'smooth'});};actions.append(preview);
   }
   const del=el('button','btn btn-sm btn-outline-secondary','移除');del.type='button';del.disabled=busy||zipBusy;del.onclick=()=>{dispose(t);items.splice(items.indexOf(t),1);hidePreview();refresh();};actions.append(del);row.append(actions);list.append(row);
  }
 }
 function dispose(t){if(t.thumbUrl){URL.revokeObjectURL(t.thumbUrl);delete t.thumbUrl;}if(t.url)URL.revokeObjectURL(t.url);if(t.originalUrl)URL.revokeObjectURL(t.originalUrl);}
 function add(files){const added=[];if(busy||zipBusy){status('任务进行中，请完成后再添加图片。');return;}const errors=[];
  for(const f of files){if(items.length>=20){errors.push('最多添加 20 张图片');break;}if(!f.size||f.size>20*1048576){errors.push(f.name+'：文件为空或超过 20 MB');continue;}if(!/\.(png|jpe?g|webp)$/i.test(f.name)){errors.push(f.name+'：不支持此格式');continue;}const item={file:f,state:'等待压缩'};items.push(item);added.push(item);}
  refresh();if(errors.length)showValidation(errors.join('\n'));else showValidation('');
  if(added.length)processBatch(added);else if(errors.length)status('未添加可处理的图片，请检查文件。');
 }
 $('[data-drop]').onclick=()=>$('[data-files]').click();$('[data-files]').onchange=e=>{add(e.target.files);e.target.value='';};
 for(const event of ['dragenter','dragover'])$('[data-drop]').addEventListener(event,e=>{e.preventDefault();$('[data-drop]').classList.add('is-dragover');});
 for(const event of ['dragleave','drop'])$('[data-drop]').addEventListener(event,e=>{e.preventDefault();$('[data-drop]').classList.remove('is-dragover');if(event==='drop')add(e.dataTransfer.files);});
 $('[data-quality]').oninput=e=>$('[data-quality-value]').value=e.target.value;
 $('[data-mode]').onchange=refresh;
 $('[data-close]').onclick=()=>$('[data-preview]').classList.add('d-none');
 function run(t,o){let timer;return new Promise(async(resolve,reject)=>{
  rejectJob=reject;
  try{worker=new Worker(new URL('compress.worker.js',assets));timer=setTimeout(()=>{worker?.terminate();reject(Error('处理超时，请缩小图片或降低参数后重试'));},120000);
   worker.onmessage=e=>{clearTimeout(timer);e.data.ok?resolve(e.data):reject(Error(e.data.error));};worker.onerror=e=>{clearTimeout(timer);reject(Error(e.message||'无法加载压缩线程，请检查资源路径及浏览器支持'));};
   const buffer=await t.file.arrayBuffer();if(!worker)throw Error('任务已取消');worker.postMessage({buffer,options:o},[buffer]);
  }catch(e){clearTimeout(timer);reject(e);}
 }).finally(()=>{clearTimeout(timer);worker?.terminate();worker=null;rejectJob=null;});}
 $('[data-start]').onclick=()=>processBatch(items.slice());
 async function processBatch(batch){
  if(busy||zipBusy||!batch.length)return;
  const raw=$('[data-width]').value.trim(),width=raw?Number(raw):0;
  if(raw&&(!Number.isInteger(width)||width<1||width>16000)){status('最大宽度必须是 1–16000 的整数，或留空。');return;}
  const o={format:$('[data-format]').value,mode:$('[data-mode]').value,colors:Number($('[data-colors]').value),quality:Number($('[data-quality]').value)/100,maxWidth:width,background:$('[data-background]').value};
  busy=true;batchTotal=batch.length;batchDone=0;updateProgress('正在处理');hidePreview();refresh();let done=0;
  for(const t of batch){if(!busy)break;dispose(t);delete t.result;delete t.url;delete t.originalUrl;t.state='压缩中';refresh();status('正在处理 '+(++done)+' / '+batch.length+'：'+t.file.name);
   try{const r=await run(t,o);t.result=r.blob;t.w=r.w;t.h=r.h;t.state=r.kept?'已较优，保留原图':'完成';t.url=URL.createObjectURL(r.blob);const ext={'image/png':'png','image/jpeg':'jpg','image/webp':'webp'}[r.blob.type];t.name=t.file.name.replace(/\.[^.]+$/,'')+'-compressed.'+ext;}
   catch(e){t.state=busy?'失败：'+e.message:'已取消';}if(busy){batchDone++;updateProgress('正在处理');}refresh();
  }
  const cancelled=!busy;busy=false;updateProgress(cancelled?'处理已取消':'本批处理结束');refresh();const results=batch.filter(t=>t.result),before=results.reduce((n,t)=>n+t.file.size,0),after=results.reduce((n,t)=>n+t.result.size,0);
  status((cancelled?'任务已取消。':'处理结束。')+'成功 '+results.length+' / '+batch.length+' 张'+(results.length?'；成功项目合计 '+size(before)+' → '+size(after):''));
 }
 $('[data-cancel]').onclick=()=>{busy=false;worker?.terminate();worker=null;rejectJob?.(Error('已取消'));};
 function hidePreview(){$('[data-preview]').classList.add('d-none');$('[data-before]').removeAttribute('src');$('[data-after]').removeAttribute('src');}
 $('[data-clear]').onclick=()=>{if(busy||zipBusy)return;items.forEach(dispose);items.length=0;batchTotal=batchDone=0;updateProgress('等待添加图片');showValidation('');hidePreview();$('[data-before]').removeAttribute('src');$('[data-after]').removeAttribute('src');refresh();status('列表已清空。');};
 function loadZip(){return zipLoader ||= new Promise((resolve,reject)=>{if(window.JSZip)return resolve();const s=document.createElement('script');s.src=new URL('vendor/jszip.min.js',assets).href;s.onload=()=>resolve();s.onerror=()=>{zipLoader=null;reject(Error('ZIP 组件加载失败'));};document.head.append(s);});}
 $('[data-zip]').onclick=async()=>{if(busy||zipBusy)return;const ready=items.filter(t=>t.result);if(ready.reduce((n,t)=>n+t.result.size,0)>150*1048576){status('结果超过 150 MB，请分别下载或减少文件后打包。');return;}zipBusy=true;refresh();try{await loadZip();const zip=new JSZip();const used=new Set();for(const t of ready){let name=t.name,n=1;while(used.has(name))name=t.name.replace(/(\.[^.]+)$/,'-'+n+++'$1');used.add(name);zip.file(name,t.result);}const blob=await zip.generateAsync({type:'blob',compression:'STORE'},m=>status('正在打包 '+m.percent.toFixed(0)+'%'));const url=URL.createObjectURL(blob),link=el('a');link.href=url;link.download='compressed-images.zip';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);status('ZIP 已生成。');}catch(e){status('打包失败：'+e.message);}finally{zipBusy=false;refresh();}};
 window.addEventListener('pagehide',()=>{worker?.terminate();items.forEach(dispose);});refresh();
}
})();
