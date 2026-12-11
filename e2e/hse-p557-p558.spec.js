import { expect, test } from '@playwright/test';
import { api, company, db, fill, H, jpeg, noOverflow, open, world } from './hse-helpers.js';
import { evidence } from './output.js';
import { menu } from './shell-helpers.js';

for (const tablet of [false, true]) {
  test('P557 and P558 scoped HSE routes' + (tablet ? ' on tablet' : ''), async ({ browser, request }, info) => {
    test.skip(tablet && info.project.name === 'mobile');
    const device = tablet ? 'tablet' : info.project.name;
    const c = await company(request, 'H558' + device[0].toUpperCase());
    const s = world(c, device, [['se', 'SE'], ['he', 'HSEE'], ['gu', 'GUARD']]);
    const { page, context } = await open(browser, info, c, 'SE', s.u('se'), '/hse/lessons');
    if (tablet) await page.setViewportSize({ width: 768, height: 1024 });
    await expect(page.getByTestId('hse-les-empty')).toBeVisible();
    const d = db();
    for (const [index, date, title] of [[1, '2026-11-01', 'Walkway checks'], [2, '2026-11-02', 'Gate checks'], [3, null, 'Unpublished lesson']]) {
      fill(d, 'hse_incidents', {
        company_id: c, org_project_id: s.A, org_site_id: s.site, doc_no: 'INC-' + index,
        incident_status: 'CLOSED', status: 'APPROVED', lessons_title: title, lessons_text: 'Use the designated checks.', lessons_shared_at: date && date + 'T10:00:00.000Z',
        persons_json: '[{"name":"Private fixture name"}]',
      });
    }
    d.close();
    await page.reload();
    await expect(page.getByTestId('hse-les-card')).toHaveCount(2);
    await noOverflow(page);
    await page.screenshot({ path: evidence('docs/erp/screenshots/p557-p558/' + device + '-lessons.png'), fullPage: true });
    await expect(page.getByTestId('hse-les-count')).toHaveText('Showing 2 of 2 shared lessons');
    await expect(page.getByText('Private fixture name')).toHaveCount(0);
    const lessons = await api(request, c, 'SE', s.u('se'), 'get', '/hse/lessons');
    expect(lessons.map(lesson => lesson.title)).toEqual(['Gate checks', 'Walkway checks']);
    expect(JSON.stringify(lessons)).not.toContain('Private fixture name');
    await page.getByLabel('Shared from').fill('2026-11-01');
    await page.getByLabel('Shared through').fill('2026-11-01');
    await expect(page.getByTestId('hse-les-card')).toHaveCount(1);
    await expect(page.getByTestId('hse-les-card')).toContainText('Walkway checks');
    await page.getByLabel('Shared from').fill('2026-11-02');
    await expect(page.getByRole('alert')).toContainText('end date');
    await page.getByLabel('Shared through').fill('2026-11-03');
    await expect(page.getByTestId('hse-les-card')).toContainText('Gate checks');
    await page.getByLabel('Shared from').fill('2026-11-03');
    await expect(page.getByTestId('hse-les-count')).toHaveText('Showing 0 of 2 shared lessons');
    await page.getByRole('button', { name: 'Clear', exact: true }).click();
    await expect(page.getByTestId('hse-les-card')).toHaveCount(2);
    await expect((await menu(page)).locator('a[href="/hse/lessons"]')).toHaveCount(1);
    const lessonsPath = '**/api/v1/hse/lessons';
    await page.route(lessonsPath, route => route.abort('internetdisconnected'));
    await page.reload();
    const failure = page.getByTestId('error-state');
    await expect(failure).toBeVisible();
    await page.unroute(lessonsPath);
    await failure.getByRole('button').click();
    await expect(page.getByTestId('hse-les-card')).toHaveCount(2);
    await page.goto('/hse/observation');
    await expect(page.getByTestId('hse-obs-card')).toBeVisible();
    await noOverflow(page);
    await page.screenshot({ path: evidence('docs/erp/screenshots/p557-p558/' + device + '-observation.png'), fullPage: true });
    const send = page.getByTestId('hse-ob-send');
    await expect(send).toBeDisabled();
    expect((await send.boundingBox()).height).toBeGreaterThanOrEqual(44);
    const optionsPath = '**/api/v1/hse/observations/options*';
    await page.route(optionsPath, route => route.abort('internetdisconnected'));
    await page.reload();
    await expect(failure).toBeVisible();
    await page.unroute(optionsPath);
    await failure.getByRole('button').click();
    await page.getByTestId('hse-project').selectOption(String(s.A));
    await page.getByTestId('hse-site').selectOption(String(s.site));
    const description = page.getByTestId('hse-ob-what');
    await description.fill('Edge');
    await expect(send).toBeDisabled();
    await description.fill('Fixture walkway needs a barrier.');
    await page.getByTestId('hse-ob-resp').selectOption('SUBCONTRACTOR');
    await expect(send).toBeDisabled();
    await page.getByTestId('hse-ob-resp').selectOption('OWN_CREW');
    await page.getByTestId('hse-ob-photo').setInputFiles({ name: 'barrier.jpg', mimeType: 'image/jpeg', buffer: jpeg('barrier') });
    const create = '**/api/v1/hse/observations';
    await page.route(create, route => route.fulfill({
      status: 400, json: { error: { code: 'BAD_REQUEST', message: 'Fixture validation', details: [{ field: 'description', message: 'Review the description' }] } },
    }), { times: 1 });
    await send.click();
    await expect(page.getByTestId('hse-ob-error')).toContainText('Review the description');
    await expect(page.getByTestId('hse-ob-error-summary')).toBeFocused();
    await expect(description).toBeEditable();
    const attach = '**/api/v1/hse/observations/*/photos';
    await page.route(create, async route => {
      const response = await route.fetch();
      expect(response.status()).toBe(201);
      await route.abort('internetdisconnected');
    }, { times: 1 });
    await send.click();
    await expect(page.getByText(/retry to check the same submission/i)).toBeVisible();
    await expect(description).toHaveValue('Fixture walkway needs a barrier.');
    await page.route(attach, route => route.abort('internetdisconnected'), { times: 1 });
    await send.click();
    await expect(page.getByText(/card was recorded/i)).toBeVisible();
    await send.click();
    const object = page.getByTestId('hse-obs-object');
    await expect(object).toHaveAttribute('data-state', 'OPEN');
    const records = await api(request, c, 'SE', s.u('se'), 'get', '/hse/observations');
    expect(records).toHaveLength(1);
    const record = await api(request, c, 'SE', s.u('se'), 'get', '/hse/observations/' + records[0].id);
    expect(record.photos).toHaveLength(1);

    const other = await company(request, 'ISO' + device[0].toUpperCase());
    const inaccessible = await request.get('/api/v1/hse/lessons', { headers: H('SE', other, 'outsider') });
    expect(inaccessible.ok()).toBe(true);
    expect((await inaccessible.json()).data).toEqual([]);
    const guard = await open(browser, info, c, 'GUARD', s.u('gu'), '/hse/observation');
    for (const [path, permission, flag] of [
      ['/hse/observation', 'hse.observation.create', 'ff.hse.p1904'],
      ['/hse/lessons', 'hse.lesson.view', 'ff.hse.p1903'],
    ]) {
      await guard.page.goto(path);
      await expect(guard.page.getByTestId('no-permission')).toContainText(permission);
      await expect((await menu(guard.page)).locator('a[href="' + path + '"]')).toHaveCount(0);
      await page.goto(path);
      await expect((await menu(page)).locator('a[href="' + path + '"]')).toHaveCount(1);
      await api(request, c, 'SYSADM', device + '-admin', 'patch', '/core/feature-flags/' + flag, {
        scope: { level: 'company', companyId: c }, enabled: false, reason: 'Verify route availability',
      });
      await page.goto(path);
      await expect(page.getByTestId('flag-off')).toBeVisible();
    }
    await guard.context.close();
    await context.close();
  });
}
