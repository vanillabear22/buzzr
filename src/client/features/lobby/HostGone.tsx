import { Pause } from 'lucide-react';
import { m } from '@/i18n';

/** Общий экран без ведущего (TV-HostGone): затемнение и карточка поверх игры, медиа под ней не трогаются. */
export function HostGoneOverlay() {
  return (
    <>
      <div aria-hidden="true" className="fixed inset-0 z-40 bg-[rgba(10,8,20,0.62)]" />
      <div role="alert" className="fixed top-1/2 left-1/2 z-40 flex w-[560px] max-w-[90vw] -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-3.5 rounded-[28px] bg-stage p-8 text-center lg:w-[800px] lg:p-12">
        <span className="flex size-16 items-center justify-center rounded-full bg-muted lg:size-24">
          <Pause aria-hidden="true" className="size-[30px] lg:size-11" />
        </span>
        <p className="font-title text-[30px] font-bold lg:text-[44px]">{m.game_host_gone_title()}</p>
        <p className="text-lg text-haze lg:text-[26px]">{m.game_host_gone_hint()}</p>
      </div>
    </>
  );
}

/** Строка на телефоне, когда действие ждёт ведущего (кот, аукцион, вычёркивание): кнопки под ней неактивны. */
export function HostGoneNote() {
  return (
    <p role="status" className="flex shrink-0 items-center gap-2.5 rounded-[20px] bg-ink/12 px-4 py-3 text-base font-semibold">
      <Pause aria-hidden="true" className="size-5 shrink-0" />
      {m.game_host_gone_wait()}
    </p>
  );
}
