import { describe, expect, it, vi } from 'vitest';
import type { Question } from '../../../shared/pack/index.ts';
import type { Action, State } from '../../../shared/game/index.ts';
import { lobbyWith, must, question, run } from '../../../shared/game/testing.ts';
import { reduce } from '../../../shared/game/index.ts';
import { AiClient } from './AiClient.ts';
import { JudgeService } from './JudgeService.ts';
import { mockModel, promptOf } from './testing.ts';

const RIGHT = '{"reason":"опечатка","correct":true}';
const WRONG = '{"reason":"другой город","correct":false}';

/** Партия автоведущего с одним групповым вопросом: каждый из игроков ответил по очереди. */
function answered(answers: string[], extra: Partial<Question> = {}): State {
  const pack = { formatVersion: 1 as const, name: 'П', authors: [], sources: [], tags: [], rounds: [
    { name: 'Р', kind: 'standard' as const, themes: [{ name: 'Столицы', questions: [question(100, 'Германия?', { type: 'forAll', answers: ['Берлин'], ...extra })] }] }] };
  return run(lobbyWith(answers.length), { type: 'setHostMode', at: 0, mode: 'auto' }, { type: 'startGame', at: 0, pack, random: 0, gameId: 'g' }, { type: 'next', at: 1 },
    { type: 'pick', at: 2, themeIndex: 0, questionIndex: 0 }, { type: 'openButtons', at: 3 },
    ...answers.map((text, i): Action => ({ type: 'groupAnswer', at: 4, playerId: `p${i + 1}`, text })));
}

/** Комната без сервера: действия судьи проходят через правила, и он узнаёт о каждом изменении. */
function room(state: State, model: ReturnType<typeof mockModel> | null) {
  const logger = { error: vi.fn(), warn: vi.fn() };
  const actions: Action[] = [];
  const current = { state };
  const apply = (action: Action) => {
    current.state = must(reduce(current.state, action));
    judge.changed('ABCD', current.state);
  };
  const judge = new JudgeService(new AiClient({ model, log: { write: () => {} }, logger, retryPauseMs: 1 }),
    { now: () => 100, apply: (_code, action) => { actions.push(action); apply(action); } }, logger);
  judge.changed('ABCD', state);
  return { judge, actions, current, apply, logger };
}
/** Модель, которая отвечает, когда скажут. */
function held() {
  const release: ((reply: string) => void)[] = [];
  return { release, model: mockModel(() => new Promise((resolve) => release.push(resolve))) };
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

describe('JudgeService', () => {
  it('каждый спорный ответ — свой запрос; в нём только вопрос и этот ответ', async () => {
    const model = mockModel(RIGHT, WRONG);
    const { actions, current } = room(answered(['берлин', 'Берлен', 'Бонн'], { comment: 'С 1990 года', content: [
      { kind: 'text', text: 'Столица?', placement: 'screen' }, { kind: 'image', src: 'x.png', placement: 'screen', waitForFinish: false }] }), model);
    await vi.waitFor(() => expect(actions).toHaveLength(2));
    expect(actions).toMatchObject([
      { type: 'groupJudge', playerId: 'p2', correct: true, reason: 'опечатка' }, { type: 'groupJudge', playerId: 'p3', correct: false }]);
    expect(current.state.phase).toMatchObject({ group: { verdicts: { p1: true, p2: true, p3: false } } });
    expect(model.doGenerateCalls).toHaveLength(2);
    for (const text of ['Столицы', 'Столица?', 'image', 'Берлин', 'С 1990 года', 'Берлен']) expect(promptOf(model)).toContain(text);
    for (const text of ['Бонн', 'x.png', ...current.state.players.map(({ name }) => name)]) expect(promptOf(model)).not.toContain(text);
  });

  it('повторная рассылка второй запрос не запускает', async () => {
    const { model, release } = held();
    const { judge, current, actions } = room(answered(['Берлен', 'Берлин']), model);
    judge.changed('ABCD', current.state);
    judge.changed('ABCD', { ...current.state });
    await vi.waitFor(() => expect(release).toHaveLength(1));
    await settle();
    expect(model.doGenerateCalls).toHaveLength(1);
    release[0]?.(RIGHT);
    await vi.waitFor(() => expect(actions).toHaveLength(1));
  });

  it.each<[string, Action]>([
    ['решил человек', { type: 'groupJudge', at: 50, playerId: 'p1', correct: false }],
    ['управление забрали', { type: 'setHostMode', at: 50, mode: 'human' }],
    ['партию закончили', { type: 'finishGame', at: 50 }],
  ])('%s — опоздавший вердикт отброшен', async (_name, action) => {
    const { model, release } = held();
    const { apply, actions, logger } = room(answered(['Берлен', 'Берлин']), model);
    await vi.waitFor(() => expect(release).toHaveLength(1));
    apply(action);
    release[0]?.(RIGHT);
    await settle();
    expect(actions).toEqual([]);
    expect(logger.error).not.toHaveBeenCalled();
  });

  it('управление забрали и вернули: ответ проверяют заново', async () => {
    const { model, release } = held();
    const { apply, actions } = room(answered(['Берлен', 'Берлин']), model);
    await vi.waitFor(() => expect(release).toHaveLength(1));
    apply({ type: 'setHostMode', at: 50, mode: 'human' });
    apply({ type: 'setHostMode', at: 60, mode: 'auto' });
    await vi.waitFor(() => expect(release).toHaveLength(2));
    release[1]?.(WRONG);
    await vi.waitFor(() => expect(actions).toMatchObject([{ correct: false }]));
  });

  it('комнату удалили — запрос отменён', async () => {
    const { model, release } = held();
    const { judge, actions } = room(answered(['Берлен', 'Берлин']), model);
    await vi.waitFor(() => expect(release).toHaveLength(1));
    judge.closed('ABCD');
    await settle();
    expect(model.doGenerateCalls[0]?.abortSignal?.aborted).toBe(true);
    expect(actions).toEqual([]);
  });

  it('модель не справилась или не подключена — ответ ждёт человека, остальные вердикты остаются', async () => {
    const replies = [WRONG, 'мусор', 'мусор'];
    const { actions, current } = room(answered(['Бонн', 'Берлен']), mockModel(...replies));
    await vi.waitFor(() => expect(actions).toHaveLength(2));
    expect(actions).toMatchObject([{ type: 'groupJudge', playerId: 'p1' }, { type: 'judgeFailed', playerId: 'p2' }]);
    expect(current.state.phase).toMatchObject({ group: { verdicts: { p1: false }, judgeFailed: ['p2'] } });
    const offline = room(answered(['Бонн']), null);
    await vi.waitFor(() => expect(offline.actions).toMatchObject([{ type: 'judgeFailed' }]));
  });

  it('длинная причина обрезается, вердикт не теряется', async () => {
    const { actions, current } = room(answered(['Берлен']), mockModel(JSON.stringify({ reason: 'я'.repeat(500), correct: true })));
    await vi.waitFor(() => expect(actions).toHaveLength(1));
    expect(current.state.phase).toMatchObject({ group: { verdicts: { p1: true }, reasons: { p1: 'я'.repeat(200) } } });
  });
});
