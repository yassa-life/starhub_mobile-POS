let audio: AudioContext | undefined;

/** Call from a click: phones only allow sound that a tap started. */
export function allowSound() {
  audio ??= new AudioContext();
  audio.resume().catch(() => {});
}

/** One short high beep and buzz when a scan worked, a longer low one when it did not. iPhones cannot vibrate. */
export function beep(ok: boolean) {
  navigator.vibrate?.(ok ? 80 : [150, 80, 150]);
  if (!audio) return;
  audio.resume().catch(() => {}); // a phone call or a locked screen pauses it
  const tone = audio.createOscillator(), volume = audio.createGain(), end = audio.currentTime + (ok ? 0.12 : 0.4);
  tone.frequency.value = ok ? 1200 : 300;
  volume.gain.setValueAtTime(0.2, audio.currentTime);
  volume.gain.exponentialRampToValueAtTime(0.001, end); // fades out, so it does not click
  tone.connect(volume).connect(audio.destination);
  tone.start();
  tone.stop(end);
}
