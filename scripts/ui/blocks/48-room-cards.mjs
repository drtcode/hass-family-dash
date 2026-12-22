// test:ui block 48: Rooms cards (v0.30): 20% shorter on the tablet, one row of tiles; "+N more" opens the room sheet; the phone keeps four
// Run alone: npm run test:ui -- --only 48
import { check, settled, open, panel } from '../helpers.mjs';
export const title = '48. Rooms cards: shorter on the tablet, "+N more" opens the room';
export default async function () {
  /** Every card on the open floor tab: its height, whether any child ends below its bottom edge, and what it shows. */
  const cards = (page) => page.evaluate(() => [...document.querySelector('family-dash-panel').shadowRoot.querySelectorAll('section.room')].map((s) => {
    const b = s.getBoundingClientRect();
    let low = -Infinity;
    for (const c of s.children) low = Math.max(low, c.getBoundingClientRect().bottom - b.bottom);
    return { name: s.getAttribute('aria-label'), h: Math.round(b.height), low: Math.round(low), tiles: s.querySelectorAll('.tile').length,
      media: s.querySelectorAll('.rmedia').length, more: Number(/\+(\d+) more/.exec(s.querySelector('.rmore')?.textContent ?? '')?.[1] ?? 0),
      warn: !!s.querySelector('.rwarn'), over: s.scrollHeight > s.clientHeight + 1 };
  }));
  /** Visit every floor tab, collecting the cards of each. */
  const allCards = async (page) => {
    const p = panel(page);
    const out = [];
    for (let i = 0; i < await p.getByRole('tab').count(); i++) { await p.getByRole('tab').nth(i).click(); await settled(page); out.push(...await cards(page)); }
    return out;
  };
  for (const [vp, rowH] of [[{ width: 1097, height: 617 }, 180], [{ width: 1280, height: 800 }, 200]]) {
    const { page } = await open('?sun=up&view=rooms&busy=1', vp);
    const all = await allCards(page);
    const w = vp.width;
    check(`Rooms (${w}): cards found`, all.length >= 4, `${all.length}`);
    check(`Rooms (${w}): every card is ${rowH} px tall`, all.every((c) => c.h === rowH), [...new Set(all.map((c) => c.h))].join(','));
    check(`Rooms (${w}): every card's content fits its box`, all.every((c) => c.low <= 0 && !c.over), all.filter((c) => c.low > 0 || c.over).map((c) => c.name).join(','));
    check(`Rooms (${w}): a card shows at most two controls`, all.every((c) => c.tiles <= 2), `${Math.max(...all.map((c) => c.tiles))}`);
    const busy = all.find((c) => c.more > 0 && c.tiles === 2);
    check(`Rooms (${w}): a busy room shows two controls and "+N more"`, !!busy, JSON.stringify(busy));
    if (busy) {
      const tab = await page.evaluate((n) => [...document.querySelector('family-dash-panel').shadowRoot.querySelectorAll('section.room')].some((s) => s.getAttribute('aria-label') === n), busy.name);
      if (!tab) for (let i = 0; i < await panel(page).getByRole('tab').count(); i++) {
        await panel(page).getByRole('tab').nth(i).click(); await settled(page);
        if ((await cards(page)).some((c) => c.name === busy.name)) break;
      }
      await panel(page).locator('section.room', { has: page.locator(`h2:text-is("${busy.name}")`) }).locator('.rmore').click(); await settled(page);
      const sheet = panel(page).locator('dash-modal .roomsheet');
      const shown = await sheet.locator('.tile').count();
      const media = await sheet.locator('.rmedia').count();
      check(`Rooms (${w}): "+N more" opens the room sheet with everything`, shown + media >= busy.tiles + busy.media + busy.more, `${shown}+${media} vs ${busy.tiles}+${busy.media}+${busy.more}`);
    }
    await page.close();
  }
  // "+N more" is a full tap target, and the card still holds it, with the chores card too.
  for (const [vp, want] of [[{ width: 1097, height: 617 }, 56], [{ width: 1280, height: 800 }, 56], [{ width: 390, height: 844 }, 44]]) {
    for (const chores of ['', '&chores=1']) {
      const { page } = await open(`?sun=up&view=rooms&busy=1${chores}`, vp);
      const p = panel(page);
      const heights = [];
      let fits = true;
      for (let i = 0; i < await p.getByRole('tab').count(); i++) {
        await p.getByRole('tab').nth(i).click(); await settled(page);
        heights.push(...await p.locator('section.room .rmore').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().height))));
        fits &&= (await cards(page)).every((c) => c.low <= 0 && !c.over);
      }
      const at = `${vp.width}${chores ? ', chores' : ''}`;
      check(`Rooms (${at}): every "+N more" is ${want} px tall`, heights.length > 0 && heights.every((h) => h === want), [...new Set(heights)].join(','));
      check(`Rooms (${at}): every card's content fits with "+N more" at that height`, fits);
      await page.close();
    }
  }
  {
    // A wet leak sensor: the card keeps the warning and "+N more" only (tablet).
    const { page } = await open('?sun=up&view=rooms', { width: 1097, height: 617 });
    const leak = await page.evaluate(() => Object.values(window.dash.el.hass.states).find((e) => e.attributes.device_class === 'moisture').entity_id);
    const before = (await allCards(page)).filter((c) => c.tiles + c.media > 0).length;
    await page.evaluate((i) => window.dash.set({ [i]: { state: 'on' } }), leak); await settled(page);
    const wet = (await allCards(page)).filter((c) => c.warn);
    check('Rooms: a wet room shows the warning, no controls and "+N more"', wet.length === 1 && wet[0].tiles === 0 && wet[0].media === 0 && wet[0].more > 0, JSON.stringify(wet));
    check('Rooms: the wet card still fits', wet.length === 1 && wet[0].low <= 0 && wet[0].h === 180, JSON.stringify(wet));
    check('Rooms: other cards are as they were', before > 0 && (await allCards(page)).filter((c) => !c.warn && c.tiles + c.media > 0).length === before - 1);
    await page.close();
  }
  {
    // Phone: auto height, up to four controls on a card as before.
    const { page } = await open('?sun=up&view=rooms&busy=1', { width: 390, height: 844 });
    const all = await allCards(page);
    check('Rooms (390): a busy room shows four controls', all.some((c) => c.tiles === 4 && c.more > 0), JSON.stringify(all.map((c) => c.tiles)));
    check('Rooms (390): no card shows more than four', all.every((c) => c.tiles <= 4));
    check('Rooms (390): nothing overflows sideways', await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
    await page.close();
  }
}
