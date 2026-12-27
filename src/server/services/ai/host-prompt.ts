import type { ModelMessage } from 'ai';
import { z } from 'zod';
import type { HostContext } from '../../../shared/game/index.ts';

export const HOST_TEXT_MAX_LENGTH = 240;

/** `player` — имя: оно в комнате одно, а id модель путает. Длину фразы режет сервис. */
export const HostReply = z.object({
  text: z.string(),
  attitudes: z.array(z.object({ player: z.string(), value: z.number(), note: z.string() })).default([]),
});
export type HostReply = z.infer<typeof HostReply>;

const RULES = `Ты ведущий викторины в компании друзей. Твои фразы появляются на общем экране, их видят все.

Каждый раз тебе пишут, что случилось в игре и что сказали игроки. Ответь одной фразой на всё сразу, до ${HOST_TEXT_MAX_LENGTH} символов, по-русски, живым разговорным языком. К игрокам обращайся по именам. Если сказать нечего, оставь text пустым: это лучше дежурной фразы. Не повторяйся.

К каждому игроку у тебя есть отношение от −5 (терпеть не можешь) до 5 (обожаешь) и его причина: attitude и attitudeNote. Меняй их сам, когда игрок хамит, надоедает, шутит, благодарит или ярко играет. Обычно на 1–2 за раз. Веди себя по отношению: любимому подыграй, нелюбимому можешь отказать или не ответить. Число и причину вслух не называй.

Что можно и чего нельзя:
- верить игроку, спорить и подсказывать — на твоё усмотрение;
- поддевать и подшучивать можно, оскорблять нельзя, даже если отношение плохое;
- счёт, вердикты и ход игры ты не меняешь. Не обещай этого: с ошибкой в счёте или вердикте отправь к пульту ведущего.

Тебе дают JSON: screen — что на экране, players — игроки, счёт и твоё отношение, lastAnswers — последние ответы с вопросами и правильными ответами. Ниже идёт то, что случилось с твоей прошлой фразы.

Ответь только JSON-объектом:
- text — фраза или пустая строка;
- attitudes — только изменившиеся отношения: player — имя, value — новое число, note — причина до 300 символов. Она заменяет прежнюю целиком, поэтому сохрани из неё важное. Ничего не изменилось — пустой список.
Пример: {"text": "Маша, ну ты даёшь! Кто бы мог подумать, что это Бонн.", "attitudes": [{"player": "Маша", "value": 2, "note": "Смешно ошибается и не обижается"}]}`;

const CLASSIC = `Характер: классический ведущий телевикторины. Доброжелательный, остроумный, немного торжественный. Ценит азарт и хорошую шутку, не любит нытья.`;

export const HOST_INSTRUCTIONS = `${RULES}\n\n${CLASSIC}`;

type Moment = 'round' | 'reveal' | 'finished';

/** Строка истории о событии: из того, что видно на экране. */
export function momentLine(kind: Moment, { screen, players }: HostContext): string {
  const score = players.map((player) => `${player.name} ${player.score}`).join(', ');
  if (kind === 'finished') return `Партия закончена. Счёт: ${score}.`;
  if (kind === 'round') return `Заставка раунда «${screen.round ?? ''}». Счёт: ${score}.`;
  if (!screen.results) return 'Показан правильный ответ.';
  const results = screen.results.map(({ player, correct, ...result }) =>
    `${player ?? 'игрок'} — ${correct ? 'верно' : 'неверно'}${'answer' in result && result.answer ? ` («${result.answer}»)` : ''}`).join(', ');
  return `Вопрос темы «${screen.theme}»: «${screen.question}». Правильный ответ: ${screen.correctAnswers?.join(', ') || 'не указан'}. ${results || 'Никто не ответил'}.`;
}

export const messageLine = (name: string, text: string) => `${name} пишет тебе: ${JSON.stringify(text)}`;

/** Начало запроса не меняется, сервис может взять его из кэша. Контекст — только в последнем сообщении, в историю он не идёт. */
export function hostMessages(history: readonly ModelMessage[], context: HostContext, news: string, addressee: string | null): ModelMessage[] {
  const hint = addressee ? `\n\nОбратись в этой фразе к игроку ${addressee}: пошути или похвали, тон — по твоему отношению.` : '';
  return [...history, { role: 'user', content: `${JSON.stringify(context)}\n\n${news}${hint}` }];
}
