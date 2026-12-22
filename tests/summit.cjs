const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const [modules, output, assets = path.join(__dirname, '..')] = process.argv.slice(2);
const { chromium } = require(path.join(modules, 'playwright'));
const root = path.join(__dirname, '..');
const titles = [
  ['Do one thing that scares you a little', 'Protect the first hour of your day', 'Make room for curiosity', 'Choose consistency over intensity'],
  ['Take a ten-minute walk after lunch', 'Build a bedtime routine', 'Eat without distractions', 'Get some morning light'],
  ['Know your exit before you enter', 'Keep a trading journal', 'Wait for your setup', 'Review the process, not just the outcome'],
  ['Let people finish their thoughts', 'Ask one more question', 'Give specific feedback', 'Remember the small details']
];
const books = ['Everyday Courage', 'Health & Energy', 'Trading Mindset', 'Better Conversations'].map((name, b) => ({
  id: 'b' + b, name, color: ['#4f8ef7', '#1d9e75', '#e0a53c', '#c75fc1'][b], importedAt: '2026-10-01',
  rules: titles[b].map((title, i) => ({
    n: i + 1, id: i + 1, title, standard: b === 0 && !i
      ? 'Choose one safe action that makes you slightly nervous and do it before you overthink it.'
      : 'Choose a small step you can take today and give it your full attention.',
    gain: ['You build confidence by acting.', 'Repetition makes it easier.'],
    lose: ['Small doubts build up.'], reality: 'Start at a manageable pace.'
  }))
}));

