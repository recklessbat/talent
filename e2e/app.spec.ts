import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const as = (page: Page, no: string) => page.context().addCookies([{ name: 'person', value: no, url: 'http://localhost:5199' }]);
const DAVID = 'E060418', AMANDA = 'E104821', GRACE = 'E083360', ADMIN = 'E077201', CEO = 'E010001';
const clean = async (page: Page) => { const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze(); expect(violations.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([]); };
const fits = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);

test('a leader goes from Home to someone on the team', async ({ page }) => {
  await as(page, DAVID);
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Five things need you');
  await page.goto('/explore?scope=directs');
  await expect(page.getByText('8 people')).toBeVisible();
  await page.getByRole('link', { name: 'Helen Marsh' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Helen Marsh');
  await expect(page.getByText('11 direct reports, 84 in all')).toBeVisible();
  await page.getByRole('tab', { name: 'Upward' }).click();
  await expect(page.getByText('Average out of 5, from direct reports')).toBeVisible();
  await expect(page).toHaveTitle('Helen Marsh · Talent');
});

test('the roster searches, filters, sorts and keeps its place in the address', async ({ page }) => {
  await as(page, DAVID);
  await page.goto('/explore?scope=organization');
  await expect(page.getByText('240 people, showing 1 to 25')).toBeVisible();
  await page.getByRole('searchbox').fill('menon');
  await expect(page.getByText('1 person')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('searchbox')).toHaveValue('menon');
  await page.getByRole('button', { name: 'Clear' }).click();
  await page.getByLabel('Level').selectOption('Executive Director');
  await page.getByRole('button', { name: 'Location' }).click();
  await expect(page.getByRole('columnheader', { name: 'Location' })).toHaveAttribute('aria-sort', 'ascending');
  await page.getByRole('searchbox').fill('zzzz');
  await expect(page.getByRole('heading', { name: 'Nobody matches' })).toBeVisible();
});

test('a filter picked while a search is still on its way is kept', async ({ page }) => {
  await as(page, DAVID);
  await page.goto('/explore?scope=organization');
  await expect(page.getByText('240 people, showing 1 to 25')).toBeVisible();
  await page.evaluate(() => {
    const box = document.querySelector<HTMLInputElement>('input[type=search]')!, level = document.querySelector<HTMLSelectElement>('select')!;
    const put = (el: HTMLElement, proto: object, value: string, event: string) => { Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, value); el.dispatchEvent(new Event(event, { bubbles: true })); };
    put(box, HTMLInputElement.prototype, 'a', 'input');
    setTimeout(() => put(level, HTMLSelectElement.prototype, 'Vice President', 'change'), 60);
  });
  await expect(page).toHaveURL(/q=a/);
  await expect(page).toHaveURL(/level=Vice/);
});

test('an employee sees their own lenses and nobody else’s page', async ({ page }) => {
  await as(page, AMANDA);
  await page.goto('/');
  await expect(page.getByRole('navigation', { name: 'Main' }).getByText('Explore')).toHaveCount(0);
  await page.goto('/people/2557');
  await expect(page.getByRole('heading', { name: 'This is not available' })).toBeVisible();
  await page.goto('/seasons');
  await expect(page.getByRole('heading', { name: 'This is not available' })).toBeVisible();
});

test('the menu works by keyboard', async ({ page }) => {
  await as(page, DAVID);
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Five things need you');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Skip to the page' })).toBeFocused();
  await page.getByRole('button', { name: 'Talent year' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByText('Until 15 January')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Talent year' })).toBeFocused();
  await expect(page.getByText('Until 15 January')).toBeHidden();
});

for (const [name, path, who] of [['Home', '/', DAVID], ['Explore', '/explore?scope=organization', DAVID], ['a person', '/people/2557', DAVID], ['Seasons', '/seasons', GRACE], ['a season', '/seasons/mid-year/2026', GRACE], ['dates', '/seasons/year-end/edit', ADMIN], ['the gallery', '/gallery', DAVID]] as const)
  test(`${name} passes the accessibility checks and fits every width`, async ({ page }) => {
    await as(page, who);
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.waitForLoadState('networkidle');
    await clean(page);
    for (const width of [1360, 1100, 900, 740, 600, 390]) { await page.setViewportSize({ width, height: 900 }); await fits(page); }
  });

/** Finds an id the way the screens do, as the person asking. */
const get = async <T,>(page: Page, path: string) => (await page.request.get(path)).json() as Promise<T>;
const idOf = async (page: Page, name: string) => (await get<{ rows: { id: number; name: string }[] }>(page, `/api/roster?scope=organization&q=${encodeURIComponent(name)}`)).rows[0]!.id;
const caseOf = async (page: Page, name: string, year = 2027) => (await get<{ rows: { case: number; name: string }[] }>(page, `/api/promote?scope=organization&year=${year}`)).rows.find((r) => r.name === name)!.case;

