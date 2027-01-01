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
  const qr = page.locator('main > .invite svg');
  await expect(qr).toBeInViewport({ ratio: 1 });
  const png = PNG.sync.read(await qr.screenshot());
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

test('@smoke QR, late join, turns, player and host refresh, scoring and rematch', async ({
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
  const name = first === a ? 'Alex' : 'Blair';
  await first.close();
  await expect(second.locator('main')).toHaveClass('mine', { timeout: 30000 });
  await replacement.goto(url);
  await expect(replacement.locator('.scores')).toContainText(`${name} (du)`);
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

test('@smoke Spotify PKCE, automatic pause and shared solution with mocked account', async ({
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
  let track = 'Probesong';
  let delay = 0;
  await page.route('https://api.spotify.com/**', (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    commands.push(path);
    if (path === '/v1/me/player') {
      if (delay && --delay === 0) track = track === 'Probesong' ? 'Testtitel' : 'Neuer Song';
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
  await button(page, 'Spotify verbinden').click();
  await expect(page.getByText('✓ Spotify verbunden · Box')).toBeVisible();
  await expect(page.locator('.player h3')).toHaveText('Probesong · Probe');
  await button(page, 'Abspielen').click();
  await button(page, 'Pause').click();
  await expect(button(page, 'Abspielen')).toBeEnabled();
  await page.getByRole('slider').press('Home');
  await expect(page.getByText(/Position · 0:00/)).toBeVisible();
  expect(commands).not.toContain('/v1/me/player/next');
  position = 25000;
  commands.length = 0;
  const a = await guest(browser, url, 'Ada');
  await button(page, 'Spiel starten').click();
  await expect(page.locator('.player h3')).toHaveText('Testtitel · Probe');
  expect(commands.filter((path) => path.endsWith('/next'))).toHaveLength(1);
  expect(commands.indexOf('/v1/me/player/next')).toBeLessThan(
    commands.indexOf('/v1/me/player/play')
  );
  await expect(page.getByText(/Position · 0:26/)).toBeVisible();
  await expect(page.getByText(/Position · 0:27/)).toBeVisible();
  const player = page.locator('.player');
  await player.evaluate((element) => {
    const observer = new MutationObserver(() => {
      if (
        !element.querySelector('h3') ||
        element.textContent?.includes('Wiedergabe wird abgeglichen')
      )
        element.setAttribute('data-interrupted', 'true');
    });
    observer.observe(element, { childList: true, subtree: true, characterData: true });
  });
  await button(a, 'BUZZ!').tap();
  await expect(button(page, 'Abspielen')).toBeVisible();
  await expect(page.getByText(/Testtitel/)).toBeVisible();
  await expect(a.getByText(/Testtitel/)).toHaveCount(0);
  expect(commands).toContain('/v1/me/player/pause');
  await expect(player).not.toHaveAttribute('data-interrupted', 'true');
  await page.getByRole('slider').press('Home');
  await expect(page.getByText(/Position · 0:00/)).toBeVisible();
  await button(page, '✓ Richtig').click();
  await expect(a.locator('.song')).toHaveText('Testtitel · Probe');
  await expect(page.getByText('Testtitel · Probe', { exact: true })).toHaveCount(1);
  await expect(page.locator('.player h3')).toHaveText('Testtitel · Probe');
  await page.getByRole('button', { name: /Letzten Song wiederholen/ }).click();
  await expect(button(page, 'Pause')).toBeVisible();
  expect(position).toBe(0);
  await expect(a.locator('h1')).toHaveText('Du +1');
  await button(page, 'Nächster Song →').click();
  await expect(page.getByText(/Wiedergabe wird abgeglichen/)).toBeVisible();
  await expect(page.locator('.player h3')).toBeVisible();
  await expect(a.locator('.song')).toHaveCount(0);
  await expect(page.locator('.player h3')).toHaveText('Neuer Song · Probe');
  expect(commands.filter((path) => path.endsWith('/next'))).toHaveLength(2);
  await page.reload();
  await expect(page.locator('.player h3')).toHaveText('Neuer Song · Probe');
  expect(commands.filter((path) => path.endsWith('/next'))).toHaveLength(2);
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
  await button(a, 'Einstellungen').tap();
  await a.getByText('Mitspieler einladen', { exact: true }).click();
  await expect(a.locator('.invite svg')).toBeVisible();
  await expect(a.locator('.invite h2')).toHaveText(url.slice(-8));
  await a.getByText('Mitspieler einladen', { exact: true }).click();
  await a.getByLabel('Dein Name').fill('Ben');
  await expect(button(a, 'Speichern')).toHaveCount(0);
  await expect(a.getByText('Name schon vergeben.')).toBeVisible();
  await button(a, '🐙').tap();
  await expect(b.locator('.scores')).toContainText('🐙 Ada');
  await a.getByLabel('Dein Name').fill('AlexanderMitLangemN');

  await expect(b.locator('.scores')).toContainText('🐙 AlexanderMitLangemN');
  await button(a, 'Schließen').tap();
  await button(page, 'Einstellungen').click();
  await expect(button(page, 'Speichern')).toHaveCount(0);
  const target = page.getByLabel('Punkteziel');
  await target.fill('10');
  await expect(b.locator('.scores')).toContainText('Ziel 10');
  await target.fill('');
  await expect(b.locator('.scores')).not.toContainText('Ziel');
  await target.fill('0,5');
  await expect(b.locator('.scores')).toContainText('Ziel 0,5');
  await button(page, 'Schließen').click();
  await button(page, 'Spiel starten').click();
  for (const view of [page, a, b]) {
    await expect(view.locator('.scores h3 small')).toHaveText('2 online · Ziel 0,5');
  }
  const before = await button(b, 'BUZZ!').boundingBox();
  await button(a, 'BUZZ!').tap();
  expect(await button(b, 'Auch buzzern').boundingBox()).toEqual(before);
  await button(page, 'Teilrichtig').click();
  await button(b, 'Ich passe').tap();
  await expect(b.locator('h1')).toHaveText('AlexanderMitLangemN');
  await expect(a.getByText('Du hast gewonnen!')).toBeVisible();
  await expect(a.locator('.place-1')).toContainText('AlexanderMitLangemN');
  await expect(a.locator('.place-2')).toContainText('Ben');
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

test('podium ranks three players and groups tied winners', async ({ page, browser }) => {
  const url = await open(page);
  const a = await guest(browser, url, 'Ada');
  const b = await guest(browser, url, 'Ben');
  const c = await guest(browser, url, 'Carla');
  await button(page, 'Spiel starten').click();
  await button(b, 'BUZZ!').click();
  await button(page, 'Teilrichtig').click();
  await button(page, 'Runde auflösen').click();
  await button(page, 'Nächster Song →').click();
  await button(a, 'BUZZ!').click();
  await button(page, '✓ Richtig').click();
  page.once('dialog', (d) => d.accept());
  await button(page, 'Spiel beenden').click();
  await expect(c.locator('.place-1')).toContainText('Ada');
  await expect(c.locator('.place-2')).toContainText('Ben');
  await expect(c.locator('.place-3')).toContainText('Carla');
  await button(page, 'Neues Spiel').click();
  await button(page, 'Spiel starten').click();
  page.once('dialog', (d) => d.accept());
  await button(page, 'Spiel beenden').click();
  await expect(a.locator('.champion strong')).toHaveText('Gemeinsamer Sieg');
  await expect(a.locator('.place-1 div')).toHaveCount(3);
  await expect(a.locator('.podium li')).toHaveCount(1);
});

test('selected sound plays locally on press before sending a second-place buzz', async ({
  page,
  browser,
}) => {
  const url = await open(page);
  const a = await guest(browser, url, 'Ada');
  const b = await guest(browser, url, 'Ben');
  await b.addInitScript(() => {
    HTMLMediaElement.prototype.play = async function () {
      document.body.dataset.events =
        (document.body.dataset.events || '') + this.src.split('/').pop();
    };
    const send = RTCDataChannel.prototype.send;
    RTCDataChannel.prototype.send = function (this: RTCDataChannel, data: unknown) {
      const message = ArrayBuffer.isView(data) ? new TextDecoder().decode(data) : data;
      if (typeof message === 'string' && message.includes('"buzz"'))
        document.body.dataset.events += ':sent';
      Reflect.apply(send, this, [data]);
    } as typeof send;
  });
  await b.reload();
  await button(b, 'Einstellungen').click();
  await b.getByLabel('Buzzerton').selectOption({ label: 'Monster' });
  await button(b, 'Anhören').click();
  await expect(b.locator('body')).toHaveAttribute('data-events', /monster/);
  await b.reload();
  await button(b, 'Einstellungen').click();
  await expect(b.getByLabel('Buzzerton')).toHaveValue(/monster/);
  await button(b, 'Schließen').click();
  await button(page, 'Spiel starten').click();
  await button(a, 'BUZZ!').click();
  const box = await button(b, 'Auch buzzern').boundingBox();
  if (!box) throw Error('Buzzer missing');
  await b.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await b.mouse.down();
  await expect(b.locator('body')).toHaveAttribute('data-events', /^scary-monster-.*\.mp3:sent$/);
  await expect(b.locator('main')).toHaveClass('next');
  await b.mouse.up();
});
