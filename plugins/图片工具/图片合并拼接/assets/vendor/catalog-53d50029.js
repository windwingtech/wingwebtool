/* RUNOOB 图片工具：配置项、页面目录。 */
(function(){
'use strict';
const n=(key,label,value,min=0,max=10000,step=1)=>({key,label,type:'number',value,min,max,step});
const t=(key,label,value='')=>({key,label,type:'text',value});
const c=(key,label,value='#ffffff')=>({key,label,type:'color',value});
const s=(key,label,values,value)=>({key,label,type:'select',options:values.split('|').map(x=>{const a=x.split(':');return [a[0],a.slice(1).join(':')||a[0]]}),value:value||values.split('|')[0].split(':')[0]});
const a=(key,label,value='')=>({key,label,type:'textarea',value});
const check=(key,label,value=true)=>({key,label,type:'checkbox',value});
const pos=()=>s('position','位置','br:右下角|bl:左下角|tr:右上角|tl:左上角|center:居中');
const textFields=()=>[a('text','文字内容（支持多行）','菜鸟工具\n让图片处理更简单'),n('fontSize','字号 px',36,8,300),c('color','文字颜色','#ffffff'),pos(),n('margin','边距 px',24,0,1000),n('stroke','描边宽度 px',0,0,20),c('strokeColor','描边颜色','#222222')];
const sizes=()=>[n('width','宽度 px',1200,1,12000),n('height','高度 px',630,1,12000)];
const padding=()=>[n('padding','留白 px',40,0,1000),n('radius','圆角 px',20,0,500),c('bg','背景颜色','#edf2f7')];
const defs=[
['compress','图片批量压缩','批量调整质量与尺寸，单张下载或打包下载。',[n('maxWidth','最大宽度 px（0 表示原宽）',1280,0,12000)],'batch'],
['convert','图片格式转换','批量转换 PNG、JPEG、WebP，保留原始像素尺寸。',[],'batch'],
['resize','图片尺寸调整','按尺寸或百分比缩放，支持批量处理。',[s('mode','缩放方式','width:按宽度等比|height:按高度等比|exact:指定宽高|percent:按百分比'),...sizes(),n('percent','缩放百分比',50,1,500)],'batch'],
['crop','图片裁剪','在预览图拖动选区，或输入精确坐标。',[s('ratio','裁剪比例','free:自由|1:1:1|1.7777778:16 / 9|0.5625:9 / 16|1.3333333:4 / 3'),n('x','起点 X px',0),n('y','起点 Y px',0),n('width','裁剪宽度 px',400,1,12000),n('height','裁剪高度 px',400,1,12000)],'edit'],
['watermark','图片加水印','添加文字或 Logo 水印，支持批量与平铺。',[s('kind','水印类型','text:文字|logo:图片 Logo'),...textFields(),n('opacity','不透明度 %',50,1,100),check('tile','平铺水印',false),n('angle','水印旋转角度',-25,-180,180),n('logoWidth','Logo 宽度 px',120,1,3000)],'batch','logo'],
['stitch','图片拼接','按上传列表顺序拼接，可用箭头调整顺序。',[s('direction','拼接方向','vertical:纵向|horizontal:横向'),n('size','统一宽度 / 高度 px',800,1,6000),n('gap','图片间距 px',12,0,500),c('bg','背景色')],'multi'],
['grid','图片宫格制作','多图拼宫格，或把一张图切成四宫格、九宫格。',[s('mode','制作方式','join:多图拼宫格|split:单图切宫格'),n('cols','列数',3,1,10),n('rows','行数（切图时使用）',3,1,10),n('cell','单格边长 px',400,1,2000),n('gap','拼图间距 px',8,0,100),c('bg','背景色')],'multi'],
['pdf','图片转 PDF','按列表顺序合并为 PDF，可调整页面和留白。',[s('paper','纸张','a4:A4|a5:A5|letter:Letter|image:匹配图片比例'),s('orientation','页面方向','portrait:纵向|landscape:横向'),n('margin','页边距 mm',10,0,50)],'multi'],
['picker','图片取色器','点击预览图取色，输出 HEX、RGB、HSL 与透明度。',[],'edit'],
['base64','图片与 Base64 互转','上传图片生成 Base64，或粘贴图片 Data URL / Base64 还原。',[s('mode','转换方向','encode:图片转 Base64|decode:Base64 转图片'),a('data','Base64 / Data URL'),s('mime','无前缀 Base64 的图片格式','image/png:PNG|image/jpeg:JPEG|image/webp:WebP|image/gif:GIF')],'optional'],
['code','代码转图片','代码语法高亮、窗口装饰、背景与行号。',[a('text','代码','function hello(name) {\n  console.log("Hello, " + name);\n}\nhello("RUNOOB");'),s('language','语言','javascript:JavaScript|python:Python|html:HTML|css:CSS|sql:SQL|java:Java|cpp:C / C++|text:纯文本'),n('width','画布宽度 px',1000,320,2400),n('fontSize','字号 px',22,10,60),check('lineNumbers','显示行号'),c('bg','外层背景','#96b97d')],'generate'],
['cover','公众号封面制作','制作封面，可调整图片焦点、标题与 Logo。',[...sizes(),...textFields(),n('focusX','图片横向焦点 %',50,0,100),n('focusY','图片纵向焦点 %',50,0,100),n('overlay','暗色遮罩 %',25,0,90),n('logoWidth','Logo 宽度 px',80,1,500)],'single','logo'],
['rounded','图片圆角与背景','设置圆角、留白、背景与阴影。',[...padding(),check('transparent','透明背景',false),n('shadow','阴影模糊 px',16,0,100)],'batch'],
['rotate','图片旋转与翻转','任意角度旋转，自动扩展画布避免裁切。',[n('angle','旋转角度',90,-360,360),check('flipX','水平翻转',false),check('flipY','垂直翻转',false)],'batch'],
['target','图片指定大小压缩','按目标 KB 搜索质量，必要时缩小尺寸；结果显示是否达标。',[n('target','目标大小 KB',200,1,100000),check('shrink','允许缩小尺寸')],'batch'],
['rename','图片批量重命名','按前缀、序号或日期重命名，不重新编码图片。',[t('prefix','文件名前缀','image'),n('start','起始序号',1,0,999999),n('digits','序号位数',3,1,8),check('date','加入当天日期',false)],'batch'],
['text','图片添加文字','添加多行文字，设置颜色、位置、描边与阴影。',[...textFields(),n('shadow','文字阴影 px',4,0,50)],'batch'],
['annotate','图片标注工具','在预览图拖动绘制，可连续添加标注并撤销。',[s('shape','标注类型','arrow:箭头|rect:矩形|ellipse:椭圆|number:序号|text:文字'),c('color','标注颜色','#ef4444'),n('lineWidth','线条宽度 px',5,1,50),n('fontSize','标注字号 px',32,8,200),t('label','文字标注内容','重点')],'edit'],
['redact','图片打码工具','拖动选择区域，可叠加多块打码并撤销。',[s('effect','打码效果','pixel:马赛克|blur:模糊|solid:实色遮挡'),n('strength','强度 px',18,2,100),c('color','遮挡颜色','#222222')],'edit'],
['filters','图片滤镜与调色','调整亮度、对比度、饱和度与滤镜。',[n('brightness','亮度 %',100,0,300),n('contrast','对比度 %',100,0,300),n('saturation','饱和度 %',100,0,300),s('filter','滤镜','none:原色|gray:黑白|sepia:复古|invert:反色'),n('blur','模糊 px',0,0,30)],'batch'],
['border','图片边框制作','白边、胶片和拍立得边框，可添加底部文字。',[s('style','边框样式','plain:普通边框|polaroid:拍立得|film:胶片'),n('padding','边框宽度 px',40,1,500),c('bg','边框颜色'),t('caption','底部文字','记录这一刻'),n('fontSize','文字字号 px',26,8,150),c('color','文字颜色','#333333')],'batch'],
['slice','图片切片工具','按行列或固定尺寸切片，边缘保留，支持打包下载。',[s('mode','切片方式','grid:按行列|size:按固定尺寸'),n('cols','列数',3,1,30),n('rows','行数',3,1,30),n('width','切片宽度 px',400,1,12000),n('height','切片高度 px',400,1,12000)],'single'],
['compare','图片对比工具','上传两张图片，以滑块或左右并排对比。',[s('mode','对比方式','slider:滑块叠加|side:左右并排'),{...n('split','滑块位置 %',50,0,100),type:'range'},n('width','对比画布宽度 px',1000,100,6000)],'multi'],
['palette','图片主色提取','量化采样提取主要颜色，点击色值复制。',[n('count','颜色数量',6,2,16)],'single'],
['info','图片信息查看','查看尺寸、格式、体积及 JPEG EXIF 常见字段。',[],'batch'],
['metadata','图片元数据清理','重新编码图片，移除原始 EXIF、GPS 等元数据。',[],'batch'],
['transparent','透明背景处理','预览透明区域，保留透明或填充指定背景。',[check('keep','保留透明背景',false),c('bg','填充颜色')],'batch'],
['remove-color','纯色背景转透明','按颜色距离去除指定颜色，可选仅处理边缘相连背景。',[c('color','要去除的颜色'),n('tolerance','颜色容差',35,0,255),n('softness','边缘柔化',15,0,100),check('connected','仅去除边缘相连的区域')],'batch'],
['favicon','Favicon / ICO 制作','生成常用 PNG 图标与含多个尺寸的 ICO。',[t('sizes','图标尺寸（逗号分隔）','16,32,48,64,128,256'),n('padding','图标留白 %',8,0,40),c('bg','背景颜色'),check('transparent','透明背景')],'single'],
['pwa','PWA 图标生成','生成 192 / 512 图标、maskable 图标与 manifest 示例。',[n('padding','普通图标留白 %',8,0,40),c('bg','Maskable 背景颜色','#96b97d'),t('appName','应用名称','菜鸟工具'),t('startUrl','启动路径','/'),check('guides','预览安全区参考线（不导出）')],'single'],
['svg','SVG 转 PNG','上传 SVG 或粘贴源码，设置尺寸与背景后导出。',[a('svg','SVG 源码（填写后优先使用）',''),...sizes(),check('transparent','透明背景'),c('bg','背景颜色')],'optional'],
['qr','二维码美化制作','自定义颜色、尺寸、留白和 Logo。',[a('text','内容 / 网址','https://www.runoob.com'),n('size','图片尺寸 px',800,128,2400),c('color','二维码颜色','#111111'),c('bg','背景颜色'),n('margin','留白模块数',4,4,20),s('level','纠错等级','H:高 H|Q:较高 Q|M:中 M|L:低 L')],'generate','logo'],
['textcard','文字卡片制作','将金句、笔记与说明制作成分享图片。',[a('text','正文','把复杂的问题拆开，\n让每一步都更清楚。'),t('author','署名','RUNOOB'),n('width','宽度 px',1000,320,3000),n('fontSize','字号 px',42,12,120),c('color','文字颜色','#243247'),c('bg','背景颜色','#f4f7fb')],'generate'],
['markdown','Markdown 转图片','支持标题、列表、代码与表格，生成可下载长图。',[a('text','Markdown','# 菜鸟工具\n\n让每一步都更简单。\n\n- 上传图片\n- 调整设置\n- 下载结果\n\n```js\nconsole.log("Hello");\n```'),n('width','图片宽度 px',1000,320,2400),n('fontSize','正文字号 px',24,12,60),c('bg','背景颜色')],'generate'],
['table','表格转图片','粘贴 CSV 或制表符表格，支持引号与多行字段。',[a('text','表格数据','工具,用途,格式\n图片转换,转换格式,PNG / JPEG / WebP\n图片压缩,减小体积,JPEG / WebP'),s('delimiter','分隔符','auto:自动|comma:逗号|tab:制表符'),n('width','图片宽度 px',1200,320,4000),n('fontSize','字号 px',24,10,80),c('bg','表头颜色','#3767a6')],'generate'],
['formula','公式转图片','输入 LaTeX，生成公式 PNG。',[a('text','LaTeX','E = mc^2 \\qquad \\sum_{i=1}^{n} i = \\frac{n(n+1)}{2}'),n('fontSize','字号 px',48,16,120),c('color','公式颜色','#111111'),check('transparent','透明背景'),c('bg','背景颜色')],'generate'],
['screenshot','截图美化工具','给截图添加渐变背景、圆角、阴影和窗口装饰。',[...padding(),c('bg2','渐变结束颜色','#a7c6ed'),n('shadow','阴影模糊 px',20,0,100),check('window','显示窗口装饰')],'batch'],
['mockup','设备样机图制作','将截图放入简洁的手机、电脑或浏览器外框。',[s('device','外框','phone:手机|desktop:电脑|browser:浏览器'),n('width','截图显示宽度 px',600,100,2400),c('bg','画布背景','#e8edf4')],'batch'],
['variants','图片多尺寸版本生成','一张图生成多种尺寸，支持裁切填满或完整留白。',[a('sizes','每行一个尺寸（宽 x 高）','1200x630\n1080x1080\n1080x1920'),s('fit','适配方式','cover:居中裁切填满|contain:完整显示并留白'),c('bg','留白颜色')],'single'],
['gifmake','GIF 制作','按列表顺序合成 GIF，可调整帧间隔、尺寸和循环。',[n('width','GIF 宽度 px',600,16,1600),n('delay','每帧间隔 ms',200,20,10000),n('loop','循环次数（0 无限）',0,0,100),c('bg','透明区域填充色')],'multi'],
['gifsplit','GIF 拆帧','还原帧叠加与处置方式，导出 PNG 帧及时间信息。',[],'single'],
['gifcompress','GIF 压缩与缩放','通过缩小尺寸、抽帧及颜色量化减小体积，显示大小对比。',[n('width','最大宽度 px',480,16,1600),n('skip','每 N 帧保留一帧',2,1,20),s('colors','调色板','256:256 色|64:64 色'),c('bg','透明区域填充色')],'single'],
['heic','HEIC 转 JPEG','将 HEIC / HEIF 照片转换为 JPEG，支持批量。',[n('quality','JPEG 质量 %',90,10,100)],'batch'],
['idphoto','证件照打印排版','按毫米和 DPI 排版，输出打印 PDF 与预览图片。',[n('photoW','照片宽 mm',25,5,100),n('photoH','照片高 mm',35,5,150),s('paper','纸张','a4:A4|six:6 寸 152 × 102 mm'),n('dpi','排版分辨率 DPI',300,72,600),n('margin','页边距 mm',8,0,30),n('gap','照片间距 mm',3,0,20),check('marks','显示裁切边框')],'single'],
['style','图片风格效果','无需模型的像素画、黑白线稿与色阶海报效果。',[s('style','效果','pixel:像素画|line:黑白线稿|poster:色阶海报'),n('block','像素块大小 px',12,2,100),n('levels','色阶数量',5,2,16),n('threshold','线稿边缘阈值',40,1,255)],'batch']
];
window.RITCatalog=defs.map(([id,title,hint,fields,mode,extra])=>({id,title,hint,fields,mode,extra}));
})();
