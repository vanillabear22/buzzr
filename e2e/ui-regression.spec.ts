import { expect, test, type Browser, type BrowserContext, type Locator, type Page } from '@playwright/test';
import { boardPrices, boardQuestionText, boardRound, boardThemes, makeBoardPack } from './pack.ts';

interface Size { width: number; height: number }

const tvSizes: Size[] = [{ width: 1920, height: 1080 }, { width: 1366, height: 768 }, { width: 1280, height: 720 }];
const hostSizes: Size[] = [{ width: 1440, height: 900 }, { width: 1024, height: 768 }];
const phoneSizes: Size[] = [{ width: 390, height: 844 }, { width: 360, height: 640 }];

const label = (size: Size) => `${size.width}×${size.height}`;

/** Ошибки консоли, исключения страницы и HTTP-ответы 4xx/5xx (в том числе 404 favicon). */
function watchProblems(page: Page, name: string, problems: string[]): void {
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(`${name}: console: ${message.text()}`);
  });
  page.on('pageerror', (error) => problems.push(`${name}: pageerror: ${error.message}`));
  page.on('response', (response) => {
    if (response.status() >= 400) problems.push(`${name}: ${response.status()} ${response.url()}`);
  });
}

interface Box { scrollHeight: number; clientHeight: number; scrollWidth: number; clientWidth: number }

async function noOverflow(target: Locator, axis: 'x' | 'y'): Promise<void> {
  const [scroll, client] = await target.evaluate((element: Box, vertical: boolean) => (
    vertical ? [element.scrollHeight, element.clientHeight] : [element.scrollWidth, element.clientWidth]
  ), axis === 'y');
  expect(scroll, `scroll ${axis === 'y' ? 'Height' : 'Width'} <= client`).toBeLessThanOrEqual(client ?? 0);
}

const documentOf = (page: Page) => page.locator('html');

interface Room {
  host: Page;
  tv: Page;
  phone: Page;
  problems: string[];
}

/** Комната с пакетом 6×5, общим экраном, одним игроком; игра ещё не начата. */
async function openRoom(browser: Browser, baseURL: string | undefined, contexts: BrowserContext[], sizes: { tv: Size; host: Size; phone: Size }): Promise<Room> {
  const problems: string[] = [];
  const open = async (viewport: Size, name: string) => {
    const context = await browser.newContext({ baseURL, viewport });
    contexts.push(context);
    const page = await context.newPage();
    watchProblems(page, name, problems);
    return page;
  };
  const host = await open(sizes.host, 'host');
  const tv = await open(sizes.tv, 'tv');
  const phone = await open(sizes.phone, 'phone');

  await host.goto('/');
  await host.getByRole('link', { name: 'Создать комнату' }).click();
  const screenLink = host.getByRole('link', { name: 'Открыть экран' });
  await expect(screenLink).toHaveAttribute('href', /^http:\/\/.+\/screen\/[A-Z0-9]{4}\?key=[A-Z0-9]{8}$/);
  const screenUrl = new URL((await screenLink.getAttribute('href')) ?? '');
  const screenPath = screenUrl.pathname + screenUrl.search;
  await tv.goto(screenPath);
  await host.getByLabel('Файл пакета .siq').setInputFiles(makeBoardPack());
  await expect(tv.getByRole('heading', { name: 'Большое табло' })).toBeVisible();

  await phone.goto(screenUrl.pathname.replace('/screen/', '/join/'));
  await phone.getByLabel('Как вас зовут?').fill('Аня');
  await phone.getByRole('button', { name: 'Войти' }).click();
  await expect(phone.getByRole('heading', { name: 'Аня' })).toBeVisible();
  await expect(tv.getByText('Аня', { exact: true })).toBeVisible();
  return { host, tv, phone, problems };
}

async function startRound(room: Room): Promise<void> {
  await room.host.getByRole('button', { name: 'Начать игру' }).click();
  await expect(room.tv.getByRole('heading', { name: boardRound })).toBeVisible();
  await room.host.getByRole('button', { name: /^Начать раунд/ }).click();
  await expect(room.tv.getByRole('region', { name: `Табло: ${boardRound}` })).toBeVisible();
}

