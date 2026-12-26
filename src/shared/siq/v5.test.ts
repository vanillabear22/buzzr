import { describe, expect, it } from 'vitest';
import { importSiq } from './import.ts';
import { buildSiq } from './testing/buildSiq.ts';
import type { SiqImportResult } from './types.ts';

const NS = 'https://github.com/VladimirKhil/SI/blob/master/assets/siq_5.xsd';
const BIN = new Uint8Array([1, 2, 3]);

function snapshotOf(result: SiqImportResult): unknown {
  return { pack: result.pack, report: result.report, media: result.media.map((file) => file.path) };
}

function q(price: number, body: string, attrs = '', tail = '<right><answer>Ответ</answer></right>'): string {
  return `<question price="${price}"${attrs}><params><param name="question" type="content">${body}</param></params>${tail}</question>`;
}

function pkg(rounds: string, attrs = '', head = ''): string {
  return `<?xml version="1.0" encoding="utf-8"?>
<package name="Тест" version="5" xmlns="${NS}"${attrs}>${head}<rounds>${rounds}</rounds></package>`;
}

function run(contentXml: string, files: Record<string, Uint8Array | string> = {}): SiqImportResult {
  return importSiq(buildSiq({ contentXml, files }));
}

function single(body: string, attrs = '', files: Record<string, Uint8Array | string> = {}): SiqImportResult {
  return run(
    pkg(`<round name="Р"><themes><theme name="Т"><questions>${q(100, body, attrs)}</questions></theme></themes></round>`),
    files,
  );
}

describe('parseV5: числовые ответы', () => {
  function numeric(prompt: string, deviation: string, answerType = 'number') {
    return run(pkg(`<round name="Р"><themes><theme name="Т"><questions>
      <question price="300">
        <info><comments>Комментарий автора.</comments></info>
        <params>
          <param name="answerDeviation">${deviation}</param>
          <param name="question" type="content"><item>${prompt}</item></param>
          <param name="answerType">${answerType}</param>
        </params>
        <right><answer>50</answer></right>
      </question>
    </questions></theme></themes></round>`));
  }

  it('сохраняет допуск, написанный в вопросе, без предупреждений и дублирования', () => {
    const prompt = 'Назовите долю с погрешностью (±3%).';
    const { pack, report } = numeric(prompt, '3');
    expect(report.warnings).toEqual([]);
    expect(pack.rounds[0]?.themes[0]?.questions[0]).toMatchObject({
      content: [{ kind: 'text', text: prompt }],
      answers: ['50'],
      comment: 'Комментарий автора.',
    });
  });

  it('добавляет допуск к комментарию ведущего, когда его нет в тексте', () => {
    const { pack, report } = numeric('Сколько было зрителей?', '3');
    expect(report.warnings).toEqual([]);
    expect(pack.rounds[0]?.themes[0]?.questions[0]?.comment).toBe('Комментарий автора.\nДопуск числового ответа ±3.');
  });

  it('предупреждает о некорректном допуске и неизвестном типе ответа', () => {
    const invalid = numeric('Сколько было зрителей?', '-3');
    expect(invalid.report.warnings.map((warning) => warning.code)).toEqual(['unsupported_param']);
    const unsupported = numeric('Где это?', '3', 'point');
    expect(unsupported.report.warnings.map((warning) => warning.code)).toEqual(['unsupported_param', 'unsupported_param']);
  });
});

