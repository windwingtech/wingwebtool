/* HMAC transport: no browser secrets, no automatic retries. */
(function (global) {
'use strict';
if (global.HmacEventSource) return;
const allowedPaths = ['/more/ai/stream_app.php', '/more/ai/stream_search.php',
    '/more/ai/stream_search3.php', '/more/ai/stream_search2.php', '/more/ai/stream_search4.php', '/more/ai/get_json_data.php',
    '/more/ajax.php'];
async function authorizedRequest(rawUrl, signal, extraBody) {
    const url = new URL(rawUrl, location.href);
    if (!['https://www.jyshare.com', 'https://www.runoob.com', location.origin].includes(url.origin) ||
        !allowedPaths.includes(url.pathname)) throw new Error('不支持的接口');
    const params = new URLSearchParams(url.search);
    params.delete('token'); params.delete('requestToken');
    const issuer = new URL('/more/ai/search_token.php', url.origin);
    issuer.searchParams.set('ptype', params.get('ptype') || params.get('type') || '');
    issuer.searchParams.set('endpoint', url.pathname.split('/').pop());
    const tokenController = new AbortController();
    const abort = () => tokenController.abort();
    signal.addEventListener('abort', abort, {once:true});
    if (signal.aborted) tokenController.abort();
    const timer = setTimeout(abort, 8000);
    let token;
    try {
        const response = await fetch(issuer.href, {cache:'no-store', credentials:'omit', signal:tokenController.signal});
        if (!response.ok) throw new Error(response.status === 429 ? '请求过于频繁，请稍后重试。' : '获取凭证失败。');
        const data = await response.json();
        if (!data || typeof data.token !== 'string' || !/^[0-9]{10}\.[a-f0-9]{32}\.[a-f0-9]{64}$/.test(data.token)) throw new Error('凭证格式错误。');
        token = data.token;
    } finally { clearTimeout(timer); signal.removeEventListener('abort', abort); }
    const body = new URLSearchParams(params);
    if (extraBody) for (const [key, value] of Object.entries(extraBody)) body.set(key, value);
    const response = await fetch(url.origin + url.pathname, {method:'POST', credentials:'omit', signal,
        headers:{'X-Auth-Token':token}, body});
    if (!response.ok) throw new Error(response.status === 401 ? '凭证已过期，请重新提交。' :
        response.status === 429 ? '请求过于频繁，请稍后重试。' : '服务暂时不可用（HTTP ' + response.status + '）。');
    return response;
}
global.hmacJson = async function (url, extraBody) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30000);
    try { return await (await authorizedRequest(url, controller.signal, extraBody)).json(); }
    finally { clearTimeout(timer); }
};
// Keep Markdown formatting while dropping active HTML and unsafe URLs.
global.hmacMarkdown = function (text) {
    text = String(text || '');
    if (!global.marked) {
        const pre=document.createElement('pre'); pre.textContent=text; return pre.outerHTML;
    }
    const template=document.createElement('template');
    template.innerHTML=global.marked.parse(text);
    const allowed=new Set(['P','BR','HR','H1','H2','H3','H4','H5','H6','UL','OL','LI',
        'PRE','CODE','BLOCKQUOTE','STRONG','EM','B','I','S','DEL','A','TABLE','THEAD','TBODY','TR','TH','TD']);
    const blocked=new Set(['SCRIPT','STYLE','IFRAME','OBJECT','EMBED','SVG','MATH','FORM','INPUT','BUTTON','TEXTAREA','TEMPLATE','LINK','META']);
    function clean(parent) {
        for(const node of Array.from(parent.childNodes)) {
            if(node.nodeType===3)continue;
            if(node.nodeType!==1){node.remove();continue;}
            if(blocked.has(node.tagName)){node.remove();continue;}
            clean(node);
            if(!allowed.has(node.tagName)){node.replaceWith(...node.childNodes);continue;}
            const href=node.tagName==='A'?node.getAttribute('href'):null;
            const cls=node.tagName==='CODE'?node.getAttribute('class'):null;
            for(const attr of Array.from(node.attributes))node.removeAttribute(attr.name);
            if(href){try{const url=new URL(href,location.href);
                if(['https:','http:','mailto:'].includes(url.protocol)){node.setAttribute('href',url.href);node.setAttribute('rel','noopener noreferrer');}
            }catch(_){}}
            if(cls && /^language-[A-Za-z0-9_-]+$/.test(cls))node.setAttribute('class',cls);
        }
    }
    clean(template.content); return template.innerHTML;
};
class HmacEventSource extends EventTarget {
    constructor(url) {
        super(); this.readyState=0; this.controller=new AbortController(); this.closed=false;
        this.timer=setTimeout(() => this.fail('等待响应超时，请稍后重试。'),120000);
        Promise.resolve().then(() => this.start(url));
    }
    emit(type, data) {
        const event = new MessageEvent(type, {data:data || ''});
        this.dispatchEvent(event);
        if (typeof this['on'+type] === 'function') this['on'+type](event);
    }
    close() {
        if (this.closed) return;
        this.closed=true; this.readyState=2; clearTimeout(this.timer); this.controller.abort();
        this.emit('close');
    }
    fail(message) { if (!this.closed) { this.emit('error', message); this.close(); } }
    async start(url) {
        let reader;
        try {
            const response=await authorizedRequest(url,this.controller.signal);
            if (this.closed) return;
            if (!response.body || !(response.headers.get('Content-Type') || '').includes('text/event-stream')) throw new Error('响应格式错误。');
            this.readyState=1; this.emit('open');
            reader=response.body.getReader();
            const decoder=new TextDecoder();
            let buffer='', lines=[], eventName='', received=0, lastResult=null;
            const dispatch=() => {
                const data=lines.join('\n'), name=eventName || 'message'; lines=[]; eventName='';
                if (name==='done' || data==='[DONE]') {
                    // Preserve final text for handlers expecting finish_reason on a message.
                    const result=lastResult || {};
                    if (result.output) result.output.finish_reason='stop';
                    else if (Array.isArray(result.choices) && result.choices[0]) {
                        result.choices[0].delta={content:''}; result.choices[0].finish_reason='stop';
                    }
                    this.emit('message',JSON.stringify(result)); this.close(); return;
                }
                if (!data) return;
                if (name==='error') throw new Error('上游响应失败。');
                try {
                    const result=JSON.parse(data);
                    if (result.error || (result.code && !result.output && !result.choices)) throw new Error('上游响应失败。');
                    lastResult=result;
                } catch(error) { throw new Error('上游响应无效。'); }
                this.emit(name==='result' ? 'message' : name,data);
            };
            const process=(eof) => {
                let match;
                while (!this.closed && (match=/[\r\n]/.exec(buffer))) {
                    const pos=match.index;
                    if(buffer[pos]==='\r' && pos===buffer.length-1 && !eof) break;
                    const line=buffer.slice(0,pos);
                    buffer=buffer.slice(pos+(buffer.slice(pos,pos+2)==='\r\n'?2:1));
                    if (!line) { dispatch(); continue; }
                    if (line[0]===':') continue;
                    const colon=line.indexOf(':'); const field=colon<0?line:line.slice(0,colon);
                    let value=colon<0?'':line.slice(colon+1); if(value[0]===' ')value=value.slice(1);
                    if(field==='event')eventName=value;
                    if(field==='data')lines.push(value);
                }
                if(buffer.length>1048576)throw new Error('响应过长。');
            };
            while (!this.closed) {
                const chunk=await reader.read();
                if(chunk.done) { buffer+=decoder.decode(); process(true); break; }
                received+=chunk.value.byteLength;
                if(received>8388608)throw new Error('响应过长。');
                buffer+=decoder.decode(chunk.value,{stream:true}); process(false);
            }
            if(!this.closed)this.fail('连接提前结束，回答可能不完整。');
        } catch(error) { if(!this.closed)this.fail(error.message || '网络请求失败。'); }
        finally { if(reader){try{await reader.cancel();}catch(_){}} }
    }
}
global.HmacEventSource=HmacEventSource;
})(window);
