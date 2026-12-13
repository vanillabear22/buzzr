import { Dialog } from 'radix-ui';
import { useRef, useState } from 'react';
import { DEFAULT_SETTINGS, type GameSettings } from '../../../shared/game/index.ts';
import { m } from '@/i18n';
import { Button } from '@/ui/button';
import { Input } from '@/ui/input';
import { Label } from '@/ui/label';
import { fieldBounds, parseField, withField, type NumericSettingKey } from './settings-form.ts';
import { useHostIntent } from './use-host-intent.ts';

interface FieldDef {
  key: NumericSettingKey;
  label: () => string;
}

const TIME_FIELDS: readonly FieldDef[] = [
  { key: 'buzzSec', label: () => m.host_settings_buzz() },
  { key: 'answerSec', label: () => m.host_settings_answer() },
  { key: 'stakeSec', label: () => m.host_settings_stake() },
  { key: 'roundMin', label: () => m.host_settings_round() },
];

const FINAL_FIELDS: readonly FieldDef[] = [
  { key: 'finalRemoveSec', label: () => m.host_settings_final_remove() },
  { key: 'finalStakeSec', label: () => m.host_settings_final_stake() },
  { key: 'finalAnswerSec', label: () => m.host_settings_final_answer() },
];

type Drafts = Record<NumericSettingKey, string>;

function toDrafts(settings: GameSettings): Drafts {
  return {
    buzzSec: String(settings.buzzSec),
    answerSec: String(settings.answerSec),
    roundMin: String(settings.roundMin),
    stakeSec: String(settings.stakeSec),
    finalRemoveSec: String(settings.finalRemoveSec),
    finalStakeSec: String(settings.finalStakeSec),
    finalAnswerSec: String(settings.finalAnswerSec),
    openDelaySec: String(settings.openDelaySec),
  };
}

const radioClass =
  'size-4 accent-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';

/**
 * Настройки партии в лобби. Числа сохраняются по уходу из поля, переключатели и «Сбросить» — сразу.
 * Источник правды — `settings` из view: черновики пересобираются, когда оно изменилось.
 */
