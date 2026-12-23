// test:ui block 59: things that didn't fit. A long notice title stays in its chip (I-107); on the short wall tablet Today shows fewer events when
// Now's left column is full (I-108); Climate on a phone prints no text over text (I-110); the Chore column of Manage chores stays in view (I-111).
// Harness flags: ?climates=N and ?chores=people. Run alone: npm run test:ui -- --only 59
import { check, open, settled, panel, until } from '../helpers.mjs';
export const title = '59. Long notices, Today, Climate and Manage chores fit';
export default async function () {
  const LONG = 'Sample washing machine in the basement needs a grown-up now'; // 59 letters
  const BAR = 'M0 0h24v24H0z';

  { // I-107: the strip's notices replaced by made-up ones, the long title as the red first chip and then as the third
    const notice = (id, level, title, detail) => ({ id, level, icon: BAR, title, detail });
    const batteries = notice('batteries', 'info', '3 batteries low', 'Lounge sensor');
    const sets = [
      ['as the red first chip', [notice('a', 'alert', LONG, 'for 18 min'), notice('b', 'info', 'Front door unlocked', 'for 2 min'), batteries]],
      ['as the third chip', [notice('a', 'alert', 'Water detected', 'for 4 min'), batteries, notice('c', 'info', LONG, 'Basement')]],
    ];
    for (const [width, height, size] of [[1097, 617, 'tablet'], [390, 844, 'phone']]) {
      const { page } = await open('?sun=up', { width, height });
      for (const [how, list] of sets) {
        await page.evaluate((l) => { window.dash.el.stripItems = () => l; window.dash.el.requestUpdate(); }, list);
        await settled(page);
        const chips = await panel(page).locator('.strip:not(.col) .chip').evaluateAll((els) => els.map((c) => {
          const box = c.getBoundingClientRect(), b = c.querySelector('b'), d = c.querySelector('.d'), r = b.getBoundingClientRect();
          return {
            title: b.textContent, red: c.classList.contains('alert'), h: Math.round(box.height),
            inside: r.left >= box.left - 1 && r.right <= box.right + 1 && r.top >= box.top - 1 && r.bottom <= box.bottom + 1 && b.scrollWidth <= b.clientWidth + 1,
            whole: b.scrollHeight <= b.clientHeight + 1, lines: Math.round(r.height / parseFloat(getComputedStyle(b).lineHeight)),
            detail: d ? Math.round(d.getBoundingClientRect().width) : 0,
          };
        }));
        check(`${size}, long title ${how}: three notices`, chips.length === 3, JSON.stringify(chips));
        check(`${size}, long title ${how}: every title is inside its chip`, chips.every((c) => c.inside), JSON.stringify(chips));
        const battery = chips.find((c) => c.title === '3 batteries low');
        check(`${size}, long title ${how}: “3 batteries low” is one line`, battery?.lines === 1, JSON.stringify(battery));
        if (size === 'tablet') {
          const red = chips.find((c) => c.red);
          check(`${size}, long title ${how}: the red chip still says for how long`, red.detail >= 88 || (red.title !== LONG && red.detail > 0), JSON.stringify(red));
          check(`${size}, long title ${how}: no chip grows past 52 px`, chips.every((c) => c.h <= 54), JSON.stringify(chips.map((c) => c.h)));
        } else {
          const long = chips.find((c) => c.title === LONG);
          check(`${size}, long title ${how}: the long title shows in full`, long.whole && long.lines >= 2, JSON.stringify(long));
        }
      }
      // The Notices sheet keeps the whole text.
      await page.evaluate(() => window.dash.el.openSheet({ kind: 'strip' }));
      await settled(page);
      const sheet = await panel(page).locator('dash-modal .strip.col .chip b', { hasText: 'Sample washing' }).evaluate((b) => ({ fits: b.scrollWidth <= b.clientWidth + 1 && b.scrollHeight <= b.clientHeight + 1 }));
      check(`${size}: the Notices sheet shows the whole title`, sheet.fits, JSON.stringify(sheet));
      await page.close();
    }
  }

  { // I-108: the wall tablet, adult mode, appliances and two rows of Warmth
    // The made-up house, whatever the run asks for: the count of Warmth's rows and of events depends on it.
    const { page } = await open('?sun=up&sample=1&appliances=1&user=kiosk&adult=1&climates=6', { width: 1097, height: 617 }, { fixtures: 'sample' });
    const col = () => panel(page).locator('main.now .cols > .col:not(.right)');
    const measure = () => col().evaluate((c) => {
      const warm = c.querySelector('section[aria-labelledby="wm"]').getBoundingClientRect(), box = c.getBoundingClientRect();
      return { scroll: c.scrollHeight - c.clientHeight, warmWhole: warm.bottom <= box.bottom + 1, events: c.querySelectorAll('.agenda .ev').length,
        more: [...c.querySelectorAll('.agenda .day')].map((d) => d.textContent.trim()).filter((t) => /more today/.test(t)) };
    });
    const fits = await until(async () => (await measure()).scroll <= 1);
    const m = await measure();
    check('Today: the left column fits on the short wall tablet', fits, JSON.stringify(m));
    check('Today: Warmth is whole', m.warmWhole, JSON.stringify(m));
    check('Today: fewer events, and it says how many more', m.events < 4 && m.more.length === 1, JSON.stringify(m));
    await page.evaluate(() => {
      for (const id of Object.keys(window.dash.states)) if (id.startsWith('climate.made_up_')) delete window.dash.states[id];
      window.dash.set({});
    });
    await settled(page);
    const back = await until(async () => (await measure()).events === 4);
    check('Today: back to 4 when the made-up thermostats go', back, JSON.stringify(await measure()));
    await page.close();
  }

  { // I-110: Climate on a phone, a thermostat with a range, four modes and humidity
    for (const width of [390, 360]) {
      const { page } = await open('?sun=up&view=climate&climates=1', { width, height: 844 });
      await page.evaluate(() => {
        const id = Object.keys(window.dash.states).find((k) => k.startsWith('climate.'));
        const s = window.dash.states[id];
        const { temperature: _t, ...attributes } = s.attributes;
        window.dash.set({ [id]: { state: 'heat_cool', attributes: { ...attributes, hvac_modes: ['off', 'heat', 'cool', 'heat_cool'], current_humidity: 38, target_temp_low: 20.5, target_temp_high: 24.5, hvac_action: 'heating' } } });
      });
      await settled(page);
      const cards = await panel(page).locator('.cgrid .cc').evaluateAll((els) => els.map((card) => {
        const parts = [...card.querySelectorAll('h2, .now, .st, .modes button, .stepper b, .stepper button')];
        const wide = parts.filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.className || e.textContent.trim());
        // The word boxes too: text that spills from a box that doesn't clip is seen by its ranges, not its box.
        const boxes = parts.map((e) => {
          const r = document.createRange(); r.selectNodeContents(e);
          const rects = e.matches('.stepper button') ? [] : [...r.getClientRects()];
          const b = e.getBoundingClientRect();
          return { what: e.textContent.trim() || e.getAttribute('aria-label'), left: Math.min(b.left, ...rects.map((x) => x.left)), right: Math.max(b.right, ...rects.map((x) => x.right)), top: b.top, bottom: b.bottom, el: e };
        });
        const over = [];
        boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b) => {
          if (a.el.contains(b.el) || b.el.contains(a.el)) return;
          if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) over.push(`${a.what} / ${b.what}`);
        }));
        const small = [...card.querySelectorAll('.modes button, .stepper button')].map((e) => e.getBoundingClientRect()).filter((r) => r.height < 47.5 || r.width < 47.5).length;
        return { wide, over, small, ranges: card.querySelectorAll('.range .stepper').length };
      }));
      const bad = cards.filter((c) => c.wide.length || c.over.length || c.small);
      check(`Climate ${width}: a thermostat with a range is there`, cards.some((c) => c.ranges === 2), JSON.stringify(cards));
      check(`Climate ${width}: no text wider than its box, none over another, buttons 48 px or more`, bad.length === 0, JSON.stringify(bad));
      await page.close();
    }
  }

  { // I-111: Manage chores on a phone
    const { page } = await open('?sun=up&view=rooms&chores=people', { width: 390, height: 844 });
    await panel(page).getByRole('tab', { name: /All chores/ }).click();
    await panel(page).getByRole('button', { name: 'Manage chores' }).click();
    await settled(page);
    const scroller = panel(page).locator('dash-modal .ch-scroll');
    const name = await scroller.evaluate((el) => {
      el.scrollLeft = el.scrollWidth;
      const th = el.querySelector('tbody th'), r = th.getBoundingClientRect(), box = el.getBoundingClientRect();
      const hit = el.getRootNode().elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return { scrolled: el.scrollLeft, left: Math.round(r.left - box.left), top: hit === th || th.contains(hit) };
    });
    check('Manage chores: scrolled to the end, the chore’s name is at the left edge and on top', name.scrolled > 100 && Math.abs(name.left) <= 1 && name.top, JSON.stringify(name));
    await scroller.evaluate((el) => { el.scrollLeft = 0; });
    await panel(page).locator('dash-modal tbody textarea').first().focus();
    const hidden = [];
    let fields = 0;
    for (let i = 0; i < 7; i++) {
      await page.keyboard.press('Tab');
      await settled(page);
      const at = await scroller.evaluate((el) => {
        const root = el.getRootNode(), f = root.activeElement, row = el.querySelector('tbody tr');
        if (!row.contains(f)) return null;
        const th = row.querySelector('th').getBoundingClientRect(), r = (f.closest('.ch-face') ?? f).getBoundingClientRect();
        return { label: f.getAttribute('aria-label'), left: Math.round(r.left), col: Math.round(th.right) };
      });
      if (!at) break;
      fields++;
      if (at.left < at.col - 1) hidden.push(at);
    }
    check('Manage chores: Tab through a row, every focused field is clear of the name column', fields >= 4 && hidden.length === 0, JSON.stringify({ fields, hidden }));
    const head = await panel(page).locator('dash-modal .ch-manage > .ch-gh').evaluate((el) => {
      const p = el.querySelector('p').getBoundingClientRect();
      return [...el.querySelectorAll('.ch-hb > *')].filter((b) => {
        const r = b.getBoundingClientRect();
        return p.left < r.right - 1 && r.left < p.right - 1 && p.top < r.bottom - 1 && r.top < p.bottom - 1;
      }).map((b) => b.textContent.trim());
    });
    check('Manage chores: the count overlaps no button', head.length === 0, head.join(' | '));
    await page.close();
  }
}