async function pickFirst(room: Room): Promise<void> {
  const theme = boardThemes[0];
  const price = boardPrices[0];
  await room.host.getByRole('button', { name: `${theme}, ${price}`, exact: true }).click();
  await expect(room.tv.getByText(boardQuestionText(0, price), { exact: true })).toBeVisible();
}

async function withRoom(
  browser: Browser,
  baseURL: string | undefined,
  sizes: { tv: Size; host: Size; phone: Size },
  run: (room: Room) => Promise<void>,
): Promise<void> {
  const contexts: BrowserContext[] = [];
  try {
    const room = await openRoom(browser, baseURL, contexts, sizes);
    await run(room);
    expect(room.problems, 'ошибки консоли и HTTP').toEqual([]);
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
  }
}

const defaults = { tv: tvSizes[0] as Size, host: hostSizes[0] as Size, phone: phoneSizes[0] as Size };

for (const tv of tvSizes) {
  test(`общий экран ${label(tv)}: табло 6×5 без скролла`, async ({ browser, baseURL }) => {
    await withRoom(browser, baseURL, { ...defaults, tv }, async (room) => {
      await startRound(room);
      const board = room.tv.getByRole('region', { name: `Табло: ${boardRound}` });
      await expect(board.getByRole('heading', { level: 2 })).toHaveCount(boardThemes.length);
      await noOverflow(board, 'y');
      await noOverflow(board.locator(':scope > div'), 'y');
      await noOverflow(documentOf(room.tv), 'y');
      await noOverflow(documentOf(room.tv), 'x');
      // последняя строка табло целиком внутри окна
      const last = await board.locator(':scope > div > div').last().boundingBox();
      expect(last && last.y + last.height).toBeLessThanOrEqual(tv.height);

      await pickFirst(room);
      await noOverflow(documentOf(room.tv), 'y');
    });
  });
}

for (const host of hostSizes) {
  test(`пульт ${label(host)}: карточка вопроса не сжата колонкой счёта`, async ({ browser, baseURL }) => {
    await withRoom(browser, baseURL, { ...defaults, host }, async (room) => {
      await startRound(room);
      await noOverflow(documentOf(room.host), 'x');
      await pickFirst(room);
      await expect(room.host.getByRole('region', { name: 'Ответ' })).toBeVisible();
      const card = room.host.locator('[data-slot="card"]').filter({ has: room.host.getByRole('region', { name: 'Вопрос' }) });
      const scores = room.host.getByRole('list', { name: /счёт/i }).first();
      const box = await card.boundingBox();
      expect(box?.width ?? 0).toBeGreaterThanOrEqual(host.width >= 1280 ? 700 : 560);
      if (await scores.count()) {
        const scoreBox = await scores.boundingBox();
        expect(scoreBox && box && scoreBox.x + scoreBox.width <= host.width + 1).toBe(true);
      }
      await noOverflow(documentOf(room.host), 'x');
    });
  });
}

for (const phone of phoneSizes) {
  test(`телефон ${label(phone)}: нет горизонтального скролла`, async ({ browser, baseURL }) => {
    await withRoom(browser, baseURL, { ...defaults, phone }, async (room) => {
      await noOverflow(documentOf(room.phone), 'x'); // лобби
      await startRound(room);
      await expect(room.phone.getByRole('heading', { name: 'Ваш ход' })).toBeVisible();
      await noOverflow(documentOf(room.phone), 'x'); // табло выбора
      await pickFirst(room);
      await expect(room.phone.getByText(boardQuestionText(0, boardPrices[0]), { exact: true })).toBeVisible();
      await noOverflow(documentOf(room.phone), 'x'); // вопрос
      await room.host.getByRole('button', { name: /^Открыть кнопки/ }).click();
      await expect(room.phone.getByRole('button', { name: 'Жми' })).toBeVisible();
      await noOverflow(documentOf(room.phone), 'x');
    });
  });
}
