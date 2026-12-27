import { useState } from 'react';
import type { OptionView, PlayerPublic } from '../../../shared/game/index.ts';
import type { ImportWarning } from '../../../shared/protocol/index.ts';
import { Reveal } from '@/features/bids/FinalScreen';
import { GroupAnswers, Submitted } from '@/features/bids/GroupTiles';
import { SecretStake, StakeForm } from '@/features/bids/StakeForm';
import { PhoneBoard } from '@/features/board/PhoneBoard';
import { ImportWarningList } from '@/features/packs/ImportWarningList';
import { OptionForm } from '@/features/question/OptionForm';
import { Content } from '@/features/question/QuestionStage';
import { VerdictReasons } from '@/features/host/VerdictReasons';
import { TalkStrip } from '@/features/talk/HostTalk';
import { SayToHost } from '@/features/talk/SayToHost';
import { AskHost, WrittenAnswer } from '@/features/question/WrittenAnswer';
import { useScreenPlayback } from '@/features/question/use-media-playback';
import { PLAYER_HEX, playerBg } from '@/lib/player-colors';
import { BarDivider, BottomBar, TopBar, barPill } from '@/ui/app-bar';
import { Button } from '@/ui/button';
import { ConfirmDialog } from '@/ui/confirm-dialog';
import { Hint } from '@/ui/hint';
import { Input } from '@/ui/input';
import { Kbd } from '@/ui/kbd';
import { HomeLogo, Logo } from '@/ui/logo';
import { OfflineMark } from '@/ui/offline-mark';
import { Panel } from '@/ui/panel';
import { PlayerAvatar } from '@/ui/player-avatar';
import { PlayerDot } from '@/ui/player-dot';
import { ProcessStatus } from '@/ui/process-status';
import { Section } from '@/ui/section';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/ui/select';
import { StarRating } from '@/ui/star-rating';
import { FitBox } from '@/ui/fit-box';
import { StageText } from '@/ui/stage-text';

const tokens = [['ink', 'bg-ink'], ['bar', 'bg-bar'], ['stage', 'bg-stage'], ['muted', 'bg-muted'], ['haze', 'bg-haze'], ['paper', 'bg-paper'], ['primary', 'bg-primary'], ['destructive', 'bg-destructive']] as const;
const variants = ['default', 'secondary', 'ghost', 'destructive'] as const;

const textOption = (text: string, i: number): OptionView =>
  ({ label: String.fromCharCode(65 + i), item: { kind: 'text', text, placement: 'screen' } });
