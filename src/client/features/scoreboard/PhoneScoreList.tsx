import { m } from '@/i18n';
import { WifiOff } from 'lucide-react';
import type { PlayerPublic } from '../../../shared/game/index.ts';
import { playerText } from '@/lib/player-colors';
import { cn } from '@/lib/utils';
import { PlayerAvatar } from '@/ui/player-avatar';

export interface PhoneScoreRow {
  player: PlayerPublic;
  /** Место и счёт — в игре; в лобби не передаются. */
  place?: number;
  score?: string;
}

/** Список игроков на телефоне поверх цвета игрока: текст ink, своя строка — подложка ink и текст своего цвета. */
export function PhoneScoreList({ header, rows, meId, showHeading = true }: {
  header: string;
  rows: readonly PhoneScoreRow[];
  meId: string;
  showHeading?: boolean;
}) {
  return (
    <section aria-label={header} className="flex shrink-0 flex-col gap-2">
      {showHeading && <h2 className="px-2 text-[13px] font-semibold opacity-85">{header}</h2>}
      <ul className="flex flex-col gap-0.5 rounded-[26px] bg-ink/8 p-1.5">
        {rows.map(({ player, place, score }) => {
          const me = player.id === meId;
          const off = !player.connected;
          return (
            <li
              key={player.id}
              className={cn('flex h-[46px] items-center gap-2.5 rounded-[18px] pr-3.5 pl-2', me && cn('bg-ink', playerText(player.color)))}
            >
              {place !== undefined && <span className="w-4 font-mono text-[13px] opacity-80">{place}</span>}
              <PlayerAvatar name={player.name} color={player.color} off={off && !me} inverted={me} className="size-[30px] text-[13px]" />
              <span className="truncate text-base font-semibold">
                {player.name}
                {me && <span className="sr-only"> {m.play_you()}</span>}
              </span>
              <span className="flex-1" />
              {off && <WifiOff role="img" aria-label={m.play_disconnected()} className="size-4 shrink-0" />}
              {!off && score !== undefined && <span className="font-mono text-base font-semibold">{score}</span>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
