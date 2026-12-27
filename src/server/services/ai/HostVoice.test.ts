import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { reduce, type Action, type State } from '../../../shared/game/index.ts';
import { lobbyWith, run, samplePack } from '../../../shared/game/testing.ts';
import type { ScreenMessage, ScreenRemark } from '../../../shared/protocol/index.ts';
import { AiError, type AiRequest } from './AiClient.ts';
import type { HostReply } from './host-prompt.ts';
import { HostVoice } from './HostVoice.ts';

beforeEach(() => { vi.useFakeTimers({ now: 1_000_000 }); });
afterEach(() => { vi.useRealTimers(); });

/** Комната без сервера: действия проходят через правила, ведущий узнаёт о каждом изменении. `random` 0.9 — реплика ни к кому. */
function room({ random = () => 0.9, gameId = 'g' }: { random?: () => number; gameId?: string } = {}) {
  const requests: { request: AiRequest<unknown>; reply: (reply: Partial<HostReply>) => Promise<void>; fail: (error: Error) => Promise<void> }[] = [];
  const stage: (ScreenMessage | ScreenRemark)[] = [];
  const logger = { error: vi.fn() };
  const settle = () => vi.advanceTimersByTimeAsync(0);
  const current = { state: run(lobbyWith(2), { type: 'setHostMode', at: 0, mode: 'auto' }) };
  const apply = (action: Action) => {
    const result = reduce(current.state, action);
    if (!result.ok) throw Object.assign(new Error(result.error.code), { code: result.error.code });
    current.state = result.state;
    voice.changed('ABCD', current.state);
  };
  const ask = (<T>(request: AiRequest<T>) => new Promise<T>((resolve, reject) => {
    request.signal.addEventListener('abort', () => reject(request.signal.reason as Error));
    requests.push({
      request: request as AiRequest<unknown>,
      reply: async (reply) => { resolve({ text: '', attitudes: [], ...reply } as T); await settle(); },
      fail: async (error) => { reject(error); await settle(); },
    });
  }));
  const voice = new HostVoice({
    ai: { ask }, control: { now: Date.now, apply: (_code, action) => apply(action) }, random, logger,
    stage: { sendMessageToScreens: (_code, message) => void stage.push(message), sendRemarkToScreens: (_code, remark) => void stage.push(remark) },
    scheduler: { setTimeout: (fn, ms) => setTimeout(fn, ms), clearTimeout: (handle) => clearTimeout(handle as NodeJS.Timeout) },
  });
  const act = (action: { type: Action['type'] } & Record<string, unknown>) => apply({ ...action, at: Date.now() } as Action);
  const start = (id = gameId) => act({ type: 'startGame', pack: samplePack(), random: 0, gameId: id });
  /** Последнее сообщение запроса: контекст и новости. */
  const news = (index = requests.length - 1) => String(requests[index]?.request.messages.at(-1)?.content);
  return { voice, requests, stage, current, act, start, news, logger, say: (text: string, playerId = 'p1') => voice.say('ABCD', playerId, text) };
}
/** Заставка уже обсуждена, на экране табло, 10 секунд прошли. */
async function onBoard(options?: Parameters<typeof room>[0]) {
  const env = room(options);
  env.start();
  await env.requests[0]?.reply({});
  env.act({ type: 'next' });
  vi.advanceTimersByTime(10_000);
  env.stage.length = 0;
  return env;
}
const openQuestion = (env: ReturnType<typeof room>, questionIndex = 1) => env.act({ type: 'pick', themeIndex: 0, questionIndex });
const reveal = (env: ReturnType<typeof room>) => env.act({ type: 'reveal' });

