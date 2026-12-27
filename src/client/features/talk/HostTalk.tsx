import { useEffect, useState } from 'react';
import type { PlayerPublic } from '../../../shared/game/index.ts';
import type { ScreenMessage, ScreenRemark } from '../../../shared/protocol/index.ts';
import { m } from '@/i18n';
import { playerHex } from '@/lib/player-colors';
import { socket } from '@/lib/socket';
import { FitBox } from '@/ui/fit-box';
import { NO_TALK, withMessage, withRemark, type Talk } from './talk.ts';

const REMARK_MS = 8000;

/** Место ведущего на общем экране: сообщения игроков и его фраза. Приходят мимо состояния игры. */
export function HostTalk({ players }: { players: readonly PlayerPublic[] }) {
  const [talk, setTalk] = useState(NO_TALK);
  const { remark } = talk;

  useEffect(() => {
    const onMessage = (message: ScreenMessage) => setTalk((prev) => withMessage(prev, message));
    const onRemark = (next: ScreenRemark) => setTalk((prev) => withRemark(prev, next));
    socket.on('screen:message', onMessage);
    socket.on('screen:remark', onRemark);
    return () => {
      socket.off('screen:message', onMessage);
      socket.off('screen:remark', onRemark);
    };
  }, []);

  useEffect(() => {
    if (!remark) return;
    const timer = setTimeout(() => setTalk(NO_TALK), REMARK_MS);
    return () => clearTimeout(timer);
  }, [remark]);

  return <TalkStrip talk={talk} players={players} />;
}

/** Высота постоянная: от появившейся фразы вопрос на экране не прыгает. */
export function TalkStrip({ talk: { messages, remark }, players }: { talk: Talk; players: readonly PlayerPublic[] }) {
  return (
    <div role="status" className="flex h-[calc(var(--u)*120)] shrink-0 gap-4">
      {messages.length > 0 && (
        <FitBox maxHeight={0.34} maxWidth={0.05} className="h-full flex-1 justify-center px-4 leading-[1.2]">
          {messages.map(({ from, text }, index) => {
            const player = players.find((item) => item.id === from);
            return (
              <p key={index}>
                <span className="font-semibold" style={player && { color: playerHex(player.color) }}>{player?.name ?? m.common_player_fallback()}:</span> {text}
              </p>
            );
          })}
        </FitBox>
      )}
      {remark && (
        <div className="flex h-full flex-1 rounded-[calc(var(--u)*20)] bg-stage px-6 py-2.5 motion-safe:animate-in motion-safe:fade-in">
          <FitBox maxHeight={0.4} maxWidth={0.05} className="h-full flex-1 justify-center leading-[1.2] font-semibold">
            {remark.text === null ? <p className="text-haze">{m.screen_host_silent()}</p> : <p><span className="sr-only">{m.common_role_host()}: </span>{remark.text}</p>}
          </FitBox>
        </div>
      )}
    </div>
  );
}
