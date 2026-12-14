/**
 * Тестовая комната для `pnpm dev`: пульт, общий экран и игроки — в отдельных окнах Chromium.
 * Каждое окно — свой контекст браузера со своим хранилищем, то есть отдельное «устройство». Приложение не меняется:
 * скрипт проходит обычный вход через интерфейс, как человек.
 *
 * Запуск рядом с `pnpm dev`: `pnpm dev:room [число игроков, по умолчанию 3]`. Окно «Тестовая комната» добавляет игроков;
 * закрыли его — закрылись все окна.
 */
import { chromium, devices, type Page, type ViewportSize } from '@playwright/test';
import { makeTestPack } from './pack.ts';

const BASE = process.env['DEV_ROOM_URL'] ?? 'http://localhost:5173';
const NAMES = ['Аня', 'Боря', 'Вика', 'Гоша', 'Даша', 'Егор', 'Женя', 'Зоя'];
const initialPlayers = Math.min(NAMES.length, Math.max(0, Number(process.argv[2] ?? 3) || 0));

const browser = await chromium.launch({ headless: false });

async function open(options: { viewport: ViewportSize } | (typeof devices)[string]): Promise<Page> {
  const context = await browser.newContext({ ...options, baseURL: BASE });
  return context.newPage();
}

/** `pnpm dev` мог ещё не подняться: ждём Vite до минуты. */
async function gotoWhenReady(page: Page, path: string): Promise<void> {
  for (let attempt = 0; ; attempt++) {
    try {
      await page.goto(path);
      return;
    } catch (error) {
      if (attempt >= 60) throw error;
      await page.waitForTimeout(1000);
    }
  }
}

// Пульт: новая комната (если на сервере уже есть комнаты, пульт сначала предлагает выбрать).
const host = await open({ viewport: { width: 1280, height: 800 } });
await gotoWhenReady(host, '/host');
const newRoom = host.getByRole('button', { name: 'Новая комната' });
const screenLink = host.getByRole('link', { name: 'Открыть экран' });
await newRoom.or(screenLink).first().waitFor();
if (await newRoom.isVisible()) await newRoom.click();
// ссылка становится полной, когда пульт получил адреса сервера
let href = '';
while (!/\/screen\/[A-Z]+\?key=/.test(href)) {
  await host.waitForTimeout(200);
  href = (await screenLink.getAttribute('href')) ?? '';
}
const screenUrl = new URL(href);
const code = screenUrl.pathname.split('/').at(-1) ?? '';
const joinPath = `/join/${code}`;

// Пакет: последний из истории, иначе тестовый из e2e.
const fromHistory = host.getByRole('button', { name: 'Открыть', exact: true });
if ((await fromHistory.count()) > 0) await fromHistory.first().click();
else await host.getByLabel('Файл пакета .siq').setInputFiles(makeTestPack());

const screen = await open({ viewport: { width: 1280, height: 720 } });
await screen.goto(screenUrl.pathname + screenUrl.search);

let joined = 0;
async function addPlayer(name: string): Promise<string> {
  const playerName = name.trim() || NAMES[joined % NAMES.length] || `Игрок ${joined + 1}`;
  const phone = await open(devices['Pixel 7']);
  await phone.goto(joinPath);
  await phone.getByLabel('Как вас зовут?').fill(playerName);
  await phone.getByRole('button', { name: 'Войти' }).click();
  joined++;
  return playerName;
}

for (let i = 0; i < initialPlayers; i++) await addPlayer('');

const launcher = await open({ viewport: { width: 360, height: 220 } });
await launcher.exposeFunction('addPlayer', addPlayer);
await launcher.setContent(`<!doctype html><meta charset="utf-8"><title>Тестовая комната ${code}</title>
<body style="font:15px system-ui;background:#17142A;color:#F3F1FA;padding:16px;margin:0">
  <h1 style="font-size:18px;margin:0 0 12px">Комната ${code}</h1>
  <form id="f" style="display:flex;gap:8px">
    <input id="n" placeholder="Имя (необязательно)" style="flex:1;padding:6px">
    <button style="padding:6px 12px">+ Игрок</button>
  </form>
  <p id="s" style="color:#A39EC9"></p>
  <script>
    f.onsubmit = async (e) => {
      e.preventDefault();
      s.textContent = 'Входит…';
      try { s.textContent = 'Вошёл: ' + await window.addPlayer(n.value); n.value = ''; }
      catch { s.textContent = 'Не удалось войти (комната полна?)'; }
    };
  </script>
</body>`);
// закрыли окно запуска — закрываем все окна и выходим
launcher.on('close', () => void browser.close());
browser.on('disconnected', () => process.exit(0));
console.log(`Комната ${code}: ${BASE}${joinPath}`);
