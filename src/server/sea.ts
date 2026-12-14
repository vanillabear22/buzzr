import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { getAssetKeys, getRawAsset } from 'node:sea';

const CLIENT_PREFIX = 'client/';
const IDLE_MS = 60_000;
const root = join(process.env['LOCALAPPDATA'] ?? homedir(), 'Buzzr');
const logFile = join(root, 'buzzr.log');

type SeaPaths = { clientDir: string; dataDir: string; logFile: string };

/** Пути для `buzzr.exe`: всё в `%LOCALAPPDATA%\Buzzr`, лог — файл: консоли у exe нет. Только создаёт папку под лог. */
export function seaPaths(): SeaPaths {
  mkdirSync(root, { recursive: true });
  return { clientDir: join(root, 'client'), dataDir: join(root, 'data'), logFile };
}

/**
 * Клиент распаковывается из assets заново на каждом старте, чтобы не копились старые хешированные файлы;
 * лог — только текущего запуска. Звать после `reopenRunning`: иначе второй запуск сломает работающий сервер.
 */
export function prepareSeaFiles({ clientDir }: SeaPaths): void {
  rmSync(clientDir, { recursive: true, force: true });
  for (const key of getAssetKeys().filter((k) => k.startsWith(CLIENT_PREFIX))) {
    const file = join(clientDir, key.slice(CLIENT_PREFIX.length));
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, new Uint8Array(getRawAsset(key)));
  }
  writeFileSync(logFile, '');
}

/** Edge есть в каждой Windows 10/11; Chrome — запасной. */
function findAppBrowser(): string | undefined {
  const dirs = [process.env['ProgramFiles(x86)'], process.env['ProgramFiles'], process.env['LOCALAPPDATA']].filter((d) => d !== undefined);
  const apps = ['Microsoft\\Edge\\Application\\msedge.exe', 'Google\\Chrome\\Application\\chrome.exe'];
  return apps.flatMap((app) => dirs.map((dir) => join(dir, app))).find((path) => existsSync(path));
}

/**
 * Пульт в отдельном окне без адресной строки (режим приложения Edge/Chrome) со своим профилем:
 * процесс браузера живёт, пока открыто хоть одно окно Buzzr, и тогда вызывается `onClosed`.
 * Без Edge и Chrome — браузер по умолчанию: его закрытие не отследить, `onClosed` не вызывается, ответ `false`.
 */
export function openAppWindow(url: string, onClosed: () => void): boolean {
  const browser = process.platform === 'win32' ? findAppBrowser() : undefined;
  if (browser) {
    const args = [`--app=${url}`, `--user-data-dir=${join(root, 'window')}`, '--no-first-run', '--no-default-browser-check'];
    spawn(browser, args, { stdio: 'ignore' }).once('exit', onClosed);
    return true;
  }
  const options = { detached: true, stdio: 'ignore' } as const;
  if (process.platform === 'win32') spawn('cmd', ['/c', 'start', '', url], options).unref();
  else spawn(process.platform === 'darwin' ? 'open' : 'xdg-open', [url], options).unref();
  return false;
}

/** Пульт во вкладке обычного браузера: её закрытие не видно, поэтому останавливаемся, когда минуту нет ни одного подключения. */
export function stopWhenIdle(connections: () => number, stop: () => void): void {
  let idleSince = Date.now();
  setInterval(() => {
    if (connections() > 0) idleSince = Date.now();
    else if (Date.now() - idleSince > IDLE_MS) stop();
  }, 5_000).unref();
}

/** Второй запуск exe: Buzzr уже работает на этом порту — открываем его окно и ничего больше не трогаем. */
export async function reopenRunning(url: string): Promise<boolean> {
  const page = await fetch(url).then((res) => res.text()).catch(() => '');
  if (!page.includes('<title>Buzzr</title>')) return false;
  await new Promise<void>((resolve) => {
    if (!openAppWindow(url, resolve)) resolve();
  });
  return true;
}

/** Консоли у exe нет: об ошибке старта сообщаем окном. */
export function showStartupError(error: unknown, port: number): void {
  const busy = error instanceof Error && 'code' in error && error.code === 'EADDRINUSE';
  showError(busy ? `Порт ${port} занят другой программой. Закройте её и запустите Buzzr снова.` : `Не удалось запустить Buzzr. Подробности в журнале:\n${logFile}`);
}

function showError(text: string): void {
  if (process.platform !== 'win32') return;
  // текст — через переменную окружения, не в строке команды
  const command = 'Add-Type -AssemblyName PresentationFramework; [System.Windows.MessageBox]::Show($env:BUZZR_ERROR, "Buzzr") | Out-Null';
  spawnSync('powershell', ['-NoProfile', '-Command', command], { env: { ...process.env, BUZZR_ERROR: text }, windowsHide: true });
}