export function SettingsForm({ settings, disabled }: { settings: GameSettings; disabled: boolean }) {
  const { run, busy, error } = useHostIntent();
  const content = useRef<HTMLDivElement>(null);
  const [drafts, setDrafts] = useState<Drafts>(() => toDrafts(settings));
  const [seen, setSeen] = useState(settings);
  if (seen !== settings && JSON.stringify(seen) !== JSON.stringify(settings)) {
    setSeen(settings);
    setDrafts(toDrafts(settings));
  }

  const send = (next: GameSettings) => void run({ type: 'updateSettings', settings: next });

  function onOpenChange(open: boolean) {
    const active = document.activeElement;
    if (!open && active instanceof HTMLInputElement && content.current?.contains(active)) active.blur();
  }

  const renderField = ({ key, label }: FieldDef) => {
    const { min, max } = fieldBounds(key);
    const invalid = !parseField(key, drafts[key]).ok;
    const id = `settings-${key}`;
    return (
      <div key={key} className="flex flex-col gap-1">
        <Label htmlFor={id} className="text-xs text-muted-foreground">
          {label()}
        </Label>
        <Input
          id={id}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          value={drafts[key]}
          disabled={disabled}
          aria-invalid={invalid}
          aria-describedby={invalid ? `${id}-error` : undefined}
          className="h-8 w-24 font-mono tabular-nums"
          onChange={(event) => setDrafts((prev) => ({ ...prev, [key]: event.target.value }))}
          onBlur={() => {
            const next = withField(settings, key, drafts[key]);
            if (next) send(next);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') event.currentTarget.blur();
          }}
        />
        {invalid && (
          <p id={`${id}-error`} role="alert" className="text-xs text-destructive">
            {m.host_settings_range({ min, max })}
          </p>
        )}
      </div>
    );
  };

  return (
    <Dialog.Root onOpenChange={onOpenChange}>
      <Dialog.Trigger asChild>
        <Button type="button" variant="outline" size="sm">{m.host_settings_title()}</Button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50" />
        <Dialog.Content
          ref={content}
          className="fixed top-1/2 left-1/2 z-50 w-[calc(100%-2rem)] max-w-2xl max-h-[calc(100dvh-2rem)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-xl border border-border bg-card p-4 text-card-foreground shadow-xl sm:p-6"
        >
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-1">
              <Dialog.Title className="text-base font-semibold">{m.host_settings_title()}</Dialog.Title>
              <Dialog.Description className="text-xs text-muted-foreground">{m.host_settings_hint()}</Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <Button type="button" variant="ghost" size="sm">{m.host_settings_close()}</Button>
            </Dialog.Close>
          </div>
          <div className="mt-4 flex flex-col gap-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <fieldset>
                <legend className="mb-2 text-sm font-medium">{m.host_settings_group_times()}</legend>
                <div className="grid grid-cols-2 gap-3">{TIME_FIELDS.map(renderField)}</div>
              </fieldset>

              <fieldset>
                <legend className="mb-2 text-sm font-medium">{m.host_settings_group_final()}</legend>
                <div className="grid grid-cols-2 gap-3">{FINAL_FIELDS.map(renderField)}</div>
              </fieldset>
            </div>

         <fieldset className="flex flex-col gap-3" disabled={disabled}>
           <legend className="mb-1 text-sm font-medium">{m.host_settings_group_rules()}</legend>
           <div className="flex items-start gap-2">
             <input
               id="settings-falseStarts"
               type="checkbox"
               className={radioClass}
               checked={settings.falseStarts}
               onChange={(event) => send({ ...settings, falseStarts: event.target.checked })}
             />
             <div className="flex flex-col gap-0.5">
               <Label htmlFor="settings-falseStarts">{m.host_settings_false_starts()}</Label>
               <p className="text-xs text-muted-foreground">{m.host_settings_false_starts_hint()}</p>
             </div>
           </div>
           <div className="flex items-start gap-2">
             <input
               id="settings-showPlayerScores"
               type="checkbox"
               className={radioClass}
               checked={settings.showPlayerScores}
               aria-describedby="settings-showPlayerScores-hint"
               onChange={(event) => send({ ...settings, showPlayerScores: event.target.checked })}
             />
             <div className="flex flex-col gap-0.5">
               <Label htmlFor="settings-showPlayerScores">{m.host_settings_show_scores()}</Label>
               <p id="settings-showPlayerScores-hint" className="text-xs text-muted-foreground">
                 {m.host_settings_show_scores_hint()}
               </p>
             </div>
           </div>
           <div role="radiogroup" aria-label={m.host_settings_reveal_label()} className="flex flex-col gap-1.5">
             <p className="text-sm">{m.host_settings_reveal_label()}</p>
             <div className="flex flex-wrap gap-x-4 gap-y-1">
               {(['host', 'auto'] as const).map((value) => (
                 <label key={value} className="flex items-center gap-2 text-sm">
                   <input
                     type="radio"
                     name="settings-revealAfterCorrect"
                     className={radioClass}
                     checked={settings.revealAfterCorrect === value}
                     onChange={() => send({ ...settings, revealAfterCorrect: value })}
                   />
                   {value === 'host' ? m.host_settings_reveal_host() : m.host_settings_reveal_auto()}
                 </label>
               ))}
             </div>
           </div>
           <div role="radiogroup" aria-label={m.host_settings_open_label()} className="flex flex-col gap-1.5">
             <p className="text-sm">{m.host_settings_open_label()}</p>
             <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
               {(['host', 'auto'] as const).map((value) => (
                 <label key={value} className="flex items-center gap-2 text-sm">
                   <input
                     type="radio"
                     name="settings-openButtons"
                     className={radioClass}
                     checked={settings.openButtons === value}
                     onChange={() => send({ ...settings, openButtons: value })}
                   />
                   {value === 'host' ? m.host_settings_open_host() : m.host_settings_open_auto()}
                 </label>
               ))}
             </div>
             {settings.openButtons === 'auto' && renderField({ key: 'openDelaySec', label: () => m.host_settings_open_delay() })}
           </div>
           <div role="radiogroup" aria-label={m.host_settings_answer_order_label()} className="flex flex-col gap-1.5">
             <p className="text-sm">{m.host_settings_answer_order_label()}</p>
             <div className="flex flex-wrap gap-x-4 gap-y-1">
               {(['rebuzz', 'queue'] as const).map((value) => (
                 <label key={value} className="flex items-center gap-2 text-sm">
                   <input
                     type="radio"
                     name="settings-answerOrder"
                     className={radioClass}
                     checked={settings.answerOrder === value}
                     onChange={() => send({ ...settings, answerOrder: value })}
                   />
                   {value === 'rebuzz' ? m.host_settings_answer_order_rebuzz() : m.host_settings_answer_order_queue()}
                 </label>
               ))}
             </div>
           </div>
         </fieldset>

         <div className="flex flex-wrap items-center gap-3">
           <Button type="button" variant="outline" size="sm" disabled={disabled || busy} onClick={() => send(DEFAULT_SETTINGS)}>
             {m.host_settings_reset()}
           </Button>
           {error && (
             <p role="alert" className="text-sm text-destructive">
               {error}
             </p>
           )}
         </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
