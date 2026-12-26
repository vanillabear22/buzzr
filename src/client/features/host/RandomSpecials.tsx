import { useId, useState } from 'react';
import { RANDOM_SPECIALS_PERCENT, RandomSpecialType, type RandomSpecials as Choice } from '../../../shared/game/index.ts';
import { m } from '@/i18n';
import { Button } from '@/ui/button';
import { Panel } from '@/ui/panel';
import { questionTypeLabel } from './format.ts';
import { Segmented, Slider, Switch } from './SettingsForm.tsx';

const TYPES = RandomSpecialType.options;
const DEFAULT_PERCENT = 20;

/** Случайные особые вопросы на одну партию: переключатель под пакетом и окно «Настроить». `null` — выключены. */
export function RandomSpecials({ value, onChange }: { value: Choice | null; onChange: (next: Choice | null) => void }) {
  const [open, setOpen] = useState(false);
  const shareId = useId();
  return (
    <section aria-label={m.host_specials_title()} className="flex min-h-[58px] items-center gap-4 rounded-xl bg-stage px-6 py-2">
      <div className="flex-1">
        <Switch
          label={m.host_specials_title()}
          checked={value !== null}
          onChange={(on) => onChange(on ? { percent: null, types: [...TYPES] } : null)}
        />
      </div>
      {value && (
        <>
          <Button type="button" variant="secondary" size="bar" onClick={() => setOpen(true)}>{m.host_specials_setup()}</Button>
          <Panel
            open={open}
            onOpenChange={setOpen}
            title={m.host_specials_title()}
            footer={
              <>
                <span className="flex-1" />
                <Button type="button" size="main" onClick={() => setOpen(false)}>{m.host_settings_done()}</Button>
              </>
            }
          >
            <div className="rounded-xl bg-bar px-4 py-0.5">
              <Segmented
                label={m.host_specials_share()}
                value={value.percent === null ? 'random' : 'percent'}
                options={[
                  { value: 'random', label: m.host_specials_random(), hint: m.host_specials_random_hint() },
                  { value: 'percent', label: m.host_specials_percent(), hint: m.host_specials_percent_hint() },
                ]}
                onChange={(mode) => onChange({ ...value, percent: mode === 'random' ? null : value.percent ?? DEFAULT_PERCENT })}
              />
              {value.percent !== null && (
                <div className="flex items-center gap-3 py-2">
                  <span id={shareId} className="sr-only">{m.host_specials_percent()}</span>
                  <Slider
                    {...RANDOM_SPECIALS_PERCENT}
                    step={5}
                    value={value.percent}
                    labelledBy={shareId}
                    onChange={(percent) => onChange({ ...value, percent })}
                  />
                  <span aria-hidden="true" className="w-12 text-right font-mono text-[13px]">{value.percent}%</span>
                </div>
              )}
            </div>
            <div role="group" aria-label={m.host_specials_types()} className="flex flex-col rounded-xl bg-bar px-4 py-0.5">
              {TYPES.map((type) => {
                const checked = value.types.includes(type);
                return (
                  <Switch
                    key={type}
                    label={questionTypeLabel(type)}
                    checked={checked}
                    disabled={checked && value.types.length === 1}
                    onChange={(on) => onChange({ ...value, types: TYPES.filter((item) => (item === type ? on : value.types.includes(item))) })}
                  />
                );
              })}
            </div>
          </Panel>
        </>
      )}
    </section>
  );
}
