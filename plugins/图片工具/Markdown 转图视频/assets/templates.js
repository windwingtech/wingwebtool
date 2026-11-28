(function (global) {
  'use strict';

  const MDT = global.MDT = global.MDT || {};

  MDT.fontStacks = {
    mono: '"JetBrains Mono", "SF Mono", SFMono-Regular, Menlo, Consolas, "Courier New", monospace',
    system: '-apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif',
    rounded: '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Nunito", sans-serif',
    serif: 'Georgia, "Times New Roman", "Songti SC", "SimSun", serif'
  };

  MDT.defaultParams = {
    width: 460,
    heightMode: 'auto',
    height: 600,
    padding: 22,
    radius: 8,
    borderWidth: 0,
    borderColor: '#64c878',
    shadow: 'none',
    fontSize: 18,
    lineHeight: 1.7,
    letterSpacing: 0,
    paragraphSpacing: 0.65,
    fontFamily: 'mono',
    background: '#000000',
    bgOpacity: 100,
    selector: '',
    codeLineNumbers: false
  };

  /* 所有模板共享的排版基础，模板自身只需要覆盖颜色与装饰 */
  const BASE_CSS = `.mdt-capture {
  --tpl-fg: #e6edf3;
  --tpl-muted: #9aa7b2;
  --tpl-accent: #58a6ff;
  --tpl-heading: #e6edf3;
  --tpl-code-bg: rgba(127, 127, 127, .14);
  --tpl-line: rgba(127, 127, 127, .28);
  color: var(--tpl-fg);
  word-wrap: break-word;
  overflow-wrap: break-word;
}
.mdt-capture > :first-child { margin-top: 0; }
.mdt-capture > :last-child { margin-bottom: 0; }
.mdt-capture h1,
.mdt-capture h2,
.mdt-capture h3,
.mdt-capture h4,
.mdt-capture h5,
.mdt-capture h6 {
  margin: 1.1em 0 .5em;
  color: var(--tpl-heading);
  font-weight: 700;
  line-height: 1.35;
}
.mdt-capture h1 { font-size: 1.45em; }
.mdt-capture h2 { font-size: 1.22em; }
.mdt-capture h3 { font-size: 1.08em; }
.mdt-capture h4,
.mdt-capture h5,
.mdt-capture h6 { font-size: 1em; }
.mdt-capture p { margin: .65em 0; }
.mdt-capture ul,
.mdt-capture ol { margin: .65em 0; padding-left: 1.5em; }
.mdt-capture ul { list-style-type: disc; }
.mdt-capture ol { list-style-type: decimal; }
.mdt-capture li { margin: .22em 0; }
.mdt-capture li::marker { color: var(--tpl-accent); }
.mdt-capture li > ul,
.mdt-capture li > ol { margin: .2em 0; }
.mdt-capture blockquote {
  margin: .8em 0;
  padding: .15em 0 .15em .9em;
  border-left: 3px solid var(--tpl-accent);
  color: var(--tpl-muted);
}
.mdt-capture blockquote p { margin: .35em 0; }
.mdt-capture a { color: var(--tpl-accent); text-decoration: none; }
.mdt-capture strong { font-weight: 700; color: var(--tpl-heading); }
.mdt-capture em { font-style: italic; }
.mdt-capture code {
  padding: .12em .38em;
  border-radius: 4px;
  background: var(--tpl-code-bg);
  font-family: "JetBrains Mono", "SF Mono", Consolas, monospace;
  font-size: .9em;
}
.mdt-capture pre {
  margin: .8em 0;
  padding: .85em 1em;
  border-radius: 6px;
  background: var(--tpl-code-bg);
  overflow: hidden;
  white-space: pre-wrap;
  word-break: break-word;
}
.mdt-capture pre code { padding: 0; background: none; font-size: .88em; line-height: 1.6; }
/* 代码语法高亮 token 配色：引用模板变量，随各模板自动适配 */
.mdt-capture pre code.hljs { background: transparent; color: var(--tpl-fg); }
.mdt-capture .hljs-comment,
.mdt-capture .hljs-quote { color: var(--tpl-muted); font-style: italic; }
.mdt-capture .hljs-keyword,
.mdt-capture .hljs-selector-tag,
.mdt-capture .hljs-literal,
.mdt-capture .hljs-section,
.mdt-capture .hljs-meta .hljs-keyword,
.mdt-capture .hljs-doctag,
.mdt-capture .hljs-name,
.mdt-capture .hljs-built_in,
.mdt-capture .hljs-type { color: var(--tpl-accent); }
.mdt-capture .hljs-string,
.mdt-capture .hljs-regexp,
.mdt-capture .hljs-symbol,
.mdt-capture .hljs-meta,
.mdt-capture .hljs-meta-string,
.mdt-capture .hljs-addition { color: var(--tpl-accent); }
.mdt-capture .hljs-number,
.mdt-capture .hljs-link,
.mdt-capture .hljs-attr,
.mdt-capture .hljs-attribute,
.mdt-capture .hljs-variable,
.mdt-capture .hljs-template-variable,
.mdt-capture .hljs-title,
.mdt-capture .hljs-title.function_ { color: var(--tpl-heading); }
.mdt-capture .hljs-deletion { color: var(--tpl-muted); }
.mdt-capture .hljs-emphasis { font-style: italic; }
.mdt-capture .hljs-strong { font-weight: 700; }
/* 代码块行号：保留自动换行（不产生滚动条），每个逻辑行是块级 .mdt-line，行号用绝对定位的真实节点绘制 */
.mdt-capture pre.mdt-linenum {
  padding: .85em 1em .85em 0;
  white-space: pre-wrap;
  word-break: break-word;
  overflow: hidden;
}
.mdt-capture pre.mdt-linenum code {
  display: block;
  margin-left: 2.8em;
  padding: 0 0 0 .7em;
  border-left: 1px solid var(--tpl-line);
  white-space: pre-wrap;
  word-break: break-word;
  background: none;
}
/* 行高由脚本按普通模式的实际行高写入行内样式，保证开关行号前后高度完全一致 */
.mdt-capture pre.mdt-linenum .mdt-line {
  display: block;
  position: relative;
  white-space: pre-wrap;
  word-break: break-word;
}
.mdt-capture pre.mdt-linenum .mdt-ln {
  position: absolute;
  left: -2.7em;
  width: 1.9em;
  text-align: right;
  color: var(--tpl-muted);
  opacity: .75;
  user-select: none;
}
.mdt-capture table {
  width: 100%;
  margin: .9em 0;
  border-collapse: collapse;
  font-size: .94em;
  table-layout: auto;
}
.mdt-capture th,
.mdt-capture td {
  padding: .38em .6em;
  border: 1px solid var(--tpl-line);
  text-align: left;
  vertical-align: top;
}
.mdt-capture th { background: var(--tpl-code-bg); font-weight: 700; }
.mdt-capture img { max-width: 100%; height: auto; border-radius: 4px; }
.mdt-capture hr {
  margin: 1.1em 0;
  border: 0;
  border-top: 1px solid var(--tpl-line);
}
.mdt-capture dl { margin: .7em 0; }
.mdt-capture dt { font-weight: 700; }
.mdt-capture dd { margin: 0 0 .4em 1.2em; color: var(--tpl-muted); }
.mdt-capture input[type="checkbox"] { margin-right: .4em; }
.mdt-capture .task-list-item { list-style: none; margin-left: -1.2em; }
`;

  MDT.baseCss = BASE_CSS;

  MDT.builtinTemplates = [
    {
      id: 'builtin:hud',
      name: 'HUD 赛博绿',
      builtin: true,
      params: {
        width: 460, padding: 22, radius: 8, borderWidth: 0, borderColor: '#64c878',
        shadow: 'none', fontSize: 18, lineHeight: 1.7, fontFamily: 'mono',
        background: '#000000', bgOpacity: 0
      },
      css: BASE_CSS + `.mdt-capture {
  --tpl-fg: #5cf278;
  --tpl-muted: rgba(150, 255, 180, .62);
  --tpl-accent: #88ffaa;
  --tpl-heading: #a9ffc0;
  --tpl-code-bg: rgba(92, 242, 120, .08);
  --tpl-line: rgba(100, 200, 120, .34);
  letter-spacing: .02em;
  background-image: repeating-linear-gradient(
    0deg,
    rgba(92, 242, 120, .05) 0px,
    rgba(92, 242, 120, .05) 1px,
    transparent 1px,
    transparent 3px
  );
}
.mdt-capture h1 {
  padding-bottom: .32em;
  border-bottom: 1px solid var(--tpl-line);
  font-size: 1.35em;
}
.mdt-capture h2 { font-size: 1.13em; }
.mdt-capture ul { list-style-type: "▸ "; padding-left: 1.1em; }
.mdt-capture ol { padding-left: 1.35em; }
.mdt-capture li { padding-left: .1em; }
.mdt-capture table { font-size: .9em; }
`
    },
    {
      id: 'builtin:dark',
      name: '深色卡片',
      builtin: true,
      params: {
        width: 640, padding: 28, radius: 14, borderWidth: 1, borderColor: '#30363d',
        shadow: 'soft', fontSize: 16, lineHeight: 1.75, fontFamily: 'system',
        background: '#0d1117'
      },
      css: BASE_CSS + `.mdt-capture {
  --tpl-fg: #e6edf3;
  --tpl-muted: #9aa7b2;
  --tpl-accent: #58a6ff;
  --tpl-heading: #f0f6fc;
  --tpl-code-bg: rgba(110, 118, 129, .18);
  --tpl-line: #30363d;
  background-image: linear-gradient(160deg, rgba(88, 166, 255, .06), transparent 45%);
}
.mdt-capture h1 {
  padding-bottom: .35em;
  border-bottom: 1px solid var(--tpl-line);
}
.mdt-capture h1 { font-size: 1.4em; }
`
    },
    {
      id: 'builtin:light',
      name: '极简白卡',
      builtin: true,
      params: {
        width: 640, padding: 28, radius: 14, borderWidth: 1, borderColor: '#d0d7de',
        shadow: 'soft', fontSize: 16, lineHeight: 1.75, fontFamily: 'system',
        background: '#ffffff'
      },
      css: BASE_CSS + `.mdt-capture {
  --tpl-fg: #1f2328;
  --tpl-muted: #59636e;
  --tpl-accent: #0969da;
  --tpl-heading: #1f2328;
  --tpl-code-bg: #f6f8fa;
  --tpl-line: #d0d7de;
}
.mdt-capture h1 {
  padding-bottom: .35em;
  border-bottom: 1px solid var(--tpl-line);
  font-size: 1.4em;
}
.mdt-capture code { border: 1px solid rgba(31, 35, 40, .08); }
`
    },
    {
      id: 'builtin:terminal',
      name: '终端风格',
      builtin: true,
      params: {
        width: 560, padding: 22, radius: 6, borderWidth: 1, borderColor: '#1f7a3a',
        shadow: 'none', fontSize: 15, lineHeight: 1.7, fontFamily: 'mono',
        background: '#080d0a'
      },
      css: BASE_CSS + `.mdt-capture {
  --tpl-fg: #33ff66;
  --tpl-muted: rgba(51, 255, 102, .55);
  --tpl-accent: #00ff88;
  --tpl-heading: #7dffa8;
  --tpl-code-bg: rgba(51, 255, 102, .07);
  --tpl-line: rgba(51, 255, 102, .22);
  background-image: radial-gradient(circle at 12% 0%, rgba(0, 255, 136, .10), transparent 55%);
}
.mdt-capture h1 { font-size: 1.3em; }
.mdt-capture h2 { font-size: 1.12em; }
.mdt-capture li::marker { color: var(--tpl-muted); }
.mdt-capture blockquote { border-left-color: var(--tpl-muted); }
`
    },
    {
      id: 'builtin:note',
      name: '便签纸',
      builtin: true,
      params: {
        width: 480, padding: 26, radius: 4, borderWidth: 1, borderColor: '#e6d27a',
        shadow: 'soft', fontSize: 16, lineHeight: 1.8, fontFamily: 'serif',
        background: '#fff8c5'
      },
      css: BASE_CSS + `.mdt-capture {
  --tpl-fg: #3b3024;
  --tpl-muted: #6b5c46;
  --tpl-accent: #b45309;
  --tpl-heading: #2f2618;
  --tpl-code-bg: rgba(180, 83, 9, .09);
  --tpl-line: rgba(180, 83, 9, .22);
  background-image: repeating-linear-gradient(
    0deg,
    transparent 0px,
    transparent 30px,
    rgba(180, 83, 9, .07) 30px,
    rgba(180, 83, 9, .07) 31px
  );
}
.mdt-capture h1 { font-size: 1.35em; letter-spacing: .04em; }
.mdt-capture ul { list-style-type: "· "; }
`
    },
    {
      id: 'builtin:plain',
      name: '无样式（透明）',
      builtin: true,
      params: {
        width: 600, padding: 20, radius: 0, borderWidth: 0, borderColor: '#cccccc',
        shadow: 'none', fontSize: 16, lineHeight: 1.75, fontFamily: 'system',
        background: '#000000', bgOpacity: 0
      },
      css: BASE_CSS + `.mdt-capture {
  --tpl-fg: #e6edf3;
  --tpl-muted: rgba(230, 237, 243, .6);
  --tpl-accent: #7ee0c8;
  --tpl-heading: #ffffff;
}
`
    }
  ];

  MDT.templateById = function (list, id) {
    for (let i = 0; i < list.length; i += 1) {
      if (list[i].id === id) return list[i];
    }
    return null;
  };
})(window);
