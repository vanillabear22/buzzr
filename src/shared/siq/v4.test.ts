import { describe, expect, it } from 'vitest';
import { importSiq } from './import.ts';
import type { SiqImportResult } from './types.ts';
import { buildSiq } from './testing/buildSiq.ts';

const NS = 'xmlns="http://vladimirkhil.com/ygpackage3.0.xsd"';

function pkg(attrs: string, body: string, extra = ''): string {
  return `<?xml version="1.0" encoding="utf-8"?>\n<package name="Тест" version="4" ${attrs}>${extra}<rounds>${body}</rounds></package>`;
}

function importXml(contentXml: string, files: Record<string, string> = {}): SiqImportResult {
  return importSiq(buildSiq({ contentXml, files }));
}

function snapshotOf(result: SiqImportResult): unknown {
  return { pack: result.pack, report: result.report, media: result.media.map((m) => m.path) };
}

function singleQuestion(inner: string, files: Record<string, string> = {}, themeInfo = ''): SiqImportResult {
  return importXml(
    pkg(
      '',
      `<round name="Р"><themes><theme name="Т">${themeInfo}<questions>${inner}</questions></theme></themes></round>`,
    ),
    files,
  );
}

const firstQuestion = (r: SiqImportResult) => r.pack.rounds[0]!.themes[0]!.questions[0]!;

