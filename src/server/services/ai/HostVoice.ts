import type { ModelMessage } from 'ai';
import { hostContext, hostMoment, questionInPlay, type RoomCode, type State } from '../../../shared/game/index.ts';
import type { HostStage, RoomControl, RoomObserver, Scheduler } from '../ports.ts';
import { AiError, type AiClient } from './AiClient.ts';
import { HOST_INSTRUCTIONS, HOST_TEXT_MAX_LENGTH, hostMessages, HostReply, messageLine, momentLine } from './host-prompt.ts';

const TOTAL_MS = 8000;
/** Между началами запросов: шесть в минуту при любом числе игроков. */
const MIN_GAP_MS = 10_000;
/** После лимита сервиса ведущий молчит: остаток нужен судье, без него игра встанет. */
const RATE_LIMIT_MS = 60_000;
const HISTORY_LIMIT = 200;
const HISTORY_KEPT = 100;
const ADDRESS_CHANCE = 0.25;

/** Разговор одной партии. Живёт в памяти: перезапуск сервера его забывает. */
interface Talk {
  game: string;
  state: State;
  history: ModelMessage[];
  /** Что случилось с прошлого запроса: события и сообщения по порядку. */
  news: string[];
  /** Сколько сообщений игроков ждут ответа. */
  waiting: number;
  /** Последнее событие, о котором ещё можно сказать; `lastMoment` — последнее замеченное. */
  moment: string | null;
  lastMoment: string | null;
  running: AbortController | null;
  startedAt: number;
  mutedUntil: number;
  timer: unknown;
}

export interface HostVoiceDeps {
  ai: Pick<AiClient, 'ask'>;
  control: RoomControl;
  stage: HostStage;
  scheduler: Scheduler;
  /** Число в [0, 1). */
  random: () => number;
  logger: { error(obj: object, msg: string): void };
}

/**
 * ИИ-ведущий как собеседник: одна фраза на все сообщения игроков и событие игры. Не больше одного запроса на комнату;
 * пока вопрос играют, молчит и копит. Сбой модели выглядит как молчание, игра его не ждёт.
 */
export class HostVoice implements RoomObserver {
  private readonly talks = new Map<RoomCode, Talk>();

  constructor(private readonly deps: HostVoiceDeps) {}

  /** Бросает ошибку правил: пауза не прошла, ведёт человек. */
  say(code: RoomCode, playerId: string, text: string): void {
    const { control, stage } = this.deps;
    control.apply(code, { type: 'say', at: control.now(), playerId });
    stage.sendMessageToScreens(code, { from: playerId, text });
    const talk = this.talks.get(code);
    if (!talk) return;
    talk.news.push(messageLine(talk.state.players.find((player) => player.id === playerId)?.name ?? '', text));
    talk.waiting += 1;
    this.pump(code, talk);
  }

  changed(code: RoomCode, state: State): void {
    const { game } = state;
    if (!game || state.phase.kind === 'lobby') {
      this.closed(code);
      return;
    }
    const moment = hostMoment(state);
    let talk = this.talks.get(code);
    if (talk?.game !== game.id) {
      this.closed(code);
      talk = {
        game: game.id, state, history: [], news: [], waiting: 0, moment: null,
        // партия начинается с заставки; другое событие — это перезапуск сервера, о нём уже говорили
        lastMoment: moment && moment.kind !== 'round' ? moment.key : null,
        running: null, startedAt: -Infinity, mutedUntil: -Infinity, timer: null,
      };
      this.talks.set(code, talk);
    }
    talk.state = state;
    if (state.hostMode !== 'auto') {
      // управление у человека: ответ модели и всё, что ждало её, отбрасываются
      talk.running?.abort();
      Object.assign(talk, { running: null, news: [], waiting: 0, moment: null, lastMoment: moment?.key ?? talk.lastMoment });
      return;
    }
    if (moment && moment.key !== talk.lastMoment) {
      talk.news.push(momentLine(moment.kind, hostContext(state)));
      talk.moment = moment.key;
      talk.lastMoment = moment.key;
    }
    if (questionInPlay(state)) talk.moment = null;
    this.pump(code, talk);
  }

