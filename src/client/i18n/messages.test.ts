import { readdirSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const DIR = new URL('../../../messages/ru/', import.meta.url);

/** Одинаковые слова с разным смыслом или знаком в конце. Одно и то же понятие сюда не добавлять — сводить к ключу `common_*`. */
const ALLOWED: readonly { keys: readonly string[]; why: string }[] = [
  { keys: ['common_player_fallback', 'common_role_player'], why: 'заглушка имени внутри фразы — роль «Игрок»' },
  { keys: ['common_correct', 'game_result_correct'], why: 'вердикт — возглас «Верно!» на телефоне' },
  { keys: ['common_cancel', 'host_score_hint_undo'], why: 'закрыть окно — Ctrl+Z' },
  { keys: ['common_done', 'ed_done'], why: 'кнопка — вопрос в редакторе заполнен' },
  { keys: ['ed_maximum', 'game_cat_price_to'], why: 'максимум в редакторе — «от … до …» в цене' },
  { keys: ['ed_theme', 'host_settings_final_remove'], why: 'тема вопроса — время на вычёркивание темы' },
  { keys: ['game_media_paused', 'host_media_screen_pause'], why: 'состояние — кнопка' },
  { keys: ['error_not_participant', 'play_not_in_group'], why: 'ошибка с точкой — заголовок без точки' },
  { keys: ['host_toolbar_skip_title', 'host_top_skip'], why: 'вопрос в окне — пункт меню с «…»' },
  { keys: ['host_toolbar_finish_title', 'host_top_finish'], why: 'вопрос в окне — пункт меню с «…»' },
];

it('в словаре нет новых повторов: у понятия один ключ', () => {
  const byText = new Map<string, string[]>();
  for (const file of readdirSync(DIR)) {
    const messages = JSON.parse(readFileSync(new URL(file, DIR), 'utf8')) as Record<string, unknown>;
    for (const [key, value] of Object.entries(messages)) {
      if (key === '$schema') continue;
      const text = (typeof value === 'string' ? value : JSON.stringify(value)).toLowerCase().replace(/[\s.!?…:,;]+$/, '');
      byText.set(text, [...(byText.get(text) ?? []), key]);
    }
  }
  const repeats = [...byText.values()].filter((keys) => keys.length > 1).map((keys) => keys.sort().join(' = '));
  expect(repeats.sort()).toEqual(ALLOWED.map(({ keys }) => [...keys].sort().join(' = ')).sort());
});
