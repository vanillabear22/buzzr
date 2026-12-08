import { Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import type { UploadPackResponse } from '../../../shared/protocol/index.ts';
import { plural, summarizeWarnings, warningLabel } from '@/lib/format';
import { UploadError, uploadErrorMessage, uploadPack } from '@/lib/upload';
import { Button } from '@/ui/button';

interface UploadPanelProps {
  hostToken: string;
  /** Пакет загружен: библиотека обновляется. */
  onUploaded: (result: UploadPackResponse) => void;
}

/** Загрузка .siq: размер проверяется до отправки, после — краткий отчёт импорта. */
export function UploadPanel({ hostToken, onUploaded }: UploadPanelProps) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<UploadPackResponse | null>(null);

  async function handleFile(file: File | undefined) {
    if (!file || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const uploaded = await uploadPack(file, hostToken);
      setResult(uploaded);
      onUploaded(uploaded);
    } catch (e) {
      setError(uploadErrorMessage(e instanceof UploadError ? e.code : 'internal'));
    } finally {
      inFlight.current = false;
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  }

  const summary = result ? summarizeWarnings(result.report.warnings) : [];

  return (
    <div className="flex flex-col gap-2">
      <input
        ref={input}
        type="file"
        accept=".siq"
        className="sr-only"
        tabIndex={-1}
        aria-label="Файл пакета .siq"
        onChange={(event) => void handleFile(event.target.files?.[0])}
      />
      <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => input.current?.click()} className="self-start">
        <Upload aria-hidden="true" />
        {busy ? 'Загружаем…' : 'Загрузить .siq'}
      </Button>

      <div aria-live="polite" className="text-sm">
        {error && (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        )}
        {result && (
          <div className="flex flex-col gap-1 rounded-md border border-border bg-muted p-3">
            <p className="font-medium">Пакет «{result.pack.name}» добавлен</p>
            {summary.length === 0 ? (
              <p className="text-muted-foreground">Импорт без предупреждений.</p>
            ) : (
              <>
                <p className="text-muted-foreground">
                  {result.report.warnings.length} {plural(result.report.warnings.length, ['предупреждение', 'предупреждения', 'предупреждений'])}:
                </p>
                <ul className="list-inside list-disc text-muted-foreground">
                  {summary.map(({ code, count }) => (
                    <li key={code}>
                      {warningLabel(code)}: {count}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