describe('parseV4: снапшоты', () => {
  it('классический пакет', () => {
    const encoded = '%D0%9A%D0%B0%D1%80%D1%82%D0%B8%D0%BD%D0%BA%D0%B0%20%D0%BA%D0%BE%D1%82%D0%B0.png';
    const xml = pkg(
      'id="abc" date="01.02.2020" difficulty="5" language="ru-RU" publisher="Клуб" restriction="12+"',
      `<round name="Раунд 1">
        <info><authors><author>Раундов</author></authors></info>
        <themes>
          <theme name="Животные">
            <info><comments>Тема про зверей</comments></info>
            <questions>
              <question price="100">
                <scenario>
                  <atom>Как зовут кота?</atom>
                  <atom type="say">Подсказка: он рыжий</atom>
                  <atom type="image">@${decodeURIComponent(encoded)}</atom>
                  <atom type="marker"/>
                  <atom type="image">@ответ.jpg</atom>
                </scenario>
                <right><answer>Барсик</answer></right>
                <wrong><answer>Мурзик</answer></wrong>
                <info><comments>Кот реальный</comments><sources><source>Интернет</source></sources></info>
              </question>
              <question price="200">
                <scenario>
                  <atom type="voice" time="10">@мяу.mp3</atom>
                  <atom>Кто мяукает?</atom>
                </scenario>
                <right><answer>Кошка</answer><answer>Кот</answer></right>
              </question>
            </questions>
          </theme>
          <theme name="Города">
            <info><authors><author>Темов</author></authors></info>
            <questions>
              <question price="300"><scenario><atom>Столица России?</atom></scenario><right><answer>Москва</answer></right></question>
              <question price="500"><scenario><atom type="video">@clip.mp4</atom></scenario><right><answer>Париж</answer></right></question>
            </questions>
          </theme>
        </themes>
      </round>
      <round name="Раунд 2" type="standart">
        <themes><theme name="Числа"><questions>
          <question price="100"><scenario><atom>2+2?</atom></scenario><right><answer>4</answer></right></question>
        </questions></theme></themes>
      </round>
      <round name="Финал" type="final">
        <themes>
          <theme name="Космос"><questions><question price="0"><scenario><atom>Первая планета?</atom></scenario><right><answer>Меркурий</answer></right></question></questions></theme>
          <theme name="Море"><questions><question price="0"><scenario><atom>Самый большой океан?</atom></scenario><right><answer>Тихий</answer></right></question></questions></theme>
        </themes>
      </round>`,
      `<tags><tag>животные</tag><tag>города</tag></tags><info><authors><author>Иван</author></authors><comments>Пакет для друзей</comments></info>`,
    );
    const result = importXml(xml, {
      [`Images/${encoded}`]: 'img',
      'Images/ответ.jpg': 'ans',
      'Audio/мяу.mp3': 'audio',
      'Video/clip.mp4': 'video',
    });
    expect(snapshotOf(result)).toMatchSnapshot();
    expect(result.report.warnings).toEqual([]);
  });

  it('спецвопросы', () => {
    const q = (price: number, typeXml: string, text: string) =>
      `<question price="${price}">${typeXml}<scenario><atom>${text}</atom></scenario><right><answer>ответ</answer></right></question>`;
    const xml = pkg(
      '',
      `<round name="Спец"><themes><theme name="Особые"><questions>
        ${q(100, '<type name="auction"/>', 'Аукцион')}
        ${q(200, '<type name="sponsored"/>', 'Спонсорский')}
        ${q(300, '<type name="cat"><param name="theme">Кошки</param><param name="cost">[100;500]/100</param><param name="self">false</param></type>', 'Кот в мешке')}
        ${q(400, '<type name="bagcat"><param name="theme">Собаки</param><param name="cost">200</param><param name="knows">after</param><param name="self">true</param></type>', 'Bag after')}
        ${q(500, '<type name="bagcat"><param name="theme">Птицы</param><param name="knows">before</param><param name="self">false</param></type>', 'Bag before')}
        ${q(600, '<type name="bagcat"><param name="theme">Рыбы</param><param name="knows">never</param><param name="self">true</param></type>', 'Bag never')}
        ${q(700, '<type name="mystery"/>', 'Неизвестный')}
      </questions></theme></themes></round>`,
    );
    const result = importXml(xml);
    expect(snapshotOf(result)).toMatchSnapshot();
    expect(result.pack.rounds[0]!.themes[0]!.questions.map((x) => x.type)).toEqual([
      'stake',
      'noRisk',
      'secret',
      'secret',
      'secretPublicPrice',
      'secretNoQuestion',
      'simple',
    ]);
  });

  it('«грязный» пакет', () => {
    const xml = `<?xml version="1.0"?>
<package name="Грязный" version="4" ${NS} difficulty="abc" logo="http://example.com/logo.png">
  <rounds>
    <round name="Странный" type="weird">
      <themes>
        <theme name="Всякое"><questions>
          <question price="100"><scenario><atom type="image">http://example.com/a.jpg</atom><atom>Текст</atom></scenario><right><answer>а</answer></right></question>
          <question price="200"><scenario><atom type="image">@нет.png</atom><atom>Без картинки</atom></scenario><right><answer>б</answer></right></question>
          <question price="-1"><scenario><atom>Пусто</atom></scenario><right><answer>в</answer></right></question>
          <question price="10.5"><scenario><atom>Нецелая</atom></scenario><right><answer>г</answer></right></question>
          <question price="300"><scenario><atom type="hologram">@h.bin</atom><atom>Голограмма</atom></scenario><right><answer>д</answer></right></question>
          <question price="400"><type name="cat"><param name="cost">много</param><param name="color">red</param></type><scenario><atom>Кривой cost</atom></scenario><right><answer>е</answer></right></question>
          <question price="500"><scenario/><right/></question>
        </questions></theme>
        <theme name="Пустая"><questions/></theme>
      </themes>
    </round>
  </rounds>
</package>`;
    const result = importXml(xml);
    expect(snapshotOf(result)).toMatchSnapshot();
    expect(result.report.warnings.map((w) => w.code).sort()).toMatchInlineSnapshot(`
      [
        "empty_question_removed",
        "empty_question_removed",
        "empty_theme_removed",
        "external_media",
        "external_media",
        "invalid_price",
        "missing_media",
        "unknown_content_type",
        "unknown_round_type",
        "unsupported_param",
        "unsupported_param",
      ]
    `);
  });
});

