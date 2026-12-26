import { useState } from 'react';
import { CircleQuestionMark } from 'lucide-react';
import { Tooltip } from 'radix-ui';

/** Значок «?» с пояснением: по наведению, фокусу и нажатию (на тачскрине наведения нет). */
export function Hint({ label, children }: { label: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Tooltip.Provider delayDuration={150}>
      <Tooltip.Root open={open} onOpenChange={setOpen}>
        <Tooltip.Trigger
          type="button"
          aria-label={label}
          className="shrink-0 rounded-full p-1 text-haze hover:text-paper focus-visible:outline-2 focus-visible:outline-primary"
          onClick={(event) => {
            // сам Tooltip по нажатию закрывается
            event.preventDefault();
            setOpen(true);
          }}
        >
          <CircleQuestionMark aria-hidden="true" className="size-4" />
        </Tooltip.Trigger>
        <Tooltip.Portal>
          <Tooltip.Content
            side="top"
            sideOffset={4}
            collisionPadding={12}
            className="z-50 flex max-w-[320px] flex-col gap-2 rounded-xl bg-muted px-3.5 py-2.5 text-[13px] leading-snug text-paper shadow-lg"
          >
            {children}
          </Tooltip.Content>
        </Tooltip.Portal>
      </Tooltip.Root>
    </Tooltip.Provider>
  );
}
