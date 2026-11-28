(() => {
'use strict';
const base=new URL('./icon-library/',document.currentScript.src);
// Search aliases are deliberately limited; English icon names cover the entire library.
const aliases={箭头:['arrow','chevron','caret'],方向:['arrow','chevron'],心:['heart'],爱心:['heart'],喜欢:['heart','hand-thumbs-up'],首页:['house'],房子:['house','building'],home:['house'],用户:['person','people'],人物:['person','people'],搜索:['search','zoom'],设置:['gear','sliders'],齿轮:['gear'],文件:['file','folder'],文件夹:['folder'],图片:['image','images','camera'],照片:['image','camera'],相机:['camera'],上传:['upload','cloud-upload'],下载:['download','cloud-download'],删除:['trash','x-circle'],编辑:['pencil','pen'],铅笔:['pencil'],保存:['save','floppy'],复制:['copy','clipboard','files'],日历:['calendar'],时间:['clock','watch','hourglass'],锁:['lock','unlock'],安全:['shield','lock'],邮件:['envelope','mailbox'],邮箱:['envelope','mailbox'],消息:['chat','bell'],通知:['bell'],电话:['telephone','phone'],手机:['phone'],电脑:['laptop','pc','display'],代码:['code','terminal','braces'],播放:['play'],视频:['camera-video','film'],音乐:['music','headphones'],音量:['volume'],星星:['star'],太阳:['sun'],月亮:['moon'],天气:['cloud','sun','moon','snow','wind','thermometer'],购物:['cart','bag','basket'],钱:['cash','currency','coin','wallet'],地图:['map','geo','pin'],定位:['geo','pin'],链接:['link'],地球:['globe'],书籍:['book','journal'],工具:['tools','wrench','hammer'],勾选:['check'],关闭:['x','x-circle','x-lg'],添加:['plus'],减号:['dash'],眼睛:['eye'],打印:['printer'],刷新:['arrow-clockwise','arrow-repeat'],菜单:['list','three-dots'],图表:['chart','graph','bar-chart','pie-chart'],表格:['table','grid'],笑脸:['emoji'],表情:['emoji']};
function matches(name,query){return query.toLowerCase().trim().split(/\s+/).filter(Boolean).every(term=>{const terms=aliases[term]||[term];return terms.some(t=>name.includes(t));});}
for(const root of document.querySelectorAll('[data-svg-tool]')){
 const dialog=root.querySelector('[data-icon-library]');if(!dialog||dialog.dataset.ready)continue;dialog.dataset.ready='1';
 const $=s=>dialog.querySelector(s),open=root.querySelector('[data-icon-library-open]');let names=null,page=0,loading=null,selecting=false,controller=null,timer;
 const pageSize=72;
 const status=t=>$('[data-icon-status]').textContent=t;
 async function index(){if(names)return;if(!loading)loading=fetch(new URL('index.json',base)).then(async r=>{if(!r.ok)throw Error('目录请求失败：HTTP '+r.status);const data=await r.json();if(!Array.isArray(data.icons)||!data.icons.every(n=>typeof n==='string'&&/^[a-z0-9-]+$/.test(n)))throw Error('图标目录格式无效');names=data.icons;}).catch(e=>{loading=null;throw e;});await loading;}
 function render(){if(!names)return;const query=$('[data-icon-search]').value,filtered=names.filter(n=>matches(n,query)),pages=Math.max(1,Math.ceil(filtered.length/pageSize));page=Math.max(0,Math.min(page,pages-1));const grid=$('[data-icon-grid]');grid.replaceChildren();
  status('共 '+names.length+' 个图标'+(query.trim()?'，找到 '+filtered.length+' 个':'')+'。');
  if(!filtered.length){const empty=document.createElement('p');empty.className='col-12 text-muted text-center py-5';empty.textContent='没有匹配图标，请尝试英文名称或更短的关键词。';grid.append(empty);}
  for(const name of filtered.slice(page*pageSize,(page+1)*pageSize)){
   const col=document.createElement('div');col.className='col-6 col-sm-4 col-md-3 col-lg-2 mb-3';
   const b=document.createElement('button');b.type='button';b.className='btn btn-light border w-100 h-100 svg-icon-choice';b.title='载入 '+name;b.disabled=selecting;
   const img=document.createElement('img');img.src=new URL('icons/'+name+'.svg',base).href;img.alt='';img.loading='lazy';img.decoding='async';
   const label=document.createElement('small');label.className='d-block';label.textContent=name;b.append(img,label);b.onclick=()=>choose(name);col.append(b);grid.append(col);
  }
  $('[data-icon-page]').textContent=(page+1)+' / '+pages;$('[data-icon-prev]').disabled=selecting||page===0;$('[data-icon-next]').disabled=selecting||page>=pages-1;$('[data-icon-scroll]').scrollTop=0;
 }
 async function choose(name){if(selecting)return;selecting=true;controller=new AbortController();const active=controller;dialog.setAttribute('aria-busy','true');render();status('正在载入 '+name+'…');
  try{const response=await fetch(new URL('icons/'+name+'.svg',base),{signal:active.signal});if(!response.ok)throw Error('HTTP '+response.status);const svg=await response.text();if(!dialog.open||active.signal.aborted)return;
   const accepted=root.dispatchEvent(new CustomEvent('svg-library-select',{detail:{name,svg},cancelable:true}));if(accepted)dialog.close();else status('未替换当前源码，可重新选择图标。');
  }catch(e){if(e.name!=='AbortError')status('加载失败：'+e.message+'，请检查 icons 目录。');}
  finally{if(controller===active){selecting=false;controller=null;dialog.removeAttribute('aria-busy');dialog.querySelectorAll('[data-icon-grid] button').forEach(b=>b.disabled=false);const pages=Math.max(1,Math.ceil(names.filter(n=>matches(n,$('[data-icon-search]').value)).length/pageSize));$('[data-icon-prev]').disabled=page===0;$('[data-icon-next]').disabled=page>=pages-1;}}
 }
 open.onclick=async()=>{if(typeof dialog.showModal!=='function'){root.querySelector('[data-status]').textContent='请使用支持 dialog 的现代浏览器打开图标库。';return;}if(!dialog.open)dialog.showModal();$('[data-icon-search]').focus();status('正在加载图标目录…');try{await index();if(dialog.open)render();}catch(e){status(e.message+'，关闭窗口后可重试。');}};
 $('[data-icon-close]').onclick=()=>dialog.close();dialog.addEventListener('close',()=>{controller?.abort();clearTimeout(timer);open.focus();});
 dialog.addEventListener('click',e=>{if(e.target===dialog){const b=dialog.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)dialog.close();}});
 $('[data-icon-search]').oninput=()=>{clearTimeout(timer);timer=setTimeout(()=>{page=0;render();},120);};
 $('[data-icon-reset]').onclick=()=>{$('[data-icon-search]').value='';page=0;render();$('[data-icon-search]').focus();};$('[data-icon-prev]').onclick=()=>{page--;render();};$('[data-icon-next]').onclick=()=>{page++;render();};
}
})();
