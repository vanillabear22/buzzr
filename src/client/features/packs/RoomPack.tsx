import { Upload } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { ImportWarning, PackInfo } from '../../../shared/protocol/index.ts';
import { describeError } from '@/lib/ack';
import { formatBytes, formatDate, plural } from '@/lib/format';
import { call } from '@/lib/socket';
import { useGameStore } from '@/lib/store';
import { UploadError, uploadErrorMessage, uploadPack } from '@/lib/upload';
import { Button } from '@/ui/button';

interface RoomPackProps {
  hostToken: string;
  selected: { id: string; name: string } | null;
  starting: boolean;
  onUploadingChange: (uploading: boolean) => void;
}

export function RoomPack({ hostToken, selected, starting, onUploadingChange }: RoomPackProps) {
  const hostReady = useGameStore((state) => state.hostReady);
  const input = useRef<HTMLInputElement>(null);
  const inFlight = useRef(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [info, setInfo] = useState<PackInfo | null>(null);
  const [infoError, setInfoError] = useState<{ id: string; message: string } | null>(null);
  const [request, setRequest] = useState(0);
  const id = selected?.id;

  useEffect(() => {
    if (!hostReady || !id) return;
    let active = true;
    call('host:packInfo', {}).then(
      ({ pack }) => {
        if (!active) return;
        if (pack?.summary.id === id) {
          setInfo(pack);
          setInfoError(null);
        } else {
          setInfoError({ id, message: 'Не удалось получить сведения о пакете.' });
        }
      },
      (error: unknown) => {
        if (active) setInfoError({ id, message: describeError(error) });
      },
    );
    return () => {
      active = false;
    };
  }, [hostReady, id, request]);

  async function handleFile(file: File | undefined) {
    if (!file || inFlight.current || starting || !hostReady) return;
    inFlight.current = true;
    setUploading(true);
    onUploadingChange(true);
    setUploadError(null);
    try {
      await uploadPack(file, hostToken);
    } catch (error) {
      setUploadError(uploadErrorMessage(error instanceof UploadError ? error.code : 'internal'));
    } finally {
      inFlight.current = false;
      setUploading(false);
      onUploadingChange(false);
      if (input.current) input.current.value = '';
    }
  }

  const pack = info?.summary.id === id ? info : null;
  const selectedError = infoError?.id === id ? infoError : null;
  return (
    <div className="flex min-w-0 flex-col gap-3">
      {selected && (
        <div className="flex min-w-0 items-start gap-3">
          {pack?.logoUrl && <img src={pack.logoUrl} alt="" className="size-14 shrink-0 rounded-md bg-muted object-contain" />}
          <div className="min-w-0">
            <h3 className="font-semibold wrap-anywhere">{selected.name}</h3>
            {pack && <p className="text-sm text-muted-foreground">{packStats(pack)}</p>}
            {!pack && !selectedError && <p role="status" className="text-sm text-muted-foreground">Загружаем сведения о пакете…</p>}
          </div>
        </div>
      )}
      {pack && <PackDetails pack={pack} />}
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
            Повторить
          </Button>
        </div>
      )}
      <input
        ref={input}
        type="file"
        accept=".siq"
        className="sr-only"
        tabIndex={-1}
        aria-label="Файл пакета .siq"
        onChange={(event) => void handleFile(event.target.files?.[0])}
      />
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="self-start"
        disabled={uploading || starting || !hostReady}
        onClick={() => input.current?.click()}
      >
        <Upload aria-hidden="true" />
        {selected ? 'Заменить пакет' : 'Загрузить .siq'}
      </Button>
      {uploading && <p role="status" className="text-sm text-muted-foreground">Загружаем пакет…</p>}
      {uploadError && <p role="alert" className="text-sm text-destructive">{uploadError}</p>}
    </div>
  );
}

function packStats({ summary, report }: PackInfo): string {
  const { rounds, themes, questions, media } = report.stats;
  return [
    `${rounds} ${plural(rounds, ['раунд', 'раунда', 'раундов'])}`,
    `${themes} ${plural(themes, ['тема', 'темы', 'тем'])}`,
    `${questions} ${plural(questions, ['вопрос', 'вопроса', 'вопросов'])}`,
    `${media} ${plural(media, ['медиафайл', 'медиафайла', 'медиафайлов'])}`,
    formatBytes(summary.sizeBytes),
  ].join(' · ');
}

function PackDetails({ pack }: { pack: PackInfo }) {
  const metadata = [
    ['Авторы', pack.authors.join(', ')],
    ['Издатель', pack.publisher],
    ['Дата пакета', pack.date],
    ['Язык', pack.language],
    ['Сложность', pack.difficulty?.toString()],
    ['Ограничение', pack.restriction],
    ['Теги', pack.tags.join(', ')],
    ['Формат', `SIQ v${pack.summary.sourceVersion}`],
    ['Загружен', formatDate(pack.summary.importedAt)],
  ].filter(([, value]) => value);

  return (
    <>
      {pack.comment && <p className="text-sm whitespace-pre-wrap wrap-anywhere">{pack.comment}</p>}
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-sm">
        {metadata.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="wrap-anywhere">{value}</dd>
          </div>
        ))}
      </dl>
      {pack.rounds.length > 0 && (
        <details className="text-sm">
          <summary className="w-fit cursor-pointer font-medium focus-visible:outline-ring">Раунды и темы</summary>
          <ol className="mt-2 space-y-3">
            {pack.rounds.map((round, index) => (
              <li key={index}>
                <h4 className="font-medium wrap-anywhere">{round.name || (round.kind === 'final' ? 'Финал' : `Раунд ${index + 1}`)}</h4>
                {round.comment && <p className="mt-1 whitespace-pre-wrap wrap-anywhere text-muted-foreground">{round.comment}</p>}
                <ul className="mt-1 space-y-1 pl-3 text-muted-foreground">
                  {round.themes.map((theme, themeIndex) => (
                    <li key={themeIndex}>
                      <div className="flex flex-wrap justify-between gap-x-2">
                        <span className="wrap-anywhere">{theme.name}</span>
                        <span className="tabular-nums">{theme.questions} {plural(theme.questions, ['вопрос', 'вопроса', 'вопросов'])}</span>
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
    </>
  );
}

function ImportWarnings({ warnings }: { warnings: readonly ImportWarning[] }) {
  const count = warnings.length;
  return (
    <details className="text-sm">
      <summary className="w-fit cursor-pointer font-medium focus-visible:outline-ring">
        {count} {plural(count, ['предупреждение', 'предупреждения', 'предупреждений'])} при импорте
      </summary>
      <ul className="mt-2 space-y-2 pl-3">
        {warnings.map(({ message, location }, index) => {
          const context = [location?.round, location?.theme, location?.question === undefined ? null : `Вопрос за ${location.question}`]
            .filter(Boolean).join(' · ');
          return (
            <li key={index} className="wrap-anywhere">
              {context && <p className="text-muted-foreground">{context}</p>}
              <p>{message}</p>
            </li>
          );
        })}
      </ul>
    </details>
  );
}
