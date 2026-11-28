/* Lexical XML layout: preserve original text, CDATA, attributes and entities. */
(function(scope){
'use strict';
function tokens(xml){
 const out=[];let i=0;
 while(i<xml.length){const start=i;let type='raw';
  if(xml[i]!=='<'){const end=xml.indexOf('<',i);i=end<0?xml.length:end;type='text';}
  else if(xml.startsWith('<!--',i)){const end=xml.indexOf('-->',i+4);if(end<0)throw Error('注释缺少结束标记 -->');i=end+3;}
  else if(xml.startsWith('<![CDATA[',i)){const end=xml.indexOf(']]>',i+9);if(end<0)throw Error('CDATA 缺少结束标记 ]]>');i=end+3;type='cdata';}
  else if(xml.startsWith('<?',i)){const end=xml.indexOf('?>',i+2);if(end<0)throw Error('处理指令缺少结束标记 ?>');i=end+2;}
  else{let quote='',brackets=0,found=false;const doctype=xml.startsWith('<!DOCTYPE',i);i++;
   for(;i<xml.length;i++){const c=xml[i];if(quote){if(c===quote)quote='';continue;}if(c==='"'||c==="'"){quote=c;continue;}
    if(doctype&&xml.startsWith('<!--',i)){const end=xml.indexOf('-->',i+4);if(end<0)throw Error('DOCTYPE 注释未结束');i=end+2;continue;}
    if(doctype&&c==='[')brackets++;else if(doctype&&c===']')brackets--;
    else if(c==='>'&&brackets===0){i++;found=true;break;}
   }if(!found)throw Error('标签或 DOCTYPE 未结束');
   if(!doctype)type=xml[start+1]==='/'?'close':xml[start+1]==='!'?'raw':'open';
  }
  out.push({raw:xml.slice(start,i),type,start,end:i});if(out.length>150000)throw Error('XML 节点过多，请拆分文件后处理。');
 }
 return out;
}
function tree(xml){const doc={children:[],type:'document'},stack=[doc];
 for(const t of tokens(xml)){const parent=stack[stack.length-1];
  if(t.type==='open'){const name=(t.raw.match(/^<([^\s/>]+)/)||[])[1];const n={...t,name,children:[],close:'',preserve:parent.preserve||/\bxml:space\s*=\s*(["'])preserve\1/.test(t.raw)};parent.children.push(n);
   if(!/\/\s*>$/.test(t.raw)){stack.push(n);if(stack.length>256)throw Error('XML 层级超过 255 层，请简化后处理。');}
  }else if(t.type==='close'){const n=stack.pop();if(!n||n.type==='document'||t.raw.replace(/^<\/\s*|\s*>$/g,'')!==n.name)throw Error('XML 开始与结束标签不匹配。');n.close=t.raw;n.end=t.end;}
  else parent.children.push(t);
 }
 if(stack.length!==1)throw Error('XML 标签没有完整闭合。');return doc;
}
function layout(xml,step,compact){const doc=tree(xml);let protectedCount=0;
 function render(n,depth){if(n.type!=='open')return n.raw;
  const textSensitive=n.children.some(c=>c.type==='cdata'||(c.type==='text'&&(c.raw.trim()!==''||!/[\r\n]/.test(c.raw))));
  if(n.preserve||textSensitive){protectedCount++;return xml.slice(n.start,n.end);}
  const children=n.children.filter(c=>c.type!=='text'||c.raw.trim());if(!children.length)return n.raw+n.close;
  if(compact)return n.raw+children.map(c=>render(c,depth+1)).join('')+n.close;
  return n.raw+'\n'+children.map(c=>step.repeat(depth+1)+render(c,depth+1)).join('\n')+'\n'+step.repeat(depth)+n.close;
 }
 const children=doc.children.filter(c=>c.type!=='text'||c.raw.trim());
 // New layout uses LF; protected subtrees retain their original bytes as text.
 const text=children.map(n=>render(n,0)).join(compact?'':'\n');
 return{text,protectedCount};
}
const api={tokens,tree,layout};if(typeof module!=='undefined'&&module.exports)module.exports=api;else scope.RunoobXML=api;
})(typeof window!=='undefined'?window:globalThis);
