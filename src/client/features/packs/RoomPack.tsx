import { Loader2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { HOST_TOKEN_HEADER, type ImportWarning, type PackInfo } from '../../../shared/protocol/index.ts';
import { editor } from '../../../shared/protocol/editor.ts';
import { describeError } from '@/lib/ack';
import { EditorFailureError, editorJson, editorMessage } from '@/lib/editor';
import { m } from '@/i18n';
import { formatBytes, formatDate, packStatsParts } from '@/lib/format';
import { useAsyncAction } from '@/lib/hooks/use-async-action';
import { useCallEffect } from '@/lib/hooks/use-call-effect';
import { call } from '@/lib/socket';
import { useGameStore } from '@/lib/store';
import { UploadError, uploadErrorMessage, uploadPack } from '@/lib/upload';
import { cn } from '@/lib/utils';
import { Button } from '@/ui/button';
import { Panel } from '@/ui/panel';
import { DisclosureSummary } from './Disclosure.tsx';
import { ImportWarningList } from './ImportWarningList.tsx';
import { OwnPacks, type OwnPack } from './OwnPacks.tsx';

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
  const [dragging, setDragging] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  // null — «Моих пакетов» нет: пульт открыт не через localhost этого компьютера
  const [own, setOwn] = useState<OwnPack[] | null>(null);
  const [ownOpen, setOwnOpen] = useState(false);
  const id = selected?.id;

  const loadOwn = useCallback(() => editorJson('list').then((data) => setOwn(editor.library.parse(data))).catch(() => setOwn(null)), []);
  useEffect(() => { void loadOwn(); }, [loadOwn]);

  async function playOwn(pack: OwnPack) {
    if (starting || !hostReady) return;
    setUploadError(null);
    const result = await runUpload(async () => {
      onUploadingChange(true);
      try {
        await editorJson('play', { id: pack.id, revision: pack.revision }, { [HOST_TOKEN_HEADER]: hostToken });
      } finally {
        onUploadingChange(false);
      }
    });
    if (result.ok) setOwnOpen(false);
    else if (!result.ignored) {
      const code = result.error instanceof EditorFailureError ? result.error.detail.code : null;
      const changed = code === 'revision_conflict' || code === 'not_found';
      setUploadError(changed ? m.packs_own_changed() : editorMessage(result.error));
      if (changed) void loadOwn();
      setOwnOpen(false);
    }
  }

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
  const canUpload = !uploading && !starting && hostReady;
  const pick = () => input.current?.click();
  const openOwn = () => { void loadOwn(); setOwnOpen(true); };

  return (
    <section
      aria-labelledby="lobby-pack-heading"
      className={cn('flex min-h-[320px] flex-1 flex-col gap-4 rounded-xl bg-stage p-6', dragging && 'ring-2 ring-primary')}
      onDragOver={(event) => {
        if (!canUpload || !event.dataTransfer.types.includes('Files')) return;
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
      }}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        void handleFile(event.dataTransfer.files[0]);
      }}
    >
      <input
        ref={input}
        type="file"
        accept=".siq"
        className="sr-only"
        tabIndex={-1}
        aria-label={m.packs_file_label()}
        onChange={(event) => void handleFile(event.target.files?.[0])}
      />
      <div className="flex items-center gap-3">
        <h2 id="lobby-pack-heading" className="text-[13px] font-semibold text-haze">{m.host_lobby_pack_title()}</h2>
        <span className="flex-1" />
        {selected && own && (
          <Button type="button" variant="ghost" size="sm" className="text-[13px] font-semibold text-haze" disabled={!canUpload} onClick={openOwn}>
            {m.packs_own()}
          </Button>
        )}
        {selected && (
          <Button type="button" variant="ghost" size="sm" className="text-[13px] font-semibold text-haze" disabled={!canUpload} onClick={pick}>
            {uploading && <Loader2 aria-hidden="true" className="animate-spin motion-reduce:animate-none" />}
            {uploading ? m.packs_uploading() : own ? m.packs_from_disk() : m.packs_replace()}
          </Button>
        )}
      </div>

      {selected ? (
        <>
          <h3 className="font-title text-[26px] font-bold wrap-anywhere">{selected.name}</h3>
          {pack && (
            <ul aria-label={m.packs_stats_aria()} className="flex flex-wrap gap-2">
              {packTags(pack).map((tag) => (
                <li key={tag} className="rounded-md bg-muted px-2 py-[3px] text-xs font-medium whitespace-nowrap text-haze">{tag}</li>
              ))}
            </ul>
          )}
          {pack && packMeta(pack) && <p className="text-sm leading-normal text-haze wrap-anywhere">{packMeta(pack)}</p>}
          {!pack && !selectedError && <p role="status" className="text-sm text-haze">{m.packs_info_loading()}</p>}
        </>
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center gap-3.5 rounded-[10px] bg-bar p-6 text-center">
          <p className="text-lg font-semibold">{m.packs_empty_title()}</p>
          <p className="text-sm text-haze">{m.packs_empty_hint()}</p>
          <div className="flex flex-wrap justify-center gap-2.5">
            {own && <Button type="button" variant="secondary" size="main" disabled={!canUpload} onClick={openOwn}>{m.packs_own()}</Button>}
            <Button type="button" size="main" disabled={!canUpload} onClick={pick}>
              {uploading && <Loader2 aria-hidden="true" className="animate-spin motion-reduce:animate-none" />}
              {uploading ? m.packs_uploading() : m.packs_upload()}
            </Button>
          </div>
        </div>
      )}
      <Panel open={ownOpen} onOpenChange={setOwnOpen} title={m.packs_own()}>
        {own && <OwnPacks packs={own} disabled={!canUpload} onPick={(pack) => void playOwn(pack)} />}
      </Panel>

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
      {uploading && <p role="status" className="text-sm text-haze">{m.packs_upload_progress()}</p>}
      {uploadError && <p role="alert" className="text-sm text-destructive">{uploadError}</p>}

      {pack && (
        <>
          <span className="flex-1" />
          <div className="flex items-center gap-3 rounded-[10px] bg-bar px-4 py-3.5">
            <span className="text-[13px] font-semibold text-primary">{m.packs_report_title()}</span>
            <span className="min-w-0 truncate text-[13px] text-haze">{reportLine(pack)}</span>
            <span className="flex-1" />
            <Button type="button" variant="ghost" size="sm" className="text-[13px] font-semibold text-haze" onClick={() => setDetailsOpen(true)}>
              {m.packs_more()}
            </Button>
          </div>
          <Panel open={detailsOpen} onOpenChange={setDetailsOpen} title={selected?.name ?? ''}>
            <PackDetails pack={pack} />
          </Panel>
        </>
      )}
    </section>
  );
}

