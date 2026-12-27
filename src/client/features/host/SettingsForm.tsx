import { useId, useRef, useState } from 'react';
import { AUTO_SETTINGS, DEFAULT_SETTINGS, type GameSettings, type HostMode } from '../../../shared/game/index.ts';
import { m } from '@/i18n';
import { cn } from '@/lib/utils';
import { Button } from '@/ui/button';
import { Hint } from '@/ui/hint';
import { Kbd } from '@/ui/kbd';
import { Panel } from '@/ui/panel';
import { fieldBounds, parseField, withField, type NumericSettingKey } from './settings-form.ts';
import { useHostIntent } from './use-host-intent.ts';

type Drafts = Record<NumericSettingKey, string>;

function toDrafts(settings: GameSettings): Drafts {
  return {
    buzzSec: String(settings.buzzSec),
    answerSec: String(settings.answerSec),
    specialSec: String(settings.specialSec),
    roundMin: String(settings.roundMin),
    stakeSec: String(settings.stakeSec),
    finalRemoveSec: String(settings.finalRemoveSec),
    finalStakeSec: String(settings.finalStakeSec),
    finalAnswerSec: String(settings.finalAnswerSec),
    openDelaySec: String(settings.openDelaySec),
  };
}

const SLIDERS: readonly { key: NumericSettingKey; label: () => string; hint?: () => string }[] = [
  { key: 'buzzSec', label: () => m.host_settings_buzz() },
  { key: 'answerSec', label: () => m.host_settings_answer() },
  { key: 'specialSec', label: () => m.host_settings_special(), hint: () => m.host_settings_special_hint() },
  { key: 'roundMin', label: () => m.host_settings_round(), hint: () => m.host_settings_round_hint() },
  { key: 'stakeSec', label: () => m.host_settings_stake() },
];

const FINAL_FIELDS: readonly { key: NumericSettingKey; label: () => string }[] = [
  { key: 'finalRemoveSec', label: () => m.host_settings_final_remove() },
  { key: 'finalStakeSec', label: () => m.common_stake().toLowerCase() },
  { key: 'finalAnswerSec', label: () => m.common_answer().toLowerCase() },
];

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col">
      <h3 className="pb-1 text-xs font-semibold tracking-[0.06em] text-haze uppercase">{title}</h3>
      <div className="flex flex-col rounded-xl bg-bar px-4 py-0.5">{children}</div>
    </section>
  );
}

/** Название настройки и «?» с пояснением: на самой панели текста не должно быть много. */
function RowLabel({ id, label, hint }: { id?: string; label: string; hint?: React.ReactNode }) {
  return (
    <div className="flex flex-1 items-center gap-1">
      <span id={id} className="text-sm font-medium">{label}</span>
      {hint && <Hint label={m.host_settings_what({ label })}>{hint}</Hint>}
    </div>
  );
}

export function Switch({ label, checked, disabled = false, onChange }: { label: string; checked: boolean; disabled?: boolean; onChange: (next: boolean) => void }) {
  const id = useId();
  return (
    <div className="flex items-center gap-4 py-2">
      <label htmlFor={id} className="flex-1 text-sm font-medium">{label}</label>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn(
          'relative h-6 w-[42px] shrink-0 rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-50',
          checked ? 'bg-primary' : 'bg-muted',
        )}
      >
        <span className={cn('absolute top-[3px] size-[18px] rounded-full transition-[left] duration-150', checked ? 'left-[21px] bg-ink' : 'left-[3px] bg-haze')} />
      </button>
    </div>
  );
}

export function Segmented<T extends string>({ label, value, options, disabled = false, onChange, after }: {
  label: string;
  value: T;
  /** `hint` — что означает вариант. */
  options: readonly { value: T; label: string; hint: string }[];
  disabled?: boolean;
  onChange: (next: T) => void;
  after?: React.ReactNode;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-2 py-[9px]">
      <RowLabel id={id} label={label} hint={options.map((option) => (
        <p key={option.value}><b className="font-semibold">{option.label}</b> — {option.hint}</p>
      ))} />
      <div className="flex items-center gap-2.5">
        <div role="group" aria-labelledby={id} className="flex flex-1 gap-0.5 rounded-[9px] bg-ink p-[3px]">
          {options.map((option) => (
            <button
              key={option.value}
              type="button"
              aria-pressed={value === option.value}
              disabled={disabled}
              onClick={() => onChange(option.value)}
              className={cn(
                'h-8 flex-1 rounded-[7px] text-[13px] font-medium focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-50',
                value === option.value ? 'bg-muted text-paper' : 'text-haze hover:text-paper',
              )}
            >
              {option.label}
            </button>
          ))}
        </div>
        {after}
      </div>
    </div>
  );
}

