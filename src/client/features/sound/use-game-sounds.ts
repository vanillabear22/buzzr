import { useEffect, useRef, useState } from 'react';
import type { ScreenView } from '../../../shared/game/index.ts';
import { useGameStore } from '@/lib/store';
import { soundAssets } from './game-sound-assets.ts';
import { gameSoundCues, type GameSound } from './game-sound-cues.ts';

type Phase = ScreenView['phase'];
type Note = readonly [frequency: number, offset: number, duration: number];

const INTRO_SAMPLE_LIMIT = 1.1;
const ACTION_SAMPLE_LIMIT = 0.6;
const APPLAUSE_SAMPLE_LIMIT = 2;
const QUEUE_LIMIT = 2.35;
const CUE_GAP = 0.055;

// Оригинальные сигналы для случая, когда звуковой файл ещё не загружен или недоступен.
const notes = {
  game: [[220, 0, 0.22], [329.63, 0.09, 0.20], [440, 0.22, 0.23], [587.33, 0.37, 0.38], [739.99, 0.48, 0.29]],
  round: [[329.63, 0, 0.18], [493.88, 0.13, 0.22], [659.25, 0.24, 0.27]],
  question: [[659.25, 0, 0.10], [987.77, 0.07, 0.16]],
  buttons: [[523.25, 0, 0.10], [783.99, 0.11, 0.18]],
  buzz: [[277.18, 0, 0.19], [554.37, 0, 0.13]],
  correct: [[523.25, 0, 0.17], [659.25, 0.09, 0.19], [880, 0.19, 0.25]],
  wrong: [[311.13, 0, 0.13], [220, 0.10, 0.24]],
  buzzTimeout: [[392, 0, 0.13], [294, 0.12, 0.13], [196, 0.24, 0.23]],
  answerTimeout: [[784, 0, 0.1], [784, 0.12, 0.1], [587.33, 0.24, 0.21]],
  reveal: [[293.66, 0, 0.15], [392, 0.08, 0.22], [587.33, 0.17, 0.29]],
  final: [[164.81, 0, 0.36], [220, 0.18, 0.35], [329.63, 0.35, 0.41], [440, 0.49, 0.41]],
  results: [[261.63, 0, 0.23], [349.23, 0.15, 0.26], [523.25, 0.32, 0.45], [698.46, 0.52, 0.37]],
} satisfies Record<GameSound, readonly Note[]>;

interface SoundEngine {
  audio: AudioContext;
  loading: AbortController;
  buffers: Map<GameSound, AudioBuffer>;
  sources: Map<AudioScheduledSourceNode, GainNode>;
  nextStart: number;
}

function preload(engine: SoundEngine) {
  const { audio, buffers, loading: { signal } } = engine;
  for (const cue of Object.keys(notes) as GameSound[]) {
    void fetch(soundAssets[cue], { signal }).then(async response => {
      if (!response.ok || signal.aborted) return;
      const source = await response.arrayBuffer();
      if (signal.aborted) return;
      const buffer = await audio.decodeAudioData(source);
      if (!signal.aborted && buffer.duration > 0) buffers.set(cue, buffer);
    }).catch(() => undefined);
  }
}

function connectSource(engine: SoundEngine, source: AudioScheduledSourceNode) {
  const envelope = engine.audio.createGain();
  source.connect(envelope);
  envelope.connect(engine.audio.destination);
  engine.sources.set(source, envelope);
  source.onended = () => {
    source.disconnect();
    envelope.disconnect();
    engine.sources.delete(source);
  };
  return envelope.gain;
}

function clearQueue(engine: SoundEngine) {
  const now = engine.audio.currentTime;
  const stop = now + (engine.audio.state === 'running' ? 0.025 : 0);
  for (const [source, envelope] of engine.sources) {
    envelope.gain.cancelScheduledValues(now);
    envelope.gain.setTargetAtTime(0, now, 0.005);
    source.stop(stop);
  }
  engine.sources.clear();
  engine.nextStart = stop;
}

