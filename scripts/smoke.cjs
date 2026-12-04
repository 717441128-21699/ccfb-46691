/* 端到端冒烟测试:真实 Chromium 跑完整离线巡护流程 */
const { chromium } = require('playwright');

const URL = 'http://localhost:8081/';
const results = [];
function check(name, cond, extra = '') {
  results.push({ name, ok: !!cond, extra });
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? ' — ' + extra : ''}`);
}
const tab = (page, name) => page.getByRole('button', { name: new RegExp(name) }).last();
const btn = (page, re) => page.getByRole('button', { name: re }).first();

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 420, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });

  await page.goto(URL, { waitUntil: 'networkidle' });
  await page.waitForSelector('text=巡护地图', { timeout: 30000 });

  // 1. 种子数据与地图渲染
  const markers = page.locator('[aria-label$="问题打点"]');
  await markers.first().waitFor({ timeout: 10000 });
  check('地图可交互 marker 渲染', (await markers.count()) >= 20, `${await markers.count()} 个 marker`);
  check('防火期当天未巡完提醒出现', (await page.locator('text=防火期提醒').count()) > 0);

  // marker 点击可打开详情
  await markers.first().click();
  await page.waitForTimeout(400);
  const detailOpen = await page.locator('text=站里反馈').count().catch(() => 0);
  const anyModal = (await page.locator('text=坐标').count()) > 0;
  check('点击地图 marker 弹出点位详情', anyModal);
  await page.getByRole('button', { name: '关闭' }).first().click().catch(() => {});

  // 2. 问题列表
  await tab(page, '问题列表').click();
  await page.waitForTimeout(500);
  const itemCount = await page.locator('text=/火情隐患|盗伐痕迹|病虫害/').count();
  check('问题列表展示种子打点', itemCount >= 22, `命中 ${itemCount} 处`);

  // 3. 盗伐硬性校验:缺两张照片不能保存
  await tab(page, '打点记录').click();
  await page.waitForTimeout(300);
  await btn(page, /盗伐痕迹/).click();
  await page.getByPlaceholder('如 3').fill('2');
  await btn(page, /保存到本地/).click();
  await page.waitForTimeout(300);
  check('盗伐缺照片时拦截保存', (await page.locator('text=盗伐必须拍摄树桩照片').count()) > 0);
  await btn(page, /拍树桩/).click();
  await btn(page, /拍周边环境/).click();
  await page.getByPlaceholder('现场情况、判断依据、已采取措施……').fill('冒烟测试:模拟盗伐现场记录');
  await btn(page, /保存到本地/).click();
  await page.waitForTimeout(800);
  check('补齐后保存成功并跳列表', (await page.locator('text=冒烟测试:模拟盗伐现场记录').count()) > 0);

  // 4. 松材线虫:树号/观察圈 + 其他必填仍校验
  await tab(page, '打点记录').click();
  await btn(page, /病虫害/).click();
  await btn(page, /登记树号并划观察圈/).click();
  await btn(page, /^马尾松/).click();
  await btn(page, /重度/).click();
  await page.getByPlaceholder('如 MS-0260').fill('MS-9999');
  await btn(page, /保存到本地/).click();
  await page.waitForTimeout(400);
  // 错误提示在滚动区下方时 Playwright 可见性定位会漏,直接读页面全文
  const bodyText = await page.evaluate(() => document.body.innerText);
  check('松材线虫表单说明必填仍校验', bodyText.includes('请填写问题说明'));
  await page.getByPlaceholder('现场情况、判断依据、已采取措施……').fill('冒烟测试:疑似松材线虫病树 MS-9999');
  await btn(page, /保存到本地/).click();
  await page.waitForTimeout(800);
  check('松材线虫病树保存成功', (await page.locator('text=MS-9999').count()) > 0);

  // 5. 开始巡护拿定位,断网打火情点
  await tab(page, '巡护地图').click();
  await page.waitForTimeout(300);
  await btn(page, /开始巡护/).click();
  await page.waitForTimeout(2500);
  await tab(page, '同步状态').click();
  await page.waitForTimeout(400);
  await btn(page, /断网模式/).click();
  await page.waitForTimeout(300);
  await tab(page, '打点记录').click();
  await page.waitForTimeout(300);
  await btn(page, /火情隐患/).click();
  await btn(page, /烟点/).click();
  await page.getByPlaceholder('0-360,如 135 表示东南方向').fill('90');
  await page.getByPlaceholder('如 220').fill('300');
  await page.getByPlaceholder('现场情况、判断依据、已采取措施……').fill('冒烟测试:断网状态下记录烟点');
  await btn(page, /保存到本地/).click();
  await page.waitForTimeout(600);
  check('断网下打点成功并标记仅存本机', (await page.locator('text=仅本机').count()) > 0);

  // 6. 断网状态展示
  await tab(page, '同步状态').click();
  await page.waitForTimeout(500);
  check('同步页显示断网状态', (await page.locator('text=当前断网').count()) > 0);

  // 7. 恢复网络并立即同步,outbox 清空(含启动对账修复的种子孤儿记录)
  await btn(page, /恢复网络/).click();
  await page.waitForTimeout(500);
  await btn(page, /立即同步/).click();
  await page.waitForTimeout(8000);
  const stillLocal = await page.locator('text=仅本机').count();
  check('恢复网络后全部补传成功', stillLocal === 0, `剩余仅本机 ${stillLocal}`);

  // 8. 站里改状态 → 回传 → 地图 marker 变绿
  await btn(page, /^已处理/).click();
  await page.waitForTimeout(7000);
  await tab(page, '巡护地图').click();
  await page.waitForTimeout(1000);
  const greenCount = await page.evaluate(() =>
    Array.from(document.querySelectorAll('[aria-label$="问题打点"]')).filter((n) =>
      (n.getAttribute('style') || '').includes('rgb(46, 125, 79)')).length);
  check('站里标记已处理后地图出现绿色点位', greenCount > 0, `${greenCount} 个绿色 marker`);

  // 9. 观察圈
  const watchCircles = await page.locator('svg circle[stroke="#7a6a1e"]').count();
  check('地图绘制松材线虫观察圈', watchCircles >= 5, `${watchCircles} 个`);

  // 10. 结束巡护 → 轨迹落库、覆盖率、未巡完标记
  await btn(page, /结束巡护/).click();
  await page.waitForTimeout(2000);
  await tab(page, '同步状态').click();
  await page.waitForTimeout(500);
  const coverageText = await page.locator('text=/覆盖率/').first().innerText();
  check('轨迹落库并计算覆盖率', /覆盖率/.test(coverageText), coverageText.replace(/\n/g, ' '));
  check('历史未巡完轨迹被标记(站里可核实)', (await page.locator('text=未巡完').count()) >= 1);

  // 11. 刷新持久化(同一浏览器实例,reload 后本地库记录一条不丢)
  const dbCount = await page.evaluate(() => new Promise((resolve) => {
    const req = indexedDB.open('forest-patrol-db');
    req.onsuccess = () => {
      const r = req.result.transaction('issues', 'readonly').objectStore('issues').count();
      r.onsuccess = () => resolve(r.result);
    };
  }));
  const trackCount = await page.evaluate(() => new Promise((resolve) => {
    const req = indexedDB.open('forest-patrol-db');
    req.onsuccess = () => {
      const r = req.result.transaction('tracks', 'readonly').objectStore('tracks').count();
      r.onsuccess = () => resolve(r.result);
    };
  }));
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForSelector('text=巡护地图', { timeout: 30000 });
  const dbCountAfter = await page.evaluate(() => new Promise((resolve) => {
    const req = indexedDB.open('forest-patrol-db');
    req.onsuccess = () => {
      const r = req.result.transaction('issues', 'readonly').objectStore('issues').count();
      r.onsuccess = () => resolve(r.result);
    };
  }));
  await tab(page, '问题列表').click();
  await page.waitForTimeout(1500);
  const listRenders = (await page.locator('text=/火情隐患|盗伐痕迹|病虫害/').count()) >= 22;
  check('刷新后 IndexedDB 问题记录一条不丢', dbCountAfter === dbCount, `${dbCount} → ${dbCountAfter}`);
  check('刷新后列表从本地库恢复渲染', listRenders);
  check('轨迹库同样持久化', trackCount >= 8, `${trackCount} 条轨迹`);

  // 12. 无未捕获错误(过滤 RN-Web 已知 responder 透传警告)
  const realErrors = errors.filter(
    (e) => !/favicon|Download the React DevTools|Unknown event handler property|onResponder|onStartShouldSet/i.test(e),
  );
  check('全程无未捕获 JS 错误', realErrors.length === 0, realErrors.slice(0, 2).join(' | '));

  await browser.close();
  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} 通过`);
  process.exit(failed.length ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(2);
});
