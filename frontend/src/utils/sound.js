/** Four rising notes, played when a number is called. */
export function playChime() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const at = ctx.currentTime + i * 0.12;
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0, at);
      gain.gain.linearRampToValueAtTime(0.18, at + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, at + 0.25);
      osc.start(at);
      osc.stop(at + 0.3);
    });
    // Browsers allow only a few audio contexts; a wall screen runs all day.
    setTimeout(() => ctx.close().catch(() => {}), 1200);
  } catch { /* no audio */ }
}
