import { Buffer } from 'node:buffer';
import { buildSiq } from '../src/shared/siq/testing/buildSiq.ts';

export const packName = 'Пробная игра';
export const themeName = 'Наблюдения';

export const questions = [
  { price: 100, text: 'Как называется спутник Земли?', answer: 'Луна' },
  { price: 200, text: 'Какая планета ближе всего к Солнцу?', answer: 'Меркурий' },
  { price: 300, text: 'Сколько сторон у шестиугольника?', answer: 'Шесть' },
] as const;

export const firstQuestionHint = 'Он обращается вокруг Земли примерно за месяц.';
export const finalTheme = 'География';
export const removedTheme = 'Вычисления';
export const finalQuestion = 'Какой океан самый большой по площади?';
export const finalHint = 'Он омывает восточное побережье Австралии.';

function question(price: number, text: string, answer: string, hint?: string): string {
  return `<question price="${price}">
    <params><param name="question" type="content">
      <item waitForFinish="false">${text}</item>
      ${hint ? `<item type="image" isRef="true" duration="00:00:02" waitForFinish="true">pixel.png</item>
      <item>${hint}</item>` : ''}
    </param></params>
    <right><answer>${answer}</answer></right>
  </question>`;
}

function theme(name: string, content: string): string {
  return `<theme name="${name}"><questions>${content}</questions></theme>`;
}

export function makeTestPack(name = packName): { name: string; mimeType: string; buffer: Buffer } {
  const regular = questions.map((item, index) => question(item.price, item.text, item.answer, index === 0 ? firstQuestionHint : undefined)).join('');
  const contentXml = `<?xml version="1.0" encoding="utf-8"?>
  <package name="${name}" version="5" difficulty="5" xmlns="https://github.com/VladimirKhil/SI/blob/master/assets/siq_5.xsd">
    <tags><tag>Наука</tag><tag>География</tag></tags>
    <rounds>
      <round name="Разминка"><themes>${theme(themeName, regular)}</themes></round>
      <round name="Финал" type="final"><themes>
        ${theme(finalTheme, question(0, finalQuestion, 'Тихий океан', finalHint))}
        ${theme(removedTheme, question(0, 'Сколько будет дважды два?', 'Четыре'))}
      </themes></round>
    </rounds>
  </package>`;
  const image = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZcAAAAASUVORK5CYII=', 'base64');
  return {
    name: 'buzzr-e2e.siq',
    mimeType: 'application/zip',
    buffer: Buffer.from(buildSiq({ contentXml, files: { 'Images/pixel.png': image } })),
  };
}

export const boardThemes = [
  'Космос и астрономия',
  'Всемирная география и путешествия',
  'Русская литература девятнадцатого века',
  'Кино',
  'Музыка и композиторы разных эпох',
  'Наука',
] as const;
export const boardPrices = [100, 200, 300, 400, 500] as const;
export const boardRound = 'Большое табло';

export function boardQuestionText(themeIndex: number, price: number): string {
  return `Вопрос ${themeIndex + 1}-${price}`;
}

/** Один раунд 6 тем × 5 цен с длинными названиями: проверка, что табло помещается в экран. */
export function makeBoardPack(): { name: string; mimeType: string; buffer: Buffer } {
  const themes = boardThemes.map((name, themeIndex) =>
    theme(name, boardPrices.map((price) => question(price, boardQuestionText(themeIndex, price), 'Ответ')).join('')),
  ).join('');
  const contentXml = `<?xml version="1.0" encoding="utf-8"?>
  <package name="Большое табло" version="5" difficulty="5" xmlns="https://github.com/VladimirKhil/SI/blob/master/assets/siq_5.xsd">
    <rounds><round name="${boardRound}"><themes>${themes}</themes></round></rounds>
  </package>`;
  return {
    name: 'buzzr-e2e-board.siq',
    mimeType: 'application/zip',
    buffer: Buffer.from(buildSiq({ contentXml })),
  };
}