describe('parseV4: правила маппинга', () => {
  it('второй маркер игнорируется', () => {
    const r = singleQuestion(
      `<question price="100"><scenario><atom>Q</atom><atom type="marker"/><atom>A1</atom><atom type="marker"/><atom>A2</atom></scenario><right><answer>x</answer></right></question>`,
    );
    const q = firstQuestion(r);
    expect(q.content.map((c) => (c.kind === 'text' ? c.text : ''))).toEqual(['Q']);
    expect(q.answerContent.map((c) => (c.kind === 'text' ? c.text : ''))).toEqual(['A1', 'A2']);
  });

  it('time: >0, -1 и отсутствие', () => {
    const r = singleQuestion(
      `<question price="100"><scenario>
        <atom type="voice" time="7">@a.mp3</atom>
        <atom type="voice" time="-1">@b.mp3</atom>
        <atom type="voice">@c.mp3</atom>
      </scenario><right><answer>x</answer></right></question>`,
      { 'Audio/a.mp3': 'a', 'Audio/b.mp3': 'b', 'Audio/c.mp3': 'c' },
    );
    expect(firstQuestion(r).content).toEqual([
      { kind: 'audio', src: 'Audio/a.mp3', placement: 'background', durationSec: 7, waitForFinish: true },
      { kind: 'audio', src: 'Audio/b.mp3', placement: 'background', waitForFinish: false },
      { kind: 'audio', src: 'Audio/c.mp3', placement: 'background', waitForFinish: true },
    ]);
  });

  it('time сохраняется у текста и реплик', () => {
    const r = singleQuestion(
      `<question price="100"><scenario>
        <atom time="2">Подсказка</atom>
        <atom type="oral" time="-1">Реплика</atom>
        <atom type="say">Реплика по умолчанию</atom>
      </scenario><right><answer>x</answer></right></question>`,
    );
    expect(firstQuestion(r).content).toEqual([
      { kind: 'text', text: 'Подсказка', placement: 'screen', durationSec: 2, waitForFinish: true },
      { kind: 'text', text: 'Реплика', placement: 'replic', waitForFinish: false },
      { kind: 'text', text: 'Реплика по умолчанию', placement: 'replic', waitForFinish: true },
    ]);
  });

  it('авторы наследуются, комментарии нет', () => {
    const xml = pkg(
      '',
      `<round name="Р"><info><comments>комм раунда</comments></info><themes>
        <theme name="Т1"><info><authors><author>Тема</author></authors></info><questions>
          <question price="100"><scenario><atom>q</atom></scenario><right><answer>a</answer></right></question>
          <question price="200"><info><authors><author>Свой</author></authors></info><scenario><atom>q</atom></scenario><right><answer>a</answer></right></question>
        </questions></theme>
        <theme name="Т2"><questions>
          <question price="100"><scenario><atom>q</atom></scenario><right><answer>a</answer></right></question>
        </questions></theme>
      </themes></round>`,
      `<info><authors><author>Пакет</author></authors><sources><source>Источник</source></sources></info>`,
    );
    const r = importXml(xml);
    const [t1, t2] = r.pack.rounds[0]!.themes;
    expect(r.pack.authors).toEqual(['Пакет']);
    expect(t1!.questions.map((q) => q.authors)).toEqual([['Тема'], ['Свой']]);
    expect(t2!.questions[0]!.authors).toEqual(['Пакет']);
    expect(t2!.questions[0]!.sources).toEqual(['Источник']);
    expect(r.pack.rounds[0]!.comment).toBe('комм раунда');
    expect(t1!.comment).toBeUndefined();
    expect(t1!.questions[0]!.comment).toBeUndefined();
  });

  it('ссылки @id разрешаются по Texts/authors.xml и Texts/sources.xml; неразрешённые — текстом без @', () => {
    const xml = pkg(
      '',
      `<round name="Р"><themes><theme name="Т"><questions>
        <question price="100"><info><authors><author>@a1</author><author>@nobody</author></authors><sources><source>@s1#с. 7</source></sources></info><scenario><atom>q</atom></scenario><right><answer>a</answer></right></question>
      </questions></theme></themes></round>`,
      `<info><sources><source>@s1</source></sources></info>`,
    );
    const r = importXml(xml, {
      'Texts/authors.xml': '<?xml version="1.0" encoding="utf-8"?><Authors><Author id="a1"><Name>Иван</Name><Surname>Петров</Surname></Author></Authors>',
      'Texts/sources.xml': '<?xml version="1.0" encoding="utf-8"?><Sources><Source id="s1"><Title>Книга</Title></Source></Sources>',
    });
    const q = firstQuestion(r);
    expect(q.authors).toEqual(['Иван Петров', 'nobody']);
    expect(q.sources).toEqual(['Книга, с. 7']);
    expect(r.pack.sources).toEqual(['Книга']);
    expect(r.media).toEqual([]);
  });

  it('без Texts/*.xml ссылки сохраняются текстом', () => {
    const r = singleQuestion(
      '<question price="100"><info><authors><author>@a1</author></authors></info><scenario><atom>q</atom></scenario><right><answer>a</answer></right></question>',
    );
    expect(firstQuestion(r).authors).toEqual(['a1']);
  });

  it('один файл по двум ссылкам даёт один media', () => {
    const r = singleQuestion(
      `<question price="100"><scenario><atom type="image">@p.png</atom><atom type="marker"/><atom type="image">@p.png</atom></scenario><right><answer>x</answer></right></question>`,
      { 'Images/p.png': 'p' },
    );
    expect(r.media.map((m) => m.path)).toEqual(['Images/p.png']);
    expect(firstQuestion(r).content).toHaveLength(1);
    expect(firstQuestion(r).answerContent).toHaveLength(1);
  });

  it('ответ «007» остаётся строкой', () => {
    const r = singleQuestion(
      `<question price="100"><scenario><atom>q</atom></scenario><right><answer>007</answer></right></question>`,
    );
    expect(firstQuestion(r).answers).toEqual(['007']);
  });

  it('вопрос без показываемого контента удаляется', () => {
    const r = importXml(
      pkg(
        '',
        `<round name="Р"><themes><theme name="Т"><questions>
          <question price="100"><right><answer>x</answer></right></question>
          <question price="200"><scenario><atom type="image">http://e.com/a.png</atom></scenario><right><answer>x</answer></right></question>
          <question price="300"><scenario><atom>ok</atom></scenario><right><answer>x</answer></right></question>
        </questions></theme></themes></round>`,
      ),
    );
    expect(r.pack.rounds[0]!.themes[0]!.questions.map((q) => q.price)).toEqual([300]);
    expect(r.report.warnings.map((w) => w.code)).toEqual([
      'empty_question_removed',
      'external_media',
      'empty_question_removed',
    ]);
  });

  it('bagcat knows=never без атомов остаётся с пустым content', () => {
    const r = singleQuestion(
      `<question price="100"><type name="bagcat"><param name="knows">never</param></type><right><answer>x</answer></right></question>`,
    );
    expect(firstQuestion(r)).toMatchObject({ type: 'secretNoQuestion', content: [] });
    expect(r.report.warnings).toEqual([]);
  });

  it('ключи прототипа в типах вопроса и атома не ломают импорт', () => {
    const q = (price: number, type: string, atomType: string) =>
      `<question price="${price}"><type name="${type}"/><scenario><atom type="${atomType}">@x.png</atom><atom>t</atom></scenario><right><answer>a</answer></right></question>`;
    const r = singleQuestion(
      q(100, 'toString', 'constructor') + q(200, '__proto__', '__proto__') + q(300, 'constructor', 'toString'),
      { 'Images/x.png': 'x' },
    );
    const questions = r.pack.rounds[0]!.themes[0]!.questions;
    expect(questions.map((x) => x.type)).toEqual(['simple', 'simple', 'simple']);
    expect(questions.every((x) => x.content.length === 1)).toBe(true);
    expect(r.report.warnings.map((w) => w.code)).toEqual([
      'unknown_question_type',
      'unknown_content_type',
      'unknown_question_type',
      'unknown_content_type',
      'unknown_question_type',
      'unknown_content_type',
    ]);
  });

  it('метаданные пакета и логотип', () => {
    const xml = pkg(
      'logo="@logo.png" difficulty="7" language="ru" publisher="П" restriction="18+" date="2021"',
      `<round name="Р"><themes><theme name="Т"><questions><question price="1"><scenario><atom>q</atom></scenario><right><answer>a</answer></right></question></questions></theme></themes></round>`,
    );
    const r = importXml(xml, { 'Images/logo.png': 'l' });
    expect(r.pack).toMatchObject({
      logo: 'Images/logo.png',
      difficulty: 7,
      language: 'ru',
      publisher: 'П',
      restriction: '18+',
      date: '2021',
    });
    expect(r.media.map((m) => m.path)).toEqual(['Images/logo.png']);
  });

  it('типы раундов table/themeList и атомы oral/audio/html', () => {
    const q = `<question price="100"><scenario><atom type="oral">реплика</atom><atom type="audio">@s.mp3</atom><atom type="html">@p.html</atom><atom type="text"></atom></scenario><right><answer>a</answer></right></question>`;
    const xml = pkg(
      '',
      `<round name="A" type="table"><themes><theme name="T"><questions>${q}</questions></theme></themes></round>
       <round name="B" type="themeList"><themes><theme name="T"><questions>${q}</questions></theme></themes></round>`,
    );
    const r = importXml(xml, { 'Audio/s.mp3': 's', 'Html/p.html': 'h' });
    expect(r.pack.rounds.map((x) => x.kind)).toEqual(['standard', 'final']);
    expect(r.pack.rounds[0]!.themes[0]!.questions[0]!.content.map((c) => `${c.kind}/${c.placement}`)).toEqual([
      'text/replic',
      'audio/background',
      'html/screen',
    ]);
    expect(r.report.warnings).toEqual([]);
  });
});
