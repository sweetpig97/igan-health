// probe.js — 精确抓取 Chrome 加载 COS 域名的失败原因
const { spawn } = require('child_process');
const http = require('http');
const PORT = 9227;
const URL = process.env.PROBE_URL || 'https://igan-health-1469840673.cos-website.ap-shanghai.myqcloud.com/';
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', [
    '--headless=new', '--no-proxy-server', '--disable-gpu', '--no-sandbox', '--ignore-certificate-errors',
    '--user-data-dir=' + __dirname + '/_probe_' + Date.now(), '--remote-debugging-port=' + PORT, 'about:blank'
  ], { stdio: 'ignore' });
  let t = null;
  for (let i = 0; i < 30; i++) {
    try { t = await new Promise((res, rej) => http.get({ host: '127.0.0.1', port: PORT, path: '/json' }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => res(JSON.parse(d))); }).on('error', rej)); if (t.length) break; } catch (e) {}
    await sleep(400);
  }
  if (!t || !t.length) { console.log('FAIL: no chrome'); process.exit(1); }
  const page = t.find(x => x.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  const pending = new Map(); let seq = 0;
  const events = [];
  let docRequestId = null;
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); return; }
    if (m.method === 'Network.loadingFailed') events.push('loadingFailed: ' + JSON.stringify(m.params).slice(0, 200));
    if (m.method === 'Network.responseReceived') {
      if (m.params.type === 'Document') docRequestId = m.params.requestId;
      events.push('response: ' + m.params.response.status + ' ' + (m.params.response.url || '').slice(0, 60) + ' mime=' + (m.params.response.mimeType || '') + ' type=' + m.params.type);
    }
    if (m.method === 'Network.requestWillBeSent') events.push('req: ' + (m.params.request.url || '').slice(0, 70) + (m.params.redirectResponse ? ' (redirect)' : ''));
    if (m.method === 'Security.certificateError') events.push('certError: ' + JSON.stringify(m.params).slice(0, 150));
  };
  await new Promise(r => ws.onopen = r);
  const cmd = (method, params) => new Promise(r => { const id = ++seq; pending.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
  await cmd('Network.enable', {});
  await cmd('Security.enable', {});
  await cmd('Page.enable', {});
  console.log('导航到:', URL);
  await cmd('Page.navigate', { url: URL });
  await sleep(15000);
  console.log('\n=== 事件流（前25条）===');
  events.slice(0, 25).forEach(e => console.log(' ', e));
  if (!events.length) console.log('  (无任何网络事件)');
  // 获取 Chrome 实际收到的文档响应体
  if (docRequestId) {
    try {
      const r = await cmd('Network.getResponseBody', { requestId: docRequestId });
      const body = (r.result && r.result.body) || '';
      console.log('\n=== Chrome收到的文档体（前300字符）===');
      console.log(body.slice(0, 300));
      console.log('\n文档体总长:', body.length, '| 是否含我们的标题:', body.indexOf('IgA肾病') >= 0);
    } catch (e2) { console.log('\n获取响应体失败:', e2.message); }
  }
  const ev = async x => (await cmd('Runtime.evaluate', { expression: x, returnByValue: true })).result.result.value;
  console.log('\nreadyState:', await ev('document.readyState'));
  console.log('href:', await ev('location.href'));
  console.log('body长度:', await ev('document.body ? document.body.innerHTML.length : -1'));
  chrome.kill(); process.exit(0);
})().catch(e => { console.error('探针异常:', e.message); process.exit(1); });