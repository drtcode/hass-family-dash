// test:ui block 19: Add and delete events (grown-ups only)
// Run alone: npm run test:ui -- --only 19
import { check, settled, open, panel, grownUp, hold, until } from '../helpers.mjs';
export const title = '19. Add and delete events (grown-ups only)';
export default async function () {
  {
    const ws = [];
    const { page, calls } = await open('?sun=up&sample=1&view=calendar');
    page.on('console', (m) => { if (m.text().startsWith('[mock] callWS')) ws.push(m.text()); });
    const p = panel(page);
    await p.getByRole('button', { name: 'Add event' }).first().click();
    await settled(page);
    await p.locator('dash-modal button.save').click();
    await settled(page);
    check('Add: a name is required', (await p.locator('.ferr').textContent()).includes('name'));
    await p.locator('dash-modal input[type="text"]').first().fill('Test picnic');
    await p.locator('dash-modal input[type="time"]').first().fill('10:00');
    await p.locator('dash-modal input[type="time"]').nth(1).fill('11:30');
    await p.locator('dash-modal button.save').click();
    await settled(page);
    check('Add calls calendar.create_event', calls.some((c) => c.includes('create_event') && c.includes('Test picnic') && c.includes('10:00:00')), calls.at(-1));
    check('New event shows on the calendar', await until(async () => (await p.locator('.calbody').textContent()).includes('Test picnic')));
    await p.locator('.calbody button.ev', { hasText: 'Swim lessons' }).click();
    await settled(page);
    await hold(page, p.locator('dash-modal hold-button.del button'), 500);
    check('Delete: a short hold does nothing', ws.length === 0);
    await hold(page, p.locator('dash-modal hold-button.del button'), 1600);
    await settled(page);
    check('Delete calls calendar/event/delete with the uid', await until(async () => ws.some((w) => w.includes('calendar/event/delete') && w.includes('sample-swim'))), ws.join(' | '));
    check('Deleted event is gone', await until(async () => !(await p.locator('.calbody').textContent()).includes('Swim lessons')));
    await page.close();
  }
  {
    const { page } = await open('?sun=up&sample=1&view=calendar&user=kiosk');
    const p = panel(page);
    check('kid-safe: no Add event', !(await p.getByRole('button', { name: 'Add event' }).count()));
    await p.locator('.calbody button.ev', { hasText: 'Swim lessons' }).click();
    await settled(page);
    check('kid-safe: no Delete', !(await p.locator('dash-modal hold-button.del').count()));
    await page.keyboard.press('Escape');
    await grownUp(page);
    check('grown-up: Add event appears', await p.getByRole('button', { name: 'Add event' }).count() === 1);
    await page.close();
  }
}
