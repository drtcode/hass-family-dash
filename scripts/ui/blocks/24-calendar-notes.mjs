// test:ui block 24: Calendar: notes, edit, last calendar
// Run alone: npm run test:ui -- --only 24
import { check, settled, open, panel, until } from '../helpers.mjs';
export const title = '24. Calendar: notes, edit, last calendar';
export default async function () {
  {
    const ws = [];
    const { page, calls } = await open('?sun=up&sample=1&view=calendar&calfeat=7');
    page.on('console', (m) => { if (m.text().startsWith('[mock] callWS')) ws.push(m.text()); });
    const p = panel(page);
    await page.evaluate(() => localStorage.removeItem('family-dash-calendar'));
    await p.locator('.calbody button.ev', { hasText: 'Swim lessons' }).click();
    await settled(page);
    check('Edit: shown for a grown-up on an editable calendar', await p.locator('dash-modal button.editbtn').count() === 1);
    await p.locator('dash-modal button.editbtn').click();
    await settled(page);
    const m = p.locator('dash-modal');
    check('Edit: form is prefilled', (await m.getAttribute('label')) === 'Edit event' && (await m.locator('input[type="text"]').first().inputValue()) === 'Swim lessons'
      && (await m.locator('textarea').inputValue()) === 'Bring goggles and a towel.' && (await m.locator('input[type="time"]').first().inputValue()) === '15:30');
    check('Edit: calendar is fixed (no chips)', !(await m.locator('.cchip').count()) && (await m.locator('.calfixed').count()) === 1);
    const ta = m.locator('textarea');
    check('Notes: text field keeps its long-press menu', !(await ta.evaluate((el) => { const e = new MouseEvent('contextmenu', { bubbles: true, composed: true, cancelable: true }); el.dispatchEvent(e); return e.defaultPrevented; })));
    await m.locator('input[type="text"]').first().fill('Swim lessons (pool B)');
    await m.locator('input[type="time"]').first().fill('16:00');
    await m.locator('input[type="time"]').nth(1).fill('17:00');
    await ta.fill('Bring goggles.');
    await m.locator('button.save').click();
    await until(() => ws.some((w) => w.includes('calendar/event/update')));
    const up = ws.find((w) => w.includes('calendar/event/update')) ?? '';
    check('Edit: sends calendar/event/update with the uid', up.includes('"uid":"sample-swim"') && up.includes('pool B') && up.includes('Bring goggles.'), up.slice(0, 200));
    check('Edit: times carry the UTC offset', /"dtstart":"\d{4}-\d{2}-\d{2}T16:00:00[+-]\d{2}:\d{2}"/.test(up), up.slice(0, 200));
    check('Edit: never rrule or recurrence_range', !up.includes('rrule') && !up.includes('recurrence_range'));
    check('Edit: reopens the event, updated', (await p.locator('dash-modal').getAttribute('label'))?.includes('pool B') && (await p.locator('dash-modal').textContent()).includes('4:00 pm'), await p.locator('dash-modal').getAttribute('label'));
    await page.keyboard.press('Escape');
    check('Edit: calendar shows the change', (await p.locator('.calbody').textContent()).includes('pool B'));
  
    // Notes on a new event, and the last calendar is remembered
    await p.getByRole('button', { name: 'Add event' }).first().click();
    await settled(page);
    const chips = await m.locator('.cchip').allTextContents();
    await m.locator('.cchip').nth(1).click();
    const picked = (await m.locator('.cchip[aria-pressed="true"]').textContent()).trim();
    await m.locator('input[type="text"]').first().fill('Noted picnic');
    await m.locator('textarea').fill('Bring the red blanket');
    const foot = await m.locator('button.save').boundingBox();
    await m.locator('button.save').click();
    await settled(page);
    check('Notes: reach create_event as description', calls.some((c) => c.includes('create_event') && c.includes('Bring the red blanket')), calls.at(-1));
    await p.locator('.calbody button.ev', { hasText: 'Noted picnic' }).first().click();
    await settled(page);
    check('Notes: show on the event', (await p.locator('dash-modal .edesc').textContent()).includes('red blanket'));
    await page.keyboard.press('Escape');
    await page.reload({ waitUntil: 'networkidle' });
    await page.evaluate(() => { window.dash.el.view = 'calendar'; });
    await settled(page);
    await p.getByRole('button', { name: 'Add event' }).first().click();
    await settled(page);
    check('Last calendar: the next form starts there', (await p.locator('dash-modal .cchip[aria-pressed="true"]').textContent()).trim() === picked && picked !== chips[0].trim(), picked);
    await page.close();
  }
  {
    // Save stays reachable at 1097×617
    const { page } = await open('?sun=up&sample=1&view=calendar&calfeat=7', { width: 1097, height: 617 });
    const p = panel(page);
    await p.getByRole('button', { name: 'Add event' }).first().click();
    await settled(page);
    const b = await p.locator('dash-modal button.save').boundingBox();
    check('Add form: Save visible at 1097×617', b && b.y + b.height <= 617, JSON.stringify(b));
    await page.close();
  }
  {
    // Last calendar no longer writable → first writable
    const { page } = await open('?sun=up&sample=1&view=calendar&calfeat=0');
    const p = panel(page);
    await page.evaluate(() => localStorage.setItem('family-dash-calendar', JSON.stringify({ last: 'calendar.family_example' })));
    await p.getByRole('button', { name: 'Add event' }).first().click();
    await settled(page);
    const chipsN = await p.locator('dash-modal .cchip').count();
    const on = chipsN ? (await p.locator('dash-modal .cchip[aria-pressed="true"]').textContent()).trim() : 'single';
    check('Last calendar: falls back when it can’t take events', !on.includes('Family'), on);
    await page.evaluate(() => localStorage.removeItem('family-dash-calendar'));
    await page.close();
  }
  {
    // Feature 2 (delete) but not 4 (edit): no Edit; kid-safe: no Edit
    const { page } = await open('?sun=up&sample=1&view=calendar&calfeat=3');
    const p = panel(page);
    await p.locator('.calbody button.ev', { hasText: 'Swim lessons' }).click();
    await settled(page);
    check('Edit: hidden when the calendar can delete but not edit', !(await p.locator('dash-modal button.editbtn').count()) && (await p.locator('dash-modal hold-button.del').count()) === 1);
    await page.close();
    const k = await open('?sun=up&sample=1&view=calendar&calfeat=7&user=kiosk');
    await panel(k.page).locator('.calbody button.ev', { hasText: 'Swim lessons' }).click();
    await settled(k.page);
    check('Edit: hidden on the kid-safe tablet', !(await panel(k.page).locator('dash-modal button.editbtn').count()));
    await k.page.close();
  }
}
