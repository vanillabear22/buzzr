import { expect, test } from '@playwright/test';
import { buildSiq } from '../src/shared/siq/testing/buildSiq.ts';

interface Playback {
  paused: boolean;
  currentTime: number;
}

function makeMediaPack() {
  const sampleRate = 8_000;
  const samples = sampleRate * 20;
  const audio = Buffer.alloc(44 + samples, 128);
  audio.write('RIFF', 0);
  audio.writeUInt32LE(36 + samples, 4);
  audio.write('WAVEfmt ', 8);
  audio.writeUInt32LE(16, 16);
  audio.writeUInt16LE(1, 20);
  audio.writeUInt16LE(1, 22);
  audio.writeUInt32LE(sampleRate, 24);
  audio.writeUInt32LE(sampleRate, 28);
  audio.writeUInt16LE(1, 32);
  audio.writeUInt16LE(8, 34);
  audio.write('data', 36);
  audio.writeUInt32LE(samples, 40);

  const contentXml = `<package name="Проверка медиа" version="5"><rounds>
    <round name="Разминка"><themes><theme name="Звук"><questions>
      <question price="100"><params>
        <param name="question" type="content"><item duration="00:00:04" waitForFinish="true">Угадайте звук</item>
          <item type="audio" isRef="true" waitForFinish="false">question.wav</item></param>
        <param name="answer" type="content">
          <item type="audio" isRef="true" waitForFinish="false">answer.wav</item></param>
      </params><right><answer>Тишина</answer></right></question>
    </questions></theme></themes></round>
  </rounds></package>`;
  return {
    name: 'media-controls.siq',
    mimeType: 'application/zip',
    buffer: Buffer.from(buildSiq({ contentXml, files: { 'Audio/question.wav': audio, 'Audio/answer.wav': audio } })),
  };
}

test('пульт управляет звуком вопроса и раскрытого ответа на общем экране', async ({ browser, page: host, baseURL }) => {
  const screenContext = await browser.newContext({ baseURL });
  const phoneContext = await browser.newContext({ baseURL });
  try {
    const screen = await screenContext.newPage();
    const phone = await phoneContext.newPage();
    await host.goto('/');
    await host.getByRole('link', { name: 'Создать комнату' }).click();
    const screenLink = host.getByRole('link', { name: 'Открыть экран' });
    await expect(screenLink).toHaveAttribute('href', /^http:\/\/.+\/screen\/[A-Z0-9]{4}\?key=[A-Z0-9]{8}$/);
    const screenUrl = new URL((await screenLink.getAttribute('href')) ?? '');
    const screenPath = screenUrl.pathname + screenUrl.search;
    await screen.goto(screenPath);
    await phone.goto(screenUrl.pathname.replace('/screen/', '/join/'));
    await phone.getByLabel('Как вас зовут?').fill('Аня');
    await phone.getByRole('button', { name: 'Войти' }).click();
    await host.getByLabel('Файл пакета .siq').setInputFiles(makeMediaPack());
    await host.getByRole('button', { name: 'Начать игру' }).click();
    await host.getByRole('button', { name: /^Начать раунд/ }).click();
    await host.getByRole('button', { name: 'Звук, 100', exact: true }).click();

    const audio = screen.locator('audio');
    await expect(screen.getByText('Угадайте звук', { exact: true })).toBeVisible();
    await expect(audio).toHaveCount(0);
    await host.getByRole('button', { name: 'Включить звук на общем экране', exact: true }).click();
    await expect(host.locator('audio')).toHaveCount(2);
    for (const preview of await host.locator('audio').all()) {
      await expect(preview).toHaveJSProperty('muted', true);
      await expect(preview).toHaveJSProperty('paused', true);
    }

    await expect(audio).toHaveCount(1);
    const questionSrc = await audio.getAttribute('src');
    const soundBlocked = host.getByText('Включите звук на общем экране.', { exact: true });
    await expect.poll(async () => await soundBlocked.isVisible() ||
      await audio.evaluate((clip: Playback) => !clip.paused)).toBe(true);
    if (await soundBlocked.isVisible()) {
      await screen.getByRole('button', { name: 'Включить звук', exact: true }).click();
    }
    await expect(audio).toHaveJSProperty('paused', false);
    const pause = host.getByRole('button', { name: 'Пауза', exact: true });
    await pause.click();
    await expect(audio).toHaveJSProperty('paused', true);
    const seek = host.getByRole('slider', { name: 'Позиция воспроизведения', exact: true });
    await seek.press('End');
    await expect.poll(() => audio.evaluate((clip: Playback) => clip.currentTime)).toBeGreaterThan(15);
    await host.getByRole('button', { name: 'С начала', exact: true }).click();
    await expect(audio).toHaveJSProperty('paused', false);
    await expect.poll(() => audio.evaluate((clip: Playback) => clip.currentTime)).toBeLessThan(5);
    await host.getByRole('slider', { name: 'Громкость', exact: true }).press('Home');
    await expect(audio).toHaveJSProperty('volume', 0);

    await host.getByRole('button', { name: /^Открыть кнопки/ }).click();
    await phone.getByRole('button', { name: 'Жми' }).click();
    await host.getByRole('button', { name: /^Верно/ }).click();
    await host.getByRole('button', { name: /^Показать ответ/ }).click();
    await expect(screen.getByText('Тишина', { exact: true })).toBeVisible();
    await expect(audio).toHaveCount(1);
    await expect(audio).not.toHaveAttribute('src', questionSrc ?? '');
    await pause.click();
    await expect(audio).toHaveJSProperty('paused', true);
  } finally {
    await phoneContext.close();
    await screenContext.close();
  }
});
