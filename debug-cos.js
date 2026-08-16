// debug-cos.js — 针对 COS 实例的落库数据调试（一次性）
const { spawn } = require('child_process');
const http = require('http');
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9224;
const APP = process.env.APP_URL || 'http://localhost:8080/';
const sleep = ms => new Promise(r => setTimeout(r, ms));
function getJson(p) { return new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: PORT, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => res(JSON.parse(d))); }).on('error', rej); }); }
async function main() {
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--mute-audio', '--no-proxy-server', '--ignore-certificate-errors',
    '--user-data-dir=' + __dirname + '/_debug_' + Date.now(), '--remote-debugging-port=' + PORT, APP], { stdio: 'ignore' });
  let targets = null;
  for (let i = 0; i < 40; i++) { try { targets = await getJson('/json'); if (targets.length) break; } catch (e) {} await sleep(500); }
  if (!targets || !targets.length) { console.log('FAIL: no chrome'); process.exit(1); }
  console.log('--- 当前所有 target ---');
  targets.filter(t => t.type === 'page').forEach(t => console.log('  ', t.url.slice(0, 80)));
  const page = targets.find(t => t.type === 'page' && t.url.startsWith(APP)) || targets.find(t => t.type === 'page');
  console.log('--- 选中页面:', page.url.slice(0, 80), '---');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  const pending = new Map(); let seq = 0;
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
  await new Promise(r => ws.onopen = r);
  const cmd = (method, params) => new Promise(r => { const id = ++seq; pending.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
  const ev = async expr => { const m = await cmd('Runtime.evaluate', { expression: expr, returnByValue: true }); if (m.result.exceptionDetails) { const d = m.result.exceptionDetails; console.log('!!! 页面内异常:', d.text, d.exception ? JSON.stringify(d.exception).slice(0, 300) : ''); throw new Error(d.text); } return m.result.result.value; };
  await cmd('Runtime.enable', {});
  // 等就绪
  let ready = false;
  for (let i = 0; i < 40; i++) { try { if (await ev(`document.readyState==='complete' && typeof openAddMeal==='function' && location.href.indexOf('myqcloud')>=0`)) { ready = true; break; } } catch (e) {} await sleep(500); }
  if (!ready) { console.log('!!! 页面未就绪（可能不是COS页面或加载失败）'); const href = await ev('location.href'); console.log('当前地址:', href); chrome.kill(); process.exit(1); }
  await sleep(300);
  console.log('--- 页面就绪，执行：添加榨菜50g ---');
  await ev(`openAddMeal(); pickFood('c9'); pickGrams(50); console.log('grams=', pickState.grams, 'curFood=', pickState.curFood); confirmMeal(); 'done'`);
  await sleep(500);
  const items = await ev(`JSON.stringify(MEALS.filter(m=>m.date===todayStr()).map(m=>m.items))`);
  console.log('今日MEALS.items:', items);
  const nutr = await ev(`JSON.stringify(mealSum())`);
  console.log('mealSum():', nutr);
  const c9 = await ev(`JSON.stringify(FOODS.find(f=>f.id==='c9'))`);
  console.log('c9 定义:', c9);
  const grams = await ev(`(todayMeals().length? todayMeals()[0].items.map(i=>i.grams) : [])`);
  console.log('实际记录grams:', grams);
  const alertMsg = await ev(`window.__lastAlert||'(无)'`);
  console.log('最后alert:', alertMsg);
  console.log('--- 调试完成 ---');
  chrome.kill();
  process.exit(0);
}
main().catch(e => { console.error('调试异常:', e); process.exit(1); });