const imageOption = (fill: string, i: number): OptionView => ({
  label: String.fromCharCode(65 + i),
  item: {
    kind: 'image', src: fill, placement: 'screen', waitForFinish: true,
    url: `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="400" height="600"><rect width="400" height="600" fill="${fill}"/></svg>`)}`,
  },
});
const LONG = 'Довольно длинный вариант ответа, который не помещается в одну строку на карточке вопроса';
const players: PlayerPublic[] = ['Аня', 'Боря', 'Константин', 'Вика', 'Гоша', 'Даша', 'Егор', 'Жанна']
  .map((name, i) => ({ id: `p${i}`, name, color: i, score: 0, connected: true }));
const groupResults = ['Берлин', 'Париж', LONG, '', 'берлин', 'Рим', 'Берлин', 'Бонн']
  .map((answer, i) => ({ playerId: `p${i}`, answer, correct: /берлин/i.test(answer), delta: 0 }));
const board = { themes: ['Столицы', 'Кино девяностых и нулевых', LONG].map((name, t) => ({
  name, cells: [100, 200, 300, 400, 1000].map((price, questionIndex) => ({ questionIndex, price, played: questionIndex < t })),
})) };
const chose = (labels: string, right: string) => [...labels].map((answer, i) => ({ playerId: `p${i}`, answer, correct: answer === right }));
const optionDemos: { title: string; question: string; options: OptionView[]; results?: { playerId: string; correct: boolean; answer: string }[]; group?: boolean }[] = [
  { title: '2 варианта', question: 'Земля круглая?', options: ['Правда', 'Ложь'].map(textOption) },
  { title: '4 варианта: выбран неверный', question: 'Столица Германии?', options: ['Париж', 'Лондон', 'Берлин', 'Мадрид'].map(textOption), results: [{ playerId: 'p0', correct: false, answer: 'A' }] },
  { title: '6 вариантов: показ ответа', question: 'Сколько будет 6 × 7?', options: ['36', '40', '41', '42', '48', '49'].map(textOption).map((o) => (o.label === 'D' ? { ...o, correct: true } : o)) },
  { title: 'Длинный текст', question: `Какой вариант короче? ${LONG}`, options: [LONG, 'Короткий', LONG, 'Средний по длине вариант'].map(textOption) },
  { title: 'Длинное слово', question: 'Что это?', options: ['Достопримечательность', 'Фейк'].map(textOption).map((o) => (o.label === 'A' ? { ...o, correct: true } : o)) },
  { title: 'Изображения', question: 'Где зелёный?', options: ['#f24d2e', '#58d2a5', '#8176f5', '#f4a826'].map(imageOption) },
  { title: 'Для всех: кто что выбрал', question: 'Столица Германии?', options: ['Париж', 'Лондон', 'Берлин', 'Мадрид'].map(textOption).map((o) => (o.label === 'C' ? { ...o, correct: true } : o)), results: chose('CCACCCCB', 'C'), group: true },
  { title: 'Для всех: изображения', question: 'Где зелёный?', options: ['#f24d2e', '#58d2a5', '#8176f5', '#f4a826'].map(imageOption).map((o) => (o.label === 'B' ? { ...o, correct: true } : o)), results: chose('BBBBBBBA', 'B'), group: true },
];

/** Витрина общих элементов `client/ui` (только dev, `/dev/ui`): всё, из чего собираются экраны, на одной странице. */
export function Component() {
  const [panel, setPanel] = useState(false);
  const [confirm, setConfirm] = useState<'default' | 'destructive' | null>(null);
  const [stars, setStars] = useState<number | null>(null);
  const media = useScreenPlayback(null);
  return (
    <div className="flex min-h-dvh flex-col text-sm">
      <TopBar title="Витрина UI">
        <BarDivider />
        <span className="text-[13px] text-haze">Контекст</span>
        <span className="font-mono text-sm font-semibold">AB12</span>
        <span className={barPill}>Пилюля статуса</span>
        <span className="flex-1" />
        <Button variant="ghost" size="bar" className="text-haze">Действие ghost</Button>
        <Button variant="secondary" size="bar">Действие secondary</Button>
      </TopBar>

      <main className="flex flex-1 flex-col gap-4 px-6 py-5">
        <Section title="Цвета (токены)">
          <div className="flex flex-wrap gap-3">
            {tokens.map(([name, bg]) => (
              <div key={name} className="flex flex-col items-center gap-1.5">
                <span className={`size-14 rounded-lg ring-1 ring-paper/10 ${bg}`} />
                <span className="text-xs text-haze">{name}</span>
              </div>
            ))}
          </div>
        </Section>

        <Section title="Шрифты и логотип">
          <div className="flex flex-wrap items-end gap-8">
            <Logo className="text-[40px]" />
            <HomeLogo logoClassName="text-base" />
            <span className="font-title text-[26px] font-bold">Unbounded — заголовки и цены 500</span>
            <span className="text-[15px]">Onest — основной текст</span>
            <span className="font-mono text-[15px] font-semibold text-primary">Martian Mono 0:15</span>
          </div>
        </Section>

        <Section title="Кнопки: стандарт — size bar (шапка, панели, строки) и main (главное действие, диалоги)">
          {(['bar', 'main'] as const).map((size) => (
            <div key={size} className="flex flex-wrap items-center gap-2.5">
              <span className="w-12 font-mono text-xs text-haze">{size}</span>
              {variants.map((variant) => <Button key={variant} variant={variant} size={size}>{variant}</Button>)}
              <Button size={size}>С клавишей<Kbd>Enter</Kbd></Button>
              <Button size={size} disabled>disabled</Button>
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="w-12 font-mono text-xs text-haze">иконки</span>
            <Button variant="ghost" size="icon-sm" aria-label="sm">×</Button>
            <Button variant="secondary" size="icon-sm" aria-label="sm">↑</Button>
          </div>
        </Section>

        <div className="grid gap-4 lg:grid-cols-2">
          <Section title="Карточка Section" aside={<Button variant="ghost" size="bar" className="text-haze">aside</Button>}>
            <ul className="flex flex-col gap-2">
              {['Строка списка', 'Вторая строка'].map((row) => (
                <li key={row} className="flex items-center gap-3 rounded-lg bg-bar py-1 pr-1 pl-3">
                  <span className="min-w-0 flex-1 truncate font-medium">{row}</span>
                  <span className="text-xs text-haze">мета · 12 вопросов</span>
                  <Button variant="ghost" size="bar" className="text-haze">Удалить</Button>
                </li>
              ))}
            </ul>
            <p className="rounded-[10px] bg-bar p-5 text-center text-sm text-haze">Пустое состояние</p>
          </Section>

          <Section title="Поля">
            <label className="grid gap-1.5 text-[13px] text-haze">Input<Input placeholder="Плейсхолдер" className="text-paper" /></label>
            <label className="grid gap-1.5 text-[13px] text-haze">Textarea
              <textarea rows={2} className="rounded-lg bg-ink p-3 text-sm text-paper outline-none focus-visible:ring-2 focus-visible:ring-primary" />
            </label>
            <label className="grid gap-1.5 text-[13px] text-haze">Select
              <Select defaultValue="a">
                <SelectTrigger className="w-full text-paper"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="a">Вариант</SelectItem><SelectItem value="b">Другой</SelectItem></SelectContent>
              </Select>
            </label>
            <p role="alert" className="text-[13px] text-destructive">Текст ошибки</p>
            <div className="flex items-center gap-1 text-sm">Название с пояснением Hint<Hint label="Что это значит">Короткое пояснение простыми словами.</Hint></div>
          </Section>

          <Section title="Диалоги">
            <div className="flex flex-wrap gap-2.5">
              <Button variant="secondary" size="bar" onClick={() => setConfirm('default')}>ConfirmDialog</Button>
              <Button variant="secondary" size="bar" onClick={() => setConfirm('destructive')}>ConfirmDialog destructive</Button>
              <Button variant="secondary" size="bar" onClick={() => setPanel(true)}>Panel</Button>
            </div>
          </Section>

          <Section title="Идущий процесс ProcessStatus">
            <ProcessStatus>Загружаем историю…</ProcessStatus>
            <ProcessStatus error action={<Button variant="secondary" size="bar">Повторить</Button>}>Нет ответа от сервера. Повторяем автоматически.</ProcessStatus>
            <div className="grid grid-cols-2 gap-4 rounded-[10px] bg-ink p-6">
              <ProcessStatus size="page">Создаём комнату…</ProcessStatus>
              <ProcessStatus size="page" error action={<Button variant="secondary" size="bar">Повторить</Button>}>Нет ответа от сервера. Повторяем автоматически.</ProcessStatus>
            </div>
          </Section>

          <Section title="Игроки (8 цветов)">
            <div className="flex flex-wrap items-center gap-3">
              {PLAYER_HEX.map((_, color) => <PlayerAvatar key={color} name={`Игрок ${color + 1}`} color={color} />)}
              <PlayerAvatar name="Не в сети" color={0} off /><OfflineMark className="text-haze" />
              {PLAYER_HEX.map((_, color) => <PlayerDot key={color} color={color} decorative />)}
            </div>
          </Section>

          <Section title="Оценка StarRating (пульт и телефон)">
            <div className="flex flex-wrap items-center gap-6">
              <StarRating label="Оценка на пульте" value={stars} onChange={setStars} className="text-primary" />
              <div className={`rounded-2xl p-4 text-ink ${playerBg(1)}`}>
                <StarRating label="Оценка на телефоне" value={stars} onChange={setStars} starClassName="size-11" />
              </div>
            </div>
          </Section>

          <Section title="Отчёт импорта ImportWarningList">
            <ImportWarningList className="text-sm" warnings={[
              { code: 'final_not_last', location: { round: 'Финал' } },
              ...[100, 200, 600].flatMap((question): ImportWarning[] => [
                { code: 'custom_script', location: { round: '3', theme: 'Кино', question } },
                { code: 'unsupported_param', params: { name: 'answerType', reason: 'unsupported' }, location: { round: '3', theme: 'Кино', question } },
              ]),
            ]} />
          </Section>
        </div>

        <Section title="Общий экран и телефон (шоу)">
          <div className="flex flex-wrap items-start gap-6">
            <div className="flex h-48 w-[420px] rounded-xl bg-ink p-6 text-center">
              <FitBox maxHeight={0.5} maxWidth={0.2} className="flex-1"><StageText>FitBox: текст занимает всё место блока и всегда помещается</StageText></FitBox>
            </div>
            <div className="w-[340px] rounded-2xl bg-ink p-5"><Button size="phone">Кнопка телефона</Button></div>
          </div>
        </Section>
        <Section title="Варианты ответа: общий экран и телефон отвечающего">
          <div className="grid gap-4 lg:grid-cols-2">
            {optionDemos.map(({ title, question, options, results = [], group }) => (
              <figure key={title} className="flex min-w-0 flex-col gap-1.5">
                <figcaption className="text-xs text-haze">{title}</figcaption>
                <div className="[container-type:inline-size]">
                  <div className="flex aspect-[2/1] w-full rounded-xl bg-ink p-6 [--u:calc(100cqw/1920)]">
                    <Content items={[{ kind: 'text', text: question, placement: 'screen' }]} media={media} options={options} results={results} players={group ? players : undefined} optionsNow={group ?? false} />
                  </div>
                </div>
              </figure>
            ))}
            <figure className="flex min-w-0 flex-col gap-1.5">
              <figcaption className="text-xs text-haze">Для всех: кто сдал и кто что написал</figcaption>
              <div className="[container-type:inline-size]">
                <div className="rounded-xl bg-stage p-6 [--spacing:calc(var(--u)*4)] [--u:calc(100cqw/1920)]">
                  <Submitted participants={players.map(({ id }) => id)} players={players} done={['p0', 'p3']} />
                  <GroupAnswers results={groupResults} players={players} />
                </div>
              </div>
            </figure>
            {[3, 8].map((count) => (
              <figure key={count} className="flex min-w-0 flex-col gap-1.5">
                <figcaption className="text-xs text-haze">Ставка всех и финал: раскрытие, игроков — {count}</figcaption>
                <div className="[container-type:inline-size]">
                  <div className="flex aspect-[2/1] w-full flex-col gap-6 rounded-xl bg-stage p-12 [--spacing:calc(var(--u)*4)] [--u:calc(100cqw/1920)]">
                    <Reveal participants={players.slice(0, count).map(({ id }) => id)} players={players} answers={count === 8 ? ['Берлин'] : null}
                      revealed={groupResults.slice(0, count === 8 ? 8 : 2).map((r) => ({ ...r, stake: 300 }))} />
                  </div>
                </div>
              </figure>
            ))}
            <div className={`flex h-[560px] w-[340px] rounded-2xl p-5 text-ink ${playerBg(1)}`}>
              <OptionForm color={1} busy={false} button="Ответить" unavailable={['A']} onSubmit={() => undefined}
                options={[{ label: 'A', text: 'Париж' }, { label: 'B', text: LONG }, { label: 'C', text: null }]}>
                <p className="text-[21px] font-medium">Столица Германии?</p>
              </OptionForm>
            </div>
          </div>
        </Section>
        <Section title="Автоведущий: табло на телефоне, письменный ответ на экране, причины вердиктов на пульте">
          <VerdictReasons players={players} results={[
            { playerId: players[0]?.id ?? '', correct: true, delta: 300, answer: 'Берлен', reason: 'Опечатка в названии Берлин' },
            { playerId: players[1]?.id ?? '', correct: false, delta: -300, answer: LONG, reason: LONG },
          ]} />
          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <div className={`w-[340px] rounded-2xl p-5 text-ink ${playerBg(2)}`}>
              <PhoneBoard board={board} color={2} busy={false} onPick={() => undefined} />
            </div>
            <div className="[container-type:inline-size]">
              <div className="rounded-xl bg-stage p-6 [--spacing:calc(var(--u)*4)] [--u:calc(100cqw/1920)]">
                <WrittenAnswer player={players[0]} text="Берлин" />
                <WrittenAnswer player={players[1]} text={LONG} />
                <AskHost />
              </div>
            </div>
          </div>
        </Section>
        <Section title="Разговор с ИИ-ведущим: сообщения и фраза на экране, строка на телефоне">
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="[container-type:inline-size]">
              <div className="flex flex-col gap-6 rounded-xl bg-background p-6 [--spacing:calc(var(--u)*4)] [--u:calc(100cqw/1920)]">
                <TalkStrip players={players} talk={{ messages: [{ from: players[0]?.id ?? '', text: 'Я же правильно сказал!' }], remark: { text: 'Правильно, но на минуту позже, чем нужно.' } }} />
                <TalkStrip players={players} talk={{ messages: players.slice(0, 3).map(({ id }) => ({ from: id, text: LONG })), remark: { text: `${LONG} ${LONG}` } }} />
                <TalkStrip players={players} talk={{ messages: [{ from: players[1]?.id ?? '', text: 'Ау' }], remark: { text: null } }} />
              </div>
            </div>
            <div className={`flex w-[340px] flex-col gap-4 rounded-2xl p-5 text-ink ${playerBg(1)}`}>
              <SayToHost say={{ pause: null, unwelcome: false }} busy={false} error={null} onSay={() => Promise.resolve(true)} />
              {[false, true].map((unwelcome) => (
                <SayToHost key={String(unwelcome)} say={{ pause: { startedAt: 0, durationMs: 72_000, pausedAt: 0 }, unwelcome }} busy={false} error={null} onSay={() => Promise.resolve(true)} />
              ))}
            </div>
          </div>
        </Section>
        <Section title="Ставка на телефоне: аукцион, ставка всех, финал">
          <div className="flex flex-wrap gap-4">
            <div className={`flex h-[480px] w-[340px] flex-col justify-end rounded-2xl p-5 text-ink ${playerBg(3)}`}>
              <StakeForm min={600} max={2400} color={3} busy={false} onStake={() => undefined}
                pass={{ disabled: false, onClick: () => undefined }} allIn={{ amount: 2400, onClick: () => undefined }} />
            </div>
            {[null, 1200].map((stake) => (
              <div key={stake} className={`flex h-[480px] w-[340px] flex-col gap-4 rounded-2xl p-5 text-ink ${playerBg(1)}`}>
                <SecretStake kicker="Ставка всех · цена 300" themeName="Столицы" stake={stake} min={300} max={2400} color={1} busy={false}
                  countdown={null} onStake={() => undefined} />
              </div>
            ))}
          </div>
        </Section>
      </main>

      <BottomBar>
        <Button variant="secondary" size="bar">Вторичное</Button>
        <span className="text-[13px] text-haze">Сводка · статус</span>
        <span className="flex-1" />
        <p className="text-[13px] text-haze">Подсказка</p>
        <Button size="main">Главное действие<Kbd>Enter</Kbd></Button>
      </BottomBar>

      <ConfirmDialog
        open={confirm !== null}
        onOpenChange={(open) => !open && setConfirm(null)}
        title={confirm === 'destructive' ? 'Завершить игру?' : 'Пропустить раунд?'}
        description="Описание последствий действия в одну-две строки."
        action={confirm === 'destructive' ? 'Завершить' : 'Пропустить'}
        destructive={confirm === 'destructive'}
        onAction={() => setConfirm(null)}
      />
      <Panel title="Panel" open={panel} onOpenChange={setPanel} footer={<><span className="flex-1" /><Button size="main" onClick={() => setPanel(false)}>Готово</Button></>}>
        <p className="text-haze">Тело панели прокручивается, внизу — панель bg-bar.</p>
      </Panel>
    </div>
  );
}
