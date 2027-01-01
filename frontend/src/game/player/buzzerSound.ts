import { sounds } from '../../utils/buzzerSounds';
import { read, save } from '../storage';

let buzzer: HTMLAudioElement | undefined;
let preview: HTMLAudioElement | undefined;

export function selectedSound() {
  const saved = read('sound');
  return sounds.find((sound) => sound.id === saved)?.id ?? '';
}

function createAudio(id: string) {
  const sound =
    sounds.find((item) => item.id === id) ?? sounds[Math.floor(Math.random() * sounds.length)];
  if (!sound) return;
  const audio = new Audio(sound.url);
  audio.preload = 'auto';
  return audio;
}

export function initializeBuzzerSound() {
  buzzer?.pause();
  buzzer = createAudio(selectedSound());
}

export function saveSound(id: string) {
  if (id === selectedSound()) return;
  save('sound', id);
  initializeBuzzerSound();
}

function play(audio?: HTMLAudioElement) {
  if (!audio) return;
  try {
    const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
    if (session) session.type = 'playback';
  } catch {
    // Continue with the browser default.
  }
  try {
    audio.currentTime = 0;
    void audio.play().catch((error) => {
      // Some mobile browsers grant audio permission only on touch release.
      if (error.name === 'NotAllowedError' && audio === buzzer) {
        const retry = () => {
          if (audio === buzzer && audio.paused) void audio.play().catch(() => {});
        };
        document.addEventListener('touchend', retry, { once: true });
        window.setTimeout(() => document.removeEventListener('touchend', retry), 1500);
      }
    });
  } catch {
    // An unavailable sound must never block the buzz.
  }
}

export function stopPreview() {
  preview?.pause();
  preview = undefined;
}

export function previewSound(id: string) {
  stopPreview();
  preview = createAudio(id);
  play(preview);
}

export function playBuzzerSound() {
  play(buzzer);
}
