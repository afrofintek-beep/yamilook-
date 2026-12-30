import { test, expect } from '@playwright/test';

const me = '11111111-1111-4111-8111-111111111111';
const peer = '22222222-2222-4222-8222-222222222222';
const chat = '33333333-3333-4333-8333-333333333333';
const name = 'Contacto com um nome muito longo para verificar os controlos';
const profile = (id: string) => ({ id, display_name: id === me ? 'Teste local' : name, username: 'teste', onboarding_completed: true, app_tour_completed: true, avatar_url: null });

// Synthetic API responses only. No real account or production writes.
async function mockAccount(page: import('@playwright/test').Page, paginate = false) {
  // Match the production Vercel rewrite for the second HTML entry.
  await page.route('**/papos-app/**', async route => {
    if (!route.request().isNavigationRequest()) return route.continue();
    const entry = await page.request.get('/papos-app/index.html');
    await route.fulfill({ response: entry });
  });
  await page.route('**/127.0.0.1:54321/**', async route => {
    const url = new URL(route.request().url());
    const table = url.pathname.split('/').pop();
    let data: unknown = [];
    if (table === 'user') data = { id: me, email: 'test@example.invalid' };
    if (table === 'profiles') data = profile(me);
    if (table === 'get_public_profiles_by_ids') data = [profile(me), profile(peer)];
    if (table === 'posts') data = Array.from({length: paginate ? (url.searchParams.has('created_at') ? 5 : 20) : 12}, (_, index) => { const i = index + (paginate && url.searchParams.has('created_at') ? 20 : 0); return ({id: `post-${i}`, user_id: peer, type: i === 1 ? 'photo' : 'text', content: `Publicação ${i} ` + 'UmaPalavraMuitoLonga'.repeat(12), media_urls: i === 1 ? ['/yamilook-logo.png'] : [], privacy: 'everyone', likes_count: 0, comments_count: 0, shares_count: 0, created_at: new Date().toISOString(), updated_at: new Date().toISOString()}); });
    if (table === 'public_profiles') data = url.searchParams.get('id')?.startsWith('eq.') ? profile(peer) : [profile(me), profile(peer)];
    if (table === 'conversation_participants') data = [me, peer].map(id => ({ conversation_id: chat, user_id: id, is_archived: false }));
    if (table === 'conversations') data = [{ id: chat, type: 'direct', created_at: new Date().toISOString(), updated_at: new Date().toISOString() }];
    await route.fulfill({ json: data });
  });
  await page.addInitScript(({ me }) => {
    localStorage.setItem('i18nextLng', 'pt');
    const session = JSON.stringify({ access_token: btoa('{}')+'.'+btoa(JSON.stringify({sub:me,exp:Math.floor(Date.now()/1000)+3600}))+'.signature', refresh_token: 'test-only', expires_at: Math.floor(Date.now()/1000)+3600, token_type: 'bearer', user: { id: me, email: 'test@example.invalid' } });
    // Older client versions preserve an explicit undefined storageKey.
    localStorage.setItem('undefined', session);
    localStorage.setItem('sb-127-auth-token', session);
    localStorage.setItem('sb-127-papos-auth-token', session);
  }, { me });
}