const LENSES: [string, string, (page: Page) => string | Promise<string>][] = [
  ['Goals', DAVID, () => '/goals'], ['a team’s goals', DAVID, () => '/goals/team?scope=directs'], ['next year’s goals', AMANDA, () => '/goals/next'], ['goals for teams', DAVID, () => '/goals/teams'],
  ['Feedback', AMANDA, () => '/feedback'], ['giving feedback', AMANDA, async (p) => { await as(p, DAVID); const id = await idOf(p, 'Mei Tanaka'); await as(p, AMANDA); return `/feedback/give?about=${id}`; }], ['asking for feedback', DAVID, () => '/feedback/ask'], ['a team’s feedback', DAVID, () => '/feedback/team?scope=directs'], ['upward feedback', DAVID, () => '/feedback/upward'], ['Notes', GRACE, () => '/notes'],
  ['Calibrate', DAVID, () => '/calibrate?scope=organization'], ['signing off ratings', DAVID, () => '/calibrate/sign'],
  ['Promote', DAVID, () => '/promote?scope=organization'], ['the next radar', DAVID, () => '/promote?scope=organization&year=2028'], ['HR eligibility', GRACE, () => '/promote'], ['approvals', DAVID, () => '/promote/approve'], ['Managing Director numbers', CEO, () => '/promote/directors'],
  ['a promotion form', DAVID, async (p) => `/promote/case/${await caseOf(p, 'Claire Beaumont', 2028)}`], ['a comparison', DAVID, async (p) => `/promote?scope=organization&compare=${await caseOf(p, 'Amanda Reyes')},${await caseOf(p, 'Kofi Mensah')}`],
  ['Evaluate', DAVID, () => '/evaluate?scope=directs'], ['a review', DAVID, async (p) => `/evaluate/${await idOf(p, 'Ines Duarte')}`], ['a self-evaluation', AMANDA, () => '/evaluate/self'], ['a readout', AMANDA, () => '/evaluate/readout'],
];
for (const [name, who, where] of LENSES)
  test(`${name} passes the accessibility checks and fits every width`, async ({ page }) => {
    await as(page, who);
    await page.goto(await where(page));
    await expect(page.getByRole('heading').first()).toBeVisible();
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(300);
    await clean(page);
    for (const width of [1360, 1100, 900, 740, 600, 390]) { await page.setViewportSize({ width, height: 900 }); await fits(page); }
  });

// From here on, each test changes the firm.
test('Goals: an employee checks in, and the manager reads it', async ({ page }) => {
  await as(page, AMANDA);
  await page.goto('/goals');
  await page.getByRole('button', { name: /Halve severity-one incidents/ }).click();
  await page.getByRole('textbox', { name: 'Add a check-in' }).fill('Three quiet weeks in a row.');
  await page.getByRole('button', { name: 'Save', exact: true }).first().click();
  await expect(page.getByText('Three quiet weeks in a row.')).toBeVisible();
  await as(page, DAVID);
  await page.goto('/goals/team?scope=directs');
  await expect(page.getByText('Three quiet weeks in a row.')).toBeVisible();
});

test('Feedback: a request is answered and reaches the person who asked', async ({ page }) => {
  await as(page, DAVID);
  await page.goto('/feedback');
  await page.getByRole('link', { name: 'Give feedback about Amanda Reyes' }).click();
  await expect(page.getByText('How did the client session in September go from where you sat?')).toBeVisible();
  await page.getByLabel('What did you see, and what difference did it make?').fill('You had every answer ready, and the client noticed.');
  await page.getByRole('button', { name: 'Add' }).first().click();
  await page.getByRole('button', { name: 'Client focus' }).click();
  await page.getByRole('button', { name: 'Only Amanda' }).click();
  await expect(page.getByText('Only Amanda will read this, with your name.')).toBeVisible();
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByRole('heading', { name: 'Sent' })).toBeVisible();
  await as(page, AMANDA);
  await page.goto('/feedback');
  await expect(page.getByText('You had every answer ready, and the client noticed.')).toBeVisible();
});

