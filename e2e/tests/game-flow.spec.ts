import { type Browser, expect, type Page, test } from '@playwright/test';
import jsQR from 'jsqr';
import { PNG } from 'pngjs';

test.afterEach(async ({ browser, context }) => {
  await Promise.all(
    browser
      .contexts()
      .filter((c) => c !== context)
      .map((c) => c.close())
  );
});
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
async function open(page: Page) {
  await page.goto('./');
  await button(page, 'Tisch eröffnen ↗').click();
  const png = PNG.sync.read(await page.locator('.invite svg').screenshot());
  const url = jsQR(new Uint8ClampedArray(png.data), png.width, png.height)?.data;
  expect(url).toBe(page.url().replace('#host/', '#join/'));
  return url as string;
}
async function guest(browser: Browser, url: string, name: string) {
  const context = await browser.newContext({
    viewport: { width: 320, height: 640 },
    hasTouch: true,
  });
  const page = await context.newPage();
  await page.goto(url);
  await page.getByLabel('Dein Name').fill(name);
  await button(page, 'Mitspielen').tap();
  await expect(page.locator('.scores')).toContainText(`${name} (du)`);
  return page;
}

test('QR, late join, turns, player and host refresh, scoring and rematch', async ({
  page,
  browser,
}) => {
  const url = await open(page);
  const a = await guest(browser, url, 'Ada');
  await button(page, 'Spiel starten').tap();
  await button(a, 'BUZZ!').tap();
  await expect(a.locator('h1')).toHaveText('Du darfst jetzt raten!');
  await expect(button(a, 'BUZZ!')).toHaveCount(0);
  const b = await guest(browser, url, 'Ben');
  await expect(b.locator('h1')).toHaveText('Ada rät gerade');
  await button(b, 'Auch buzzern').tap();
  await expect(b.locator('.hint')).toContainText('als Nächstes');
  await a.reload();
  await expect(a.locator('h1')).toHaveText('Du darfst jetzt raten!');
  await button(page, 'Falsch').click();
  await expect(b.locator('h1')).toHaveText('Du darfst jetzt raten!');
  await page.reload();
  await expect(page.locator('.scores')).toContainText('2 online');
  await expect(page.locator('.row')).toHaveCount(2);
  await button(page, '✓ Richtig').click();
  await expect(b.locator('h1')).toHaveText('Du +1');
  await button(page, 'Nächster Song →').click();
  await b.reload();
  await expect(b.locator('.row').first()).toContainText('Ben (du)1');
  await button(a, 'BUZZ!').tap();
  await button(page, 'Teilrichtig').click();
  await button(b, 'Ich passe').tap();
  await expect(a.locator('h1')).toHaveText('Du +0,5');
  page.once('dialog', (d) => d.accept());
  await button(page, 'Spiel beenden').click();
  await expect(a.locator('h1')).toHaveText('Ben');
  await button(page, 'Neues Spiel').click();
  await expect(b.locator('h1')).toHaveText('Du bist dabei!');
  for (const p of [page, a, b])
    expect(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('simultaneous buzzes, tab closes mid-turn, automatic advance, rescan', async ({
  page,
  browser,
}) => {
  const url = await open(page);
  const a = await guest(browser, url, 'Alex');
  const b = await guest(browser, url, 'Blair');
  await button(page, 'Spiel starten').click();
  await Promise.all([a, b].map((p) => button(p, 'BUZZ!').click()));
  await expect(page.getByText('Platz 2', { exact: true })).toBeVisible();
  const first = (await page.locator('h1').innerText()).includes('Alex') ? a : b;
  const second = first === a ? b : a;
  await expect(second.locator('main')).toHaveClass('next');
  const replacement = await first.context().newPage();
  const name = await first.locator('header span').innerText();
  await first.close();
  await expect(second.locator('main')).toHaveClass('mine', { timeout: 30000 });
  await replacement.goto(url);
  await expect(replacement.locator('header span')).toHaveText(name);
  await expect(replacement.locator('main')).toHaveClass('other');
  await expect(page.locator('.row')).toHaveCount(2);
  await expect(page.getByText('2 online')).toBeVisible();
});

test('manual code, taken name, duplicate tab, host disappears and comes back', async ({
  page,
  browser,
}) => {
  const url = await open(page);
  const a = await guest(browser, url, 'Ada');
  const b = await browser.newPage();
  await b.goto('./');
  await b.getByLabel('Tischcode').fill(url.slice(-8).toLowerCase());
  await button(b, 'Beitreten').click();
  await b.getByLabel('Dein Name').fill(' ADA ');
  await button(b, 'Mitspielen').click();
  await expect(b.locator('output')).toContainText('Name vergeben');
  await button(b, 'Namen ändern').click();
  await b.getByLabel('Dein Name').fill('Ben');
  await button(b, 'Mitspielen').click();
  await expect(page.getByText('2 online')).toBeVisible();
  const duplicate = await a.context().newPage();
  await duplicate.goto(url);
  await expect(a.locator('output')).toContainText('anderen Tab');
  await expect(duplicate.locator('.scores')).toContainText('Ada (du)');
  await button(page, 'Spiel starten').click();
  await button(b, 'BUZZ!').click();
  await expect(page.locator('h1')).toHaveText('Ben rät gerade');
  await button(page, 'Startseite').click();
  await expect(b.locator('output')).toContainText('Host nicht erreichbar');
  await page.getByText(/fortsetzen/).click();
  await expect(page.getByText('2 online')).toBeVisible();
  await expect(b.locator('main')).toHaveClass('mine');
  await expect(page.locator('.row')).toHaveCount(2);
});

test('blocked storage keeps a playable in-memory session', async ({ page, browser }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw Error('disabled');
      },
    });
  });
  const url = await open(page);
  await expect(page.getByText(/Speichern blockiert/)).toBeVisible();
  const p = await guest(browser, url, 'EineSehrLangePerson');
  await button(page, 'Spiel starten').tap();
  await button(p, 'BUZZ!').tap();
  await expect(page.locator('h1')).toHaveText('EineSehrLangePerson rät gerade');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

