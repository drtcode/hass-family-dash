// test:ui block 27: #28 phone chip stays inside its card; #29 tap your name on Now
// Run alone: npm run test:ui -- --only 27
import { check, settled, open, panel, padKeys, PIN } from '../helpers.mjs';
export const title = '27. #28 phone chip stays inside its card; #29 tap your name on Now';
export default async function () {
  {
    const { page } = await open('?sun=up&batteries=long&user=kiosk', { width: 390, height: 844 });
    const r = await panel(page).locator('.strip .chip', { hasText: 'batter' }).first().evaluate((c) => {
      const box = c.getBoundingClientRect();
      const next = c.closest('.strip').nextElementSibling?.getBoundingClientRect();
      return { sh: c.scrollHeight, ch: c.clientHeight, bottom: box.bottom, nextTop: next?.top ?? 1e9 };
    });
    check('#28 phone: the chip holds its detail', r.sh <= r.ch + 1, JSON.stringify(r));
    check('#28 phone: no overlap with the next card', r.bottom <= r.nextTop, JSON.stringify(r));
    await page.close();
  }
  // Phone header (I-064): the weather line never runs into a name; when they don't fit one row, the names go below.
  // I-086: two names never touch either: a column is 58 to 76 px, and a long name ends in "…".
  // I-102: the same on the short wall tablet, where a column is 60 to 76 px and Now still fits.
  for (const [width, height, narrow] of [[390, 844, 58], [360, 844, 58], [1097, 617, 60]]) {
    for (const [name, qs] of [['2 people', '?sun=up&people=2'], ['3 people', '?sun=up&people=3'], ['4 people', '?sun=up&people=4'], ['6 people', '?sun=up&people=6'], ['kid signed in', '?sun=up&user=kiosk&kids=1&kid=1'],
      ...[2, 3, 4, 6].map((n) => [`${n} long names`, `?sun=up&people=${n}&names=long`])]) {
      const { page } = await open(qs, { width, height }, { fixtures: 'sample' });
      // The text itself (a Range): the line's box is squeezed on a narrow row, only its text runs over.
      const r = await panel(page).locator('header.top').evaluate((h) => {
        const box = (el) => { const range = document.createRange(); range.selectNodeContents(el); return range.getBoundingClientRect(); };
        const hit = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
        const lines = [...h.querySelectorAll('.wx .t, .wx .d')].map(box);
        const persons = [...h.querySelectorAll('.person')].map((e) => e.getBoundingClientRect());
        // The names as they show: each line's text, cut at its box (overflow is hidden); the closest two on one row, and the columns.
        const names = [...h.querySelectorAll('.person')].flatMap((p, i) => [...p.querySelectorAll('span, small')].map((e) => {
          const t = box(e), b = e.getBoundingClientRect();
          return { i, left: Math.max(t.left, b.left), right: Math.min(t.right, b.right), top: t.top, bottom: t.bottom };
        }));
        let gap = 1e3;
        for (const a of names) for (const b of names) if (a.i !== b.i && a.left <= b.left && a.top < b.bottom - 1 && b.top < a.bottom - 1) gap = Math.min(gap, b.left - a.right);
        return { lines: lines.length, persons: persons.length, hits: persons.filter((p) => lines.some((l) => hit(l, p))).length, gap: Math.round(gap), widths: persons.map((p) => Math.round(p.width)) };
      });
      check(`Header at ${width}, ${name}: no two names are closer than 3 px`, r.gap >= 3, JSON.stringify(r));
      check(`Header at ${width}, ${name}: no column is wider than 76 px`, r.widths.every((w) => w <= 76), r.widths.join(' '));
      if (/^[234] people$/.test(name)) check(`Header at ${width}, ${name}: short names keep ${narrow} px columns`, r.widths.every((w) => w === narrow), r.widths.join(' '));
      if (width === 1097) check(`Header at ${width}, ${name}: Now fits`, await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight));
      const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      check(`Header at ${width}, ${name}: the weather line and no name overlap`, r.lines === 2 && r.persons >= 2 && r.hits === 0, JSON.stringify(r));
      check(`Header at ${width}, ${name}: the page doesn't scroll sideways`, wide <= 1, String(wide));
      await page.close();
    }
  }
  {
    const { page } = await open('?sun=up&user=kiosk&pins=1&nologin=1');
    const p = panel(page);
    check('Every name on Now is a button', await p.locator('header.top button.person').count() === await p.locator('header.top .person').count());
    await p.locator('header.top button.person').nth(1).click();
    await settled(page);
    check('A name without a login: says so, offers the adults (no hold)', (await p.locator('dash-modal .pinhint').textContent()).includes('has no PIN here')
      && await p.locator('dash-modal .adult').count() >= 1 && await p.locator('dash-modal hold-button').count() === 0);
    { const nowNames = (await p.locator('header.top .person span').allTextContents()).map((t) => t.trim());
      const padName = (await p.locator('dash-modal .adult').first().textContent()).trim();
      check('The pad uses the name Now shows', nowNames.some((n) => n && padName.includes(n))); }
    await page.keyboard.press('Escape');
    await settled(page);
    check('Kid-safe is quiet: no banner, no "Kid-safe" label on Now', !(await p.locator('.adultbar').count()) && !(await p.locator('main').innerText()).includes('Kid-safe'));
    await p.locator('header.top button.person').first().click();
    await settled(page);
    check('#29: tapping your name opens your PIN pad', await padKeys(p) === 11 && !(await p.locator('dash-modal .adult').count()));
    for (const d of PIN) await p.locator(`dash-modal .key[aria-label="${d}"]`).click();
    await settled(page);
    const bar = await p.locator('.adultbar').boundingBox();
    check('#29: right PIN → amber Adult mode bar at the top', /Adult mode · \S+/.test(await p.locator('.adultbar').textContent()) && bar && bar.y < 10 && !(await p.locator('dash-modal').count()), JSON.stringify(bar));
    check('Adult bar is amber', await p.locator('.adultbar').evaluate((el) => getComputedStyle(el).backgroundColor) === 'rgb(233, 162, 31)');
    await page.evaluate(() => { window.dash.el.go('climate'); });
    await settled(page);
    check('#29: a climate stepper unlocks', await p.getByRole('button', { name: /^Raise / }).first().isEnabled());
    await page.evaluate(() => { window.dash.el.go('now'); });
    await settled(page);
    await p.locator('.adultbar .abtn.lock').click();
    await settled(page);
    check('#29: Lock on Now relocks, bar gone', !(await p.locator('.adultbar').count()) && await p.locator('header.top button.person').count() >= 1);
    await page.close();
  }
  for (const qs of ['?sun=up&user=kiosk&sidebar=hidden', '?sun=up&user=kiosk&sidebar=hidden&adultms=600000&pins=1']) {
    const { page } = await open(qs, { width: 1097, height: 617 });
    const p = panel(page);
    if (qs.includes('pins=1')) {
      await p.locator('header.top button.person').first().click();
      await settled(page);
      for (const d of PIN) await p.locator(`dash-modal .key[aria-label="${d}"]`).click();
      await settled(page);
    }
    const state = (await p.locator('.adultbar').count()) ? 'adult' : 'kid-safe';
    check(`Now fits 1097×617 (${state})`, await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight));
    await page.close();
  }
  {
    const { page } = await open('?sun=up&user=kiosk&noadults=1');
    const p = panel(page);
    await p.locator('header.top button.person').first().click();
    await settled(page);
    check('No adults: tapping a name explains', (await p.locator('dash-modal .pinhint').textContent()).includes('adults'));
    await page.keyboard.press('Escape');
    await settled(page);
    await page.evaluate(() => { window.dash.el.go('climate'); });
    await settled(page);
    await p.locator('.grown .gbtn').click();
    await settled(page);
    check('#29: no adults → the pad explains', (await p.locator('dash-modal .pinhint').textContent()).includes('adults') && await p.locator('dash-modal hold-button').count() === 0);
    await page.close();
  }
  {
    const { page } = await open('?sun=up&user=kiosk&pinsfail=1&view=climate');
    const p = panel(page);
    check('#29: PIN button still shows when PINs can’t load', await p.locator('.grown .gbtn').count() === 1);
    await p.locator('.grown .gbtn').click();
    await settled(page);
    check('#29: PINs unavailable → says so', (await p.locator('dash-modal .pinhint').textContent()).includes('unavailable') && await p.locator('dash-modal hold-button').count() === 0);
    await page.close();
  }
  {
    const { page } = await open('?sun=up');
    check('Non-kiosk users: no adult bar', !(await panel(page).locator('.adultbar').count()));
    await panel(page).locator('header.top button.person').first().click();
    await settled(page);
    check('Non-kiosk users: tapping a name says everything is unlocked', (await panel(page).locator('dash-modal .pinhint').textContent()).includes('already unlocked'));
    await page.close();
  }
}
