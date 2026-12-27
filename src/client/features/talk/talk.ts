import type { ScreenMessage, ScreenRemark } from '../../../shared/protocol/index.ts';

/** Разговор с ИИ-ведущим на общем экране: последние сообщения и фраза, которой он на них ответил. */
export interface Talk {
  messages: readonly ScreenMessage[];
  remark: ScreenRemark | null;
}

export const NO_TALK: Talk = { messages: [], remark: null };
/** Больше на экране не поместится. */
const SHOWN = 3;

/** Новое сообщение после ответа ведущего начинает разговор заново. */
export function withMessage({ messages, remark }: Talk, message: ScreenMessage): Talk {
  return { messages: [...(remark ? [] : messages), message].slice(-SHOWN), remark: null };
}

export const withRemark = ({ messages }: Talk, remark: ScreenRemark): Talk => ({ messages, remark });
