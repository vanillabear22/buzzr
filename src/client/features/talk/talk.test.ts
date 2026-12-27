import { expect, it } from 'vitest';
import { NO_TALK, withMessage, withRemark } from './talk.ts';

const say = (text: string) => ({ from: 'p1', text });

it('видны последние три сообщения и ответ на них; следующее сообщение начинает заново', () => {
  const asked = ['1', '2', '3', '4'].map(say).reduce(withMessage, NO_TALK);
  expect(asked).toEqual({ messages: ['2', '3', '4'].map(say), remark: null });
  const answered = withRemark(asked, { text: null });
  expect(answered).toEqual({ messages: asked.messages, remark: { text: null } });
  expect(withMessage(answered, say('5'))).toEqual({ messages: [say('5')], remark: null });
});