(async () => {
  fs.mkdirSync(output, { recursive: true });
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  try {
    const context = await browser.newContext({ serviceWorkers: 'block', colorScheme: 'dark', reducedMotion: 'reduce' });
    const page = await context.newPage();
    page.setDefaultTimeout(6000);
    const errors = [];
    page.on('pageerror', err => errors.push(err.message));
    await context.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin !== 'http://localhost:18765') return route.abort();
      if (url.pathname === '/') return route.fulfill({ path: path.join(root, 'index.html'), contentType: 'text/html' });
      if (url.pathname === '/summit.css') return route.fulfill({ path: path.join(root, 'summit.css'), contentType: 'text/css' });
      if (url.pathname === '/icon-192.png') return route.fulfill({ path: path.join(assets, 'icon-192.png'), contentType: 'image/png' });
      return route.abort();
    });
    const shot = async (name, width, height = 900) => {
      await page.setViewportSize({ width, height });
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
      await page.screenshot({ path: path.join(output, name + '.png'), animations: 'disabled' });
      const errors = await page.evaluate(() => {
        const bad = [];
        if (document.documentElement.scrollWidth > innerWidth + 1) bad.push('page overflow');
        for (const el of document.querySelectorAll('header, .masthead, .book-navigation, .card, .spotlight, .reward-strip, .mission-info, .mission-lead, .spot-actions button, .card-actions button, .book-link, .toolbar, .modal')) {
          if (el.clientWidth && el.scrollWidth > el.clientWidth + 1) bad.push(el.id || el.className);
        }
        for (const use of document.querySelectorAll('svg use')) {
          if (!use.closest('svg').getClientRects().length) continue;
          if (!document.querySelector(use.getAttribute('href'))) bad.push('unknown icon ' + use.getAttribute('href'));
        }
        const art = document.querySelector('.mission-intro .summit-art')?.getBoundingClientRect();
        if (art) for (const el of document.querySelectorAll('.mission-info, .mission-lead, .spot-actions button, .mission-body, .plan-form')) {
          const r = el.getBoundingClientRect();
          if (r.bottom > art.top + 1 && r.top < art.bottom - 1 && r.left < art.right - 1 && r.right > art.left + 1) bad.push('art overlaps ' + el.className);
        }
        return bad;
      });
      assert.deepEqual(errors, [], name);
    };
    await page.goto('http://localhost:18765/');
    await page.waitForFunction(() => typeof renderAllQuietly === 'function' && !document.documentElement.classList.contains('booting'));
    await shot('empty', 390, 844);
    await page.evaluate(async () => {
      const img = new Image();
      img.src = getComputedStyle(document.querySelector('.summit-art')).backgroundImage.slice(5, -2);
      await img.decode();
      if (img.naturalWidth !== 900) throw Error('Missing summit illustration');
    });
    await page.evaluate(books => {
      rewardsSeen = { ids: [], level: 1 };
      data = { books };
      invalidateRules();
      booksChanged(...books.map(b => b.id));
      filter = 'focus';
      plan().marks['b0:1'] = { v: 'star', at: Date.now() };
      setTicks(['b1:2', 'b3:1', 'b2:3']);
      renderAllQuietly();
    }, books);
    for (const width of [320, 390, 768, 820, 1280]) await shot('dark-' + width, width);
    await page.locator('#btn-theme').click();
    assert.equal(await page.locator('html').getAttribute('data-theme'), 'light');
    await shot('light-desktop', 1280);
    await shot('light-phone', 390);
    await page.evaluate(() => showRewardIntro());
    await page.locator('#reward-pop .rc-main').click();
    assert.equal(await page.locator('#reward-pop').count(), 0);
    await page.locator('#history-close').click();
    await page.locator('#btn-theme').click();
    await page.locator('#btn-browse').click();
    await page.locator('#picker-search').fill('trading');
    await page.locator('[data-pick="b2"]').first().click();
    assert.equal(await page.locator('.card').count(), 4);
    await page.locator('[data-filter="focus"]').click();
    await page.locator('#btn-find').click();
    await page.locator('#search').fill('morning light');
    await page.locator('[data-uid="b1:4"]').waitFor();
    await page.locator('#search').fill('');
    await page.waitForFunction(() => searchTerm === '');
    assert.equal(await page.locator('#ring-label strong').isVisible(), true);
    const card = page.locator('.card[data-uid="b0:1"]');
    await card.locator('.card-expand').click();
    await card.locator('.card-actions').waitFor();
    const sizes = await card.evaluate(el => {
      const tick = el.querySelector('.tick');
      const inset = parseFloat(getComputedStyle(tick, '::before').left);
      return [tick.offsetWidth, tick.offsetHeight, tick.offsetWidth - 2 * inset];
    });
    assert.deepEqual(sizes, [44, 44, 30]);
    for (const selector of ['[data-star]', '[data-hide]']) {
      const box = await card.locator(selector).boundingBox();
      assert.ok(box.width >= 44 && box.height >= 44, selector);
    }
    await card.screenshot({ path: path.join(output, 'expanded.png'), animations: 'disabled' });
    await card.locator('.card-expand').click();
    await page.locator('#today-read').click();
    await shot('read', 1024);
    await page.locator('#today-read').click();
    await page.locator('#mission-pick').click();
    await shot('mission-plan', 390);
    await page.locator('#plan-skip').click();
    await page.locator('#mission-challenge').click();
    await page.locator('#challenge-duration').fill('30');
    await page.locator('#challenge-submit').click();
    assert.equal(await page.evaluate(() => activeChallenge().duration), 30);
    await shot('challenge', 390);
    await page.locator('#mission-lived').click();
    assert.equal(await page.evaluate(() => isDone(todaysMission().uid)), true);
    await page.evaluate(() => { if ($('reward-pop')) closeRewardPop(); });
    await shot('completed', 1280);
    await page.evaluate(() => {
      const mission = todaysMission();
      mission.book.name = 'A very long book name with an especially long subtitle about daily habits';
      mission.rule.title = 'Do one thing that scares you a little, even when life gets complicated and your schedule fills up';
      missionUnfolded = true; invalidateRules(); renderAllQuietly();
    });
    await shot('long-phone', 320);
    await shot('long-desktop', 1280);
    await page.evaluate(() => document.documentElement.style.fontSize = '22px');
    await shot('large-text', 320);
    assert.deepEqual(errors, []);
    console.log('PASS: Summit artwork, themes, responsive layouts, search, book selection, mission, 30-day challenge, completion, long titles and large text.');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
