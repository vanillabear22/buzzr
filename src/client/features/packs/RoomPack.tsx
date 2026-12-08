import { Loader2, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import type { ImportWarning, PackInfo } from '../../../shared/protocol/index.ts';
import { describeError } from '@/lib/ack';
import { m } from '@/i18n';
import { formatBytes, formatDate, packStatsLine } from '@/lib/format';
import { useAsyncAction } from '@/lib/hooks/use-async-action';
import { useCallEffect } from '@/lib/hooks/use-call-effect';
import { call } from '@/lib/socket';
import { useGameStore } from '@/lib/store';
import { UploadError, uploadErrorMessage, uploadPack } from '@/lib/upload';
import { Button } from '@/ui/button';
import { DisclosureSummary } from './Disclosure.tsx';
import { warningContext, warningText } from './import-warnings.ts';

interface RoomPackProps {
  hostToken: string;
  selected: { id: string; name: string } | null;
  starting: boolean;
  onUploadingChange: (uploading: boolean) => void;
}

export function RoomPack({ hostToken, selected, starting, onUploadingChange }: RoomPackProps) {
  const hostReady = useGameStore((state) => state.hostReady);
  const input = useRef<HTMLInputElement>(null);
  const { run: runUpload, busy: uploading } = useAsyncAction();
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [info, setInfo] = useState<PackInfo | null>(null);
  const [infoError, setInfoError] = useState<{ id: string; message: string } | null>(null);
  const [request, setRequest] = useState(0);
  const id = selected?.id;

  useCallEffect(
    () => (hostReady && id ? call('host:packInfo', {}) : null),
    {
      onResult: ({ pack }) => {
        if (pack?.summary.id === id) {
          setInfo(pack);
          setInfoError(null);
        } else if (id) {
          setInfoError({ id, message: m.packs_info_failed() });
        }
      },
      onError: (error) => {
        if (id) setInfoError({ id, message: describeError(error) });
      },
    },
    [hostReady, id, request],
  );

  async function handleFile(file: File | undefined) {
    if (!file || starting || !hostReady) return;
    setUploadError(null);
    const result = await runUpload(async () => {
      onUploadingChange(true);
      try {
        await uploadPack(file, hostToken);
      } finally {
        onUploadingChange(false);
      }
    });
    if (!result.ok && !result.ignored) {
      setUploadError(uploadErrorMessage(result.error instanceof UploadError ? result.error.code : 'internal'));
    }
    if (input.current) input.current.value = '';
  }

  const pack = info?.summary.id === id ? info : null;
  const selectedError = infoError?.id === id ? infoError : null;
  return (
    <div className="grid min-w-0 gap-4 sm:grid-cols-[minmax(0,1fr)_auto]">
      {selected && (
        <div className="flex min-w-0 items-center gap-4">
          {pack?.logoUrl && <img src={pack.logoUrl} alt="" className="size-14 shrink-0 rounded-md bg-muted object-contain" />}
          <div className="min-w-0">
            <h3 className="font-semibold wrap-anywhere">{selected.name}</h3>
            {pack && <p className="text-sm text-muted-foreground">{packSummaryLine(pack)}</p>}
            {!pack && !selectedError && <p role="status" className="text-sm text-muted-foreground">{m.packs_info_loading()}</p>}
          </div>
        </div>
      )}
      {selectedError && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <p role="alert" className="text-destructive">{selectedError.message}</p>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={!hostReady}
            onClick={() => {
              setInfoError(null);
              setRequest((previous) => previous + 1);
            }}
          >
            {m.packs_retry()}
          </Button>
        </div>
      )}
      <input
        ref={input}
        type="file"
        accept=".siq"
        className="sr-only"
        tabIndex={-1}
        aria-label={m.packs_file_label()}
        onChange={(event) => void handleFile(event.target.files?.[0])}
      />
      <Button
        type="button"
        variant="outline"
        size="sm"
        className={selected ? 'justify-self-start sm:col-start-2 sm:row-start-1 sm:self-center' : 'justify-self-start'}
        disabled={uploading || starting || !hostReady}
        onClick={() => input.current?.click()}
      >
        {uploading ? <Loader2 aria-hidden="true" className="animate-spin motion-reduce:animate-none" /> : <Upload aria-hidden="true" />}
        {uploading ? m.packs_uploading() : selected ? m.packs_replace() : m.packs_upload()}
      </Button>
      {uploading && <p role="status" className="col-span-full text-sm text-muted-foreground">{m.packs_upload_progress()}</p>}
      {uploadError && <p role="alert" className="col-span-full text-sm text-destructive">{uploadError}</p>}
      {pack && <PackDetails pack={pack} />}
    </div>
  );
}