test('Spotify PKCE, automatic pause and shared solution with mocked account', async ({
  page,
  browser,
}) => {
  const url = await open(page);
  const commands: string[] = [];
  await page.route('https://accounts.spotify.com/authorize?**', async (route) => {
    const params = new URL(route.request().url()).searchParams;
    expect(params.get('code_challenge_method')).toBe('S256');
    await route.fulfill({
      contentType: 'text/html',
      body: `<script>location.replace(${JSON.stringify(`${params.get('redirect_uri')}?code=demo&state=${params.get('state')}`)})</script>`,
    });
  });
  await page.route('https://accounts.spotify.com/api/token', (route) =>
    route.fulfill({ json: { access_token: 'test', expires_in: 3600 } })
  );
  let playing = false;
  let position = 25000;
  let track = 'Testtitel';
  let delay = 0;
  await page.route('https://api.spotify.com/**', (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    commands.push(path);
    if (path === '/v1/me/player') {
      if (delay && --delay === 0) track = 'Neuer Song';
      return route.fulfill({
        json: {
          device: { id: 'speaker', name: 'Box', is_active: true },
          progress_ms: position,
          is_playing: playing,
          item: {
            uri: `spotify:track:${track}`,
            name: track,
            duration_ms: 180000,
            artists: [{ name: 'Probe' }],
          },
        },
      });
    }
    expect(url.searchParams.get('device_id')).toBe('speaker');
    if (path.endsWith('/play')) playing = true;
    if (path.endsWith('/pause')) playing = false;
    if (path.endsWith('/seek')) position = Number(url.searchParams.get('position_ms'));
    if (path.endsWith('/next')) delay = 3;
    return route.fulfill({ status: 204 });
  });
  await page.getByText('Spotify steuern').click();
  await button(page, 'Spotify verbinden').click();
  await expect(page.getByText('Spotify · Box')).toBeVisible();
  const a = await guest(browser, url, 'Ada');
  await button(page, 'Spiel starten').click();
  await expect.poll(() => commands).toContain('/v1/me/player/play');
  await expect(page.getByText(/Position · 0:26/)).toBeVisible();
  await expect(page.getByText(/Position · 0:27/)).toBeVisible();
  await button(a, 'BUZZ!').tap();
  await expect(button(page, 'Abspielen')).toBeVisible();
  await expect(page.getByText(/Testtitel/)).toBeVisible();
  await expect(a.getByText(/Testtitel/)).toHaveCount(0);
  expect(commands).toContain('/v1/me/player/pause');
  await button(page, '+10 s').tap();
  await expect(page.getByText(/Position · 0:35/)).toBeVisible();
  await button(page, '−10 s').tap();
  await expect(page.getByText(/Position · 0:25/)).toBeVisible();
  await page.getByRole('slider').press('Home');
  await expect(page.getByText(/Position · 0:00/)).toBeVisible();
  await button(page, '✓ Richtig').click();
  await expect(a.locator('.song')).toHaveText('Testtitel · Probe');
  await page.getByRole('button', { name: /Letzten Song wiederholen/ }).click();
  await expect(button(page, 'Pause')).toBeVisible();
  expect(position).toBe(0);
  await expect(a.locator('h1')).toHaveText('Du +1');
  await button(page, 'Nächster Song →').click();
  await expect(a.locator('.song')).toHaveCount(0);
  await expect(page.locator('.player h3')).toHaveText('Neuer Song · Probe');
  expect(commands.filter((path) => path.endsWith('/next'))).toHaveLength(1);
  await page.reload();
  await expect(page.locator('.player h3')).toHaveText('Neuer Song · Probe');
  expect(commands.filter((path) => path.endsWith('/next'))).toHaveLength(1);
});