test('feed adapts across mobile, tablet, desktop and rotation without losing scroll access', async ({ page }) => {
  await mockAccount(page);
  await page.goto('/muxi');
  await expect(page.locator('article').first()).toBeVisible();
  const nav = page.getByRole('navigation', {name: 'Navegação principal'});
  const main = page.locator('main');
  for (const size of [{width:320,height:568},{width:390,height:844},{width:844,height:390},{width:768,height:1024},{width:1024,height:768},{width:1280,height:800},{width:1440,height:900},{width:1920,height:1080},{width:390,height:844}]) {
    await page.setViewportSize(size);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    const m = await main.boundingBox();
    const n = await nav.boundingBox();
    expect(m!.width).toBeLessThanOrEqual(size.width >= 1024 ? 776 : 680);
    expect(m!.x).toBeGreaterThanOrEqual(0);
    expect(m!.x + m!.width).toBeLessThanOrEqual(size.width);
    if (size.width >= 1024) {
      expect(n!.x + n!.width).toBeLessThanOrEqual(m!.x);
    } else {
      expect(Math.round(n!.y + n!.height)).toBe(size.height);
    }
    if (size.width >= 1280) await expect(page.getByRole('complementary', {name:'Na tua banda'})).toBeVisible();
    else await expect(page.getByRole('complementary', {name:'Na tua banda'})).toBeHidden();
    const viewport = page.locator('.feed-shell > [dir] > [data-radix-scroll-area-viewport]');
    await viewport.evaluate(el => {el.scrollTop = el.scrollHeight;});
    await expect(page.locator('article').last()).toBeInViewport();
    await expect(page.locator('header')).toBeInViewport();
    await viewport.evaluate(el => {el.scrollTop = 0;});
    if (size.width === 320 || size.width === 1440) await page.screenshot({path: test.info().outputPath(`feed-${size.width}.png`)});
  }
  await page.getByRole('button', {name: 'Criar publicação', exact: true}).click();
  const composer = page.getByRole('dialog');
  await expect(composer).toBeVisible();
  // Regression: a portrait photo must not push the Publish action off-screen.
  await page.setViewportSize({ width: 390, height: 844 });
  await composer.locator('input[type="file"]').setInputFiles({
    name: 'portrait.png',
    mimeType: 'image/png',
    buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/nN8AAAAASUVORK5CYII=', 'base64'),
  });
  await expect(composer.getByTestId('muxi-photo-preview')).toBeVisible();
  const publish = composer.getByTestId('muxi-publish-button');
  await expect(publish).toBeEnabled();
  await expect(publish).toBeInViewport();
});