describe('HostVoice: сообщения игроков', () => {
  it('сообщение видно сразу, ответ — следом; отношение меняется, запрос знает имя, счёт и свежий контекст', async () => {
    const env = await onBoard();
    env.say('я же правильно сказал!');
    expect(env.stage).toEqual([{ from: 'p1', text: 'я же правильно сказал!' }]);
    expect(env.requests).toHaveLength(2);
    const name = env.current.state.players[0]!.name;
    expect(env.news()).toContain(`${name} пишет тебе: "я же правильно сказал!"`);
    expect(env.news()).toContain('"attitude":0');
    expect(env.requests[1]?.request).toMatchObject({ purpose: 'host', game: 'g', totalMs: 8000, retryFailed: false });
    await env.requests[1]?.reply({ text: 'Посмотрим.', attitudes: [{ player: ` ${name.toUpperCase()} `, value: -9, note: 'спорит' }, { player: 'Никто', value: 1, note: '' }] });
    expect(env.stage.at(-1)).toEqual({ text: 'Посмотрим.' });
    expect(env.current.state.attitudes).toMatchObject({ p1: { value: -5, note: 'спорит' } });
    expect(Object.keys(env.current.state.attitudes)).toEqual(['p1']);
  });

  it('сообщения за время запроса и до 10 секунд с его начала уходят одним следующим', async () => {
    const env = await onBoard();
    env.say('раз');
    env.say('два', 'p2');
    await env.requests[1]?.reply({ text: 'Ответ на раз.' });
    vi.advanceTimersByTime(9_999);
    expect(env.requests).toHaveLength(2);
    vi.advanceTimersByTime(1);
    expect(env.requests).toHaveLength(3);
    expect(env.news()).toContain('"два"');
    expect(env.news()).not.toContain('"раз"');
  });

  it('пустой ответ, сбой и срок — «промолчал»; ошибка правил доходит до игрока', async () => {
    const env = await onBoard();
    env.say('ау');
    await env.requests[1]?.reply({ text: '  ' });
    expect(env.stage.at(-1)).toEqual({ text: null });
    expect(() => env.say('ещё')).toThrowError(expect.objectContaining({ code: 'too_many_requests' }));
    vi.advanceTimersByTime(30_000);
    env.say('ещё');
    await env.requests[2]?.fail(new AiError('ai_unreachable'));
    expect(env.stage.slice(-2)).toEqual([{ from: 'p1', text: 'ещё' }, { text: null }]);
    expect(env.logger.error).not.toHaveBeenCalled();
  });

  it('пока играют вопрос, запросов нет; на показе ответа накопленное уходит вместе с событием', async () => {
    const env = await onBoard();
    openQuestion(env);
    env.say('подскажи');
    vi.advanceTimersByTime(60_000);
    expect(env.requests).toHaveLength(1);
    expect(env.stage).toHaveLength(1);
    reveal(env);
    expect(env.requests).toHaveLength(2);
    expect(env.news()).toMatch(/подскажи[^]*Правильный ответ: ответ Q2/);
    await env.requests[1]?.reply({ text: 'Поздно!' });
    vi.advanceTimersByTime(60_000);
    expect(env.requests).toHaveLength(2);
  });

  it('в финале молчит до раскрытия последнего', async () => {
    const env = await onBoard();
    for (const playerId of ['p1', 'p2']) env.act({ type: 'adjustScore', playerId, score: 100 });
    env.act({ type: 'skipRound' });
    for (const playerId of ['p1', 'p2']) env.act({ type: 'groupStake', playerId, amount: 10 });
    env.say('легкотня');
    for (const playerId of ['p1', 'p2']) env.act({ type: 'groupAnswer', playerId, text: 'ответ f' });
    env.act({ type: 'next' });
    vi.advanceTimersByTime(20_000);
    expect(env.requests).toHaveLength(1);
    env.act({ type: 'next' });
    expect(env.requests).toHaveLength(2);
    expect(env.news()).toContain('легкотня');
  });

  it('управление забрал человек — ответ отбрасывается целиком', async () => {
    const env = await onBoard();
    env.say('ну?');
    env.act({ type: 'setHostMode', mode: 'human' });
    await env.requests[1]?.reply({ text: 'Поздно', attitudes: [{ player: env.current.state.players[0]!.name, value: 3, note: 'x' }] });
    expect(env.stage).toHaveLength(1);
    expect(env.current.state.attitudes['p1']?.value).toBe(0);
    env.act({ type: 'setHostMode', mode: 'auto' });
    vi.advanceTimersByTime(20_000);
    expect(env.requests).toHaveLength(2);
  });

  it('длинная фраза обрезается по слову', async () => {
    const env = await onBoard();
    env.say('расскажи');
    await env.requests[1]?.reply({ text: 'слово '.repeat(80) });
    const { text } = env.stage.at(-1) as ScreenRemark;
    expect(text?.length).toBeLessThanOrEqual(240);
    expect(text).toMatch(/слово…$/);
  });
});