/** Теги карточки: раунды, темы, вопросы, медиа, размер. */
function packTags({ summary, report }: PackInfo): string[] {
  const { rounds, themes, questions, media } = report.stats;
  return [...packStatsParts({ rounds, themes, questions }), m.packs_stat_media({ count: media }), formatBytes(summary.sizeBytes)];
}

/** «Авторы: … · сложность: …» — что из этого есть в пакете. */
function packMeta(pack: PackInfo): string {
  return [
    pack.authors.length > 0 && `${m.packs_meta_authors()}: ${pack.authors.join(', ')}`,
    pack.difficulty !== undefined && `${m.packs_meta_difficulty().toLowerCase()}: ${pack.difficulty}`,
  ].filter(Boolean).join(' · ');
}

function reportLine(pack: PackInfo): string {
  const count = pack.report.warnings.length;
  return count === 0 ? m.packs_report_clean() : `${m.packs_stat_warnings({ count })} ${m.packs_warnings_suffix()}`;
}

function PackDetails({ pack }: { pack: PackInfo }) {
  const metadata = [
    [m.packs_meta_authors(), pack.authors.join(', ')],
    [m.packs_meta_sources(), pack.sources.join(', ')],
    [m.packs_meta_publisher(), pack.publisher],
    [m.packs_meta_date(), pack.date],
    [m.packs_meta_language(), pack.language],
    [m.packs_meta_difficulty(), pack.difficulty?.toString()],
    [m.packs_meta_restriction(), pack.restriction],
    [m.packs_meta_tags(), pack.tags.join(', ')],
    [m.packs_meta_format(), pack.summary.sourceVersion === 'draft' ? m.packs_own() : `SIQ v${pack.summary.sourceVersion}`],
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
      <ImportWarningList warnings={warnings} className="mt-2 pl-3" />
    </details>
  );
}
