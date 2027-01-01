import { BUZZER_SOUNDS } from './buzzerSoundsManifest';

const names: Record<string, string> = {
  'apartment-buzzer-doorbell-sound-325245': 'Türklingel',
  'buzzer-or-wrong-answer-20582': 'Quiz-Buzzer',
  'incorrect-buzzer-sound-147336': 'Fehlerton',
  'scary-monster-growl-roar-6-199381': 'Monster',
  'vegan-fart-voice-110-12597': 'Pups',
  'wrong-47985': 'Falsch geraten',
};

export const sounds = BUZZER_SOUNDS.map((path) => {
  const id = path.slice(path.lastIndexOf('/') + 1, -4);
  return { id, label: names[id] ?? id, url: import.meta.env.BASE_URL + path.slice(1) };
});