test('Calibrate: a change moves the spread, can be undone, and the leader signs off', async ({ page }) => {
  await as(page, DAVID);
  await page.goto('/calibrate?scope=directs');
  const what = page.getByLabel('What for Amanda Reyes');
  await expect(what).toHaveValue('Standout');
  await what.selectOption('Achiever');
  await expect(page.getByText('Was Standout')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Your changes' })).toContainText('1 change, saved');
  await page.getByRole('button', { name: 'Undo all of mine' }).click();
  await expect(what).toHaveValue('Standout');
  await page.getByRole('link', { name: 'Review and sign off' }).click();
  await page.getByRole('button', { name: 'Sign off 240 people' }).click();
  await expect(page.getByText('Signed off by David Okafor on 14 December 2026.')).toBeVisible();
  await page.goto('/calibrate?scope=directs');
  await expect(page.getByLabel('What for Amanda Reyes')).toHaveCount(0);
});

test('Promote: comparing has one way back, and nothing is approved until everyone is decided', async ({ page }) => {
  await as(page, DAVID);
  await page.goto('/promote?scope=organization');
  await page.getByLabel('Select Amanda Reyes').check();
  await page.getByLabel('Select Kofi Mensah').check();
  await page.getByRole('button', { name: 'Compare' }).click();
  await expect(page.getByRole('heading', { name: 'Comparing 2 people' })).toBeVisible();
  await page.getByRole('button', { name: 'Back to the slate' }).click();
  await page.getByRole('link', { name: 'Go to approvals' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('18 promotions to decide');
  const go = page.getByRole('region', { name: 'Decide' }).getByRole('button', { name: /^Approve \d+ promotions$/ });
  await expect(go).toHaveAttribute('aria-disabled', 'true');
  await page.getByLabel('Select all 18').check();
  await page.getByRole('region', { name: 'Decide' }).getByRole('button', { name: 'Approve' }).click();
  await page.getByRole('radiogroup', { name: 'Decision for Lucas Meyer' }).getByRole('radio', { name: 'Send back' }).click();
  await expect(go).toHaveText('Approve 17 promotions');
  await go.click();
  await expect(page.getByRole('status').filter({ hasText: '17 people approved' })).toContainText('1 sent back');
});

test('Evaluate: a draft must be kept or edited before a review goes', async ({ page }) => {
  await as(page, DAVID);
  await page.goto('/evaluate?scope=directs');
  await page.getByRole('link', { name: 'Write the review for Stephen Cole' }).click();
  const submit = page.getByRole('button', { name: 'Submit review' });
  await expect(page.getByText('Sample draft.').first()).toBeVisible();
  await expect(submit).toHaveAttribute('aria-disabled', 'true');
  await page.getByRole('button', { name: 'Keep it for What Stephen delivered' }).click();
  await page.getByRole('textbox', { name: 'How Stephen delivered it' }).fill('Calm and exact. Next year he hands over more.');
  await submit.click();
  await expect(page.getByRole('dialog')).toContainText('What: draft kept. How: draft edited');
  await page.getByRole('dialog').getByRole('button', { name: 'Submit' }).click();
  await expect(page.getByText('Submitted on 14 December 2026.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'For your conversation' })).toBeVisible();
});

test('Evaluate: an employee writes, sends and never meets a rating', async ({ page }) => {
  await as(page, AMANDA);
  await page.goto('/evaluate/self');
  await page.getByLabel('What you delivered').fill('Onboarding is under five days.');
  await page.getByLabel('How you delivered it').fill('I brought Operations in early.');
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Send to David' }).click();
  await expect(page.getByText('Sent on 14 December 2026.')).toBeVisible();
  for (const tab of ['Goals', 'Feedback', 'Focus areas', '2025']) { await page.getByRole('tab', { name: tab }).click(); await expect(page.locator('main')).not.toContainText(/Standout|Achiever|Needs Improvement/); }
});

test('HR cannot lock the year early, and sends work back in one step', async ({ page }) => {
  await as(page, GRACE);
  await page.goto('/seasons/year-end/2026');
  await expect(page.getByText(/Every review is submitted: [\d,]+ to go/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sign', exact: true }).last()).toHaveAttribute('aria-disabled', 'true');
  await expect(page.getByText('Every leader has signed off: 3 to go')).toBeVisible();
  await page.getByRole('button', { name: 'Send back to Upward feedback and reminders' }).click();
  await expect(page.getByRole('dialog')).toContainText('Upward feedback and reminders opens again');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
  await page.getByRole('button', { name: 'Send back to Upward feedback and reminders' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Send back' }).click();
  await expect(page.getByText('Sent back to Upward feedback and reminders by Grace Lin')).toBeVisible();
});

test('an administrator changes a date and a bad one is refused', async ({ page }) => {
  await as(page, ADMIN);
  await page.goto('/seasons/goals/edit');
  const due = page.getByLabel('Goal setting, India, due');
  const save = page.getByRole('button', { name: 'Save dates' });
  await due.fill('01-01');
  await save.click();
  await expect(page.getByRole('status')).toHaveText('Goal setting in IN is due before it opens');
  await due.fill('03-20');
  await save.click();
  await expect(page.getByRole('status')).toContainText('Saved');
  await page.reload();
  await expect(due).toHaveValue('03-20');
});