  closed(code: RoomCode): void {
    const talk = this.talks.get(code);
    if (!talk) return;
    talk.running?.abort();
    if (talk.timer !== null) this.deps.scheduler.clearTimeout(talk.timer);
    this.talks.delete(code);
  }

  /** Начинает запрос, если есть о чём говорить и уже можно; рано только по времени — ставит таймер. */
  private pump(code: RoomCode, talk: Talk): void {
    const { control, scheduler } = this.deps;
    if (talk.timer !== null) scheduler.clearTimeout(talk.timer);
    talk.timer = null;
    const now = control.now();
    if (now < talk.mutedUntil) {
      this.silent(code, talk);
      return;
    }
    if (talk.running || (talk.waiting === 0 && talk.moment === null) || questionInPlay(talk.state)) return;
    const wait = talk.startedAt + MIN_GAP_MS - now;
    if (wait > 0) {
      talk.timer = scheduler.setTimeout(() => this.pump(code, talk), wait);
      return;
    }
    void this.speak(code, talk);
  }

  private silent(code: RoomCode, talk: Talk): void {
    if (talk.waiting > 0) this.deps.stage.sendRemarkToScreens(code, { text: null });
    talk.waiting = 0;
    talk.moment = null;
  }

  private async speak(code: RoomCode, talk: Talk): Promise<void> {
    const { ai, control, stage, random, logger } = this.deps;
    const running = new AbortController();
    const { state, waiting, moment } = talk;
    const news = talk.news.join('\n');
    const addressee = moment?.startsWith('reveal') && random() < ADDRESS_CHANCE
      ? state.players[Math.floor(random() * state.players.length)]?.name ?? null : null;
    Object.assign(talk, { running, startedAt: control.now(), news: [], waiting: 0, moment: null });
    let reply: HostReply = { text: '', attitudes: [] };
    try {
      reply = await ai.ask({
        purpose: 'host', game: talk.game, schema: HostReply, instructions: HOST_INSTRUCTIONS,
        messages: hostMessages(talk.history, hostContext(state), news, addressee), signal: running.signal, totalMs: TOTAL_MS, retryFailed: false,
      });
    } catch (error) {
      if (running.signal.aborted) return;
      if (!(error instanceof AiError)) logger.error({ err: error, code }, 'host voice failed');
      else if (error.code === 'ai_rate_limited') talk.mutedUntil = control.now() + RATE_LIMIT_MS;
    }
    // управление забрал человек, началась другая партия или комнату закрыли
    if (running.signal.aborted) return;
    talk.running = null;
    // реплика только о событии опоздала: уже играют следующий вопрос
    if (waiting === 0 && questionInPlay(talk.state)) reply = { text: '', attitudes: [] };
    const text = clip(reply.text.trim());
    talk.history.push({ role: 'user', content: news }, { role: 'assistant', content: JSON.stringify({ ...reply, text }) });
    if (talk.history.length > HISTORY_LIMIT) talk.history = talk.history.slice(-HISTORY_KEPT);
    try {
      if (text || waiting > 0) stage.sendRemarkToScreens(code, { text: text || null });
      const changes = reply.attitudes.flatMap(({ player, value, note }) => {
        const id = talk.state.players.find((item) => item.name.toLowerCase() === player.trim().toLowerCase())?.id;
        return id === undefined ? [] : [{ playerId: id, value, note }];
      });
      if (changes.length > 0) control.apply(code, { type: 'setAttitudes', at: control.now(), changes });
      this.pump(code, talk);
    } catch (error) {
      logger.error({ err: error, code }, 'host reply not applied');
    }
  }
}

/** Модель считает символы плохо: лишнее отрезаем по слову, чтобы не тратить второй запрос. */
function clip(text: string): string {
  if (text.length <= HOST_TEXT_MAX_LENGTH) return text;
  const cut = text.slice(0, HOST_TEXT_MAX_LENGTH - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), HOST_TEXT_MAX_LENGTH / 2)).trimEnd()}…`;
}
