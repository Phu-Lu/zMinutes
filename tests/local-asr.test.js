const test = require("node:test");
const assert = require("node:assert/strict");
const W = require("../zminutes-local-asr");

function wav(samples, channels = 1, rate = 16000, extraChunk = false) {
  const data = Buffer.alloc(samples.length * 2);
  samples.forEach((v, i) => data.writeInt16LE(v, i * 2));
  const fmt = Buffer.alloc(24);
  fmt.write("fmt ", 0); fmt.writeUInt32LE(16, 4); fmt.writeUInt16LE(1, 8); fmt.writeUInt16LE(channels, 10);
  fmt.writeUInt32LE(rate, 12); fmt.writeUInt32LE(rate * channels * 2, 16); fmt.writeUInt16LE(channels * 2, 20); fmt.writeUInt16LE(16, 22);
  const list = extraChunk ? Buffer.concat([Buffer.from("LIST"), Buffer.from([3, 0, 0, 0]), Buffer.from("abc\0")]) : Buffer.alloc(0);
  const head = Buffer.alloc(8); head.write("data", 0); head.writeUInt32LE(data.length, 4);
  const body = Buffer.concat([Buffer.from("WAVE"), fmt, list, head, data]);
  const riff = Buffer.alloc(8); riff.write("RIFF", 0); riff.writeUInt32LE(body.length, 4);
  const all = Buffer.concat([riff, body]);
  return all.buffer.slice(all.byteOffset, all.byteOffset + all.length);
}

test("wavToFloat32 decodes mono 16-bit PCM", () => {
  const { samples, rate } = W.wavToFloat32(wav([0, 16384, -32768, 32767]));
  assert.equal(rate, 16000);
  assert.deepEqual([...samples].map((x) => +x.toFixed(4)), [0, 0.5, -1, 1]);
});

test("wavToFloat32 mixes stereo to mono and skips odd-sized chunks", () => {
  const { samples } = W.wavToFloat32(wav([16384, 0, -16384, -16384], 2, 16000, true));
  assert.deepEqual([...samples].map((x) => +x.toFixed(4)), [0.25, -0.5]);
});

test("wavToFloat32 rejects non-WAV input; catalog defaults to Whisper Small", () => {
  assert.throws(() => W.wavToFloat32(new ArrayBuffer(20)), /Not a WAV/);
  assert.equal(W.model("nope").key, "whisper-small");
  assert.equal(W.model("whisper-base").repo, "onnx-community/whisper-base");
});