describe('parseV5: выбор из вариантов', () => {
  const text = (label: string, value: string) => `<param name="${label}" type="content"><item>${value}</item></param>`;
  const media = (label: string, type: string, file: string) =>
    `<param name="${label}" type="content"><item type="${type}" isRef="True">${file}</item></param>`;

  function select(options: string | null, { right = ['A'], answerType = 'select' } = {}) {
    const group = options === null ? '' : `<param name="answerOptions" type="group">${options}</param>`;
    const { pack, report, media } = run(pkg(`<round name="Р"><themes><theme name="Т"><questions>
      <question price="300"><params>
        <param name="question" type="content"><item>Фейк?</item></param>
        <param name="answerType">${answerType}</param>${group}
      </params><right>${right.map((answer) => `<answer>${answer}</answer>`).join('')}</right></question>
    </questions></theme></themes></round>`), { 'Images/b.png': BIN, 'Video/c.mp4': BIN });
    return {
      question: pack.rounds[0]?.themes[0]?.questions[0],
      warnings: report.warnings.map(({ code, params }) => [code, params?.name ?? params?.file, params?.reason]),
      media: media.map(({ path }) => path),
    };
  }

  it('варианты по порядку: текст и изображение, правильный — одна метка', () => {
    const { question, warnings, media: files } = select(text('A', 'Фейк') + media('B', 'image', 'b.png'), { right: ['B', 'A'] });
    expect(warnings).toEqual([]);
    expect(question?.answers).toEqual(['B']);
    expect(question?.options).toMatchObject([
      { label: 'A', item: { kind: 'text', text: 'Фейк' } }, { label: 'B', item: { kind: 'image', src: 'Images/b.png' } },
    ]);
    expect(files).toEqual(['Images/b.png']);
  });

  it('вариант без контента или с ненайденным изображением отбрасывается', () => {
    const { question, warnings } = select(text('A', 'Да') + text('B', 'Нет') + text('C', '') + media('D', 'image', 'x.png'));
    expect(question?.options?.map(({ label }) => label)).toEqual(['A', 'B']);
    expect(warnings).toEqual([['missing_media', 'x.png', undefined]]);
  });

  it.each([
    ['меньше двух', text('A', 'Да') + text('B', '')],
    ['метки повторяются', text('A', 'Да') + text('A', 'Нет')],
    ['пустая метка', text('A', 'Да') + text('', 'Нет')],
    ['правильной метки нет', text('B', 'Да') + text('C', 'Нет')],
    ['видео', text('A', 'Да') + media('B', 'video', 'c.mp4')],
    ['нет группы', null],
  ])('%s — текстовый ответ с предупреждением', (_, options) => {
    const { question, warnings, media: files } = select(options);
    expect(question).toMatchObject({ answers: ['A'] });
    expect(question).not.toHaveProperty('options');
    expect(warnings).toEqual([['unsupported_param', 'answerOptions', 'invalid_format']]);
    expect(files).toEqual([]);
  });

  it('другой тип ответа: варианты не используются', () => {
    const options = text('A', 'Да') + text('B', 'Нет');
    expect(select(options, { answerType: 'text' }).warnings).toEqual([['unsupported_param', 'answerOptions', 'unsupported']]);
    const { question, warnings } = select(null, { answerType: 'point' });
    expect(question).not.toHaveProperty('options');
    expect(warnings).toEqual([['unsupported_param', 'answerType', 'unsupported']]);
  });
});

