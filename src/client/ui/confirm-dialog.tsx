import { useRef } from 'react';
import { m } from '@/i18n';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/ui/alert-dialog';
import { Kbd } from '@/ui/kbd';

interface ConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: React.ReactNode;
  /** Подпись кнопки действия. */
  action: string;
  destructive?: boolean;
  disabled?: boolean;
  onAction: () => void;
}

/** Единственный диалог подтверждения: «Отмена Esc» и действие «Enter» одного размера, фокус на действии. */
export function ConfirmDialog({ open, onOpenChange, title, description, action, destructive = false, disabled, onAction }: ConfirmDialogProps) {
  const actionRef = useRef<HTMLButtonElement>(null);
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent
        overlayClassName="bg-[rgb(10_8_20/0.62)]"
        // Enter в макете — подтверждение: фокус на действие, а не на «Отмену» (по умолчанию Radix)
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          actionRef.current?.focus();
        }}
        className="w-[460px] gap-3 rounded-2xl border-0 bg-stage p-6 sm:max-w-[460px]"
      >
        <AlertDialogHeader className="place-items-start gap-3 text-left">
          <AlertDialogTitle className="text-lg font-semibold">{title}</AlertDialogTitle>
          <AlertDialogDescription className="text-sm leading-[1.55] text-haze">{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="mt-3 flex-row justify-end gap-2.5">
          <AlertDialogCancel variant="ghost" size="main" className="text-haze">
            {m.host_dialog_cancel()}
            <Kbd>Esc</Kbd>
          </AlertDialogCancel>
          <AlertDialogAction ref={actionRef} variant={destructive ? 'destructive' : 'default'} size="main" disabled={disabled} onClick={onAction}>
            {action}
            <Kbd>Enter</Kbd>
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