test('silent suspension during a turn and recovery without another scan', async ({
  browser,
  page,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'Page lifecycle control requires Chromium CDP');
  const url = await open(page);
  const a = await guest(browser, url, 'Ada');
  const b = await guest(browser, url, 'Ben');
  await button(page, 'Spiel starten').click();
  await button(a, 'BUZZ!').click();
  await button(b, 'Auch buzzern').click();
  await expect(b.locator('main')).toHaveClass('next');
  const session = await a.context().newCDPSession(a);
  await session.send('Debugger.enable');
  await session.send('Debugger.pause');
  try {
    await expect(page.getByText('1 online')).toBeVisible();
    await expect(b.locator('main')).toHaveClass('mine');
    await button(page, '✓ Richtig').click();
  } finally {
    await session.send('Debugger.resume');
  }
  await expect(a.locator('h1')).toHaveText('Ben +1');
  await expect(page.getByText('2 online')).toBeVisible();
  await expect(page.locator('.row')).toHaveCount(2);
});

test('profile, stationary buzzer, points target and manual reveal', async ({ page, browser }) => {
  const url = await open(page);
  const a = await guest(browser, url, 'Ada');
  const b = await guest(browser, url, 'Ben');
  await button(a, 'Profil ändern').tap();
  await a.getByLabel('Dein Name').fill('Ben');
  await expect(button(a, 'Speichern')).toBeDisabled();
  await a.getByLabel('Dein Name').fill('AlexanderMitLangemN');
  await button(a, '🐙').tap();
  await button(a, 'Speichern').tap();
  await expect(b.locator('.scores')).toContainText('🐙 AlexanderMitLangemN');
  await page.getByText(/Spieleinstellungen/).click();
  await page.getByLabel('Punkteziel').fill('0.5');
  await button(page, 'Speichern').click();
  await button(page, 'Spiel starten').click();
  const before = await button(b, 'BUZZ!').boundingBox();
  await button(a, 'BUZZ!').tap();
  expect(await button(b, 'Auch buzzern').boundingBox()).toEqual(before);
  await button(page, 'Teilrichtig').click();
  await button(b, 'Ich passe').tap();
  await expect(b.locator('h1')).toHaveText('AlexanderMitLangemN');
  await expect(a.getByText(/Gewonnen mit 0,5/)).toBeVisible();
  await page.getByText('Song manuell auflösen').click();
  await page.getByLabel('Songtitel').fill('Test');
  await page.getByLabel('Interpreten').fill('A, B');
  await button(page, 'Allen zeigen').click();
  await expect(b.locator('.song')).toHaveText('Test · A, B');
  await button(page, 'Neues Spiel').click();
  await expect(a.locator('.row b')).toHaveText(['0', '0']);
  await expect(a.locator('.scores')).toContainText('Ziel 0,5');
});

test('Spotify returns to the host in a fresh tab and consumes the login once', async ({
  page,
  context,
}) => {
  await open(page);
  const host = page.url();
  await page.route('https://accounts.spotify.com/authorize?**', (route) =>
    route.fulfill({ contentType: 'text/html', body: 'Spotify' })
  );
  await page.getByText('Spotify steuern').click();
  await button(page, 'Spotify verbinden').click();
  await page.waitForURL('https://accounts.spotify.com/authorize?**');
  const params = new URL(page.url()).searchParams;
  const callback = `${params.get('redirect_uri')}?code=demo&state=${params.get('state')}`;
  const fresh = await context.newPage();
  let requests = 0;
  await fresh.route('https://accounts.spotify.com/api/token', (route) => {
    requests++;
    return route.fulfill({ json: { access_token: 'test', expires_in: 3600 } });
  });
  await fresh.route('https://api.spotify.com/**', (route) => route.fulfill({ status: 204 }));
  await fresh.goto(callback);
  await expect(fresh).toHaveURL(host);
  await expect(button(fresh, 'Trennen')).toBeVisible();
  await fresh.goto(callback);
  await expect(fresh.getByText(/Spotify-Anmeldung abgelaufen/)).toBeVisible();
  expect(requests).toBe(1);
});
