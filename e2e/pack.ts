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