describe('parseV5: снапшоты', () => {
  it('классический пакет', () => {
    const xml = `<?xml version="1.0" encoding="utf-8"?>
<package name="Классика" version="5" id="0d7ac1b2" restriction="12+" date="01.02.2024" publisher="Клуб" difficulty="5"
  language="ru-RU" logo="@logo.png" xmlns="${NS}">
  <tags><tag>история</tag><tag>кино</tag></tags>
  <info>
    <authors><author>Иван Петров</author></authors>
    <sources><source>Энциклопедия</source></sources>
    <comments>Пакет для вечеринки</comments>
  </info>
  <rounds>
    <round name="Раунд 1">
      <info><comments>Лёгкий раунд</comments></info>
      <themes>
        <theme name="Животные">
          <info><authors><author>Анна Сидорова</author></authors><comments>Про зверей</comments></info>
          <questions>
            ${q(100, '<item>Кто мяукает?</item><item placement="replic">Подсказка ведущего</item>', '', '<right><answer>Кот</answer></right><wrong><answer>Собака</answer></wrong>')}
            ${q(200, '<item>Кто это?</item><item type="image" isRef="True">Фото кота.jpg</item>', '', '<right><answer>Кот</answer><answer>Кошка</answer></right>')}
            ${q(300, '<item>Угадайте голос</item><item type="audio" isRef="True" duration="00:00:10" waitForFinish="False">голос.mp3</item>', '')}
            ${q(400, '<item type="video" isRef="True" placement="screen">clip.mp4</item>')}
            <question price="500"><info><sources><source>Свой источник</source></sources><comments>Комментарий вопроса</comments></info>
              <params>
                <param name="question" type="content"><item>Что на картинке?</item></param>
                <param name="answer" type="content"><item>Вот что</item><item type="image" isRef="true">Фото кота.jpg</item></param>
              </params>
              <right><answer>007</answer></right>
            </question>
          </questions>
        </theme>
        <theme name="Города">
          <questions>
            ${q(100, '<item>Столица Франции?</item>', '', '<right><answer>Париж</answer></right>')}
            ${q(200, '<item>Столица Японии?</item>', '', '<right><answer>Токио</answer></right>')}
          </questions>
        </theme>
      </themes>
    </round>
    <round name="Раунд 2" type="standart">
      <themes>
        <theme name="Кино">
          <questions>
            ${q(100, '<item>Режиссёр «Матрицы»?</item>', '', '<right><answer>Вачовски</answer></right>')}
            ${q(200, '<item>Кто играл Нео?</item>', '', '<right><answer>Киану Ривз</answer></right>')}
          </questions>
        </theme>
      </themes>
    </round>
    <round name="Финал" type="final">
      <themes>
        <theme name="Наука"><questions>${q(0, '<item>Формула воды?</item>', '', '<right><answer>H2O</answer></right>')}</questions></theme>
        <theme name="Спорт"><questions>${q(0, '<item>Сколько игроков в футбольной команде?</item>', '', '<right><answer>11</answer></right>')}</questions></theme>
      </themes>
    </round>
  </rounds>
</package>`;
    const result = run(xml, {
      'Images/logo.png': BIN,
      [`Images/${encodeURIComponent('Фото кота.jpg')}`]: BIN,
      [`Audio/${encodeURIComponent('голос.mp3')}`]: BIN,
      'Video/clip.mp4': BIN,
    });
    expect(snapshotOf(result)).toMatchSnapshot();
  });

  it('спецвопросы', () => {
    const special = (price: number, type: string, extra = ''): string =>
      `<question price="${price}" type="${type}"><params>${extra}<param name="question" type="content"><item>Вопрос ${type}</item></param></params><right><answer>А-${type}</answer></right></question>`;
    const xml = pkg(`<round name="Спец"><themes><theme name="Особые"><questions>
      ${special(100, 'stake')}
      ${special(200, 'noRisk')}
      ${special(300, 'secret', '<param name="theme">Секретная тема</param><param name="price" type="numberSet"><numberSet minimum="100" maximum="500" step="100"/></param><param name="selectionMode">exceptCurrent</param>')}
      ${special(400, 'secretPublicPrice', '<param name="price" type="numberSet"><numberSet minimum="200" maximum="200" step="0"/></param><param name="selectionMode">any</param>')}
      ${special(500, 'secretNoQuestion', '<param name="theme">Без вопроса</param>')}
      ${special(600, 'forYourself')}
      ${special(700, 'stakeAll')}
      ${special(800, 'zzz')}
    </questions></theme></themes></round>`);
    expect(snapshotOf(run(xml))).toMatchSnapshot();
  });

  it('грязный пакет', () => {
    const xml = pkg(
      `<round name="Грязный" type="weird"><info><authors><author>@a1</author></authors></info><themes>
      <theme name="Тема"><questions>
        ${q(100, '<item>Нормальный</item><item type="image" isRef="false">http://example.com/a.png</item>')}
        ${q(200, '<item type="image" isRef="true">нет.png</item><item>Текст остался</item>')}
        ${q(-1, '<item>Пустой</item>')}
        <question price="3.5"><params><param name="question" type="content"><item>x</item></param></params><right><answer>a</answer></right></question>
        <question price="400"><params><param name="theme">Т</param></params><right><answer>a</answer></right></question>
        ${q(500, '<item>Неизвестный элемент</item><item type="hologram">h</item>')}
        <question price="600"><params>
          <param name="question" type="content"><item>С параметрами</item></param>
          <param name="answerOptions" type="group"><param name="A" type="content"><item>1</item></param></param>
          <param name="foo">bar</param>
          <param name="selectionMode">sideways</param>
          <param name="price" type="numberSet"><numberSet minimum="x" maximum="5"/></param>
        </params><right><answer>Ответ</answer></right></question>
      </questions></theme>
      <theme name="Пустая"><questions></questions></theme>
    </themes></round>`,
      '',
      `<info><authors><author>@a2</author></authors></info>
       <global><Authors><Author id="a1"><Name>Пётр</Name><SecondName>Петрович</SecondName><Surname>Сидоров</Surname></Author></Authors></global>`,
    );
    const result = run(xml);
    expect(snapshotOf(result)).toMatchSnapshot();
    expect(result.report.warnings.length).toBeGreaterThan(8);
  });
});