describe('HostVoice: события', () => {
  it('заставка, показ ответа и итоги; пустая реплика на экран не идёт', async () => {
    const env = room();
    env.start();
    expect(env.news()).toContain('Заставка раунда «Раунд 1»');
    await env.requests[0]?.reply({ text: '' });
    expect(env.stage).toEqual([]);
    env.act({ type: 'next' });
    openQuestion(env);
    vi.advanceTimersByTime(10_000);
    reveal(env);
    await env.requests[1]?.reply({ text: 'Никто не знал!' });
    expect(env.stage).toEqual([{ text: 'Никто не знал!' }]);
    vi.advanceTimersByTime(10_000);
    env.act({ type: 'finishGame' });
    expect(env.requests).toHaveLength(3);
    expect(env.news()).toContain('Партия закончена');
  });

  it('уже открыт следующий вопрос: и готовая реплика, и ждавшее событие отброшены, но в разговоре они есть', async () => {
    const env = await onBoard();
    openQuestion(env);
    reveal(env);
    env.act({ type: 'next' });
    openQuestion(env, 0);
    await env.requests[1]?.reply({ text: 'Про прошлый вопрос' });
    expect(env.stage).toEqual([]);
    // показ второго — раньше 10 секунд, а дальше сразу третий вопрос
    reveal(env);
    env.act({ type: 'next' });
    env.act({ type: 'pick', themeIndex: 1, questionIndex: 0 });
    vi.advanceTimersByTime(60_000);
    expect(env.requests).toHaveLength(2);
    reveal(env);
    expect(env.news()).toMatch(/Q1[^]*Q3/);
  });

  it('в одном случае из четырёх реплика обращена к случайному игроку', async () => {
    const env = await onBoard({ random: () => 0.2 });
    openQuestion(env);
    reveal(env);
    expect(env.news()).toContain(`Обратись в этой фразе к игроку ${env.current.state.players[0]!.name}`);
    await env.requests[1]?.reply({});
    // просьба обратиться — только к этой реплике
    vi.advanceTimersByTime(10_000);
    env.say('ау');
    expect(JSON.stringify(env.requests[2]?.request.messages)).not.toContain('Обратись');
  });

  it('лимит сервиса: минуту молчит и на события, и на сообщения', async () => {
    const env = await onBoard();
    env.say('раз');
    await env.requests[1]?.fail(new AiError('ai_rate_limited'));
    expect(env.stage.at(-1)).toEqual({ text: null });
    vi.advanceTimersByTime(30_000);
    env.say('два', 'p2');
    expect(env.stage.at(-1)).toEqual({ text: null });
    openQuestion(env);
    reveal(env);
    vi.advanceTimersByTime(29_999);
    expect(env.requests).toHaveLength(2);
    vi.advanceTimersByTime(1);
    env.say('три', 'p2');
    expect(env.requests).toHaveLength(3);
  });
});

describe('HostVoice: память', () => {
  it('история партии — в начале запроса, контекста в ней нет; начало не меняется', async () => {
    const env = await onBoard();
    env.say('первое');
    await env.requests[1]?.reply({ text: 'Ответ.' });
    vi.advanceTimersByTime(30_000);
    env.say('второе');
    const [before, after] = [env.requests[1]!.request.messages, env.requests[2]!.request.messages];
    expect(after.slice(0, before.length - 1)).toEqual(before.slice(0, -1));
    expect(after.slice(-3, -1)).toMatchObject([{ role: 'user', content: expect.stringContaining('первое') as string }, { role: 'assistant', content: expect.stringContaining('Ответ.') as string }]);
    expect(JSON.stringify(after.slice(0, -1))).not.toContain('lastAnswers');
  });

  it('больше 200 записей — остаются последние 100', async () => {
    const env = await onBoard();
    let longest = 0;
    for (let i = 0; i < 101; i++) {
      vi.advanceTimersByTime(30_000);
      env.say(`сообщение ${i}`);
      longest = Math.max(longest, env.requests.at(-1)!.request.messages.length);
      await env.requests.at(-1)?.reply({ text: `ответ ${i}` });
    }
    expect(longest).toBe(201);
    vi.advanceTimersByTime(30_000);
    env.say('последнее');
    const { messages } = env.requests.at(-1)!.request;
    expect(messages.length).toBeLessThanOrEqual(105);
    expect(messages.length).toBeGreaterThanOrEqual(101);
    expect(messages[0]?.role).toBe('user');
  });

  it('новая партия начинает разговор заново, ответ прошлой отброшен, отношение остаётся', async () => {
    const env = await onBoard();
    env.act({ type: 'setAttitudes', changes: [{ playerId: 'p1', value: 4, note: 'шутит' }] });
    env.act({ type: 'finishGame' });
    env.say('ещё партию!');
    env.act({ type: 'resetToLobby' });
    env.act({ type: 'selectPack', pack: { id: 'p', name: 'П' } });
    env.start('g2');
    await env.requests[1]?.reply({ text: 'Прошлая партия' });
    expect(env.stage).toHaveLength(1);
    expect(env.requests).toHaveLength(3);
    expect(env.requests[2]?.request).toMatchObject({ game: 'g2' });
    expect(env.requests[2]?.request.messages).toHaveLength(1);
    expect(env.news()).toContain('"attitudeNote":"шутит"');
  });

  it('после перезапуска сервера о том, что уже на экране, не говорит; удалённая комната — тишина', async () => {
    const saved = await onBoard();
    openQuestion(saved);
    reveal(saved);
    const env = room();
    env.current.state = JSON.parse(JSON.stringify(saved.current.state)) as State;
    env.voice.changed('ABCD', env.current.state);
    expect(env.requests).toHaveLength(0);
    env.say('с возвращением');
    expect(env.requests).toHaveLength(1);
    env.voice.closed('ABCD');
    await env.requests[0]?.reply({ text: 'Поздно' });
    expect(env.stage).toHaveLength(1);
  });
});
