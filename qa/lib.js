function wav() {
  const n = 16000, b = Buffer.alloc(44 + n);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVE', 8); b.write('fmt ', 12);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(8000, 24);
  b.writeUInt32LE(8000, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write('data', 36); b.writeUInt32LE(n, 40);
  for (let i = 0; i < n; i++) b[44 + i] = (Math.floor(i / 20) % 2) ? 140 : 116;
  return b;
}
const WAV = wav();
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

// The real font (Press Start 2P) can't load in this sandbox, so stand in a
// monospace with the same 1em advance. Pass fake=false to see the fallback as is.
const FONT_FIX = "@font-face { font-family: 'Press Start 2P'; src: local('Liberation Mono'), local('Courier New'); size-adjust: 166.67%; }";


module.exports = { WAV, PNG, FONT_FIX };
