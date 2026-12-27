import type { PlayerPublic } from '../../../shared/game/index.ts';
import { m } from '@/i18n';
import { FitBox } from '@/ui/fit-box';
import { PlayerAvatar } from '@/ui/player-avatar';

/** Письменный ответ нажавшего на общем экране, под вопросом: чей и что написано. */
export function WrittenAnswer({ player, text }: { player: PlayerPublic | undefined; text: string }) {
  return (
    <div role="status" className="mt-4 flex h-[calc(var(--u)*110)] shrink-0 items-center gap-4 rounded-[calc(var(--u)*20)] bg-muted px-6 py-2.5">
      {player && <PlayerAvatar name={player.name} color={player.color} className="size-14 text-[length:calc(var(--u)*24)]" />}
      <span className="sr-only">{player?.name ?? m.common_role_player()}: </span>
      <FitBox maxHeight={0.5} maxWidth={0.1} className="h-full flex-1 leading-[1.15] font-semibold">{text || m.common_no_answer()}</FitBox>
    </div>
  );
}

/** Ответ не с чем сверить: игра стоит, пока вердикт не вынесут на пульте. */
export function AskHost() {
  return <p role="status" className="shrink-0 pt-4 text-center font-semibold text-primary text-[length:calc(var(--u)*40)]">{m.game_ask_host()}</p>;
}
