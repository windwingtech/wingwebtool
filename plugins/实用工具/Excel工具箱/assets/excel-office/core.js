/* Pure tabular transformations; no DOM dependencies. */
(function(global){
'use strict';
const text=v=>v==null?'':String(v),blank=v=>text(v).trim()==='';
function normalized(v,o){let s=text(v);if(o.trim!==false)s=s.trim();if(o.ignoreCase)s=s.toLowerCase();return s;}
function key(row,cols,o){const parts=cols.map(c=>normalized(row[c],o));return parts.some(blank)?null:JSON.stringify(parts);}
function table(name,headers,rows){return {name,headers,rows};}
function process(id,ds,o={}){
 if(!ds.length)throw Error('请先读取表格。');const A=ds[0],B=ds[1],out=[],errors=[];
 const cols=o.cols||[],ka=o.keysA||[],kb=o.keysB||[];
 const issue=(d,i,why)=>errors.push([d.name,d.lines?.[i]||i+2,why,JSON.stringify(d.rows[i])]);
 const requireCols=(c,d,label)=>{if(!c.length||c.some(i=>!Number.isInteger(i)||i<0||i>=d.headers.length))throw Error('请选择'+label+'。');};
 const keyed=(d,c)=>{requireCols(c,d,'匹配列');return d.rows.map((r,i)=>{const k=key(r,c,o);if(k===null)issue(d,i,'匹配字段为空，未参与匹配');return k;});};
 const result=(h,r,n='处理结果')=>out.push(table(n,h,r));
 if(id==='merge'){
  const h=[...new Set(ds.flatMap(d=>d.headers))],source='来源文件',line='原始行号';let sh=source,lh=line;while(h.includes(sh))sh+='_';while(h.includes(lh)||lh===sh)lh+='_';
  const rows=[];for(const d of ds){const map=h.map(c=>d.headers.indexOf(c));d.rows.forEach((r,i)=>rows.push([...map.map(c=>c<0?'':r[c]),d.name,d.lines?.[i]||i+2]));}result([...h,sh,lh],rows);
 }else if(id==='split'){
  requireCols(cols,A,'拆分列');const groups=new Map();A.rows.forEach(r=>{const k=JSON.stringify(cols.map(c=>text(r[c])));if(!groups.has(k))groups.set(k,[]);groups.get(k).push(r.slice());});if(groups.size>200)throw Error('分组超过 200 个，请减少拆分字段或缩小数据范围。');for(const [k,rows] of groups)result(A.headers.slice(),rows,JSON.parse(k).map(v=>v||'空值').join('_'));
 }else if(['compare','missing','lookup'].includes(id)){
  if(ds.length!==2)throw Error('此工具需要两份表格：A 为主表/应提交表，B 为对照表/已提交表。');if(ka.length!==kb.length)throw Error('A、B 匹配列数量必须一致，按显示顺序配对。');const ak=keyed(A,ka),bk=keyed(B,kb),as=new Set(ak.filter(k=>k!==null)),bs=new Set(bk.filter(k=>k!==null));
  if(id==='compare'||id==='missing'){
   result(A.headers,A.rows.filter((r,i)=>ak[i]!==null&&!bs.has(ak[i])),id==='missing'?'未提交名单':'仅A存在');result(A.headers,A.rows.filter((r,i)=>ak[i]!==null&&bs.has(ak[i])),id==='missing'?'已提交名单':'交集（A记录）');if(id==='compare')result(B.headers,B.rows.filter((r,i)=>bk[i]!==null&&!as.has(bk[i])),'仅B存在');
  }else{
   requireCols(cols,B,'B 表补充列');const map=new Map();B.rows.forEach((r,i)=>{if(bk[i]!==null){if(!map.has(bk[i]))map.set(bk[i],[]);map.get(bk[i]).push({r,i});}});let headers=A.headers.slice();for(const c of cols){let h='B_'+B.headers[c];while(headers.includes(h))h+='_';headers.push(h);}let state='匹配状态';while(headers.includes(state))state+='_';headers.push(state);
   result(headers,A.rows.map((r,i)=>{const found=map.get(ak[i]);if(!found)return [...r,...cols.map(()=>''),ak[i]===null?'键为空':'未匹配'];if(found.length>1&&(o.duplicate||'error')==='error'){issue(A,i,'B表匹配键重复，未自动选择');return [...r,...cols.map(()=>''),'B键重复'];}const match=o.duplicate==='last'?found[found.length-1].r:found[0].r;return [...r,...cols.map(c=>match[c]),'已匹配'];}));
   for(const list of map.values())if(list.length>1)for(const v of list)issue(B,v.i,'B表重复匹配键');
  }
 }else if(id==='dedupe'){
  const keys=keyed(A,ka),groups=new Map();keys.forEach((k,i)=>{if(k!==null){if(!groups.has(k))groups.set(k,[]);groups.get(k).push(i);}});
  const keep=new Set([...groups.values()].map(g=>o.keep==='last'?g[g.length-1]:g[0]));result(A.headers,A.rows.filter((r,i)=>keys[i]===null||keep.has(i)),'去重结果');result([...A.headers,'原始行号','重复次数'],A.rows.flatMap((r,i)=>{const g=groups.get(keys[i]);return g?.length>1?[[...r,A.lines?.[i]||i+2,g.length]]:[];}),'重复明细');
 }else if(id==='clean'){
  requireCols(cols,A,'清理列');const rows=A.rows.map(r=>r.map((v,i)=>{if(!cols.includes(i))return v;let s=text(v);if(o.fullwidth)s=s.replace(/[！-～]/g,c=>String.fromCharCode(c.charCodeAt(0)-65248)).replace(/\u3000/g,' ');if(o.newlines)s=s.replace(/[\r\n]+/g,' ');if(o.trim!==false)s=s.trim();return s;}));const filtered=o.removeEmptyRows?rows.filter(r=>r.some(v=>!blank(v))):rows;const indexes=A.headers.map((_,i)=>i).filter(i=>!o.removeEmptyCols||filtered.some(r=>!blank(r[i])));if(!indexes.length)throw Error('清理后没有保留列。');result(indexes.map(i=>A.headers[i]),filtered.map(r=>indexes.map(i=>r[i])));
 }else if(id==='mask'){
  requireCols(cols,A,'脱敏列');const left=Number(o.left??3),right=Number(o.right??4);if(!Number.isInteger(left)||!Number.isInteger(right)||left<0||right<0||left>50||right>50)throw Error('保留字符数必须是 0–50 的整数。');
  function mask(v){const s=Array.from(text(v));if(!s.length)return '';if(o.maskMode==='name')return s.length===1?'*':s[0]+'*'.repeat(s.length-1);if(o.maskMode==='email'){const at=s.lastIndexOf('@');if(at>0)return (at>1?s[0]:'')+'***'+s.slice(at).join('');return '*'.repeat(s.length);}if(s.length<=left+right)return '*'.repeat(s.length);return s.slice(0,left).join('')+'*'.repeat(s.length-left-right)+(right?s.slice(-right).join(''):'');}
  result(A.headers,A.rows.map(r=>r.map((v,i)=>cols.includes(i)?mask(v):v)));
 }else if(id==='summary'){
  requireCols(ka,A,'分组列');const method=o.method||'count';if(method!=='count')requireCols(cols,A,'数值列');const groups=new Map();
  A.rows.forEach((r,i)=>{const k=JSON.stringify(ka.map(c=>text(r[c])));if(!groups.has(k))groups.set(k,{key:JSON.parse(k),count:0,values:[]});const g=groups.get(k);g.count++;if(method!=='count'){const raw=text(r[cols[0]]).trim();if(!/^[+-]?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(raw)){issue(A,i,'非有效数值，未计入数值统计');return;}const n=Number(raw.replace(/,/g,''));if(!Number.isFinite(n)){issue(A,i,'数值超出范围');return;}g.values.push(n);}});
  result([...ka.map(c=>A.headers[c]),'记录数',...(method==='count'?[]:['有效数值数',method])],[...groups.values()].map(g=>{let v='';if(g.values.length){if(method==='sum'||method==='average'){let sum=0,c=0;for(const n of g.values){const y=n-c,t=sum+y;c=(t-sum)-y;sum=t;}v=method==='average'?sum/g.values.length:sum;v=Number(v.toFixed(8));}else v=g.values.reduce((a,b)=>method==='max'?Math.max(a,b):Math.min(a,b));if(!Number.isFinite(v))throw Error('统计结果超出数值范围。');}return [...g.key,g.count,...(method==='count'?[]:[g.values.length,v])];}));
 }else if(id==='reshape'){
  requireCols(cols,A,'操作列');let sep=o.separator??',';if(sep==='\\n')sep='\n';if(sep==='\\t')sep='\t';if(!sep)throw Error('分隔符不能为空。');if(o.reshapeMode==='join'){let h='合并内容';while(A.headers.includes(h))h+='_';result([...A.headers,h],A.rows.map(r=>[...r,cols.map(c=>text(r[c])).filter(v=>o.skipEmpty===false||v!=='').join(sep)]));}else{const c=cols[0],parts=A.rows.map(r=>text(r[c]).split(sep)),n=Math.max(1,...parts.map(p=>p.length));if(n>100)throw Error('拆分超过 100 列，请检查分隔符。');const heads=A.headers.slice();for(let i=0;i<n;i++){let h=A.headers[c]+'_'+(i+1);while(heads.includes(h))h+='_';heads.push(h);}result(heads,A.rows.map((r,i)=>[...r,...Array.from({length:n},(_,j)=>parts[i][j]||'')]));}
 }else if(id==='signin'||id==='nameplates'){
  requireCols(cols,A,'姓名及打印字段');const seen=[];A.rows.forEach((r,i)=>{if(blank(r[cols[0]])){issue(A,i,'姓名为空，未生成打印项');return;}seen.push(cols.map(c=>r[c]));});result(id==='signin'?['序号',...cols.map(c=>A.headers[c]),'签名']:cols.map(c=>A.headers[c]),seen.map((r,i)=>id==='signin'?[i+1,...r,'']:r));
 }else throw Error('未知工具');
 if(errors.length)out.push(table('异常记录',['来源','原始行号','原因','原始记录'],errors));
 return {tables:out,issues:errors.length,input:ds.reduce((n,d)=>n+d.rows.length,0)};
}
global.OfficeCore={process,text,key};if(typeof module!=='undefined')module.exports=global.OfficeCore;
})(typeof self!=='undefined'?self:globalThis);
