// test:ui block 11: The real wall tablet: 1920×1080 at 175% is about 1097×617
// Run alone: npm run test:ui -- --only 11
import { check, open, panel, browser, base, ready, settled } from '../helpers.mjs';
export const title = '11. The real wall tablet: 1920×1080 at 175% is about 1097×617';
export default async function () {
  {
    const vp = { width: 1097, height: 617 };
    const fits = (page) => page.evaluate(() => document.documentElement.scrollHeight <= innerHeight);
    for (const qs of ['?now=2026-12-11T07:42:00Z&sun=up&sample=1', '?now=2026-12-11T19:55:00Z&sun=down']) {
      const { page } = await open(qs, vp);
      check(`1097×617: Now fits without scrolling (${qs.includes('sample') ? 'busy' : 'live'})`, await fits(page));
      await page.close();
    }
    const { page } = await open('?sun=down&sidebar=hidden&user=kiosk&view=climate', vp);
    const banner = await panel(page).locator('.grown').boundingBox();
    check('1097×617: PIN button on screen', !!banner && banner.y + banner.height <= 617);
    await page.close();
    // Worst case: adult mode on the kiosk shows 6 views + Settings + Dim + Sleep + Exit
    const worst = await open('?sun=down&sidebar=hidden&user=kiosk&view=climate&adult=1', vp);
    const wr = panel(worst.page).locator('nav.rail');
    const railFits = await wr.evaluate((n) => n.scrollHeight <= n.clientHeight + 1);
    const items = await wr.locator(':scope > button, :scope > hold-button').count();
    const minH = Math.min(...(await wr.locator(':scope > button').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height))));
    check('1097×617: rail fits in adult mode (Settings, Dim, Sleep, Exit), taps ≥ 56px', railFits && items >= 9 && minH >= 55.5
      && await wr.locator('button.exit').isVisible() && await wr.locator('button.sleep').isVisible(), `${items} items, min ${minH}`);
    await worst.page.close();
    const night = await open('?now=2026-12-11T23:30:00Z&sun=down&user=kiosk', vp);
    const nb = await panel(night.page).locator('.night .nsub').boundingBox();
    check('1097×617: night clock fits', !!nb && nb.y + nb.height <= 617);
    await night.page.close();
  }
  {
    // Security's wide layout (I-060): door and leaks left, cameras right and level with the door; on the phone one column.
    const cards = async (vp) => {
      const { page } = await open('?sun=up&view=security', vp, { fixtures: 'sample' });
      const door = await panel(page).locator('.sgrid .card.door').boundingBox();
      const cams = await panel(page).locator('.sgrid section[aria-labelledby="cm"]').boundingBox();
      await page.close();
      return { door, cams };
    };
    for (const vp of [{ width: 1097, height: 617 }, { width: 1280, height: 800 }]) {
      const { door, cams } = await cards(vp);
      check(`Security at ${vp.width}×${vp.height}: cameras are right of the door card and level with it`, cams.x >= door.x + door.width && Math.abs(cams.y - door.y) <= 1, JSON.stringify({ door, cams }));
    }
    const { door, cams } = await cards({ width: 390, height: 844 });
    check('Security at 390: cameras sit below the door card', cams.y >= door.y + door.height, JSON.stringify({ door, cams }));
  }
  {
    // Now's right column fits at odd numbers of scenes and lights, and the page keeps answering. The fit rule used to send the column
    // back and forth for ever at some counts and heights, which froze the tablet. A frozen page answers nothing, so each step is raced
    // against 5 s (real time). The tablet's own size comes first (1097×617, the plan's check); then the same counts open at nearby heights,
    // because which height sends a rule round in circles depends on the fonts and the house.
    const answers = (work) => Promise.race([Promise.resolve(work).then(() => true, () => false), new Promise((r) => setTimeout(() => r(false), 5000))]);
    const openAt = async (counts, height) => {
      const page = await browser.newPage({ viewport: { width: 1097, height } });
      page.__clock = true;
      const warned = [];
      page.on('console', (m) => { if (m.text().includes('fitting stopped')) warned.push(m.text()); });
      const opened = await answers(page.goto(`${base}?sun=up&user=kiosk&sidebar=hidden&${counts}`, { waitUntil: 'networkidle' }).then(() => ready(page)));
      return { page, warned, ok: opened && await answers(page.evaluate(() => 1)) };
    };
    const close = (page) => page.close().catch(() => { /* a frozen page may not close */ });
    for (const counts of ['scenes=3&lights=7', 'scenes=5&lights=7', 'scenes=5&lights=9']) {
      const { page, warned, ok } = await openAt(counts, 617);
      check(`1097×617 kid-safe Now, ${counts}: the page opens and answers`, ok);
      if (ok) {
        check(`1097×617 kid-safe Now, ${counts}: fits without scrolling`, await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight));
        check(`1097×617 kid-safe Now, ${counts}: the fit rule settles by itself (no "fitting stopped" warning)`, !warned.length, warned[0] ?? '');
      }
      await close(page);
      const heights = [560, 576, 592, 608, 624, 640, 656, 672];
      const frozen = [], warns = [];
      for (let i = 0; i < heights.length; i += 4) {
        const batch = await Promise.all(heights.slice(i, i + 4).map(async (h) => ({ h, ...(await openAt(counts, h)) })));
        for (const r of batch) { if (!r.ok) frozen.push(r.h); if (r.warned.length) warns.push(r.h); await close(r.page); }
      }
      check(`Now, ${counts}: the page answers at 8 heights from 560 to 672`, !frozen.length, `froze at ${frozen.join(', ')}`);
      check(`Now, ${counts}: the fit rule settles at those heights too (no "fitting stopped" warning)`, !warns.length, `warned at ${warns.join(', ')}`);
    }
  }
}