export function Slider({ min, max, step = 1, value, disabled = false, labelledBy, onChange, onCommit }: {
  min: number;
  max: number;
  step?: number;
  value: number;
  disabled?: boolean;
  labelledBy: string;
  onChange: (next: number) => void;
  /** Ползунок отпустили. */
  onCommit?: () => void;
}) {
  const percent = max > min ? ((value - min) / (max - min)) * 100 : 0;
  return (
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      disabled={disabled}
      aria-labelledby={labelledBy}
      style={{ background: `linear-gradient(to right, var(--color-primary) ${percent}%, var(--color-muted) ${percent}%)` }}
      className="h-1.5 flex-1 cursor-pointer appearance-none rounded-full focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary disabled:opacity-50 [&::-moz-range-thumb]:size-[18px] [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-paper [&::-webkit-slider-thumb]:size-[18px] [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-paper"
      onChange={(event) => onChange(event.target.valueAsNumber)}
      onPointerUp={onCommit}
      onKeyUp={onCommit}
    />
  );
}

const numberInput = 'h-[34px] rounded-lg bg-muted text-center font-mono text-sm tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-primary aria-invalid:ring-2 aria-invalid:ring-destructive disabled:text-haze';

/**
 * Настройки комнаты (Host-Settings) — выезжающая справа панель. Слайдеры и поля сохраняются, когда их отпустили
 * или ушли из поля; переключатели и «Сбросить» — сразу. Источник правды — `settings` из view:
 * черновики пересобираются, когда оно изменилось.
 */
