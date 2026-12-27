import { pendingAnswers, type PendingAnswer, type RoomCode, type State } from '../../../shared/game/index.ts';
import type { RoomControl, RoomObserver } from '../ports.ts';
import { AiError, type AiClient } from './AiClient.ts';
import { JUDGE_INSTRUCTIONS, judgeMessages, Verdict } from './judge-prompt.ts';

/** Две попытки по 10 секунд и пауза между ними. */
const TOTAL_MS = 21_000;
const REASON_MAX_LENGTH = 200;

/**
 * Судья: каждый ответ без вердикта — свой запрос к модели. Смотрит на состояние после каждого изменения:
 * запускает недостающие проверки и отменяет те, чей ответ вердикта уже не ждёт.
 */
export class JudgeService implements RoomObserver {
  /** Идущие проверки комнаты по `PendingAnswer.key`. */
  private readonly rooms = new Map<RoomCode, Map<string, AbortController>>();

  constructor(
    private readonly ai: Pick<AiClient, 'ask'>,
    private readonly control: RoomControl,
    private readonly logger: { error(obj: object, msg: string): void },
  ) {}

  changed(code: RoomCode, state: State): void {
    const pending = pendingAnswers(state);
    const running = this.rooms.get(code) ?? new Map<string, AbortController>();
    for (const [key, abort] of running) {
      if (pending.some((answer) => answer.key === key)) continue;
      running.delete(key);
      abort.abort();
    }
    if (pending.length === 0) this.rooms.delete(code);
    else this.rooms.set(code, running);
    for (const answer of pending) {
      if (running.has(answer.key)) continue;
      const abort = new AbortController();
      running.set(answer.key, abort);
      void this.judge(code, state.game?.id ?? '', answer, abort.signal);
    }
  }

  closed(code: RoomCode): void {
    for (const abort of this.rooms.get(code)?.values() ?? []) abort.abort();
    this.rooms.delete(code);
  }

  private async judge(code: RoomCode, game: string, answer: PendingAnswer, signal: AbortSignal): Promise<void> {
    const { playerId } = answer;
    try {
      const verdict = await this.ai.ask({
        purpose: 'judge', game, schema: Verdict, instructions: JUDGE_INSTRUCTIONS, messages: judgeMessages(answer), signal, totalMs: TOTAL_MS,
      }).catch((error: unknown) => {
        if (!(error instanceof AiError) && !signal.aborted) this.logger.error({ err: error, code }, 'judge failed');
        return null;
      });
      // ответ больше не ждёт: решил человек, вопрос пропустили, комнату закрыли
      if (signal.aborted) return;
      const at = this.control.now();
      this.control.apply(code, verdict
        ? { type: answer.action, at, playerId, correct: verdict.correct, reason: verdict.reason.slice(0, REASON_MAX_LENGTH) }
        : { type: 'judgeFailed', at, playerId });
    } catch (error) {
      this.logger.error({ err: error, code }, 'verdict not applied');
    }
  }
}
