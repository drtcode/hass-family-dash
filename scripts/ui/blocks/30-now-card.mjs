// test:ui block 30: Now: appliances card, scenes and lights that fit, TV play/pause and turn on
// Run alone: npm run test:ui -- --only 30
import { check, settled, open, panel, grownUp, lockDoor } from '../helpers.mjs';
export const title = '30. Now: appliances card, scenes and lights that fit, TV play/pause and turn on';
export default async function () {
  {
    const vp = { width: 1097, height: 617 };
    const fits = (page) => page.evaluate(() => document.documentElement.scrollHeight <= innerHeight);
    const colFits = (page) => page.evaluate(() => { const c = document.querySelector('family-dash-panel').shadowRoot.querySelector('.col.right'); return c.scrollHeight <= c.clientHeight + 1; });
    const { page, calls } = await open('?sun=up&appliances=1', vp);
    await lockDoor(page); // an unlocked door is a notice too, and the strip folds extra notices into "+N more"
    const p = panel(page);
    const card = p.locator('.card.appl-now');
    check('Appliances card on Now, above Next hours', await card.count() === 1
      && await page.evaluate(() => { const r = document.querySelector('family-dash-panel').shadowRoot.querySelector('.col.right'); return r.children[0].classList.contains('appl-now') && r.children[1].classList.contains('fc'); }));
    check('Appliances card: running is amber, like a light that is on (no ring)', await card.locator('.acell.running', { hasText: 'Dishwasher' }).count() === 1
      && (await card.locator('.acell.running').first().evaluate((e) => getComputedStyle(e).boxShadow)) === 'none');
    check('Appliances card: a problem is red with its alert icon', await card.locator('.acell.attention', { hasText: 'Door open' }).count() === 1);
    check('Appliances card: done says Done ✓', await card.locator('.acell.done', { hasText: 'Done' }).locator('svg').count() >= 2);
    check('Strip: no running/done chips while the card shows', await p.locator('.strip .chip', { hasText: '38 min' }).count() === 0 && await p.locator('.strip .chip', { hasText: 'done' }).count() === 0);
    check('Strip: appliance alerts still bubble up', await p.locator('.strip .chip.alert', { hasText: 'Fridge' }).count() === 1);
    await card.locator('.acell', { hasText: 'Dishwasher' }).click(); await settled(page);
    check('Appliances card: a tap opens the appliance sheet', (await p.locator('dash-modal').getAttribute('label')) === 'Dishwasher');
    await page.keyboard.press('Escape'); await settled(page);
    check('1097: Now fits with appliances (page and column)', await fits(page) && await colFits(page));
    check('1097: scenes cut to one row with "more"', await p.locator('.card.scenes .tile').count() === 3 && await p.locator('.card.scenes .tile.moret').count() === 1);
    await p.locator('.card.scenes .tile.moret').click(); await settled(page);
    check('Scenes "more" opens every scene', (await p.locator('dash-modal').getAttribute('label')) === 'Scenes' && await p.locator('dash-modal .tile').count() > 3);
    await p.locator('dash-modal .tile').first().click(); await settled(page);
    check('Scenes sheet: a scene still runs', calls.some((c) => c.includes('scene turn_on')));
    check('Scene labels: full name in the tooltip', !!(await p.locator('.card.scenes .tile').first().getAttribute('title')));
    await page.close();
    const k = await open('?sun=up&appliances=1&user=kiosk&view=climate', vp);
    await grownUp(k.page);
    await k.page.evaluate(() => { window.dash.el.go('now'); }); await settled(k.page);
    check('1097: adult mode + appliances still fits', await panel(k.page).locator('.adultbar').count() === 1 && await fits(k.page) && await colFits(k.page));
    await k.page.close();
    // I-104: long light names (two lines at most) and one of those lights offline, as wider text would draw them.
    const l = await open('?sun=up&appliances=1&user=kiosk', vp, { fixtures: 'sample' });
    await grownUp(l.page);
    await l.page.evaluate(() => {
      const { el, states } = window.dash;
      const ids = Object.keys(states).filter((id) => id.startsWith('light.'));
      // The list is needed: without one, an offline light isn't found for Now.
      el.panel = { config: { ...el.panel.config, lights: ids.map((entity) => ({ entity, name: 'Upstairs hallway reading corner lamp' })) } };
      window.dash.set({ [ids[0]]: { state: 'unavailable' } });
    });
    await settled(l.page);
    const lamps = await panel(l.page).locator('.card.lights').evaluate((c) => ({
      offline: [...c.querySelectorAll('.tile.off-line')].map((t) => t.querySelector('small')?.textContent),
      lines: [...c.querySelectorAll('.tile .nm')].map((n) => Math.round(n.getBoundingClientRect().height / parseFloat(getComputedStyle(n).lineHeight))),
      titles: [...c.querySelectorAll('button.tile.light')].map((b) => b.title),
    }));
    const col = await panel(l.page).locator('.col.right').evaluate((c) => [c.scrollHeight, c.clientHeight]);
    check('1097: long light names, one offline: Now still fits', await fits(l.page) && await colFits(l.page), col.join(' in '));
    check('1097: an offline light with a long name still says Offline', lamps.offline.length === 1 && lamps.offline[0] === 'Offline', JSON.stringify(lamps.offline));
    check('1097: a long light name takes two lines at most', lamps.lines.length > 1 && lamps.lines.every((n) => n <= 2), lamps.lines.join(' '));
    check('1097: the light button keeps the full name as its tooltip', lamps.titles.length > 0 && lamps.titles.every((t) => t === 'Upstairs hallway reading corner lamp'), JSON.stringify(lamps.titles));
    await l.page.close();
    const big = await open('?sun=up&appliances=1', { width: 1920, height: 1080 });
    check('1920×1080: every scene shows (no "more")', await panel(big.page).locator('.card.scenes .tile.moret').count() === 0);
    await big.page.close();
    const none = await open('?sun=up&rooms=0', vp); // appliances are found through the device registry, so none without it
    check('No appliances: no card', await panel(none.page).locator('.card.appl-now').count() === 0);
    await none.page.close();
  }
  {
    const on = await open('?sun=up&tv=on&view=media');
    const tv = panel(on.page).locator('.mcard', { hasText: /sample tv/i });
    check('TV on (no app): shows play/pause', await tv.locator('button.pp').count() === 1);
    await tv.locator('button.pp').click(); await settled(on.page);
    check('TV play/pause calls media_play_pause', on.calls.some((c) => c.includes('media_player media_play_pause')));
    await on.page.close();
    const un = await open('?sun=up&tv=unavailable&view=media');
    const ut = panel(un.page).locator('.mrest .tile', { hasText: /sample tv/i });
    check('TV unavailable: a plain Off tile, no button', await ut.count() === 1 && (await ut.textContent()).includes('Off') && await ut.evaluate((e) => e.tagName) === 'DIV');
    await un.page.close();
    const off = await open('?sun=up&tv=off&view=media');
    check('TV off without turn_on: no Turn on button', await panel(off.page).getByRole('button', { name: /turn on sample tv/i }).count() === 0);
    await off.page.close();
    const offon = await open('?sun=up&tv=offon&view=media');
    const b = panel(offon.page).getByRole('button', { name: /turn on sample tv/i });
    check('TV off with turn_on: Turn on button', await b.count() === 1);
    await b.click(); await settled(offon.page);
    check('Turn on calls media_player.turn_on', offon.calls.some((c) => c.includes('media_player turn_on')));
    await offon.page.close();
  }
}