function scheduleCue(engine: SoundEngine, cue: GameSound, start: number) {
  const { audio, buffers } = engine;
  const sample = buffers.get(cue);
  if (sample) {
    const intro = cue === 'game' || cue === 'round' || cue === 'final' || cue === 'results';
    const slot = intro ? INTRO_SAMPLE_LIMIT : ACTION_SAMPLE_LIMIT;
    const duration = Math.min(sample.duration, cue === 'correct' ? APPLAUSE_SAMPLE_LIMIT : slot);
    const end = start + duration;
    const source = audio.createBufferSource();
    source.buffer = sample;
    const gain = connectSource(engine, source);
    gain.setValueAtTime(0, start);
    gain.linearRampToValueAtTime(0.35, start + Math.min(0.012, duration / 3));
    gain.setValueAtTime(0.35, end - Math.min(0.05, duration / 3));
    gain.linearRampToValueAtTime(0, end);
    source.start(start, 0, duration);
    // Хвост аплодисментов звучит под следующими сигналами и не задерживает их.
    return start + Math.min(duration, slot);
  }

  let end = start;
  for (const [frequency, offset, duration] of notes[cue]) {
    const oscillator = audio.createOscillator();
    oscillator.type = 'triangle';
    oscillator.frequency.value = frequency;
    const from = start + offset;
    const to = from + duration;
    const gain = connectSource(engine, oscillator);
    gain.setValueAtTime(0, from);
    gain.linearRampToValueAtTime(0.075, from + 0.02);
    gain.exponentialRampToValueAtTime(0.0001, to);
    oscillator.start(from);
    oscillator.stop(to);
    end = Math.max(end, to);
  }
  return end;
}

function playCues(engine: SoundEngine | null, cues: readonly GameSound[]) {
  if (!engine || engine.audio.state !== 'running' || cues.length === 0) return;
  const now = engine.audio.currentTime;
  if (engine.nextStart - now > QUEUE_LIMIT) clearQueue(engine);
  let start = Math.max(engine.nextStart, now + 0.01);
  for (const cue of cues) start = scheduleCue(engine, cue, start) + CUE_GAP;
  engine.nextStart = start;
}

function answerClock(phase: Phase | null | undefined) {
  if (phase?.kind !== 'question' || phase.step.kind !== 'answering' || !phase.timer) return null;
  const { startedAt, durationMs } = phase.timer;
  return {
    key: `${phase.round.index}:${phase.themeIndex}:${phase.questionIndex}:${startedAt}:${durationMs}`,
    deadline: startedAt + durationMs,
  };
}

export function useGameSounds(phase: Phase | null) {
  const [enabled, setEnabled] = useState(false);
  const supported = typeof AudioContext !== 'undefined';
  const connected = useGameStore((state) => state.connected);
  const engine = useRef<SoundEngine | null>(null);
  const previous = useRef<Phase | null>(null);
  const awaitingView = useRef(false);
  const expiredAnswer = useRef<string | null>(null);
  const clock = answerClock(phase);
  const answerKey = clock?.key;
  const deadline = clock?.deadline;

  function enable() {
    if (!supported) return;
    try {
      if (!engine.current) {
        engine.current = {
          audio: new AudioContext(),
          loading: new AbortController(),
          buffers: new Map(),
          sources: new Map(),
          nextStart: 0,
        };
        preload(engine.current);
      }

      const current = engine.current;
      const { audio } = current;
      const update = () => {
        if (engine.current !== current) return;
        const running = audio.state === 'running';
        if (!running) clearQueue(current);
        setEnabled(running);
      };
      audio.onstatechange = update;
      if (audio.state === 'running') update();
      else void audio.resume().then(update, () => undefined);
    } catch { /* Сбой аудио не блокирует игру на общем экране. */ }
  }

  useEffect(() => {
    const last = previous.current;
    previous.current = phase;

    if (!connected) {
      awaitingView.current = true;
      if (engine.current) clearQueue(engine.current);
      return;
    }
    if (awaitingView.current) {
      // После восстановления сокета прежний снимок ещё может оставаться в сторе.
      if (phase && phase !== last) awaitingView.current = false;
      return;
    }
    if (!phase || phase.kind === 'lobby') {
      if (engine.current && phase?.kind !== last?.kind) clearQueue(engine.current);
      return;
    }
    playCues(engine.current, gameSoundCues(last, phase));
  }, [connected, phase]);

  useEffect(() => {
    if (!enabled || !connected || !answerKey || deadline === undefined || expiredAnswer.current === answerKey) return;
    const delay = deadline - Date.now() - useGameStore.getState().clockOffset;
    if (delay <= 0) return;

    const timer = window.setTimeout(() => {
      const state = useGameStore.getState();
      if (!state.connected || awaitingView.current || answerClock(state.screen?.phase)?.key !== answerKey) return;
      expiredAnswer.current = answerKey;
      playCues(engine.current, ['answerTimeout']);
    }, delay);
    return () => window.clearTimeout(timer);
  }, [answerKey, connected, deadline, enabled]);

  useEffect(() => () => {
    const current = engine.current;
    engine.current = null;
    if (!current) return;
    current.loading.abort();
    current.audio.onstatechange = null;
    clearQueue(current);
    void current.audio.close().catch(() => undefined);
  }, []);

  return { supported, enabled, enable };
}
