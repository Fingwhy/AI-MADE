'use strict';

// 原生小程序工程静态校验
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', 'game2048');
let fails = 0;
const problems = [];

function fail(msg) {
  fails += 1;
  problems.push(msg);
}

const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const exists = (rel) => fs.existsSync(path.join(ROOT, rel));

['app.json', 'project.config.json', 'sitemap.json', 'pages/index/index.json'].forEach((rel) => {
  try {
    JSON.parse(read(rel));
  } catch (e) {
    fail(rel + ' JSON 解析失败: ' + e.message);
  }
});

const app = JSON.parse(read('app.json'));
if (!app.pages || !app.pages.length) fail('app.json pages 为空');
app.pages.forEach((page) => {
  ['wxml', 'js', 'wxss', 'json'].forEach((ext) => {
    if (!exists(page + '.' + ext)) fail('缺少页面文件 ' + page + '.' + ext);
  });
});

if (app.lazyCodeLoading !== 'requiredComponents') fail('缺少 lazyCodeLoading');
const project = JSON.parse(read('project.config.json'));
if (project.miniprogramRoot !== './') fail('miniprogramRoot 不是 ./');
if (project.compileType !== 'miniprogram') fail('compileType 错误');

const jsFiles = ['app.js', 'utils/game-2048.js'].concat(app.pages.map((p) => p + '.js'));
jsFiles.forEach((rel) => {
  const code = read(rel);
  const re = /require\(\s*['"]([^'"]+)['"]\s*\)/g;
  let m;
  while ((m = re.exec(code))) {
    const target = path.join(path.dirname(path.join(ROOT, rel)), m[1]);
    if (!fs.existsSync(target)) fail(rel + ' 引用不存在的模块 ' + m[1]);
  }
  if (/\b(localStorage|sessionStorage|document\.|window\.|fetch\()/.test(code)) fail(rel + ' 使用了浏览器 API');
});

const wxmlFiles = app.pages.map((p) => p + '.wxml');
wxmlFiles.forEach((rel) => {
  const code = read(rel);
  const stack = [];
  const tagRe = /<(\/?)([a-zA-Z][\w-]*)((?:"[^"]*"|'[^']*'|[^>"'])*?)(\/?)>/g;
  let m;
  while ((m = tagRe.exec(code))) {
    const name = m[2];
    if (m[1] === '/') {
      const open = stack.pop();
      if (open !== name) fail(rel + ' 标签不匹配: 期望 ' + open + ' 实际 /' + name);
    } else if (m[4] !== '/') {
      stack.push(name);
    }
  }
  if (stack.length) fail(rel + ' 未闭合标签: ' + stack.join(','));

  const escaped = /\{\{[^}]*(\?\?|\?\.|=>)[^}]*\}\}/;
  if (escaped.test(code)) fail(rel + ' 使用了 WXML 不支持的表达式');

  const pageJs = read(rel.replace('.wxml', '.js'));
  const handlerRe = /(?:bind|catch)[a-zA-Z]+="([^"{}]+)"/g;
  while ((m = handlerRe.exec(code))) {
    const fn = m[1];
    if (!new RegExp('\\b' + fn + '\\s*(?:\\(|:)').test(pageJs)) fail(rel + ' 事件方法缺失: ' + fn);
  }
});

['app.wxss'].concat(app.pages.map((p) => p + '.wxss')).forEach((rel) => {
  const code = read(rel);
  const open = (code.match(/{/g) || []).length;
  const close = (code.match(/}/g) || []).length;
  if (open !== close) fail(rel + ' 大括号不平衡 ' + open + '/' + close);
  const importRe = /@import\s+['"]([^'"]+)['"]/g;
  let m;
  while ((m = importRe.exec(code))) {
    const target = path.join(path.dirname(path.join(ROOT, rel)), m[1]);
    if (!fs.existsSync(target)) fail(rel + ' @import 不存在: ' + m[1]);
  }
  // 页面用到的类名必须存在于 app.wxss 或页面 wxss（app.wxss 没有对应 wxml，跳过）
  if (!rel.endsWith('.wxml') && rel !== 'app.wxss') {
    const appCss = read('app.wxss');
    const used = new Set();
    const wxml = read(rel.replace('.wxss', '.wxml'));
    const classRe = /class="([^"]*)"/g;
    let cm;
    while ((cm = classRe.exec(wxml))) {
      cm[1].split(/\s+/).forEach((token) => {
        if (token && !token.includes('{{') && !token.includes('}')) used.add(token);
      });
    }
    used.forEach((cls) => {
      if (!new RegExp('\\.' + cls + '\\b').test(code) && !new RegExp('\\.' + cls + '\\b').test(appCss)) {
        // 动态拼接的类（tile-2 / pop-a 等）由 JS 生成，跳过检查
        if (!/^(tile-|size-|pop-|merge-)/.test(cls)) fail(rel + ' 缺少类名样式 .' + cls);
      }
    });
  }
});

if (fails) {
  console.log('FAILED (' + fails + ')');
  problems.forEach((p) => console.log(' - ' + p));
  process.exit(1);
}
console.log('STATIC CHECK PASS：JSON / 页面文件 / 模块引用 / WXML 标签与事件 / WXSS 括号与类名 全部通过');
