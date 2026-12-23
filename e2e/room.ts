import { expect, type Locator, type Page } from '@playwright/test';

/** Создаёт комнату с главной и возвращает ссылку «Открыть экран». Сервер общий для всех тестов: комнаты прошлых тестов показываются списком. */
export async function createRoom(host: Page): Promise<Locator> {
  await host.goto('/');
  await host.getByRole('link', { name: 'Создать комнату' }).click();
  const fresh = host.getByRole('button', { name: 'Новая комната' });
  const screenLink = host.getByRole('link', { name: 'Открыть экран' });
  await expect(fresh.or(screenLink)).toBeVisible();
  if (await fresh.isVisible()) await fresh.click();
  return screenLink;
}
