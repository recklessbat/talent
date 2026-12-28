import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const as = (page: Page, no: string) => page.context().addCookies([{ name: 'person', value: no, url: 'http://localhost:5199' }]);
const DAVID = 'E060418', AMANDA = 'E104821', GRACE = 'E083360', ADMIN = 'E077201';
const clean = async (page: Page) => { const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze(); expect(violations.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([]); };
const fits = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);

test('a leader goes from Home to someone on the team', async ({ page }) => {
  await as(page, DAVID);
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('One thing needs you');
  await page.getByRole('link', { name: 'See your team' }).click();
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
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('One thing needs you');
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

// These change the firm, so they run last.
test('HR cannot lock the year early, and sends work back in one step', async ({ page }) => {
  await as(page, GRACE);
  await page.goto('/seasons/year-end/2026');
  await expect(page.getByText(/Every review is submitted: [\d,]+ to go/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sign', exact: true })).toHaveAttribute('aria-disabled', 'true');
  await page.getByRole('button', { name: 'Send back to Promotion review' }).click();
  await expect(page.getByRole('dialog')).toContainText('Promotion review opens again, and Review writing waits until it is signed again.');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
  await page.getByRole('button', { name: 'Send back to Promotion review' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Send back' }).click();
  await expect(page.getByText('Sent back to Promotion review by Grace Lin')).toBeVisible();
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
