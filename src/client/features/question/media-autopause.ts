/**
 * Автопауза медиа вопроса на экране: пока игрок отвечает, медиа стоит; кнопки снова открыты — продолжается.
 * Решение по смене шага вопроса (`null` — не вопрос).
 */
export function autoPauseAction(previous: string | null, current: string | null): 'pause' | 'resume' | null {
  if (current === 'answering' && previous !== 'answering') return 'pause';
  if (current === 'open' && previous === 'answering') return 'resume';
  return null;
}
