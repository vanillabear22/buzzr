import { devices, expect, test, type BrowserContext } from '@playwright/test';
import { finalHint, finalQuestion, finalTheme, firstQuestionHint, makeTestPack, packName, questions, removedTheme, themeName } from './pack.ts';

const players = [
  { name: 'Аня', device: 'iPhone 13', stake: 37, answer: 'Тихий океан', correct: true },
  { name: 'Борис', device: 'Pixel 7', stake: 42, answer: 'Атлантический океан', correct: false },
  { name: 'Вера', device: 'iPhone SE', stake: 56, answer: 'Тихий', correct: true },
] as const;

test('ведущий и три игрока проходят игру до итогов на общем экране', async ({ browser, page: host, baseURL }, testInfo) => {
  const contexts: BrowserContext[] = [];

  try {
    const tvContext = await browser.newContext({
      baseURL,
      viewport: { width: 1920, height: 1080 },
      ...(process.env['BUZZR_E2E_VIDEO'] === '1' ? { recordVideo: { dir: testInfo.outputPath('videos') } } : {}),
    });
    contexts.push(tvContext);
    const tv = await tvContext.newPage();

    const phones = await test.step('Загрузить пакет и подключить экран и игроков', async () => {
      await host.goto('/');
      await expect(host.getByRole('textbox')).toHaveCount(0);
      await expect(host.getByRole('button', { name: 'Создать пакет' })).toHaveCount(0);
      await expect(host.getByText('Скоро', { exact: true })).toBeVisible();
      await expect(host.getByRole('link', { name: 'Присоединиться по коду' })).toHaveAttribute('href', '/play');
      await expect(host.getByRole('link', { name: 'Открыть общий экран' })).toHaveAttribute('href', '/screen');
      await host.getByRole('link', { name: 'Создать игру' }).click();
      const screenLink = host.getByRole('link', { name: 'Открыть общий экран' });
      await expect(screenLink).toHaveAttribute('href', /^\/screen\/[A-Z0-9]{4}$/);
      const screenPath = (await screenLink.getAttribute('href')) ?? '';
      const joinPath = screenPath.replace('/screen/', '/join/');

      await tv.goto(screenPath);
      await expect(tv.getByRole('img', { name: /QR-код для входа/ })).toBeVisible();
      const upload = host.getByLabel('Файл пакета .siq');
      const firstPack = 'Разогрев';
      await upload.setInputFiles(makeTestPack(firstPack));
      await expect(host.getByText(firstPack, { exact: true })).toBeVisible();
      await expect(tv.getByRole('heading', { name: firstPack })).toBeVisible();
      await expect(tv.getByText('2 раунда · 3 темы · 5 вопросов')).toBeVisible();
      await expect(tv.getByText('Наука · География')).toBeVisible();
      await expect(tv.getByText('Сложность · 5')).toBeVisible();
      const qrBox = await tv.getByRole('img', { name: /QR-код для входа/ }).boundingBox();
      const packBox = await tv.getByRole('region', { name: 'Пакет' }).boundingBox();
      if (!qrBox || !packBox) throw new Error('QR и карточка пакета должны быть видны');
      expect(packBox.y).toBeCloseTo(qrBox.y, 0);
      await upload.setInputFiles({ name: 'broken.siq', mimeType: 'application/zip', buffer: Buffer.from('broken') });
      await expect(host.getByRole('alert')).toBeVisible();
      await expect(host.getByText(firstPack, { exact: true })).toBeVisible();
      await upload.setInputFiles(makeTestPack());
      await expect(host.getByText(packName, { exact: true })).toBeVisible();
      await expect(tv.getByRole('heading', { name: packName })).toBeVisible();
      await expect(tv.getByRole('heading', { name: firstPack })).toHaveCount(0);
      await expect(host.getByText(firstPack, { exact: true })).toHaveCount(0);
      await host.reload();
      await expect(host.getByText(packName, { exact: true })).toBeVisible();
      await host.getByText('Сведения о пакете', { exact: true }).click();
      await host.getByText('Раунды и темы', { exact: true }).click();
      await expect(host.getByText(themeName, { exact: true })).toBeVisible();
      await expect(host.getByRole('button', { name: 'Начать игру' })).toBeDisabled();

      const connected = [];
      for (const player of players) {
        const context = await browser.newContext({ ...devices[player.device], baseURL });
        contexts.push(context);
        const page = await context.newPage();
        await page.goto(joinPath);
        await page.getByLabel('Ваше имя').fill(player.name);
        await page.getByRole('button', { name: 'Войти в игру' }).click();
        await expect(page.getByRole('heading', { name: player.name })).toBeVisible();
        await expect(tv.getByText(player.name, { exact: true })).toBeVisible();
        connected.push({ ...player, page });
      }

      const returning = connected[1];
      if (!returning) throw new Error('В тесте нужен второй игрок');
      await returning.page.reload();
      await expect(returning.page.getByRole('heading', { name: returning.name })).toBeVisible();
      await expect(tv.getByText(returning.name, { exact: true })).toHaveCount(1);
      return connected;
    });

    await test.step('Сыграть раунд с кнопками и показом ответов', async () => {
      await host.getByRole('button', { name: 'Начать игру' }).click();
      await expect(tv.getByRole('heading', { name: 'Разминка' })).toBeVisible();
      await host.getByRole('button', { name: /^Начать раунд/ }).click();

      for (const [index, player] of phones.entries()) {
        const question = questions[index];
        if (!question) throw new Error('Для каждого игрока нужен свой вопрос');
        const picker = phones[index - 1]?.page ?? host;
        await picker.getByRole('button', { name: `${themeName}, ${question.price}`, exact: true }).click();
        await expect(tv.getByText(question.text, { exact: true })).toBeVisible();
        if (index === 0) {
          const hint = tv.getByText(firstQuestionHint, { exact: true });
          await expect(hint).toHaveCount(0);
          await expect(tv.locator('img[src^="/media/"]')).toHaveJSProperty('naturalWidth', 1);
          await expect(hint).toBeVisible();
          await expect(player.page.getByText(question.text, { exact: true })).toBeVisible();
          await expect(player.page.getByText(firstQuestionHint, { exact: true })).toHaveCount(0);
          await expect(player.page.locator('[src^="/media/"]')).toHaveCount(0);
        }
        await expect(host.getByText(question.answer, { exact: true })).toBeVisible();
        await expect(tv.getByText(question.answer, { exact: true })).toHaveCount(0);
        await expect(player.page.getByText(question.answer, { exact: true })).toHaveCount(0);

        await host.getByRole('button', { name: /^Открыть кнопки/ }).click();
        await player.page.getByRole('button', { name: 'ЖМИ!' }).tap();
        await expect(player.page.getByRole('button', { name: /^Отвечайте!/ })).toBeVisible();
        await expect(tv.getByRole('status').filter({ hasText: 'Отвечает' })).toContainText(player.name);
        await host.getByRole('button', { name: /^Верно/ }).click();
        await expect(tv.getByText(question.answer, { exact: true })).toHaveCount(0);
        await host.getByRole('button', { name: /^Показать ответ/ }).click();
        await expect(tv.getByText(question.answer, { exact: true })).toBeVisible();
        if (index === 0) await expect(player.page.getByText(firstQuestionHint, { exact: true })).toBeVisible();
        await host.getByRole('button', { name: /^Дальше/ }).click();
      }
    });

    await test.step('Сыграть финал со скрытыми ставками и ответами', async () => {
      await host.getByRole('button', { name: `Вычеркнуть тему «${removedTheme}»` }).click();
      await expect(tv.getByRole('heading', { name: 'Финал', exact: true })).toBeVisible();
      await expect(tv.getByText(finalTheme, { exact: true })).toBeVisible();

      for (const player of phones) {
        await player.page.getByLabel('Ваша ставка').fill(String(player.stake));
        await player.page.getByRole('button', { name: 'Поставить' }).click();
        const entry = host.getByRole('listitem').filter({ hasText: 'Ставка:' })
          .filter({ has: host.getByText(player.name, { exact: true }) });
        await expect(entry).toContainText(`Ставка: ${player.stake}`);
        await expect(tv.getByText(`Ставка: ${player.stake}`, { exact: true })).toHaveCount(0);
      }

      await expect(tv.getByText(finalQuestion, { exact: true })).toBeVisible();
      await expect(tv.getByText(finalHint, { exact: true })).toBeVisible();
      for (const player of phones) {
        await expect(player.page.getByText(finalQuestion, { exact: true })).toBeVisible();
        await expect(player.page.getByText(finalHint, { exact: true })).toHaveCount(0);
        await player.page.getByLabel('Ваш ответ').fill(player.answer);
        await player.page.getByRole('button', { name: 'Отправить ответ' }).click();
        await expect(player.page.getByText(`Ваш принятый ответ: ${player.answer}`, { exact: true })).toBeVisible();
        await expect(tv.getByText(player.answer, { exact: true })).toHaveCount(0);
      }

      for (const player of phones) {
        const entry = host.getByRole('listitem').filter({ hasText: player.answer })
          .filter({ has: host.getByText(player.name, { exact: true }) });
        await entry.getByRole('button', { name: player.correct ? /^Верно/ : /^Неверно/ }).click();
      }

      for (const [index, player] of phones.entries()) {
        await host.getByRole('button', { name: 'Раскрыть следующий ответ' }).click();
        const revealed = tv.getByRole('list', { name: 'Ответы игроков' }).getByRole('listitem');
        const result = revealed.filter({ has: tv.getByText(player.name, { exact: true }) });
        await expect(result).toContainText(player.answer);
        await expect(result).toContainText(`${player.correct ? '+' : '−'}${player.stake}`);
        await expect(player.page.getByText(finalHint, { exact: true })).toBeVisible();
        for (const unrevealed of phones.slice(index + 1)) {
          await expect(revealed.filter({ has: tv.getByText(unrevealed.name, { exact: true }) })).toHaveCount(0);
        }
      }

      await host.getByRole('button', { name: 'Показать итоги' }).click();
      await expect(tv.getByRole('heading', { name: 'Игра окончена' })).toBeVisible();
      for (const player of phones) {
        await expect(player.page.getByText('Игра окончена', { exact: true })).toBeVisible();
      }
      await expect(tv.getByRole('listitem').first()).toContainText('Вера');
      await expect(tv.getByRole('listitem').first()).toContainText('356');

      await host.getByRole('button', { name: 'Сыграть ещё' }).click();
      await expect(tv.getByRole('img', { name: /QR-код для входа/ })).toBeVisible();
    });
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
  }
});