describe('parseV5: правила', () => {
  it('сохраняет duration и waitForFinish у текста и реплик', () => {
    const { pack } = single(
      '<item duration="00:00:02.500">Подсказка</item>'
      + '<item placement="replic" waitForFinish="False">Реплика</item>'
      + '<item waitForFinish="True">Продолжение</item>',
    );
    expect(pack.rounds[0]?.themes[0]?.questions[0]?.content).toEqual([
      { kind: 'text', text: 'Подсказка', placement: 'screen', durationSec: 2.5, waitForFinish: true },
      { kind: 'text', text: 'Реплика', placement: 'replic', waitForFinish: false },
      { kind: 'text', text: 'Продолжение', placement: 'screen', waitForFinish: true },
    ]);
  });

  it('audio по умолчанию background, остальное screen', () => {
    const { pack } = single(
      '<item type="audio" isRef="true">a.mp3</item><item type="image" isRef="true">i.png</item>',
      '',
      { 'Audio/a.mp3': BIN, 'Images/i.png': BIN },
    );
    const content = pack.rounds[0]?.themes[0]?.questions[0]?.content;
    expect(content?.map((i) => (i.kind === 'text' ? i.placement : i.placement))).toEqual(['background', 'screen']);
  });

  it('isRef регистронезависим', () => {
    const { pack } = single(
      '<item type="image" isRef="True">i.png</item><item type="image" isRef="true">i.png</item>',
      '',
      { 'Images/i.png': BIN },
    );
    expect(pack.rounds[0]?.themes[0]?.questions[0]?.content).toHaveLength(2);
  });

  it('один файл по двум ссылкам даёт один media', () => {
    const result = single(
      '<item type="image" isRef="true">i.png</item><item type="image" isRef="true">i.png</item>',
      '',
      { 'Images/i.png': BIN },
    );
    expect(result.media).toHaveLength(1);
  });

  it('ответ 007 остаётся строкой', () => {
    const { pack } = run(
      pkg(
        `<round name="Р"><themes><theme name="Т"><questions>${q(100, '<item>?</item>', '', '<right><answer>007</answer></right>')}</questions></theme></themes></round>`,
      ),
    );
    expect(pack.rounds[0]?.themes[0]?.questions[0]?.answers).toEqual(['007']);
  });

  it('авторы наследуются package → round → theme → question', () => {
    const xml = pkg(
      `<round name="Р1"><themes>
        <theme name="Т1"><questions>${q(100, '<item>?</item>')}</questions></theme>
        <theme name="Т2"><info><authors><author>Автор темы</author></authors></info><questions>
          ${q(100, '<item>?</item>')}
          <question price="200"><info><authors><author>Автор вопроса</author></authors></info><params><param name="question"><item>?</item></param></params><right><answer>a</answer></right></question>
        </questions></theme></themes></round>
       <round name="Р2"><info><authors><author>Автор раунда</author></authors></info><themes>
        <theme name="Т3"><questions>${q(100, '<item>?</item>')}</questions></theme></themes></round>`,
      '',
      '<info><authors><author>Автор пакета</author></authors></info>',
    );
    const { pack } = run(xml);
    expect(pack.authors).toEqual(['Автор пакета']);
    expect(pack.rounds[0]?.themes[0]?.questions[0]?.authors).toEqual(['Автор пакета']);
    expect(pack.rounds[0]?.themes[1]?.questions.map((x) => x.authors)).toEqual([['Автор темы'], ['Автор вопроса']]);
    expect(pack.rounds[1]?.themes[0]?.questions[0]?.authors).toEqual(['Автор раунда']);
  });

  it('разрешает @id#примечание из global; нет записи — текст ссылки без @', () => {
    const xml = pkg(
      `<round name="Р"><themes><theme name="Т"><questions>
        <question price="100"><info><sources><source>@s1#стр. 5</source><source>@missing</source></sources></info><params><param name="question"><item>?</item></param></params><right><answer>a</answer></right></question>
      </questions></theme></themes></round>`,
      '',
      '<global><Sources><Source id="s1"><Title>Книга</Title><Author>Автор</Author></Source></Sources></global>',
    );
    const { pack } = run(xml);
    expect(pack.rounds[0]?.themes[0]?.questions[0]?.sources).toEqual(['Книга (Автор), стр. 5', 'missing']);
  });

  it.each(['forAll', 'stakeAll'])('%s — свой тип, без предупреждений', (type) => {
    const { pack, report } = single('<item>?</item>', ` type="${type}"`);
    expect(pack.rounds[0]?.themes[0]?.questions[0]?.type).toBe(type);
    expect(report.warnings).toEqual([]);
  });

  it('свой <script> не выполняется: тип прежний, предупреждение custom_script', () => {
    const script = '<script><step type="showContent"/></script><right><answer>a</answer></right>';
    const { pack, report } = run(pkg(`<round name="Р"><themes><theme name="Т"><questions>${
      q(100, '<item>?</item>', ' type="stake"', script)}</questions></theme></themes></round>`));
    expect(pack.rounds[0]?.themes[0]?.questions[0]?.type).toBe('stake');
    expect(report.warnings).toEqual([{ code: 'custom_script', location: { round: 'Р', theme: 'Т', question: 100 } }]);
  });

  it('logo без @ не указывается', () => {
    const xml = pkg(
      `<round name="Р"><themes><theme name="Т"><questions>${q(100, '<item>?</item>')}</questions></theme></themes></round>`,
      ' logo="http://x/y.png" difficulty="abc"',
    );
    const { pack, report } = run(xml);
    expect(pack.logo).toBeUndefined();
    expect(pack.difficulty).toBeUndefined();
    expect(report.warnings.map((w) => w.code)).toContain('external_media');
  });

  it('ключи прототипа из XML не ломают импорт', () => {
    for (const name of ['toString', 'constructor', '__proto__']) {
      const xml = pkg(
        `<round name="Р" type="${name}"><themes><theme name="Т"><questions>
          <question price="100" type="${name}"><params>
            <param name="${name}">x</param>
            <param name="question"><item type="${name}">y</item><item>Текст</item></param>
          </params><right><answer>a</answer></right></question>
        </questions></theme></themes></round>`,
      );
      const { pack, report } = run(xml);
      expect(pack.rounds[0]?.kind).toBe('standard');
      expect(pack.rounds[0]?.themes[0]?.questions[0]?.type).toBe('simple');
      const codes = report.warnings.map((w) => w.code);
      expect(codes).toContain('unknown_round_type');
      expect(codes).toContain('unknown_question_type');
      expect(codes).toContain('unknown_content_type');
      expect(codes).toContain('unsupported_param');
    }
  });

  it('тип раунда без учёта регистра', () => {
    const round = (type: string): string =>
      `<round name="${type}" type="${type}"><themes><theme name="Т"><questions>${q(100, '<item>?</item>')}</questions></theme></themes></round>`;
    const { pack, report } = run(pkg(round('Final') + round('ThemeList') + round('STANDART')));
    expect(pack.rounds.map((r) => r.kind)).toEqual(['final', 'final', 'standard']);
    expect(report.warnings.map((w) => w.code)).toEqual(['final_not_last']);
  });

  it('вопрос без показываемого содержимого удаляется', () => {
    const xml = pkg(
      `<round name="Р"><themes><theme name="Т"><questions>
        ${q(100, '<item>Живой</item>')}
        ${q(200, '')}
        ${q(300, '<item type="image" isRef="false">http://x/a.png</item>')}
        ${q(400, '<item type="image" isRef="true">нет.png</item>')}
      </questions></theme></themes></round>`,
    );
    const { pack, report } = run(xml);
    expect(pack.rounds[0]?.themes[0]?.questions.map((x) => x.price)).toEqual([100]);
    expect(report.warnings.filter((w) => w.code === 'empty_question_removed').map((w) => w.location?.question)).toEqual([
      200, 300, 400,
    ]);
  });

  it('secretNoQuestion без содержимого остаётся в пакете', () => {
    const xml = pkg(
      `<round name="Р"><themes><theme name="Т"><questions>
        <question price="100" type="secretNoQuestion"><params><param name="theme">Т1</param></params><right><answer>a</answer></right></question>
        ${q(200, '', ' type="secretNoQuestion"')}
      </questions></theme></themes></round>`,
    );
    const { pack, report } = run(xml);
    const questions = pack.rounds[0]?.themes[0]?.questions;
    expect(questions?.map((x) => [x.price, x.type, x.content])).toEqual([
      [100, 'secretNoQuestion', []],
      [200, 'secretNoQuestion', []],
    ]);
    expect(report.warnings).toEqual([]);
  });
});
