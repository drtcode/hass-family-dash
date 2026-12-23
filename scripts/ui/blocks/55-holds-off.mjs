// test:ui block 55: every hold turns off while Home Assistant is disconnected (I-097), and the rail's Exit stays on.
// Each hold is disabled after window.dash.socket(false), holding it sends nothing, and socket(true) turns it on again.
// An appliance's hold is in block 23. Hold to restart is in block 53. Run alone: npm run test:ui -- --only 55
import { check, open, settled, panel, lockDoor, hold, advance, sheetLoaded, postersLoaded, until } from '../helpers.mjs';
export const title = '55. Holds are off while Home Assistant is disconnected (I-097)';
export default async function () {
  /** Every line a page logs when it asks Home Assistant to do something. */
  const SENT = /^\[mock\] (callService|callWS|set_system_data|set_user_data)/;
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="300"><rect width="100%" height="100%" fill="#789"/></svg>';
  const watch = async (qs, only = SENT) => {
    const { page } = await open(qs, { width: 1097, height: 617 });
    await page.route('https://posters.example/**', (r) => r.fulfill({ contentType: 'image/svg+xml', body: svg }));
    const sent = [];
    page.on('console', (m) => { if (SENT.test(m.text()) && only.test(m.text())) sent.push(m.text()); });
    return { page, sent };
  };
  const socket = async (page, up) => { await page.evaluate((u) => window.dash.socket(u), up); await settled(page); };
  const press = async (page, loc) => { await loc.click(); await settled(page); };
  const button = (hb) => hb.locator('button');
  /** Off: disabled, its label unchanged, and a hold as long as any sends nothing. */
  const off = async (page, sent, what, hb) => {
    await hb.scrollIntoViewIfNeeded();
    const label = await hb.getAttribute('label');
    const disabled = await button(hb).isDisabled();
    const words = (await button(hb).textContent()).trim();
    const n = sent.length;
    await hold(page, button(hb), 2400);
    check(`${what}: off while disconnected, its label unchanged`, disabled && words === label, `disabled ${disabled}, "${words}"`);
    check(`${what}: holding it sends nothing`, sent.length === n, sent.slice(n).join(' | ').slice(0, 200));
  };
  const on = async (what, hb) => check(`${what}: on again when the connection is back`, await until(async () => await button(hb).isEnabled()));

  { // Security: unlock and lock
    const { page, sent } = await watch('?sun=up&view=security');
    const door = () => panel(page).locator('.card.door hold-button');
    for (const [state, label] of [['locked', 'Hold to unlock'], ['unlocked', 'Hold to lock']]) {
      if (state === 'locked') await lockDoor(page);
      else await page.evaluate(() => { const id = Object.keys(window.dash.states).find((k) => k.startsWith('lock.')); window.dash.set({ [id]: { state: 'unlocked' } }); });
      await settled(page);
      await socket(page, false);
      await off(page, sent, `Security, ${label}`, door());
      await socket(page, true);
      await on(`Security, ${label}`, door());
    }
    const n = sent.length;
    await hold(page, button(door()), 1600);
    check('Security: connected, the same hold sends its call (so the count above can see one)', sent.slice(n).some((s) => /callService lock lock/.test(s)), sent.slice(n).join(' | '));
    await page.close();
  }
  { // Now and Notices: every chip's hold (the door, an update)
    const { page, sent } = await watch('?sun=up&update=v9.9.9');
    await page.evaluate(() => { const id = Object.keys(window.dash.states).find((k) => k.startsWith('lock.')); window.dash.set({ [id]: { state: 'unlocked' } }); });
    await settled(page);
    const chips = () => panel(page).locator('.strip:not(.col) .chip hold-button');
    const more = panel(page).locator('.strip .chip.smore');
    await socket(page, false);
    const labels = await chips().evaluateAll((els) => els.map((e) => e.getAttribute('label')));
    check('Now: the strip has at least one hold to check', labels.length > 0, labels.join('|'));
    for (let i = 0; i < labels.length; i++) await off(page, sent, `Now, ${labels[i]}`, chips().nth(i));
    if (await more.count()) {
      await press(page, more);
      const all = panel(page).locator('dash-modal .strip.col .chip hold-button');
      const inSheet = await all.evaluateAll((els) => els.map((e) => e.getAttribute('label')));
      for (let i = 0; i < inSheet.length; i++) await off(page, sent, `Notices, ${inSheet[i]}`, all.nth(i));
      await page.evaluate(() => window.dash.el.closeSheet()); await settled(page);
    }
    await socket(page, true);
    for (let i = 0; i < labels.length; i++) await on(`Now, ${labels[i]}`, chips().nth(i));
    await page.close();
  }
  { // Settings: update, reset the tablet PINs, reset
    const { page, sent } = await watch('?sun=up&update=v9.9.9');
    await press(page, panel(page).locator('button.gear'));
    await panel(page).locator('dash-modal .pinadmin').waitFor();
    const holds = () => [
      ['Settings, Hold to update', panel(page).locator('dash-modal .updrow hold-button')],
      ['Settings, Hold: reset tablet PINs', panel(page).locator('dash-modal .pinreset hold-button')],
      ['Settings, Hold to reset', panel(page).locator('dash-modal hold-button[label="Hold to reset"]')],
    ];
    await socket(page, false);
    for (const [what, hb] of holds()) await off(page, sent, what, hb);
    await socket(page, true);
    for (const [what, hb] of holds()) await on(what, hb);
    const n = sent.length;
    const reset = holds()[1][1];
    await reset.scrollIntoViewIfNeeded();
    await hold(page, button(reset), 1800);
    check('Settings: connected, a reset writes system data (so the count above can see it)', await until(() => sent.slice(n).some((s) => /set_system_data/.test(s))), sent.slice(n).join(' | '));
    await page.close();
  }
  { // Calendar: delete an event
    const { page, sent } = await watch('?sun=up&sample=1&view=calendar');
    await press(page, panel(page).locator('.calbody button.ev', { hasText: 'Swim lessons' }));
    const del = panel(page).locator('dash-modal hold-button.del');
    await socket(page, false);
    await off(page, sent, 'Calendar, Hold to delete', del);
    await socket(page, true);
    await on('Calendar, Hold to delete', del);
    await page.close();
  }
  { // TV & Movies: Replace and Delete, and the buttons that open them
    // The library polls with rest_commands of its own: count only the calls that change something.
    const { page, sent } = await watch('?sun=up&arr=1', /_(replace|mark_delete|make_delete_tag)/);
    await page.evaluate(() => window.dash.el.go('media'));
    await settled(page);
    await press(page, panel(page).locator('.mediah [role=tab]', { hasText: 'TV' }));
    await postersLoaded(page);
    const openers = panel(page).locator('.dlq button.qrepl');
    await press(page, panel(page).locator('.dlq button.qrepl[data-rep="mv7"]'));
    const rep = panel(page).locator('.dlq hold-button.rephold');
    await socket(page, false);
    await off(page, sent, 'TV & Movies, Hold to replace', rep);
    check('TV & Movies: disconnected, the other rows’ Replace buttons are off and Cancel stays on', await openers.count() > 0
      && (await openers.evaluateAll((bs) => bs.every((b) => b.disabled))) && await panel(page).locator('.dlq button.repcancel').isEnabled());
    await socket(page, true);
    await on('TV & Movies, Hold to replace', rep);
    check('TV & Movies: connected again, Replace is on', await openers.first().isEnabled());
    await press(page, panel(page).locator('.dlq button.repcancel'));
    await press(page, panel(page).locator('button.poster', { hasText: 'Planet Patrol' }));
    await sheetLoaded(page);
    const sheet = panel(page).locator('dash-modal');
    await socket(page, false);
    check('TV & Movies: disconnected, a sheet’s Delete button is off', await sheet.locator('button.delshow').isDisabled());
    await socket(page, true);
    await press(page, sheet.locator('button.delshow'));
    const delhold = sheet.locator('hold-button.delhold');
    await socket(page, false);
    await off(page, sent, 'TV & Movies, Hold to delete', delhold);
    check('TV & Movies: disconnected, Cancel on the delete row stays on', await sheet.locator('button.delcancel').isEnabled());
    await socket(page, true);
    await on('TV & Movies, Hold to delete', delhold);
    await page.close();
  }
  { // Exit only opens Home Assistant's menu on this screen: it stays on
    const { page } = await watch('?sun=up&sidebar=hidden');
    const exit = panel(page).locator('nav.rail hold-button.exit button');
    await socket(page, false);
    await advance(page, 300);
    check('Exit stays on while disconnected', await exit.isEnabled());
    await page.close();
  }
}
