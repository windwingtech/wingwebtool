importScripts('vendor/xlsx.full.min.js','core.js');
self.onmessage=({data:m})=>{try{let result;if(m.action==='process')result=OfficeCore.process(m.tool,m.datasets,m.options);else{
 const wb=XLSX.read(m.buffer,{type:'array',cellText:true,cellDates:false,raw:true,codepage:m.encoding||65001});const sn=m.sheet||wb.SheetNames[0],ws=wb.Sheets[sn];if(!ws)throw Error('工作表不存在');if(!ws['!ref'])throw Error('工作表为空');
 const range=XLSX.utils.decode_range(ws['!ref']);if(range.e.r>100000||range.e.c>199||(range.e.r+1)*(range.e.c+1)>500000)throw Error('工作表超出限制：最多 100001 行、200 列、50 万单元格范围');
 const header=Number(m.header||1)-1;if(!Number.isInteger(header)||header<0||header>range.e.r)throw Error('表头行不在工作表范围内');let formula=0,longNum=0;
 const value=(r,c)=>{const cell=ws[XLSX.utils.encode_cell({r,c})];if(!cell)return '';if(cell.f&&cell.v==null)throw Error('存在没有缓存结果的公式，请在 Excel 中重新计算并保存后导入');if(cell.f)formula++;if(cell.t==='n'&&Math.abs(cell.v)>=1e15)longNum++;return cell.w!=null?cell.w:cell.v==null?'':String(cell.v);};
 const width=range.e.c+1,headers=Array.from({length:width},(_,c)=>String(value(header,c)).trim()||'未命名列_'+(c+1));if(new Set(headers).size!==headers.length)throw Error('表头有重复名称，请先修改，避免错列。');
 const rows=[],lines=[];for(let r=header+1;r<=range.e.r;r++){rows.push(Array.from({length:width},(_,c)=>value(r,c)));lines.push(r+1);}if(rows.length>50000)throw Error('每张表最多读取 50000 条数据');
 result={name:m.name,sheet:sn,sheets:wb.SheetNames,headers,rows,lines,warnings:[...(formula?['公式使用文件缓存值，不重新计算']:[]),...(longNum?['检测到长数值，原文件可能已丢失编号精度']:[]),...(ws['!merges']?.length?['存在合并单元格，仅保留左上角值；请核对空白字段']:[])]};
 }self.postMessage({ok:true,result});}catch(e){self.postMessage({ok:false,error:e.message});}};
