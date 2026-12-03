/* Start AudioContext inside the click gesture. Stereo ChannelMerger (Left=Mic, Right=Meeting) + RMS VAD in AudioWorklet. */
(() => {
  async function bounded(promise, ms, message) {
    let timer;
    try {
      return await Promise.race([
        promise,
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error(message)), ms);
        }),
      ]);
    } finally {
      clearTimeout(timer);
    }
  }

  function wav(parts, rate = 16000, channels = 1) {
    const bytes = parts.reduce((n, p) => n + p.byteLength, 0),
      h = new ArrayBuffer(44),
      v = new DataView(h),
      word = (at, s) =>
        [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
    const blockAlign = channels * 2;
    word(0, "RIFF");
    v.setUint32(4, 36 + bytes, true);
    word(8, "WAVE");
    word(12, "fmt ");
    v.setUint32(16, 16, true);
    v.setUint16(20, 1, true);
    v.setUint16(22, channels, true);
    v.setUint32(24, rate, true);
    v.setUint32(28, rate * blockAlign, true);
    v.setUint16(32, blockAlign, true);
    v.setUint16(34, 16, true);
    word(36, "data");
    v.setUint32(40, bytes, true);
    return new Blob([h, ...parts], { type: "audio/wav" });
  }

  function wavStereo(parts, rate = 16000) {
    return wav(parts, rate, 2);
  }

  const worklet = `
    class Capture extends AudioWorkletProcessor {
      constructor() {
        super();
        this.leftBuf = new Float32Array(2048);
        this.rightBuf = new Float32Array(2048);
        this.used = 0;
        this.port.onmessage = () => {
          this.flush();
          this.port.postMessage({ flushed: true });
        };
      }
      flush() {
        if (!this.used) return;
        const left = this.leftBuf.slice(0, this.used);
        const right = this.rightBuf.slice(0, this.used);
        let sumL = 0, sumR = 0, sumM = 0;
        for (let i = 0; i < this.used; i++) {
          const l = left[i], r = right[i];
          const m = (l + r) * 0.5;
          sumL += l * l;
          sumR += r * r;
          sumM += m * m;
        }
        const n = this.used;
        this.port.postMessage(
          {
            left,
            right,
            rmsLeft: Math.sqrt(sumL / n),
            rmsRight: Math.sqrt(sumR / n),
            rmsMono: Math.sqrt(sumM / n),
          },
          [left.buffer, right.buffer]
        );
        this.used = 0;
      }
      process(inputs, outputs) {
        const ch0 = inputs[0]?.[0];
        const ch1 = inputs[0]?.[1];
        const src = ch0 || ch1;
        if (src) {
          for (let at = 0; at < src.length; ) {
            const n = Math.min(src.length - at, 2048 - this.used);
            if (ch0) this.leftBuf.set(ch0.subarray(at, at + n), this.used);
            else this.leftBuf.fill(0, this.used, this.used + n);
            if (ch1) this.rightBuf.set(ch1.subarray(at, at + n), this.used);
            else this.rightBuf.fill(0, this.used, this.used + n);
            this.used += n;
            at += n;
            if (this.used === 2048) this.flush();
          }
        }
        for (const out of outputs[0] || []) out.fill(0);
        return true;
      }
    }
    registerProcessor('zminutes-capture', Capture);
  `;

  function isDisplayStream(s) {
    const track = s?.getAudioTracks?.()[0];
    if (!track) return false;
    const settings = track.getSettings?.() || {};
    if (settings.displaySurface) return true;
    return /tab|screen|window|system audio|share/i.test(track.label || "");
  }

  class Capture {
    constructor(stream, context, onChunk, extra = [], extraStreams = []) {
      this.stream = stream;
      this.extra = extra;
      this.extraStreams = extraStreams;
      this.extraSources = [];
      this.context = context;
      this.onChunk = onChunk;
      this.onFrame = null;
      this.parts = [];
      this.phase = 0;
      this.sumL = 0;
      this.sumR = 0;
      this.count = 0;
      this.samples = 0;
      this.closed = false;
      this.hasStereo = false;
      this.primaryIsRemote = false;
      this.lastSample = Date.now();
      this.first = new Promise((r) => (this.firstResolve = r));
      Capture.latest = this;
    }

    appendStereo(left, right, metrics = null) {
      if (this.closed) return;
      const len = Math.max(left?.length || 0, right?.length || 0);
      if (!len) return;

      let sqL = 0,
        sqR = 0,
        sqM = 0;
      if (!metrics) {
        for (let i = 0; i < len; i++) {
          const l = left ? left[i] : 0;
          const r = right ? right[i] : 0;
          const m = (l + r) * 0.5;
          sqL += l * l;
          sqR += r * r;
          sqM += m * m;
        }
      }
      const rmsLeft = metrics ? metrics.rmsLeft : Math.sqrt(sqL / len);
      const rmsRight = metrics ? metrics.rmsRight : Math.sqrt(sqR / len);
      const rmsMono = metrics ? metrics.rmsMono : Math.sqrt(sqM / len);

      const outL = [];
      const outR = [];
      const outM = [];
      for (let i = 0; i < len; i++) {
        const l = left ? left[i] : 0;
        const r = right ? right[i] : 0;
        this.sumL += l;
        this.sumR += r;
        this.count++;
        this.phase += 16000;
        if (this.phase >= this.context.sampleRate) {
          this.phase -= this.context.sampleRate;
          const avgL = Math.max(-1, Math.min(1, this.sumL / this.count));
          const avgR = Math.max(-1, Math.min(1, this.sumR / this.count));
          const avgM = this.hasStereo
            ? Math.max(-1, Math.min(1, (avgL + avgR) * 0.7))
            : Math.max(-1, Math.min(1, avgL + avgR));
          outL.push(avgL);
          outR.push(avgR);
          outM.push(avgM);
          this.sumL = 0;
          this.sumR = 0;
          this.count = 0;
        }
      }
      if (!outM.length) return;

      const monoBytes = new Uint8Array(outM.length * 2),
        monoView = new DataView(monoBytes.buffer),
        stereoBytes = new Uint8Array(outM.length * 4),
        stereoView = new DataView(stereoBytes.buffer);

      for (let i = 0; i < outM.length; i++) {
        const m = outM[i];
        const l = outL[i];
        const r = outR[i];
        monoView.setInt16(i * 2, m < 0 ? m * 32768 : m * 32767, true);
        stereoView.setInt16(i * 4, l < 0 ? l * 32768 : l * 32767, true);
        stereoView.setInt16(i * 4 + 2, r < 0 ? r * 32768 : r * 32767, true);
      }

      this.samples += outM.length;
      this.lastSample = Date.now();
      if (this.onChunk) this.onChunk(monoBytes);
      else this.parts.push(monoBytes);

      const frame = {
        monoBytes,
        stereoBytes,
        rmsLeft,
        rmsRight,
        rmsMono,
        hasStereo: this.hasStereo,
        primaryIsRemote: this.primaryIsRemote,
        durationMs: (outM.length / 16000) * 1000,
      };
      if (this.onFrame) this.onFrame(frame);
      if (Capture.onGlobalFrame) Capture.onGlobalFrame(frame, this);
      this.firstResolve();
    }

    append(input) {
      if (this.primaryIsRemote) {
        this.appendStereo(new Float32Array(input.length), input);
      } else {
        this.appendStereo(input, new Float32Array(input.length));
      }
    }

    wireStereoGraph(targetNode) {
      const remotes = (this.extraStreams || []).filter(Boolean);
      this.primaryIsRemote = !remotes.length && isDisplayStream(this.stream);
      this.hasStereo = remotes.length > 0 || this.primaryIsRemote;

      this.source = this.context.createMediaStreamSource(this.stream);
      this.extraSources = remotes.map((s) =>
        this.context.createMediaStreamSource(s),
      );

      // Channel 0 (Left) = Mic (Me), Channel 1 (Right) = Meeting audio (Remote)
      this.merger = this.context.createChannelMerger(2);
      if (this.primaryIsRemote) {
        this.source.connect(this.merger, 0, 1);
      } else {
        this.source.connect(this.merger, 0, 0);
      }
      for (const src of this.extraSources) {
        src.connect(this.merger, 0, 1);
      }
      this.merger.connect(targetNode);
    }

    disconnect() {
      try {
        this.source?.disconnect();
      } catch {}
      for (const src of this.extraSources || []) {
        try {
          src.disconnect();
        } catch {}
      }
      this.extraSources = [];
      try {
        this.merger?.disconnect();
      } catch {}
      this.merger = null;
      try {
        this.node?.disconnect();
      } catch {}
      if (this.node?.port) this.node.port.close();
      if (this.node) this.node.onaudioprocess = null;
    }

    async start(resumed) {
      await bounded(
        resumed || this.context.resume(),
        3000,
        "Audio could not start. Tap Record again while this tab is visible.",
      );
      if (this.closed) throw new Error("Recording canceled");
      if (this.context.state !== "running")
        throw new Error("Audio is paused by the browser. Tap Record again.");
      try {
        if (!this.context.audioWorklet || !window.AudioWorkletNode)
          throw new Error("AudioWorklet unavailable");
        const url = URL.createObjectURL(
          new Blob([worklet], { type: "text/javascript" }),
        );
        try {
          await bounded(
            this.context.audioWorklet.addModule(url),
            2000,
            "Audio processor did not load",
          );
        } finally {
          URL.revokeObjectURL(url);
        }
        if (this.closed) throw new Error("Recording canceled");
        this.node = new AudioWorkletNode(this.context, "zminutes-capture", {
          numberOfInputs: 1,
          numberOfOutputs: 1,
          channelCount: 2,
          channelCountMode: "explicit",
        });
        this.node.port.onmessage = (e) => {
          if (e.data.left || e.data.right) {
            this.appendStereo(e.data.left, e.data.right, e.data);
          } else if (e.data.samples) {
            this.append(e.data.samples);
          }
          if (e.data.flushed) this.flushed?.();
        };
        this.wireStereoGraph(this.node);
        this.node.connect(this.context.destination);
        await bounded(this.first, 2500, "Audio processor received no samples");
        this.engine = this.hasStereo ? "AudioWorklet · Stereo" : "AudioWorklet";
      } catch (error) {
        this.disconnect();
        if (this.closed) throw error;
        // Compatibility path for browsers whose worklet cannot initialize.
        this.node = this.context.createScriptProcessor(4096, 2, 2);
        this.node.onaudioprocess = (e) => {
          const left = e.inputBuffer.getChannelData(0);
          const right =
            e.inputBuffer.numberOfChannels > 1
              ? e.inputBuffer.getChannelData(1)
              : new Float32Array(left.length);
          this.appendStereo(left, right);
          for (let c = 0; c < e.outputBuffer.numberOfChannels; c++) {
            e.outputBuffer.getChannelData(c).fill(0);
          }
        };
        this.wireStereoGraph(this.node);
        this.node.connect(this.context.destination);
        await bounded(
          this.first,
          2500,
          "The microphone opened but delivered no audio. Check the system input device.",
        );
        this.engine = "Compatibility";
      }
    }

    async stop() {
      if (this.closed) throw new Error("Recorder is closed");
      try {
        this.source?.disconnect();
        for (const src of this.extraSources || []) {
          try {
            src.disconnect();
          } catch {}
        }
        if (this.node?.port)
          await bounded(
            new Promise((r) => {
              this.flushed = r;
              this.node.port.postMessage("flush");
            }),
            300,
            "Flush timeout",
          ).catch(() => {});
      } finally {
        this.abort();
      }
      return wav(this.parts);
    }

    abort() {
      if (this.closed) return;
      this.closed = true;
      if (Capture.latest === this) Capture.latest = null;
      this.disconnect();
      this.stream?.getTracks().forEach((t) => t.stop());
      this.extraStreams?.forEach((s) =>
        s?.getTracks?.().forEach((t) => t.stop()),
      );
      this.extra.forEach((t) => t.stop());
      if (this.context.state !== "closed")
        this.context
          .close()
          .catch(
            () => {},
          ); /* Never wait for a browser close promise to restore the UI. */
    }
  }

  Capture.latest = null;
  Capture.onGlobalFrame = null;
  window.ZMinutesCapture = { Capture, wav, wavStereo, bounded };
})();