test('optional editors are not requested during feed startup, but open on demand', async ({ page }) => {
  await mockAccount(page);
  const optionalModules: string[] = [];
  page.on('request', request => {
    const path = new URL(request.url()).pathname;
    if (/(?:CreatePostSheet|CommentsSheet|EditPostSheet|ReportContentSheet)(?:[.-]|\/)/.test(path)) {
      // In test assertions only; never export request paths in the device report.
      optionalModules.push(path);
    }
  });
  await page.goto('/muxi');
  await expect(page.locator('article')).toHaveCount(12);
  await page.waitForLoadState('networkidle');
  expect(optionalModules).toEqual([]);
  await page.getByRole('button', { name: 'Criar publicação', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  expect(optionalModules.some(name => name.includes('CreatePostSheet'))).toBe(true);
});

test('status viewer, status editor and sponsored-card code stays off the startup path', async ({ page }) => {
  await mockAccount(page);
  const requests: string[] = [];
  page.on('request', req => {
    const filename = new URL(req.url()).pathname.split('/').pop() || '';
    // Vite dev serves .tsx sources; production serves hashed .js chunks.
    if (/^(?:StatusViewer|CreateStatusSheet|SponsoredPostCard)(?:\.(?:tsx?|jsx?)|-[^.]+\.js)$/.test(filename)) {
      requests.push(filename);
    }
  });
  await page.goto('/muxi');
  await expect(page.locator('article')).toHaveCount(12);
  await expect(page.getByTestId('my-status')).toBeVisible();
  await page.waitForLoadState('networkidle');
  expect(requests).toEqual([]);
  await page.getByTestId('my-status').locator('button').first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
  expect(requests.some(f => f.startsWith('CreateStatusSheet'))).toBe(true);
  expect(requests.some(f => f.startsWith('StatusViewer'))).toBe(false);
});

test('feed does not download full call history when only displaying publications', async ({ page }) => {
  let historyReads = 0;
  page.on('request', request => {
    const url = new URL(request.url());
    if (url.pathname === '/rest/v1/call_participants'
      && url.searchParams.get('limit') === '50') historyReads++;
  });
  await mockAccount(page);
  await page.goto('/muxi');
  await expect(page.locator('article')).toHaveCount(12);
  await page.waitForLoadState('networkidle');
  expect(historyReads).toBe(0);
});

test('feed requests stay bounded as multiple posts mount', async ({ page }) => {
  let requests = 0;
  let discoveryRequests = 0;
  page.on('request', request => {
    const url = new URL(request.url());
    if (url.pathname === '/rest/v1/posts') {
      requests++;
      if (url.searchParams.get('order') === 'likes_count.desc') discoveryRequests++;
    }
  });
  await mockAccount(page);
  await page.goto('/muxi');
  await expect(page.locator('article')).toHaveCount(12);
  await page.waitForLoadState('networkidle');
  console.log(`Post collection requests for 12 cards: ${requests}`);
  // React StrictMode mounts the single page owner twice in development;
  // each owner loads only the feed. Cards and closed sheets add none.
  expect(requests).toBeLessThanOrEqual(2);
  expect(discoveryRequests).toBe(0);
});

test('feed remains readable while advertisements are still loading', async ({ page }) => {
  await mockAccount(page);
  let releaseAds!: () => void;
  const pendingAds = new Promise<void>(resolve => { releaseAds = resolve; });
  let advertisingRequests = 0;
  await page.route('**/rest/v1/advertisements*', async route => {
    advertisingRequests++;
    await pendingAds;
    await route.fulfill({json: []});
  });
  try {
    await page.goto('/muxi');
    await expect(page.locator('article').first()).toBeVisible({timeout: 3000});
  } finally {
    releaseAds();
  }
  await page.waitForLoadState('networkidle');
  expect(advertisingRequests).toBe(1);
});

test('feed renders without waiting for slower reaction and bookmark metadata', async ({ page }) => {
  await mockAccount(page);
  let unblock!: () => void;
  const blocked = new Promise<void>(resolve => { unblock = resolve; });
  await page.route('**/rest/v1/post_likes*', async route => {
    await blocked;
    await route.fulfill({ json: [] });
  });
  await page.route('**/rest/v1/saved_posts*', async route => {
    await blocked;
    await route.fulfill({ json: [] });
  });
  try {
    await page.goto('/muxi');
    await expect(page.locator('article').first()).toBeVisible({timeout: 4000});
    await expect(page.locator('article')).toHaveCount(12);
  } finally {
    unblock();
  }
});

test('failed first page offers retry and recovers without a permanent loading spinner', async ({ page }) => {
  await mockAccount(page);
  let allowPosts = false;
  await page.route('**/rest/v1/posts*', async route => {
    if (allowPosts) return route.fallback();
    await route.fulfill({status: 400, json: {code: 'PGRST100', message: 'Simulated query failure'}});
  });
  await page.goto('/muxi');
  const error = page.getByRole('alert').filter({hasText: 'Não foi possível atualizar'});
  await expect(error).toBeVisible();
  allowPosts = true;
  await error.getByRole('button', {name: 'Repetir'}).click();
  await expect(page.locator('article')).toHaveCount(12);
  await expect(error).toHaveCount(0);
});

test('pagination error allows a manual retry without automatic request storms', async ({ page }) => {
  await mockAccount(page, true);
  let allowMore = false;
  let pageRequests = 0;
  await page.route('**/rest/v1/posts*', async route => {
    if (!new URL(route.request().url()).searchParams.has('created_at')) return route.fallback();
    pageRequests++;
    if (allowMore) return route.fallback();
    await route.fulfill({status: 400, json: {code: 'PGRST100', message: 'Simulated query failure'}});
  });
  await page.goto('/muxi');
  await expect(page.locator('article')).toHaveCount(20);
  await page.locator('.feed-scroll > [data-radix-scroll-area-viewport]').evaluate(el => { el.scrollTop = el.scrollHeight; });
  const error = page.getByRole('alert').filter({hasText: 'Não foi possível carregar mais'});
  await expect(error).toBeVisible();
  expect(pageRequests).toBe(1);
  allowMore = true;
  await error.getByRole('button', {name: 'Repetir'}).click();
  await expect(page.locator('article')).toHaveCount(25);
});

for (const width of [390, 1440]) {
  test(`pagination appends once and stops at the final page at ${width}px`, async ({ page }) => {
    await page.setViewportSize({width, height: 844});
    await mockAccount(page, true);
    let nextPages = 0;
    page.on('request', request => {
      const url = new URL(request.url());
      if (url.pathname === '/rest/v1/posts' && url.searchParams.has('created_at')) nextPages++;
    });
    await page.goto('/muxi');
    await expect(page.locator('article')).toHaveCount(20);
    const viewport = page.locator('.feed-scroll > [data-radix-scroll-area-viewport]');
    await viewport.evaluate(el => { el.scrollTop = el.scrollHeight; });
    await expect(page.locator('article')).toHaveCount(25);
    await viewport.evaluate(el => { el.scrollTop = el.scrollHeight; });
    await expect(page.locator('article').last()).toBeInViewport();
    await page.waitForLoadState('networkidle');
    expect(nextPages).toBe(1);
  });
}


test('opt-in device report downloads sanitized timings without breaking mobile layout', async ({ page }) => {
  await page.setViewportSize({width: 390, height: 844});
  await mockAccount(page);
  await page.goto('/muxi');
  await expect(page.locator('article')).toHaveCount(12);
  await expect(page.getByRole('complementary', {name: 'Diagnóstico do feed'})).toHaveCount(0);
  await page.goto('/muxi?diagnostico=1');
  await expect(page.locator('article')).toHaveCount(12);
  await expect(page.getByRole('button', {name: 'Terminar recolha'})).toBeVisible();
  await page.getByRole('button', {name: 'Terminar recolha'}).click();
  const pending = page.waitForEvent('download');
  await page.getByRole('button', {name: 'Guardar relatório'}).click();
  const download = await pending;
  const stream = await download.createReadStream();
  let raw = '';
  for await (const chunk of stream!) raw += chunk.toString();
  const report = JSON.parse(raw);
  expect(report.viewport.width).toBe(390);
  expect(report.version).toBe(3);
  expect(report.resourceCategories).toBeDefined();
  expect(report.resourcesByFiveSeconds).toBeDefined();
  expect(report.oversizedImageCount).toBeGreaterThanOrEqual(0);
  expect(report.imageDeliveryModes).toBeDefined();
  expect(Object.keys(report.imageDeliveryModes).sort()).toEqual(['fallback', 'original', 'unknown', 'variant']);
  expect(report.pixelRatio).toBeGreaterThan(0);
  expect(report.pendingImageCount).toBeGreaterThanOrEqual(0);
  expect(report.largestHundredMsBurst).toBeGreaterThanOrEqual(0);
  expect(report.peakHundredMsCategories).toBeDefined();
  expect(Object.values(report.peakHundredMsCategories).reduce((sum: number, n) => sum + Number(n), 0)).toBe(report.largestHundredMsBurst);
  expect(report.peakHundredMsStart).toBeGreaterThanOrEqual(0);
  expect(report.articles.atEnd).toBe(12);
  expect(report.firstArticleObservedMsAfterObserver).not.toBeNull();
  expect(report.resources.some((r: {category: string}) => r.category === 'api:posts')).toBe(true);
  expect(raw).not.toContain(me);
  expect(raw).not.toContain(peer);
  expect(raw).not.toContain('http');
  expect(raw).not.toContain('Publicação');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('desktop preserves the reading position and loaded pages after renewing the session', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockAccount(page, true);
  let firstPageReads = 0;
  page.on('request', request => {
    const url = new URL(request.url());
    if (url.pathname === '/rest/v1/posts' && !url.searchParams.has('created_at')) firstPageReads++;
  });
  await page.goto('/muxi');
  await expect(page.locator('article')).toHaveCount(20);
  const viewport = page.locator('.feed-scroll > [data-radix-scroll-area-viewport]');
  await viewport.evaluate(el => { el.scrollTop = el.scrollHeight; });
  await expect(page.locator('article')).toHaveCount(25);
  await page.locator('article').nth(22).scrollIntoViewIfNeeded();
  await page.waitForLoadState('networkidle');
  const scrollBefore = await viewport.evaluate(el => el.scrollTop);
  const readsBefore = firstPageReads;
  expect(scrollBefore).toBeGreaterThan(1000);
  await page.route('**/auth/v1/token*', async route => {
    await route.fulfill({ json: {
      access_token: btoa('{}') + '.' + btoa(JSON.stringify({ sub: me, exp: Math.floor(Date.now() / 1000) + 7200 })) + '.signature',
      refresh_token: 'renewed-test-only', expires_in: 7200, token_type: 'bearer',
      user: { id: me, email: 'test@example.invalid' },
    } });
  });
  // Exercise the real auth provider and TOKEN_REFRESHED callback using mock API data.
  await page.evaluate(async () => {
    const modulePath = '/src/integrations/supabase/client.ts';
    const { supabase } = await import(/* @vite-ignore */ modulePath);
    const { error } = await supabase.auth.refreshSession();
    if (error) throw error;
  });
  await page.waitForLoadState('networkidle');
  await expect(page.locator('article')).toHaveCount(25);
  await expect(page.locator('article').nth(22)).toBeInViewport();
  expect(Math.abs(await viewport.evaluate(el => el.scrollTop) - scrollBefore)).toBeLessThanOrEqual(2);
  expect(firstPageReads).toBe(readsBefore);
});

for (const width of [1024, 1280, 1440, 2048]) {
  test('Muxi header keeps the desktop frame at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await mockAccount(page);
    await page.goto('/muxi');
    const header = page.locator('.feed-shell > header');
    const column = page.locator('.feed-column');
    const rail = page.locator('.feed-right-rail');
    const menu = page.locator('.feed-primary-nav');
    await expect(menu).toBeVisible();
    const measure = async () => {
      const bounds = await Promise.all([header, menu, column, rail].map(el => el.boundingBox()));
      return bounds.map(box => box && [box.x, box.y, box.width]);
    };
    const baseline = await measure();
    expect(Boolean(baseline[3])).toBe(width >= 1280);
    const center = baseline[2]!;
    for (const trigger of [
      header.getByRole('button', { name: 'Criar publicação' }),
      header.getByRole('button', { name: /Pesquisar/ }),
    ]) {
      await trigger.click();
      const sheet = page.locator('[role="dialog"].muxi-panel');
      await expect(sheet).toBeVisible();
      await expect.poll(async () => {
        const box = await sheet.boundingBox();
        return box && [box.x, box.width];
      }).toEqual([center[0], center[2]]);
      await page.keyboard.press('Escape');
      await expect(sheet).toBeHidden();
    }
    for (const [icon, path] of [['.lucide-radio', '/live'], ['.lucide-bell', '/notifications'], ['[aria-label="Abrir conversas"]', '/papos']]) {
      await header.locator(icon).click();
      await expect(page).toHaveURL(url => url.pathname === path);
      await expect(page.locator('.muxi-content')).toBeVisible();
      await expect(page.locator('.app-bottom-nav:visible')).toHaveCount(1);
      await expect.poll(measure).toEqual(baseline);
    }
    await menu.locator('a[href="/muxi"]').click();
    await expect(page.locator('.feed-stories')).toBeVisible();
    await expect.poll(measure).toEqual(baseline);
  });
}

test('desktop Muxi keeps its header visible during feed and document scroll', async ({ page }) => {
  await page.setViewportSize({width: 1440, height: 800});
  await mockAccount(page);
  await page.goto('/muxi');
  await expect(page.locator('article').first()).toBeVisible();
  const header = page.locator('.feed-shell > header');
  const viewport = page.locator('.feed-scroll > [data-radix-scroll-area-viewport]');
  const stories = page.locator('.feed-stories');
  await expect(stories.getByTestId('my-status')).toBeVisible();
  const top = (await stories.boundingBox())!.y;
  await page.addStyleTag({ content: 'body { min-height: 200vh; }' });
  await page.evaluate(() => window.scrollTo(0, 320));
  await viewport.evaluate(el => { el.scrollTop = 650; });
  expect(await viewport.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
  await expect.poll(async () => (await stories.boundingBox())?.y).toBe(top);
  await expect(stories.getByTestId('my-status')).toBeInViewport();
  await expect(stories.getByText('Banda ao vivo')).toBeInViewport();
  await expect.poll(async () => (await header.boundingBox())?.y).toBe(0);
  await expect(header.getByRole('button', { name: 'Criar publicação' })).toBeInViewport();
});

test('desktop modes preserve the mounted section and reset on navigation', async ({page}) => {
  await mockAccount(page);
  await page.setViewportSize({width:1440,height:900});
  await page.goto('/muxi');
  const expand = page.locator('[data-mode="expand"]');
  const full = page.locator('[data-mode="full"]');
  const nav = page.locator('.feed-primary-nav');
  const rail = page.locator('.feed-right-rail');
  await expect(rail).toBeVisible();
  await expect(full).toHaveCount(0);
  await expand.click();
  await expect(rail).toBeHidden();
  await nav.locator('a[href="/papos"]').click();
  await expect(rail).toBeVisible();
  const content = page.locator('.muxi-content');
  await content.evaluate(el => el.setAttribute('data-same', 'yes'));
  await expand.click();
  await full.click();
  await expect(nav).toBeHidden();
  await expect(full).toBeVisible();
  await expect.poll(async () => (await content.boundingBox())?.width).toBe(1440);
  await page.keyboard.press('Escape');
  await expect(nav).toBeVisible();
  await expect(rail).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(rail).toBeVisible();
  await expect(content).toHaveAttribute('data-same','yes');
  await full.click();
  await page.goBack();
  await expect(rail).toBeVisible();
  await expect(nav).toBeVisible();
});
