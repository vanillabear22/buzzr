import { Dialog } from 'radix-ui';
import { X } from 'lucide-react';
import { m } from '@/i18n';
import { cn } from '@/lib/utils';
import { Kbd } from '@/ui/kbd';

interface PanelProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  /** Для скринридера; визуально не показывается. */
  description?: string;
  /** `right` — выезжающая справа панель на всю высоту (настройки), `center` — окно по центру. */
  side?: 'right' | 'center';
  footer?: React.ReactNode;
  children: React.ReactNode;
  onKeyDown?: React.KeyboardEventHandler<HTMLDivElement>;
  contentRef?: React.Ref<HTMLDivElement>;
}

/** Диалог пульта: шапка с заголовком и «Esc ✕», прокручиваемое тело, нижняя панель bg-bar. */
export function Panel({ open, onOpenChange, title, description, side = 'center', footer, children, onKeyDown, contentRef }: PanelProps) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-[rgb(10_8_20/0.62)]" />
        <Dialog.Content
          ref={contentRef}
          onKeyDown={onKeyDown}
          {...(description ? {} : { 'aria-describedby': undefined })}
          className={cn(
            'fixed z-50 flex flex-col bg-stage text-sm text-paper outline-none',
            side === 'right'
              ? 'inset-y-0 right-0 w-[480px] max-w-full'
              : 'top-1/2 left-1/2 max-h-[calc(100dvh-4rem)] w-[min(720px,calc(100%-2rem))] -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-2xl',
          )}
        >
          <div className="flex h-15 shrink-0 items-center gap-3 px-6">
            <Dialog.Title className="text-[17px] font-semibold">{title}</Dialog.Title>
            {description && <Dialog.Description className="sr-only">{description}</Dialog.Description>}
            <span className="flex-1" />
            <Dialog.Close
              aria-label={m.host_settings_close()}
              className="inline-flex h-8 items-center gap-2 rounded-lg px-2.5 text-haze hover:bg-accent focus-visible:outline-2 focus-visible:outline-primary"
            >
              <Kbd>Esc</Kbd>
              <X aria-hidden="true" className="size-4" />
            </Dialog.Close>
          </div>
          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-6 pb-5">{children}</div>
          {footer && <div className="flex h-17 shrink-0 items-center gap-2.5 bg-bar px-6">{footer}</div>}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