function packSummaryLine({ summary, report }: PackInfo): string {
  const { rounds, themes, questions, media } = report.stats;
  return [
    packStatsLine({ rounds, themes, questions }),
    m.packs_stat_media({ count: media }),
    formatBytes(summary.sizeBytes),
  ].join(' · ');
}

function PackDetails({ pack }: { pack: PackInfo }) {
  const metadata = [
    [m.packs_meta_authors(), pack.authors.join(', ')],
    [m.packs_meta_publisher(), pack.publisher],
    [m.packs_meta_date(), pack.date],
    [m.packs_meta_language(), pack.language],
    [m.packs_meta_difficulty(), pack.difficulty?.toString()],
    [m.packs_meta_restriction(), pack.restriction],
    [m.packs_meta_tags(), pack.tags.join(', ')],
    [m.packs_meta_format(), `SIQ v${pack.summary.sourceVersion}`],
    [m.packs_meta_uploaded(), formatDate(pack.summary.importedAt)],
  ].filter(([, value]) => value);

  return (
    <div className="col-span-full min-w-0 space-y-3">
      {pack.comment && <p className="text-sm whitespace-pre-wrap wrap-anywhere">{pack.comment}</p>}
      <details className="group border-t border-border pt-3 text-sm">
        <DisclosureSummary className="font-medium">{m.packs_details_title()}</DisclosureSummary>
        <dl className="mt-3 grid gap-3 sm:grid-cols-3">
        {metadata.map(([label, value]) => (
          <div key={label} className="min-w-0">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="wrap-anywhere">{value}</dd>
          </div>
        ))}
        </dl>
      </details>
      {pack.rounds.length > 0 && (
        <details className="group border-t border-border pt-3 text-sm">
          <DisclosureSummary className="font-medium">{m.packs_rounds_title()}</DisclosureSummary>
          <ol className="mt-4 grid items-start gap-4 md:grid-cols-2">
            {pack.rounds.map((round, index) => (
              <li key={index} className="min-w-0 rounded-lg border border-border p-4">
                <h4 className="font-medium wrap-anywhere">{round.name || (round.kind === 'final' ? m.packs_final() : m.common_round_number({ number: index + 1 }))}</h4>
                {round.comment && <p className="mt-1 whitespace-pre-wrap wrap-anywhere text-muted-foreground">{round.comment}</p>}
                <ul className="mt-2 divide-y divide-border text-muted-foreground">
                  {round.themes.map((theme, themeIndex) => (
                    <li key={themeIndex} className="py-1.5">
                      <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-3">
                        <span className="wrap-anywhere">{theme.name}</span>
                        <span className="tabular-nums">{m.packs_stat_questions({ count: theme.questions })}</span>
                      </div>
                      {theme.comment && <p className="whitespace-pre-wrap wrap-anywhere">{theme.comment}</p>}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>
        </details>
      )}
      {pack.report.warnings.length > 0 && <ImportWarnings warnings={pack.report.warnings} />}
    </div>
  );
}

function ImportWarnings({ warnings }: { warnings: readonly ImportWarning[] }) {
  const count = warnings.length;
  return (
    <details className="group text-sm">
      <DisclosureSummary className="font-medium">
        {m.packs_stat_warnings({ count })} {m.packs_warnings_suffix()}
      </DisclosureSummary>
      <ul className="mt-2 space-y-2 pl-3">
        {warnings.map((warning, index) => {
          const context = warningContext(warning);
          return (
            <li key={index} className="wrap-anywhere">
              {context && <p className="text-muted-foreground">{context}</p>}
              <p>{warningText(warning)}</p>
            </li>
          );
        })}
      </ul>
    </details>
  );
}
