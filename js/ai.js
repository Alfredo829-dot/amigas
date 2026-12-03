/* Cliente de modelos (BYOK + pre-carga). Las keys nunca se escriben a consola ni al repo. */
const AI = {
  proveedores: {
    groq: { nombre: "Groq", url: "https://api.groq.com/openai/v1/chat/completions", modelo: "qwen/qwen3.8-27b", conClave: true },
    openrouter: { nombre: "OpenRouter", url: "https://openrouter.ai/api/v1/chat/completions", modelo: "openrouter/free", conClave: true },
    gemini: { nombre: "Gemini", url: "https://generativelanguage.googleapis.com/v1beta/models/", modelo: "gemini-flash-lite-latest", conClave: true },
    pollinations: { nombre: "Pollinations", url: "https://text.pollinations.ai/openai", modelo: "openai", conClave: false }
  },
  orden: ["groq", "openrouter", "gemini", "pollinations"],

  leerClaves() {
    try { return JSON.parse(localStorage.getItem("amigas_keys") || "{}") || {}; }
    catch (e) { return {}; }
  },
  guardarClaves(k) {
    const prev = this.leerClaves();
    const next = Object.assign({}, prev, k || {});
    localStorage.setItem("amigas_keys", JSON.stringify(next));
  },
  aplicarPrecarga(bundle, forzar) {
    const cur = this.leerClaves();
    if (cur.override && !forzar) return cur;
    const groqList = Array.isArray(bundle && bundle.groq) ? bundle.groq.filter(Boolean) : (bundle && bundle.groq ? [bundle.groq] : []);
    const next = {
      groq: groqList[0] || cur.groq || "",
      groqList: groqList,
      openrouter: (bundle && bundle.openrouter) || cur.openrouter || "",
      gemini: (bundle && bundle.gemini) || cur.gemini || "",
      override: false
    };
    localStorage.setItem("amigas_keys", JSON.stringify(next));
    return next;
  },
  proveedor() { return localStorage.getItem("amigas_provider") || "groq"; },
  modelo() { return (localStorage.getItem("amigas_model") || "").trim(); },

  // Enfriamientos en memoria: evita golpear una llave/modelo que ya devolvió 429 (cuota por minuto).
  _frio: {},
  _giro: 0,
  MODELOS_GROQ_RESPALDO: ["openai/gpt-oss-120b", "openai/gpt-oss-20b"],
  _enfriar(id, seg) { this._frio[id] = Date.now() + Math.max(3, Math.min(seg || 20, 90)) * 1000; },
  _libre(id) { return !(this._frio[id] && this._frio[id] > Date.now()); },
  saturado() { return Object.keys(this._frio).some((k) => k.indexOf("groq") === 0 && this._frio[k] > Date.now()); },

  plan() {
    const keys = this.leerClaves();
    const pref = this.proveedor();
    const orden = [pref].concat(this.orden.filter((p) => p !== pref));
    const plan = [];
    orden.forEach((p) => {
      const prov = this.proveedores[p];
      if (!prov) return;
      if (p === "groq") {
        const lista = (keys.groqList && keys.groqList.length ? keys.groqList : [keys.groq]).filter(Boolean);
        if (!lista.length) return;
        const n = lista.length, ini = this._giro++ % n;
        const modelos = [this.modelo() || prov.modelo].concat(this.MODELOS_GROQ_RESPALDO);
        modelos.forEach((m, mi) => {
          for (let j = 0; j < n; j++) {
            const i = (ini + j) % n;
            const id = "groq|" + i + "|" + m;
            if (this._libre(id) && this._libre("groq|*|" + m)) plan.push({ provider: "groq", apiKey: lista[i], slot: i, model: m, id: id, esRespaldo: mi > 0 });
          }
        });
        return;
      }
      if (prov.conClave && !keys[p]) return;
      plan.push({ provider: p, apiKey: keys[p] || "", model: p === pref ? this.modelo() : "", id: p });
    });
    return plan;
  },

  limpiar(txt) {
    return String(txt || "").replace(/<think>[\s\S]*?<\/think>/gi, "").replace(/^\s*[\wÁÉÍÓÚáéíóúüÜñÑ]{2,16}\s*:\s*/u, "").trim();
  },

  _errorHTTP(nombre, s, provider) {
    if (provider === "pollinations" && (s === 402 || s === 429)) return new Error(nombre + " está ocupado. Espera unos 30 segundos.");
    if (s === 401 || s === 403) return new Error(nombre + " rechazó la clave. Revisa Ajustes.");
    if (s === 404) return new Error(nombre + " no encontró ese modelo. Cámbialo en Ajustes.");
    if (s === 429) return new Error(nombre + " llegó a su límite gratis. Espera un minuto o usa otro proveedor.");
    if (s >= 500) return new Error(nombre + " está saturado. Intenta en un rato.");
    return new Error(nombre + " falló (error " + s + ").");
  },

  async _fetch(url, init, timeoutMs) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), timeoutMs || 28000);
    try {
      return await fetch(url, Object.assign({}, init, { signal: ctrl.signal }));
    } catch (e) {
      if (e && e.name === "AbortError") throw new Error("No respondió a tiempo");
      throw new Error("Sin conexión. Revisa tu internet.");
    } finally { clearTimeout(t); }
  },

  armar(p, sistema, historial, opts) {
    const MAX = Math.max(60, Math.min(400, (opts && opts.maxTokens) || 160));
    const prov = this.proveedores[p.provider];
    const modelo = (p.model || "").trim() || prov.modelo;
    if (p.provider === "gemini") {
      return {
        url: prov.url + encodeURIComponent(modelo) + ":generateContent",
        init: {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": p.apiKey },
          body: JSON.stringify({
            system_instruction: { parts: [{ text: sistema }] },
            contents: historial.map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] })),
            generationConfig: { temperature: 1.0, maxOutputTokens: MAX, thinkingConfig: /flash-lite/i.test(modelo) && !/2\.5/.test(modelo) ? { thinkingLevel: "minimal" } : undefined }
          })
        },
        nombre: prov.nombre,
        modelo
      };
    }
    const body = {
      model: modelo,
      messages: [{ role: "system", content: sistema }].concat(historial),
      temperature: 1.0
    };
    if (p.provider === "pollinations") {
      body.max_tokens = MAX;
      return { url: prov.url, init: { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }, nombre: prov.nombre, modelo };
    }
    const headers = { "Content-Type": "application/json", Authorization: "Bearer " + p.apiKey };
    if (p.provider === "openrouter") {
      body.max_tokens = MAX;
      headers["X-Title"] = "Las de siempre";
      headers["HTTP-Referer"] = (typeof location !== "undefined" && location.origin) || "https://alfredo829-dot.github.io";
    } else {
      body.max_completion_tokens = MAX;
      if (/qwen/i.test(modelo)) body.reasoning_effort = "none";
      if (/gpt-oss/i.test(modelo)) { body.reasoning_effort = "low"; body.max_completion_tokens = MAX + 300; }
    }
    return { url: prov.url, init: { method: "POST", headers, body: JSON.stringify(body) }, nombre: prov.nombre, modelo };
  },

  // Si el modelo se cortó por límite, recorta a la última frase completa (la burbuja siempre termina la idea).
  _completa(t, cortado) {
    if (!cortado || !t) return t;
    const i = Math.max(t.lastIndexOf(". "), t.lastIndexOf("! "), t.lastIndexOf("? "), t.lastIndexOf("… "), t.lastIndexOf("."), t.lastIndexOf("!"), t.lastIndexOf("?"), t.lastIndexOf("…"));
    return i > t.length * 0.4 ? t.slice(0, i + 1).trim() : t.replace(/[,;:\s]+\S*$/, "") + "…";
  },
  extraer(provider, j) {
    if (provider === "gemini") {
      const c = (j && j.candidates || [])[0];
      const t = c && c.content && (c.content.parts || []).filter((p) => !p.thought).map((p) => p.text || "").join("");
      return this._completa(this.limpiar(t), c && c.finishReason === "MAX_TOKENS");
    }
    const t = j && j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content;
    const fin = j && j.choices && j.choices[0] && j.choices[0].finish_reason;
    return this._completa(this.limpiar(typeof t === "string" ? t : ""), fin === "length");
  },

  async una(p, sistema, historial, opts) {
    const req = this.armar(p, sistema, historial, opts);
    const res = await this._fetch(req.url, req.init, p.provider === "pollinations" ? 40000 : 20000);
    if (!res.ok) {
      const err = this._errorHTTP(req.nombre, res.status, p.provider);
      if (res.status === 429) this._enfriar(p.id, parseFloat(res.headers.get("retry-after")) || 20);
      else if (res.status === 401 || res.status === 403) this._enfriar(p.id, 90);
      else if (res.status === 404) this._enfriar("groq|*|" + req.modelo, 90);
      throw err;
    }
    const j = await res.json();
    const txt = this.extraer(p.provider, j);
    if (!txt) throw new Error(req.nombre + " devolvió una respuesta vacía");
    return { texto: txt.slice(0, 1200), via: p.provider, modelo: req.modelo };
  },

  _proximoLibre() {
    const ahora = Date.now(); let min = Infinity;
    Object.keys(this._frio).forEach((k) => { if (k.indexOf("groq") === 0 && this._frio[k] > ahora) min = Math.min(min, this._frio[k] - ahora); });
    return min;
  },
  async chat(sistema, historial, opts) {
    let plan = this.plan();
    // Cola de cuota: si Groq está en enfriamiento corto, espera en vez de bajar a un proveedor peor.
    if (!plan.some((p) => p.provider === "groq") && this.leerClaves().groq) {
      const ms = this._proximoLibre();
      if (ms <= 9000) { await new Promise((r) => setTimeout(r, ms + 150)); plan = this.plan(); }
    }
    if (!plan.length) throw new Error("Estoy tomando aire, dame unos segundos y reintenta.");
    let ultimo = null, intentos = 0;
    for (const p of plan) {
      if (++intentos > 8) break;
      try {
        return await this.una(p, sistema, historial, opts);
      } catch (e) {
        ultimo = e;
        const msg = String(e && e.message || "");
        const reintenta = /rechazó|límite|vacía|saturado|ocupado|tiempo|conexión|no encontró|falló/i.test(msg);
        if (!reintenta && p.provider !== "groq") throw e;
        if (/conexión/i.test(msg) && typeof navigator !== "undefined" && navigator.onLine === false) break;
      }
    }
    throw ultimo || new Error("Ningún proveedor respondió");
  }
};
