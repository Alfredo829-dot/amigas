/* Voz neural Piper en el navegador (español). Nunca usa speechSynthesis por defecto. */
const PIPER_WASM = "https://cdn.jsdelivr.net/npm/@diffusionstudio/piper-wasm@1.0.0/build/piper_phonemize";
const ONNX_WASM = "https://cdnjs.cloudflare.com/ajax/libs/onnxruntime-web/1.18.0/";
const VOICE = {
  id: "es_AR-daniela-high",
  url: "https://huggingface.co/rhasspy/piper-voices/resolve/v1.0.0/es/es_AR/daniela/high/es_AR-daniela-high.onnx"
};

function pcm2wav(pcm, channels, sampleRate) {
  const dataLen = pcm.length * 2;
  const buf = new ArrayBuffer(44 + dataLen);
  const v = new DataView(buf);
  const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, "RIFF"); v.setUint32(4, 36 + dataLen, true); w(8, "WAVE"); w(12, "fmt ");
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, channels, true);
  v.setUint32(24, sampleRate, true); v.setUint32(28, sampleRate * channels * 2, true);
  v.setUint16(32, channels * 2, true); v.setUint16(34, 16, true); w(36, "data"); v.setUint32(40, dataLen, true);
  let off = 44;
  for (let i = 0; i < pcm.length; i++, off += 2) {
    const s = Math.max(-1, Math.min(1, pcm[i]));
    v.setInt16(off, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Blob([buf], { type: "audio/wav" });
}

async function cachedFetch(url, onProg) {
  const cache = await caches.open("amigas-piper-v1");
  let res = await cache.match(url);
  if (!res) {
    const fresh = await fetch(url);
    if (!fresh.ok) throw new Error("No se pudo descargar la voz (" + fresh.status + ")");
    if (onProg && fresh.body) {
      const total = Number(fresh.headers.get("content-length") || 0);
      const reader = fresh.body.getReader();
      const chunks = [];
      let loaded = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        loaded += value.length;
        if (total) onProg(loaded / total);
      }
      res = new Response(new Blob(chunks), { headers: { "Content-Type": fresh.headers.get("Content-Type") || "application/octet-stream" } });
      await cache.put(url, res.clone());
    } else {
      await cache.put(url, fresh.clone());
      res = fresh;
    }
  }
  return res;
}

const VOZ = {
  audio: null,
  _ort: null,
  _phonemize: null,
  _session: null,
  _cfg: null,
  onStatus: null,

  enabled() { return localStorage.getItem("amigas_voz") === "si"; },
  setEnabled(v) { localStorage.setItem("amigas_voz", v ? "si" : "no"); if (!v) this.stop(); },
  setStatus(t) { if (this.onStatus) this.onStatus(t); },

  stop() {
    if (this.audio) { try { this.audio.pause(); } catch (e) {} this.audio = null; }
  },

  async _ensureOrt() {
    if (this._ort) return this._ort;
    if (!window.ort) {
      await new Promise((resolve, reject) => {
        const s = document.createElement("script");
        s.src = ONNX_WASM + "ort.min.js";
        s.onload = resolve;
        s.onerror = () => reject(new Error("No cargó el motor de voz"));
        document.head.appendChild(s);
      });
    }
    window.ort.env.wasm.wasmPaths = ONNX_WASM;
    this._ort = window.ort;
    return this._ort;
  },

  async _phonemes(espeakVoice, text) {
    if (!this._phonemize) {
      const mod = await import(PIPER_WASM + ".js");
      this._phonemize = mod.default || mod.createPiperPhonemize || mod;
    }
    const input = JSON.stringify([{ text: text }]);
    return await new Promise(async (resolve, reject) => {
      try {
        const phonemizer = await this._phonemize({
          print: (data) => { try { resolve(JSON.parse(data).phoneme_ids); } catch (e) { reject(e); } },
          printErr: (msg) => { reject(new Error(String(msg))); },
          locateFile: (url) => {
            if (url.endsWith(".wasm")) return PIPER_WASM + ".wasm";
            if (url.endsWith(".data")) return PIPER_WASM + ".data";
            return url;
          }
        });
        phonemizer.callMain(["-l", espeakVoice, "--input", input, "--espeak_data", "/espeak-ng-data"]);
      } catch (e) { reject(e); }
    });
  },

  async _synth(text) {
    const ort = await this._ensureOrt();
    if (!this._session) {
      this.setStatus("Descargando voz neural (solo la primera vez)…");
      const cfgRes = await cachedFetch(VOICE.url + ".json");
      this._cfg = JSON.parse(await cfgRes.text());
      const modelRes = await cachedFetch(VOICE.url, (p) => this.setStatus("Descargando voz neural… " + Math.round(p * 100) + "%"));
      const buf = await modelRes.arrayBuffer();
      this._session = await ort.InferenceSession.create(buf);
      this.setStatus("Voz lista");
    }
    const cfg = this._cfg;
    const ids = await this._phonemes(cfg.espeak.voice, text);
    const scales = new ort.Tensor("float32", [cfg.inference.noise_scale, cfg.inference.length_scale, cfg.inference.noise_w]);
    const feeds = {
      input: new ort.Tensor("int64", ids, [1, ids.length]),
      input_lengths: new ort.Tensor("int64", [ids.length]),
      scales
    };
    const { output } = await this._session.run(feeds);
    return pcm2wav(output.data, 1, cfg.audio.sample_rate);
  },

  async speak(text, rate) {
    if (!this.enabled()) return;
    const clean = String(text || "").replace(/\s+/g, " ").trim();
    if (!clean) return;
    this.stop();
    try {
      const blob = await this._synth(clean.slice(0, 400));
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      audio.playbackRate = Math.max(0.85, Math.min(1.15, rate || 1));
      this.audio = audio;
      audio.onended = () => { URL.revokeObjectURL(url); this.audio = null; };
      await audio.play();
    } catch (e) {
      this.setStatus("Voz: " + (e.message || "no se pudo leer"));
    }
  }
};