export function SettingsForm({ hostMode, settings, disabled, open, onOpenChange }: {
  /** Чьи это настройки: у автоведущего кнопки всегда открываются сами, отсчёт идёт после показа. */
  hostMode: HostMode;
  settings: GameSettings;
  disabled: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { run, busy, error } = useHostIntent();
  const content = useRef<HTMLDivElement>(null);
  const [drafts, setDrafts] = useState<Drafts>(() => toDrafts(settings));
  const [seen, setSeen] = useState(settings);
  if (seen !== settings && JSON.stringify(seen) !== JSON.stringify(settings)) {
    setSeen(settings);
    setDrafts(toDrafts(settings));
  }

  const send = (next: GameSettings) => void run({ type: 'updateSettings', settings: next });
  const commit = (key: NumericSettingKey) => {
    const next = withField(settings, key, drafts[key]);
    if (next) send(next);
  };
  const setDraft = (key: NumericSettingKey, value: string) => setDrafts((prev) => ({ ...prev, [key]: value }));

  function close(next: boolean) {
    // поле, из которого не ушли, сохраняется по blur — до закрытия
    const active = document.activeElement;
    if (!next && active instanceof HTMLInputElement && content.current?.contains(active)) active.blur();
    onOpenChange(next);
  }

  const invalidKeys = (Object.keys(drafts) as NumericSettingKey[]).filter((key) => !parseField(key, drafts[key]).ok);

  const numberField = (key: NumericSettingKey, label: string, className: string) => (
    <input
      type="text"
      inputMode="numeric"
      autoComplete="off"
      aria-label={label}
      value={drafts[key]}
      disabled={disabled}
      aria-invalid={invalidKeys.includes(key)}
      className={cn(numberInput, className)}
      onChange={(event) => setDraft(key, event.target.value)}
      onBlur={() => commit(key)}
      onKeyDown={(event) => {
        if (event.key === 'Enter') event.currentTarget.blur();
      }}
    />
  );

  return (
    <Panel
      open={open}
      onOpenChange={close}
      side="right"
      title={m.host_settings_title()}
      description={m.host_settings_hint()}
      contentRef={content}
      onKeyDown={(event) => {
        // Enter вне полей и кнопок — «Готово»
        const target = event.target;
        if (event.key === 'Enter' && !(target instanceof HTMLInputElement) && !(target instanceof HTMLButtonElement)) close(false);
      }}
      footer={
        <>
          <Button type="button" variant="ghost" size="sm" className="text-haze" disabled={disabled || busy} onClick={() => send(hostMode === 'auto' ? AUTO_SETTINGS : DEFAULT_SETTINGS)}>
            {m.host_settings_reset()}
          </Button>
          {error && <p role="alert" className="text-[13px] text-destructive">{error}</p>}
          <span className="flex-1" />
          <Button type="button" size="main" onClick={() => close(false)}>
            {m.common_done()}
            <Kbd>Enter</Kbd>
          </Button>
        </>
      }
    >
      <Group title={m.host_settings_group_times()}>
        {SLIDERS.map(({ key, label, hint }) => {
          const { min, max } = fieldBounds(key);
          const parsed = parseField(key, drafts[key]);
          const value = parsed.ok ? parsed.value : settings[key];
          return (
            <div key={key} className="flex items-center gap-4 py-2">
              <RowLabel id={`settings-${key}`} label={label()} hint={hint?.()} />
              <span className="flex w-[200px] shrink-0 items-center gap-3">
                <Slider
                  min={min}
                  max={max}
                  value={value}
                  disabled={disabled}
                  labelledBy={`settings-${key}`}
                  onChange={(next) => setDraft(key, String(next))}
                  onCommit={() => commit(key)}
                />
                <span aria-hidden="true" className="w-10 text-right font-mono text-[13px]">{value}</span>
              </span>
            </div>
          );
        })}
        <div className="flex items-center gap-4 py-2">
          <RowLabel label={m.host_settings_group_final()} hint={m.host_settings_final_hint()} />
          <div className="flex gap-2">
            {FINAL_FIELDS.map(({ key, label }) => (
              <label key={key} className="flex flex-col items-center gap-1">
                {numberField(key, label(), 'w-16')}
                <span aria-hidden="true" className="text-[11px] text-haze">{label()}</span>
              </label>
            ))}
          </div>
        </div>
      </Group>

      <Group title={m.host_settings_group_rules()}>
        {hostMode === 'auto' ? (
          <div className="flex items-center gap-4 py-2">
            <RowLabel label={m.host_settings_open_delay()} />
            {numberField('openDelaySec', m.host_settings_open_delay(), 'w-16')}
          </div>
        ) : <Segmented
          label={m.host_settings_open_label()}
          value={settings.openButtons}
          disabled={disabled}
          options={[
            { value: 'host', label: m.common_role_host(), hint: m.host_settings_open_host_hint() },
            { value: 'auto', label: m.host_settings_open_auto(), hint: m.host_settings_open_auto_hint() },
          ]}
          onChange={(openButtons) => send({ ...settings, openButtons })}
          after={settings.openButtons === 'auto' && (
            <>
              <span className="text-[13px] text-haze">{m.host_settings_open_after()}</span>
              {numberField('openDelaySec', m.host_settings_open_delay(), 'w-[52px]')}
              <span className="text-[13px] text-haze">{m.host_settings_seconds()}</span>
            </>
          )}
        />}
        {hostMode === 'human' && settings.openButtons === 'auto' && (
          <Segmented
            label={m.host_settings_timer_label()}
            value={settings.questionTimer}
            disabled={disabled}
            options={[
              { value: 'now', label: m.host_settings_timer_now(), hint: m.host_settings_timer_now_hint() },
              { value: 'afterShow', label: m.host_settings_timer_after_show(), hint: m.host_settings_timer_after_show_hint() },
            ]}
            onChange={(questionTimer) => send({ ...settings, questionTimer })}
          />
        )}
        <Segmented
          label={m.host_settings_answer_order_label()}
          value={settings.answerOrder}
          disabled={disabled}
          options={[
            { value: 'rebuzz', label: m.host_settings_answer_order_rebuzz(), hint: m.host_settings_answer_order_rebuzz_hint() },
            { value: 'queue', label: m.host_settings_answer_order_queue(), hint: m.host_settings_answer_order_queue_hint() },
          ]}
          onChange={(answerOrder) => send({ ...settings, answerOrder })}
        />
        <Switch
          label={m.host_settings_show_scores()}
          checked={settings.showPlayerScores}
          disabled={disabled}
          onChange={(showPlayerScores) => send({ ...settings, showPlayerScores })}
        />
        <Switch
          label={m.host_settings_show_screen_participants()}
          checked={settings.showScreenParticipants}
          disabled={disabled}
          onChange={(showScreenParticipants) => send({ ...settings, showScreenParticipants })}
        />
        <Switch
          label={m.host_settings_show_question_intro()}
          checked={settings.showQuestionIntro}
          disabled={disabled}
          onChange={(showQuestionIntro) => send({ ...settings, showQuestionIntro })}
        />
        <Switch
          label={m.host_settings_options_for_all()}
          checked={settings.optionsForAll}
          disabled={disabled}
          onChange={(optionsForAll) => send({ ...settings, optionsForAll })}
        />
      </Group>
      {invalidKeys.length > 0 && (
        <p role="alert" className="text-xs text-destructive">
          {invalidKeys.map((key) => {
            const { min, max } = fieldBounds(key);
            const label = FINAL_FIELDS.find((field) => field.key === key)?.label() ?? m.host_settings_open_delay();
            return `${label}: ${m.host_settings_range({ min, max })}`;
          }).join(' ')}
        </p>
      )}
    </Panel>
  );
}
