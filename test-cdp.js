// igan-site/test-cdp.js — Chrome CDP 冒烟测试（零外部依赖，Node 24 内置 WebSocket）
const { spawn } = require('child_process');
const http = require('http');
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9222;
const APP = process.env.APP_URL || 'https://sweetpig97.github.io/igan-health/';

const sleep = ms => new Promise(r => setTimeout(r, ms));
function getJson(path) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: PORT, path }, r => {
      let d = ''; r.on('data', c => d += c); r.on('end', () => res(JSON.parse(d)));
    }).on('error', rej);
  });
}
function get(url) {
  return new Promise((res, rej) => {
    http.get(url, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => res(d)); }).on('error', rej);
  });
}

const results = [];
function check(name, ok, extra) {
  results.push({ name, ok: !!ok, extra: extra || '' });
  console.log((ok ? '✅' : '❌') + ' ' + name + (ok ? '' : '  ← ' + (extra || '失败')));
}

async function main() {
  // 1) 启动 Chrome headless
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-sandbox', '--mute-audio', '--no-proxy-server', '--ignore-certificate-errors',
    '--user-data-dir=' + __dirname + '/_profile_' + Date.now(),
    '--remote-debugging-port=' + PORT, APP
  ], { stdio: 'ignore', detached: true });

  // 2) 等待调试端口
  let targets = null;
  for (let i = 0; i < 30; i++) {
    try { targets = await getJson('/json'); if (targets.length) break; } catch (e) {}
    await sleep(500);
  }
  if (!targets || !targets.length) { console.log('❌ 无法连接 Chrome'); process.exit(1); }
  const page = targets.find(t => t.type === 'page' && t.url.includes('8080')) || targets[0];
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  const pending = new Map(); let seq = 0;
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  };
  await new Promise(r => ws.onopen = r);

  function cmd(method, params) {
    return new Promise(r => { const id = ++seq; pending.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
  }
  async function evalJs(expr) {
    const m = await cmd('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (m.result && m.result.exceptionDetails) throw new Error(m.result.exceptionDetails.text + ' ' + JSON.stringify(m.result.exceptionDetails.exception).slice(0, 200));
    return m.result && m.result.result ? m.result.result.value : undefined;
  }
  const w = ms => sleep(ms);

  await cmd('Runtime.enable', {});
  await cmd('Page.enable', {});
  // 等待页面脚本就绪（网络环境可能较慢，轮询最多30秒）
  let ready = false;
  for (let i = 0; i < 40; i++) {
    try {
      ready = await evalJs(`typeof openAddMeal === 'function' && document.title.length > 0`);
      if (ready) break;
    } catch (e) {}
    await w(750);
  }
  if (!ready) { console.log('❌ 页面脚本未就绪（可能被网络原因阻塞）'); process.exit(1); }
  await w(300);

  // 捕获错误 + 覆盖 alert
  await evalJs(`window.__errs=[];addEventListener('error',e=>__errs.push('ERR:'+e.message));addEventListener('unhandledrejection',e=>__errs.push('REJ:'+e.message));
    window.alert=m=>{window.__lastAlert=m}; `);
  await w(200);

  // ---- 1. 页面加载 ----
  const title = await evalJs('document.title');
  check('页面加载，标题正确', title === 'IgA肾病·饮食与指标管理助手', title);

  // ---- 2. 超限拦截：先把当日钠推到2000mg线（榨菜50g=2000mg），再尝试咸鸭蛋50g(1350mg) → 应拦截 ----
  await evalJs(`openAddMeal(); pickFood('c9'); pickGrams(50); confirmMeal(); 'done'`);
  await w(300);
  const sumBefore = await evalJs('mealSum()');
  check('榨菜50g使当日钠达到2000mg线', Math.abs(sumBefore.sodium - 2000) < 1, '钠=' + sumBefore.sodium);
  // 选中咸鸭蛋 50g，检查额度百分比提示
  await evalJs(`openAddMeal(); pickFood('m13'); pickGrams(50, true); 'done'`);
  await w(300);
  const sheetHtml = await evalJs(`document.getElementById('sheet').innerHTML`);
  check('弹层显示额度消耗提示(68%)', sheetHtml.includes('68%') && sheetHtml.includes('消耗今日钠额度'), '');
  await evalJs(`confirmMeal(); 'done'`);
  await w(300);
  const alert1 = await evalJs('window.__lastAlert||""');
  check('高钠食物(咸鸭蛋50g)被拦截提示', alert1.includes('已拦截'), alert1.slice(0, 30));
  const mealCountNow = await evalJs('MEALS.filter(m=>m.date===todayStr()).length');
  check('拦截后未写入记录(仍是榨菜1条)', mealCountNow === 1, 'count=' + mealCountNow);

  // ---- 3. 正常添加（重置当日数据后添加白粥100g）----
  await evalJs(`MEALS=[];save('igan_meals',MEALS);renderHome(); openAddMeal(); pickFood('f2'); pickGrams(100); confirmMeal(); 'done'`);
  await w(300);
  const sum1 = await evalJs('mealSum()');
  const alert3 = await evalJs('window.__lastAlert||""');
  check('重置后正常添加白粥成功', alert3.includes('已保存'), alert3.slice(0, 20));
  check('正常添加后累计蛋白>0', sum1.protein > 0, JSON.stringify(sum1));

  // ---- 4. 营养成分表自定义食品（重置后：测试饼干 每100g 蛋白6g 钠400mg × 30g）----
  await evalJs(`openAddMeal();
    pickState.isLabel=true; pickState.curFood=null;
    pickState.labelName='测试饼干'; pickState.labelP100='6'; pickState.labelS100='400';
    pickState.grams=30; renderMealSheet(); confirmMeal(); 'done'`);
  await w(300);
  const sum2 = await evalJs('mealSum()');
  const sodiumDelta = Math.round(sum2.sodium - sum1.sodium);
  check('营养表自定义食品计入累计(钠+120mg)', sodiumDelta === 120, '实际+' + sodiumDelta + 'mg');
  const listHtml = await evalJs(`document.getElementById('meal-list').innerHTML`);
  check('饮食列表显示自定义食品名', listHtml.includes('测试饼干'));

  // ---- 5. 趋势图表（预置数据→切到趋势tab→canvas渲染）----
  await evalJs(`
    RECS=[{id:'r1',date:'2025-08-01',type:'up24',value:'1.2',photo:''},
          {id:'r2',date:'2025-08-08',type:'up24',value:'0.7',photo:''},
          {id:'r3',date:'2025-08-15',type:'up24',value:'0.28',photo:''},
          {id:'r4',date:'2025-08-22',type:'up24',value:'0.22',photo:''}];
    save('igan_recs',RECS); switchTab('trend'); curType='up24'; renderTrend(); 'done'`);
  await w(500);
  const hasCanvas = await evalJs(`!!document.getElementById('chart')`);
  check('趋势图 canvas 已渲染', hasCanvas);
  const insight = await evalJs(`document.getElementById('trend-insight') ? document.getElementById('trend-insight').innerText : ''`);
  check('趋势解读含转阴提示', insight.includes('转阴'), insight.slice(0, 40));
  const met = await evalJs(`(function(){var t=TREND_TYPES.find(x=>x.k==='up24');var last=RECS[RECS.length-1];return Number(last.value)<=t.th;})()`);
  check('0.28<0.3 判定已达转阴线', met === true);

  // ---- 6. 转阴建议打卡 ----
  await evalJs(`switchTab('advice'); toggleChk(0); toggleChk(1); 'done'`);
  await w(200);
  const chk = await evalJs(`(CHK.done[0]&&CHK.done[1])`);
  check('打卡状态保存', chk === true);
  const streakTxt = await evalJs(`document.getElementById('streak').textContent`);
  check('打卡连续天数显示', /^\d+$/.test(streakTxt), streakTxt);

  // ---- 7. 设置保存 ----
  await evalJs(`SET.weight=70;SET.proteinPerKg=0.8;SET.sodiumLimit=2000;SET.saltLimit=5;save('igan_set',SET);renderSet();renderHome(); 'done'`);
  await w(200);
  const limP = await evalJs(`limits().protein`);
  check('设置页安全线计算(70kg×0.8=56g)', limP === 56, 'protein=' + limP);

  // ---- 8. 全流程错误捕获 ----
  const errs = await evalJs('window.__errs');
  check('运行期间无 JS 错误', !errs || errs.length === 0, (errs || []).join(' | '));

  // 汇总
  const pass = results.filter(r => r.ok).length, total = results.length;
  console.log('\n========== 结果: ' + pass + '/' + total + ' 通过 ==========');
  chrome.kill();
  process.exit(pass === total ? 0 : 1);
}
main().catch(e => { console.error('测试执行异常:', e); process.exit(1); });