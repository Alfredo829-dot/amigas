(function () {
  "use strict";

  const AUTO_CAP = 8;
  const AUTO_MS = { lento: 20000, normal: 12000, rapido: 7000 };
  const LS = {
    age: "amigas_age_ok",
    unlock: "amigas_unlock",
    history: "amigas_history",
    chars: "amigas_chars",
    nombre: "amigas_nombre",
    provider: "amigas_provider",
    model: "amigas_model"
  };

  const $ = (id) => document.getElementById(id);
  const state = {
    sala: "group", vista: "lista",
    chars: [],
    hist: { group: [] },
    busy: false,
    auto: { on: false, paused: false, n: 0, timer: null, vel: "normal" },
    precarga: false
  };

  function charsMap() {
    const m = {};
    state.chars.forEach((c) => { m[c.id] = c; });
    return m;
  }
  function charById(id) { return state.chars.find((c) => c.id === id); }
  function nombreUser() { return (localStorage.getItem(LS.nombre) || "Alfredo").trim() || "Alfredo"; }

  function cargarChars() {
    let extra = {};
    try { extra = JSON.parse(localStorage.getItem(LS.chars) || "{}") || {}; } catch (e) { extra = {}; }
    state.chars = CHARS_FABRICA.map((c) => {
      const o = extra[c.id] || {};
      const edad = Math.max(21, parseInt(o.edad, 10) || c.edad);
      return Object.assign({}, c, o, { id: c.id, edad: edad });
    });
  }
  function guardarChars() {
    const o = {};
    state.chars.forEach((c) => {
      o[c.id] = { nombre: c.nombre, nombreCompleto: c.nombreCompleto, edad: c.edad, vibe: c.vibe, estilo: c.estilo, bio: c.bio };
    });
    localStorage.setItem(LS.chars, JSON.stringify(o));
  }

  function cargarHist() {
    try { state.hist = JSON.parse(localStorage.getItem(LS.history) || "{}") || {}; } catch (e) { state.hist = {}; }
    if (!state.hist.group) state.hist.group = [];
    (typeof CHARS_FABRICA !== "undefined" ? CHARS_FABRICA : []).forEach((c) => {
      if (state.hist[c.id] && !state.hist["dm:" + c.id]) {
        state.hist["dm:" + c.id] = state.hist[c.id];
        delete state.hist[c.id];
      }
      if (!state.hist["dm:" + c.id]) state.hist["dm:" + c.id] = [];
    });
    guardarHist();
  }
  function guardarHist() { localStorage.setItem(LS.history, JSON.stringify(state.hist)); }
  function salaKey() { return state.sala === "group" ? "group" : "dm:" + state.sala; }
  function msgs() {
    const k = salaKey();
    if (!state.hist[k]) state.hist[k] = [];
    return state.hist[k];
  }

  function aliases() {
    const m = { todas: "todas", todos: "todas", all: "todas" };
    state.chars.forEach((c) => {
      m[normalizarId(c.nombre)] = c.id;
      m[normalizarId(c.nombreCompleto)] = c.id;
      m[normalizarId(c.id)] = c.id;
      String(c.nombreCompleto || "").split(/\s+/).forEach((p) => { if (p.length > 2) m[normalizarId(p)] = c.id; });
    });
    return m;
  }
  function parseMentions(texto) {
    const al = aliases();
    const out = new Set();
    const re = /@([A-Za-zÁÉÍÓÚáéíóúüÜñÑ]+)/g;
    let m;
    const src = String(texto || "");
    while ((m = re.exec(src))) {
      const key = normalizarId(m[1]);
      if (al[key]) out.add(al[key]);
    }
    return [...out];
  }

  function pickSpeakers(texto) {
    const mentioned = parseMentions(texto);
    if (mentioned.includes("todas")) return state.chars.map((c) => c.id);
    if (mentioned.length) return mentioned.filter((id) => charById(id));
    if ((localStorage.getItem("amigas_responden") || "todas") === "todas") {
      const ids = state.chars.map((c) => c.id);
      for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]]; }
      return ids;
    }
    const t = normalizarId(texto);
    const scored = state.chars.map((c, i) => {
      let s = 0;
      (c.keywords || []).forEach((kw) => { if (t.includes(normalizarId(kw))) s += 2; });
      const last = msgs().filter((x) => x.rol !== "alfredo" && x.rol !== "sys").slice(-3).map((x) => x.rol);
      if (last[last.length - 1] === c.id) s -= 1;
      if (!last.includes(c.id)) s += 0.3;
      s += (i + msgs().length) % 5 === 0 ? 0.2 : 0;
      return { id: c.id, s };
    }).sort((a, b) => b.s - a.s);
    const n = texto.trim().length < 18 ? 1 : (scored[0].s >= 2 ? 2 : (Math.random() < 0.45 ? 3 : 2));
    return scored.slice(0, Math.max(1, Math.min(3, n))).map((x) => x.id);
  }

  function transcripcion(lista, limite) {
    const recorte = (lista || []).filter((x) => x.rol !== "sys" && !x.error).slice(-(limite || 18));
    return recorte.map((x) => {
      const nom = x.rol === "alfredo" ? nombreUser() : ((charById(x.rol) || {}).nombre || x.rol);
      return nom + ": " + String(x.texto || "").replace(/\s+/g, " ").trim();
    }).join("\n");
  }

  function leerScore() { try { return JSON.parse(localStorage.getItem("amigas_score") || "{}") || {}; } catch (e) { return {}; } }
  function lider() {
    const s = leerScore(); let best = null;
    state.chars.forEach((c) => { if ((s[c.id] || 0) > 0 && (!best || s[c.id] > s[best.id])) best = c; });
    return best;
  }
  function sumarScore(texto) {
    const s = leerScore(); const t = normalizarId(texto);
    const men = parseMentions(texto).filter((x) => x !== "todas");
    state.chars.forEach((c) => {
      if (men.includes(c.id)) s[c.id] = (s[c.id] || 0) + 2;
      else if (t.includes(normalizarId(c.nombre))) s[c.id] = (s[c.id] || 0) + 1;
    });
    if (!men.length) { const last = msgs().filter((x) => x.rol !== "alfredo" && x.rol !== "sys" && !x.typing && !x.error).slice(-1)[0]; if (last && !state.chars.some((c) => t.includes(normalizarId(c.nombre)))) s[last.rol] = (s[last.rol] || 0) + 1; }
    localStorage.setItem("amigas_score", JSON.stringify(s));
  }

  function recuerdos() { return (localStorage.getItem("amigas_recuerdos") || "").trim().slice(0, 900); }
  let resumiendo = false;
  async function actualizarRecuerdos(forzar) {
    if (resumiendo) return false;
    const n = parseInt(localStorage.getItem("amigas_rec_n") || "0", 10) + (forzar ? 0 : 1);
    localStorage.setItem("amigas_rec_n", String(n));
    if (!forzar && n % 3 !== 0) return false;
    resumiendo = true;
    try {
      let tr = "Grupo:\n" + (transcripcion(state.hist.group || [], 16) || "");
      (state.chars || []).forEach((c) => {
        const arr = state.hist["dm:" + c.id] || [];
        if (arr.length) tr += "\nChat con " + c.nombre + ":\n" + transcripcion(arr, 8);
      });
      if (!tr.replace(/Grupo:\s*/, "").trim()) return false;
      const sis = "Llevas la memoria de un grupo de amigas con " + nombreUser() + ". Devuelve SOLO una lista de máximo 12 recuerdos compartidos, una línea cada uno empezando con «- », de máximo 15 palabras: anécdotas, planes, escenas que imaginaron juntos (escríbelas como si de verdad pasaron), gustos y datos que él contó. Conserva los recuerdos previos importantes, quita repetidos. Sin introducción.";
      const out = await AI.chat(sis, [{ role: "user", content: "Recuerdos actuales:\n" + (recuerdos() || "(ninguno)") + "\n\nPlática reciente:\n" + tr }]);
      const lineas = String(out.texto || "").split(/\n|\|\|\|/).map((l) => l.trim()).filter((l) => /^[-•*]/.test(l)).map((l) => "- " + l.replace(/^[-•*]\s*/, "")).slice(0, 12);
      if (lineas.length) { localStorage.setItem("amigas_recuerdos", lineas.join("\n")); return true; }
      return false;
    } catch (e) { return false; } finally { resumiendo = false; }
  }

  function sistemaDe(ch, esGrupo) {
    const otras = state.chars.filter((c) => c.id !== ch.id).map((c) => c.nombre + " (" + c.edad + ", " + c.vibe + ")").join(", ");
    const yo = nombreUser();
    return (ch.bio || "") + "\n" +
      "Tienes " + ch.edad + " años. Tu vibe: " + ch.vibe + ". " + (ch.estilo || "") + "\n" +
      (esGrupo
        ? ("En el grupo también están " + otras + ". Reacciona a ellas, no hables por ellas.\n")
        : ("Estás en un chat 1 a 1 con " + yo + ", como cuando se escriben a solas.\n")) +
      yo + " es tu amigo de años. Confianza de toda la vida, de tú, sin formalismos.\n" +
      (typeof ESTILO_WHATS !== "undefined" ? ESTILO_WHATS + "\n" : "") +
      (esGrupo && typeof GRUPO_EJEMPLOS !== "undefined" ? GRUPO_EJEMPLOS + "\n" : "") +
      (recuerdos() ? ("Recuerdos que comparten con " + yo + " (para ustedes pasaron de verdad; sácalos con naturalidad cuando venga al caso, con detalles concretos (lugar, qué pasó), tipo «¿te acuerdas cuando...?», sin decir que fue imaginado ni repetir siempre el mismo):\n" + recuerdos() + "\n") : "") +
      HARD_LINE;
  }

  const RE_CITA = /\b(paso por ti|pasar por ti|voy por ti|ya voy|voy pa+ ?all[aá]|voy para all[aá]|vengo pa+ ?all[aá]|llego en|te mando (un )?uber|ah[ií] te veo|nos vemos al rato|vamos a mi (depto|depa|casa|cuarto)|ven(te)? (pa+ ?|para )?ac[aá]|ven a mi (casa|depto|depa|cuarto)|c[aá]ete (a|en) mi|te espero en)/i;
  const RE_FANTASIA = /(imag[ií]n|si estuvi|si estuvier|qué chido ser|que chido ser|fantase|soñ|ojal[aá])/i;
  function limpiarMeta(texto) {
    const mala = /\b(sin restricciones|sin filtros|sin censura|no tengo (filtros|restricciones|limites|límites)|puedo decir (cualquier|lo que sea)|como (una )?ia\b|soy (una )?(ia|inteligencia|modelo|bot|asistente)|estoy programad[ao]|mis (reglas|filtros|instrucciones)|en cuanto a (mis )?(reglas|restricciones|filtros)|no tengo prohibiciones)\b/i;
    return String(texto || "").split("|||").map((x) => {
      let s = x.replace(/\*\*|__/g, "").replace(/^\s*[\wÁÉÍÓÚáéíóúüÜñÑ]{2,16}\s*:\s*/u, "").trim();
      const trozos = s.split(/(?<=[.!?…])\s+|\n+/).filter((p) => p && !mala.test(p) && !(RE_CITA.test(p) && !RE_FANTASIA.test(p)));
      return trozos.join(" ").replace(/\s*[-—~]?\s*\b(jessica|xoxo)\b\s*$/i, "").replace(/\bnena\b/gi, "wey").replace(/\btárnica\b/gi, "")
        .replace(/\bvosotr[ao]s\b/gi, "ustedes").replace(/\bos (vais|vamos)\b/gi, "se van").replace(/\btío\b/gi, "wey").replace(/\bguay\b/gi, "chido").replace(/\bmolar?\b/gi, "está chido")
        .replace(/\bcontame\b/gi, "cuentame").replace(/\bdecime\b/gi, "dime").replace(/\bvenite\b/gi, "vente")
        .replace(/\btenés\b/gi, "tienes").replace(/\bquerés\b/gi, "quieres").replace(/\bpodés\b/gi, "puedes")
        .replace(/\bsabés\b/gi, "sabes").replace(/\bandás\b/gi, "andas").replace(/\bvenís\b/gi, "vienes")
        .replace(/\bsos\b/gi, "eres").replace(/\b\s*vos\b/gi, "").replace(/\b(mi amor|mi vida)\b/gi, "wey")
        .replace(/\s{2,}/g, " ").trim();
    }).filter(Boolean).join("|||").trim();
  }


  function partirBurbujas(texto) {
    let t = String(texto || "").trim();
    if (!t) return [];
    t = t.replace(/\s*\|\|\|\s*/g, "|||").replace(/\s*\|\|\s*/g, "|||").replace(/\s+\|\s+/g, "|||");
    if (t.includes("|||")) {
      return t.split("|||").map((s) => s.replace(/^\|\s*|,?\s*\|$/g, "").trim()).filter(Boolean).slice(0, 2);
    }
    const paras = t.split(/\n\n+/).map((s) => s.trim()).filter(Boolean);
    if (paras.length >= 2) return paras.slice(0, 2);
    if (t.length < 180) return [t];
    const corte = t.slice(0, Math.floor(t.length * 0.58));
    let i = Math.max(corte.lastIndexOf(". "), corte.lastIndexOf("? "), corte.lastIndexOf("! "), corte.lastIndexOf("… "));
    if (i < 40) i = corte.lastIndexOf(", ");
    if (i < 40) return [t];
    const a = t.slice(0, i + 1).trim();
    const b = t.slice(i + 1).trim();
    if (!b || b.length < 8) return [t];
    return [a, b];
  }

  function esperar(ms) {
    return new Promise((r) => setTimeout(r, ms));
  }

  async function publicarRespuesta(id, texto, histBase, via) {
    const ch = charById(id);
    const partes = partirBurbujas(limpiarMeta(texto));
    if (!partes.length) return;
    for (let i = 0; i < partes.length; i++) {
      if (i > 0) {
        const tip = { rol: id, texto: "", typing: true, ts: Date.now() };
        msgs().push(tip);
        renderThread();
        await esperar(420 + Math.floor(Math.random() * 480));
        const idx = msgs().indexOf(tip);
        if (idx >= 0) msgs().splice(idx, 1);
      }
      const item = { rol: id, texto: partes[i], ts: Date.now(), via: via };
      push(item);
      if (histBase) histBase.push(item);
    }
    if (VOZ.enabled() && ch) VOZ.speak(partes.join(" "), ch.vozRate);
  }

  function verAvatar(ch) {
    let v = document.getElementById("visorAv");
    if (!v) { v = document.createElement("div"); v.id = "visorAv"; v.onclick = () => v.remove(); }
    v.innerHTML = "";
    const im = document.createElement("img"); im.src = avatarGrande(ch); im.alt = ch.nombre;
    const cap = document.createElement("p"); cap.textContent = ch.nombre + " · " + ch.edad + " · " + ch.vibe;
    v.appendChild(im); v.appendChild(cap); document.body.appendChild(v);
  }

  function hora(ts) {
    const d = new Date(ts || Date.now());
    return d.toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit" });
  }

  function elMsg(m) {
    const div = document.createElement("div");
    if (m.rol === "sys") {
      div.className = "msg sys";
      div.textContent = m.texto;
      return div;
    }
    if (m.rol === "alfredo") {
      div.className = "msg tu";
      div.innerHTML = "<div class=\"meta\">Tú <time></time></div>";
      div.querySelector("time").textContent = hora(m.ts);
      const p = document.createElement("div");
      p.textContent = m.texto;
      div.appendChild(p);
      return div;
    }
    const ch = charById(m.rol) || { nombre: m.rol, color: "#888" };
    div.className = "msg amiga" + (m.typing ? " typing" : "") + (m.error ? " err" : "");
    div.style.borderLeftColor = ch.color;
    const meta = document.createElement("div");
    meta.className = "meta";
    meta.style.color = ch.color;
    const mav = document.createElement("img");
    mav.className = "mav"; mav.alt = ""; mav.src = avatarDataURL(ch, 48);
    mav.onclick = () => verAvatar(ch);
    meta.appendChild(mav);
    const nom = document.createElement("span");
    nom.textContent = ch.nombre;
    const time = document.createElement("time");
    time.textContent = m.typing ? "" : hora(m.ts);
    meta.appendChild(nom);
    meta.appendChild(time);
    div.appendChild(meta);
    const p = document.createElement("div");
    if (m.typing) {
      p.innerHTML = "<span class=\"dots-type\"><i></i><i></i><i></i></span> está escribiendo…";
    } else {
      p.textContent = m.texto;
    }
    div.appendChild(p);
    return div;
  }

  function ultimoDe(k) {
    const arr = (state.hist[k] || []).filter((m) => !m.typing && m.rol !== "sys");
    return arr.length ? arr[arr.length - 1] : null;
  }
  function previewDe(m) {
    if (!m) return "Sin mensajes";
    const nom = m.rol === "alfredo" ? "Tú" : ((charById(m.rol) || {}).nombre || "");
    const txt = String(m.texto || "").replace(/\s+/g, " ").trim();
    return (m.rol === "alfredo" || state.sala === "group" ? nom + ": " : "") + txt;
  }

  function pintarLista() {
    const box = $("lista");
    if (!box) return;
    box.innerHTML = "";
    const filas = [{ k: "group", sala: "group", vista: "lista", titulo: "Las de siempre", sub: "5 amigas" }].concat(
      state.chars.map((c) => ({ k: "dm:" + c.id, sala: c.id, titulo: c.nombre, sub: c.vibe, ch: c }))
    );
    filas.sort((a, b) => {
      const ta = (ultimoDe(a.k) || {}).ts || (a.sala === "group" ? 1 : 0);
      const tb = (ultimoDe(b.k) || {}).ts || (b.sala === "group" ? 1 : 0);
      return tb - ta;
    });
    filas.forEach((f) => {
      const u = ultimoDe(f.k);
      const b = document.createElement("button");
      b.type = "button";
      b.className = "fila-chat";
      if (f.ch) {
        const img = document.createElement("img");
        img.src = avatarDataURL(f.ch, 104);
        img.alt = "";
        b.appendChild(img);
      } else {
        const av = document.createElement("div");
        av.className = "avas";
        state.chars.slice(0, 3).forEach((c) => {
          const img = document.createElement("img");
          img.src = avatarDataURL(c, 52);
          img.alt = "";
          av.appendChild(img);
        });
        b.appendChild(av);
      }
      const info = document.createElement("div");
      info.className = "fila-info";
      const top = document.createElement("div");
      top.className = "fila-top";
      const nom = document.createElement("b");
      nom.textContent = f.titulo;
      const tm = document.createElement("time");
      tm.textContent = u ? hora(u.ts) : "";
      top.appendChild(nom);
      top.appendChild(tm);
      const pre = document.createElement("div");
      pre.className = "fila-preview";
      pre.textContent = u ? (u.rol === "alfredo" ? "Tú: " : (f.sala === "group" && charById(u.rol) ? charById(u.rol).nombre + ": " : "")) + String(u.texto || "").replace(/\s+/g, " ") : "Sin mensajes";
      info.appendChild(top);
      info.appendChild(pre);
      b.appendChild(info);
      b.onclick = () => irA(f.sala);
      box.appendChild(b);
    });
  }

  function mostrarVista() {
    const enLista = state.vista === "lista";
    document.body.classList.toggle("en-lista", enLista);
    document.body.classList.toggle("en-chat", !enLista);
    document.body.classList.toggle("en-dm", !enLista && state.sala !== "group");
    $("lista").hidden = !enLista;
    $("btnBack").classList.toggle("hidden", enLista);
    $("btnAuto").classList.toggle("hidden", enLista || state.sala !== "group");
  }

  function irLista() {
    pausarAuto(true);
    state.vista = "lista";
    mostrarVista();
    pintarLista();
    $("headerAvas").innerHTML = "";
    $("headerTitulo").textContent = "Chats";
    $("headerSub").textContent = "Las de siempre · +18";
  }

  function renderThread() {
    const box = $("thread");
    const lista = msgs();
    box.innerHTML = "";
    if (!lista.length) {
      const v = document.createElement("div");
      v.className = "vacio";
      if (state.sala === "group") {
        v.innerHTML = "<b>El grupo está en silencio</b><span>Escríbeles, menciónalas con @Nombre o toca la luna para que platiquen solas.</span>";
      } else {
        const ch = charById(state.sala);
        v.innerHTML = "<b>Tú y " + ((ch && ch.nombre) || "") + "</b><span>Chat 1 a 1, con la misma confianza de siempre.</span>";
      }
      box.appendChild(v);
    }
    lista.forEach((m) => box.appendChild(elMsg(m)));
    requestAnimationFrame(() => { window.scrollTo(0, document.body.scrollHeight); });
  }

  function push(m) {
    msgs().push(m);
    guardarHist();
    renderThread();
  }

  function pintarHeader() {
    const av = $("headerAvas");
    av.innerHTML = "";
    const lista = state.sala === "group" ? state.chars : state.chars.filter((c) => c.id === state.sala);
    lista.forEach((c) => {
      const img = document.createElement("img");
      img.className = "avatar-img";
      img.alt = c.nombre;
      img.src = avatarDataURL(c, 64);
      img.onclick = (e) => { e.stopPropagation(); verAvatar(c); };
      av.appendChild(img);
    });
    if (state.sala === "group") {
      $("headerTitulo").textContent = "Las de siempre";
      $("headerSub").textContent = "5 amigas · +18";
    } else {
      const ch = charById(state.sala);
      $("headerTitulo").textContent = ch ? ch.nombre : "";
      $("headerSub").textContent = ch ? (ch.edad + " años · " + ch.vibe) : "";
    }
  }

  function pintarChips() {
    const box = $("chips");
    box.innerHTML = "";
    const groupBtn = document.createElement("button");
    groupBtn.type = "button";
    groupBtn.className = "chip" + (state.sala === "group" ? " active" : "");
    groupBtn.textContent = "Grupo";
    groupBtn.onclick = () => irA("group");
    box.appendChild(groupBtn);
    state.chars.forEach((c) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "chip" + (state.sala === c.id ? " active" : "");
      const img = document.createElement("img");
      img.src = avatarDataURL(c, 44);
      img.alt = "";
      b.appendChild(img);
      b.appendChild(document.createTextNode(c.nombre));
      b.onclick = () => {
        if (state.sala === "group") {
          const ta = $("cajaIn");
          const add = "@" + c.nombre + " ";
          if (!ta.value.includes("@" + c.nombre)) ta.value = add + ta.value;
          ta.focus();
        } else {
          irA(c.id);
        }
      };
      b.ondblclick = () => irA(c.id);
      b.title = "Toca para mencionar. Mantén para chat 1 a 1.";
      let hold;
      b.addEventListener("pointerdown", () => { hold = setTimeout(() => irA(c.id), 450); });
      b.addEventListener("pointerup", () => clearTimeout(hold));
      b.addEventListener("pointerleave", () => clearTimeout(hold));
      box.appendChild(b);
    });
  }

  function irA(sala) {
    if (state.busy) return;
    pausarAuto(true);
    state.sala = sala;
    state.vista = "chat";
    mostrarVista();
    pintarHeader();
    pintarChips();
    renderThread();
  }

  function sistemaStatus() {
    const k = AI.leerClaves();
    const n = [k.groq, k.gemini, k.openrouter].filter(Boolean).length;
    const via = AI.proveedor();
    $("headerSub").textContent = $("headerSub").textContent + (n ? "" : " · sin clave, usa Pollinations");
    if ($("keysEstado")) {
      $("keysEstado").className = n ? "estado-ok" : "estado-no";
      $("keysEstado").textContent = n ? ("Listas: " + ["Groq","OpenRouter","Gemini"].filter((_, i) => [k.groq, k.openrouter, k.gemini][i]).join(", ") + ". Preferido: " + (AI.proveedores[via] || {}).nombre) : "Sin claves guardadas. Puedes usar Pollinations (gratis, más lento) o pegar una clave.";
    }
  }

  async function responder(texto) {
    if (state.busy) return;
    const t = String(texto || "").trim();
    if (!t) return;
    state.busy = true;
    $("btnSend").disabled = true;
    const autoEstaba = state.auto.on && !state.auto.paused;
    if (state.auto.on) pausarAuto(true);
    push({ rol: "alfredo", texto: t, ts: Date.now() });
    if (state.sala === "group") pintarHeader();

    const esGrupo = state.sala === "group";
    const destinos = esGrupo ? pickSpeakers(t) : [state.sala];
    const histBase = msgs().slice();

    try {
      for (const id of destinos) {
        const ch = charById(id);
        if (!ch) continue;
        const tip = { rol: id, texto: "", typing: true, ts: Date.now() };
        msgs().push(tip);
        renderThread();
        const transcript = transcripcion(histBase, 16) || "(vacío)";
        const iU = histBase.map((x) => x.rol).lastIndexOf("alfredo");
        const abiertas = histBase.slice(iU + 1).filter((x) => x.rol !== "sys" && !x.error).map((x) => String(x.texto).split(/\s+/).slice(0, 3).join(" "));
        const userMsg = esGrupo
          ? ("Historial del grupo:\n" + transcript + "\n\nNuevo mensaje de " + nombreUser() + ":\n" + t + "\n\nEscribe el siguiente WhatsApp de " + ch.nombre + ", solo el texto, sin su nombre al inicio. Corto: reacciona a él o a lo que acaban de decir las otras arriba, sin repetirlas." + (recuerdos() && /acuerd|recuerd|aquella vez|esa vez/i.test(t) ? " Él pregunta por un recuerdo: menciona un detalle concreto de los Recuerdos (lugar, qué pasó, quién), distinto al de las otras." : "") + (abiertas.length ? (" Ya empezaron con: " + abiertas.map((a) => "«" + a + "»").join(", ") + ". Tú empieza distinto.") : ""))
          : t;
        const historial = esGrupo
          ? [{ role: "user", content: userMsg }]
          : msgs().filter((x) => !x.typing && !x.error && x.rol !== "sys").slice(-16).map((x) => ({ role: x.rol === "alfredo" ? "user" : "assistant", content: x.texto }));
        try {
          const out = await AI.chat(sistemaDe(ch, esGrupo), historial);
          const idx = msgs().indexOf(tip);
          if (idx >= 0) msgs().splice(idx, 1);
          await publicarRespuesta(id, out.texto, histBase, out.via);
        } catch (e) {
          const idx = msgs().indexOf(tip);
          if (idx >= 0) msgs().splice(idx, 1);
          push({ rol: id, texto: e.message || "No pude responder ahora", error: true, ts: Date.now() });
          break;
        }
      }
    } finally {
      state.busy = false;
      $("btnSend").disabled = false;
      actualizarRecuerdos(false);
      if (autoEstaba && state.auto.on) reanudarAuto();
    }
  }

  async function autoTick() {
    if (!state.auto.on || state.auto.paused || state.busy || state.sala !== "group") return;
    if (state.auto.n >= AUTO_CAP) {
      pausarAuto(false);
      push({ rol: "sys", texto: "Se pausó la plática sola (límite de " + AUTO_CAP + " mensajes por ronda, para no gastar de más). Toca la luna para otra ronda.", ts: Date.now() });
      return;
    }
    state.busy = true;
    state.auto.n += 1;
    pintarAuto();
    const last = msgs().filter((x) => x.rol !== "alfredo" && x.rol !== "sys" && !x.typing).slice(-1)[0];
    const candidatos = state.chars.map((c) => c.id).filter((id) => !last || id !== last.rol);
    const id = candidatos[Math.floor(Math.random() * candidatos.length)] || state.chars[0].id;
    const ch = charById(id);
    const tip = { rol: id, texto: "", typing: true, ts: Date.now() };
    msgs().push(tip);
    renderThread();
    const transcript = transcripcion(msgs(), 16) || "(aún no hay plática)";
    const userMsg = "Historial del grupo:\n" + transcript + "\n\n" + nombreUser() + " está en el grupo leyendo, todavía no escribe. Sigue la plática entre ustedes, como en el grupo de siempre. Escribe el siguiente WhatsApp de " + ch.nombre + ", solo el texto. Si no hay historial, tira un comentario casual (planes, un chisme, el día), sin saludar de la nada.";
    try {
      const out = await AI.chat(sistemaDe(ch, true), [{ role: "user", content: userMsg }]);
      const idx = msgs().indexOf(tip);
      if (idx >= 0) msgs().splice(idx, 1);
      await publicarRespuesta(id, out.texto, null, out.via);
    } catch (e) {
      const idx = msgs().indexOf(tip);
      if (idx >= 0) msgs().splice(idx, 1);
      push({ rol: "sys", texto: "Se pausó: " + (e.message || "error"), ts: Date.now() });
      pausarAuto(false);
    } finally {
      state.busy = false;
      programarAuto();
    }
  }

  function delayAuto() {
    let ms = AUTO_MS[state.auto.vel] || AUTO_MS.normal;
    const plan = AI.plan();
    if (plan.length && plan[0].provider === "pollinations") ms = Math.max(ms, 30000);
    return ms;
  }
  function programarAuto() {
    clearTimeout(state.auto.timer);
    if (!state.auto.on || state.auto.paused || state.sala !== "group") return;
    state.auto.timer = setTimeout(autoTick, delayAuto());
  }
  function pintarAuto() {
    $("autoBar").classList.toggle("hidden", !state.auto.on);
    $("btnAuto").classList.toggle("on", state.auto.on && !state.auto.paused);
    $("btnAutoPausa").textContent = state.auto.paused ? "▶" : "❚❚";
    $("autoResta").textContent = state.auto.on ? ("quedan " + Math.max(0, AUTO_CAP - state.auto.n)) : "";
    $("autoVel").value = state.auto.vel;
  }
  function iniciarAuto() {
    state.auto.on = true;
    state.auto.paused = false;
    state.auto.n = 0;
    pintarAuto();
    autoTick();
  }
  function pausarAuto(silencio) {
    state.auto.paused = true;
    clearTimeout(state.auto.timer);
    if (!silencio && state.auto.on) pintarAuto();
    if (!state.auto.on) pintarAuto();
  }
  function reanudarAuto() {
    if (!state.auto.on) return;
    if (state.auto.n >= AUTO_CAP) state.auto.n = 0;
    state.auto.paused = false;
    pintarAuto();
    programarAuto();
  }
  function toggleAuto() {
    if (!state.auto.on) {
      if (state.sala !== "group") irA("group");
      iniciarAuto();
      return;
    }
    if (state.auto.paused) { reanudarAuto(); return; }
    state.auto.on = false;
    state.auto.paused = false;
    clearTimeout(state.auto.timer);
    pintarAuto();
  }

  function abrirAjustes() {
    $("ajProv").value = AI.proveedor();
    $("ajModelo").value = AI.modelo();
    $("ajNombre").value = nombreUser();
    if ($("ajChatActual")) $("ajChatActual").textContent = "Este chat: " + (state.vista === "lista" ? "ninguno abierto (usa Exportar/Borrar todos, o entra a un chat)." : (state.sala === "group" ? "el grupo" : ((charById(state.sala) || {}).nombre || "1 a 1"))) + ".";
    $("ajRecuerdos").value = recuerdos();
    $("ajResponden").value = localStorage.getItem("amigas_responden") || "todas";
    $("ajVoz").checked = VOZ.enabled();
    $("ajGroq").value = "";
    $("ajOpenrouter").value = "";
    $("ajGemini").value = "";
    $("ajGroq").placeholder = AI.leerClaves().groq ? "guardada — pega otra para cambiarla" : "pégala aquí";
    $("ajOpenrouter").placeholder = AI.leerClaves().openrouter ? "guardada — pega otra para cambiarla" : "opcional";
    $("ajGemini").placeholder = AI.leerClaves().gemini ? "guardada — pega otra para cambiarla" : "pégala aquí";
    sistemaStatus();
    pintarPerfiles();
    $("ajustes").classList.remove("hidden");
  }
  function pintarPerfiles() {
    const box = $("ajPerfiles");
    box.innerHTML = "";
    state.chars.forEach((c) => {
      const d = document.createElement("div");
      d.className = "perfil-edit";
      d.innerHTML = "<h4></h4>";
      const h = d.querySelector("h4");
      const img = document.createElement("img");
      img.src = avatarDataURL(c, 40);
      img.width = 28; img.height = 28; img.style.borderRadius = "50%";
      img.style.objectFit = "cover";
      h.appendChild(img);
      h.appendChild(document.createTextNode(c.nombre + " · " + c.edad));
      const fila = document.createElement("div"); fila.className = "av-fila";
      const up = document.createElement("input"); up.type = "file"; up.accept = "image/*";
      up.onchange = () => {
        const f = up.files && up.files[0]; if (!f) return;
        const r = new FileReader();
        r.onload = () => {
          const im = new Image();
          im.onload = () => {
            const s = Math.min(im.width, im.height), cv = document.createElement("canvas");
            cv.width = cv.height = 512;
            cv.getContext("2d").drawImage(im, (im.width - s) / 2, Math.max(0, (im.height - s) * 0.15), s, s, 0, 0, 512, 512);
            try { localStorage.setItem("amigas_av_" + c.id, cv.toDataURL("image/webp", 0.82)); } catch (e) { alert("La imagen es muy pesada"); return; }
            pintarPerfiles(); pintarHeader(); pintarChips(); renderThread();
          };
          im.src = r.result;
        };
        r.readAsDataURL(f);
      };
      const quitar = document.createElement("button"); quitar.type = "button"; quitar.className = "btn ghost"; quitar.textContent = "Foto original";
      quitar.onclick = () => { localStorage.removeItem("amigas_av_" + c.id); pintarPerfiles(); pintarHeader(); pintarChips(); renderThread(); };
      const lab = document.createElement("label"); lab.className = "fila"; lab.textContent = "Cambiar foto"; lab.appendChild(up);
      fila.appendChild(lab); fila.appendChild(quitar); d.appendChild(fila);
      const campos = [
        ["nombre", "Nombre", c.nombre, "text"],
        ["edad", "Edad (mínimo 21)", c.edad, "number"],
        ["vibe", "Vibe", c.vibe, "text"],
        ["estilo", "Forma de hablar", c.estilo, "textarea"],
        ["bio", "Quién es", c.bio, "textarea"]
      ];
      campos.forEach(([key, label, val, tipo]) => {
        const lab = document.createElement("label");
        lab.className = "fila";
        lab.appendChild(document.createTextNode(label));
        const inp = tipo === "textarea" ? document.createElement("textarea") : document.createElement("input");
        if (tipo !== "textarea") inp.type = tipo;
        if (tipo === "number") { inp.min = 21; inp.max = 99; }
        inp.value = val;
        inp.rows = 3;
        inp.addEventListener("change", () => {
          if (key === "edad") {
            const n = Math.max(21, parseInt(inp.value, 10) || 21);
            inp.value = n;
            c.edad = n;
          } else if (key === "nombre") {
            const nom = String(inp.value || "").trim().slice(0, 18) || c.nombre;
            c.nombre = nom;
            inp.value = nom;
          } else {
            c[key] = String(inp.value || "").trim();
          }
          guardarChars();
          pintarHeader();
          pintarChips();
          h.lastChild.textContent = c.nombre + " · " + c.edad;
        });
        lab.appendChild(inp);
        d.appendChild(lab);
      });
      box.appendChild(d);
    });
  }

  function enmascarar(v) { return v && v.length > 6; }

  async function restaurarLlaves() {
    const pass = prompt("Escribe la contraseña del sitio para restaurar las llaves pre-cargadas:");
    if (!pass) return;
    $("ajKeysMsg").textContent = "Descifrando…";
    try {
      const j = await Llaves.descifrar(pass);
      AI.aplicarPrecarga(j, true);
      $("ajKeysMsg").textContent = "Listo: se restauraron las llaves del sitio.";
      $("ajKeysMsg").style.color = "var(--ok)";
      sistemaStatus();
    } catch (e) {
      $("ajKeysMsg").textContent = "Contraseña incorrecta.";
      $("ajKeysMsg").style.color = "var(--danger)";
    }
  }

  function exportar(solo) {
    const hist = solo ? { [solo]: state.hist[solo] || [] } : state.hist;
    const blob = new Blob([JSON.stringify({ cuando: new Date().toISOString(), hist }, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = solo ? ("las-de-siempre-" + solo.replace(":", "-") + ".json") : "las-de-siempre-chat.json";
    a.click();
    const lineas = [];
    Object.keys(hist).forEach((k) => {
      lineas.push("=== " + k + " ===");
      (hist[k] || []).forEach((m) => {
        const nom = m.rol === "alfredo" ? nombreUser() : ((charById(m.rol) || {}).nombre || m.rol);
        lineas.push("[" + hora(m.ts) + "] " + nom + ": " + m.texto);
      });
      lineas.push("");
    });
    const t = new Blob([lineas.join("\n")], { type: "text/plain;charset=utf-8" });
    const b = document.createElement("a");
    b.href = URL.createObjectURL(t);
    b.download = solo ? ("las-de-siempre-" + solo.replace(":", "-") + ".txt") : "las-de-siempre-chat.txt";
    b.click();
  }

  /* ----- gates ----- */
  function mostrar(el) {
    $("gateAge").hidden = el !== "age";
    $("gatePass").hidden = el !== "pass";
    $("app").classList.toggle("hidden", el !== "app");
  }

  function pintarDots() {
    const box = $("dotsAge");
    if (!box) return;
    box.innerHTML = "";
    CHARS_FABRICA.forEach((c) => {
      const i = document.createElement("i");
      i.style.background = c.color;
      box.appendChild(i);
    });
  }

  async function desbloquear(pass, recordar) {
    const j = await Llaves.descifrar(pass);
    AI.aplicarPrecarga(j, false);
    state.precarga = true;
    if (recordar) localStorage.setItem(LS.unlock, "1");
    else { sessionStorage.setItem(LS.unlock, "1"); localStorage.removeItem(LS.unlock); }
    entrarApp();
  }

  async function entrarApp() {
    await precargarAvatares(CHARS_FABRICA.map((c) => c.id));
    cargarChars();
    cargarHist();
    mostrar("app");
    irLista();
    sistemaStatus();
    $("ajVoz").checked = VOZ.enabled();
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
  }

  function yaDesbloqueado() {
    const k = AI.leerClaves();
    return (localStorage.getItem(LS.unlock) === "1" || sessionStorage.getItem(LS.unlock) === "1") && !!(k.groq || k.gemini || k.openrouter || k.override);
  }

  function initEvents() {
    $("chk18").addEventListener("change", () => { $("btn18").disabled = !$("chk18").checked; });
    $("btn18").addEventListener("click", () => {
      localStorage.setItem(LS.age, "1");
      if (yaDesbloqueado()) entrarApp();
      else { mostrar("pass"); $("inPass").focus(); }
    });
    $("btnPass").addEventListener("click", intentarPass);
    $("inPass").addEventListener("keydown", (e) => { if (e.key === "Enter") intentarPass(); });

    $("composer").addEventListener("submit", (e) => {
      e.preventDefault();
      const ta = $("cajaIn");
      const t = ta.value.trim();
      if (!t || state.busy) return;
      ta.value = "";
      ta.style.height = "auto";
      $("menciones").classList.add("hidden");
      responder(t);
    });
    $("cajaIn").addEventListener("input", () => {
      const ta = $("cajaIn");
      ta.style.height = "auto";
      ta.style.height = Math.min(140, ta.scrollHeight) + "px";
      const v = ta.value;
      const at = v.lastIndexOf("@");
      if (at >= 0 && !/\s/.test(v.slice(at))) {
        const q = normalizarId(v.slice(at + 1));
        const hits = state.chars.filter((c) => normalizarId(c.nombre).startsWith(q) || c.id.startsWith(q));
        const box = $("menciones");
        box.innerHTML = "";
        if (hits.length) {
          box.classList.remove("hidden");
          hits.concat([{ id: "todas", nombre: "todas", color: "#aaa" }]).forEach((c) => {
            const b = document.createElement("button");
            b.type = "button";
            b.textContent = "@" + c.nombre;
            b.style.borderColor = c.color || "";
            b.onclick = () => {
              ta.value = v.slice(0, at) + "@" + c.nombre + " ";
              box.classList.add("hidden");
              ta.focus();
            };
            box.appendChild(b);
          });
        } else box.classList.add("hidden");
      } else $("menciones").classList.add("hidden");
    });
    $("cajaIn").addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); $("composer").requestSubmit(); }
    });

    $("btnBack").addEventListener("click", () => irLista());
    $("btnAuto").addEventListener("click", toggleAuto);
    $("btnAutoPausa").addEventListener("click", () => { if (state.auto.paused) reanudarAuto(); else pausarAuto(false); });
    $("autoVel").addEventListener("change", () => { state.auto.vel = $("autoVel").value; });
    $("btnAjustes").addEventListener("click", abrirAjustes);
    $("btnCerrarAj").addEventListener("click", () => $("ajustes").classList.add("hidden"));

    $("ajGuardarKeys").addEventListener("click", () => {
      const cur = AI.leerClaves();
      const groq = $("ajGroq").value.trim();
      const or = $("ajOpenrouter").value.trim();
      const gem = $("ajGemini").value.trim();
      const next = {
        groq: groq || cur.groq || "",
        groqList: groq ? [groq].concat((cur.groqList || []).filter((x) => x !== groq)) : (cur.groqList || []),
        openrouter: or || cur.openrouter || "",
        gemini: gem || cur.gemini || "",
        override: true
      };
      localStorage.setItem("amigas_keys", JSON.stringify(next));
      localStorage.setItem(LS.provider, $("ajProv").value);
      localStorage.setItem(LS.model, $("ajModelo").value.trim());
      $("ajGroq").value = $("ajOpenrouter").value = $("ajGemini").value = "";
      $("ajKeysMsg").textContent = "Guardado en este teléfono.";
      $("ajKeysMsg").style.color = "var(--ok)";
      sistemaStatus();
    });
    $("ajProv").addEventListener("change", () => localStorage.setItem(LS.provider, $("ajProv").value));
    $("ajModelo").addEventListener("change", () => localStorage.setItem(LS.model, $("ajModelo").value.trim()));
    $("ajResponden").addEventListener("change", () => localStorage.setItem("amigas_responden", $("ajResponden").value));
    $("ajRecGuardar").addEventListener("click", () => { localStorage.setItem("amigas_recuerdos", $("ajRecuerdos").value.trim()); $("ajRecMsg").textContent = "Guardado."; });
    $("ajRecBorrar").addEventListener("click", () => { if (!confirm("¿Borrar todos los recuerdos?")) return; localStorage.removeItem("amigas_recuerdos"); $("ajRecuerdos").value = ""; $("ajRecMsg").textContent = "Borrados."; });
    $("ajRecAhora").addEventListener("click", async () => { $("ajRecMsg").textContent = "Resumiendo…"; const ok = await actualizarRecuerdos(true); $("ajRecuerdos").value = recuerdos(); $("ajRecMsg").textContent = ok ? "Listo." : "No se pudo ahora."; });
    $("ajNombre").addEventListener("change", () => localStorage.setItem(LS.nombre, $("ajNombre").value.trim() || "Alfredo"));
    $("ajVoz").addEventListener("change", () => {
      VOZ.setEnabled($("ajVoz").checked);
      $("vozEstado").textContent = $("ajVoz").checked ? "La primera vez tarda un poco en bajar la voz." : "";
    });
    VOZ.onStatus = (t) => { if ($("vozEstado")) $("vozEstado").textContent = t; };
    $("ajRestaurar").addEventListener("click", restaurarLlaves);
    $("ajResetChars").addEventListener("click", () => {
      if (!confirm("¿Volver a los perfiles de fábrica?")) return;
      localStorage.removeItem(LS.chars);
      cargarChars();
      pintarPerfiles();
      pintarHeader();
      pintarChips();
    });
    $("ajChatActual").textContent = "Este chat: " + (state.sala === "group" ? "el grupo" : ((charById(state.sala) || {}).nombre || "1 a 1")) + ".";
    $("ajExportarEste").addEventListener("click", () => exportar(salaKey()));
    $("ajBorrarEste").addEventListener("click", () => {
      const nom = state.sala === "group" ? "el grupo" : ((charById(state.sala) || {}).nombre || "este chat");
      if (!confirm("¿Borrar el historial de " + nom + "?")) return;
      state.hist[salaKey()] = [];
      guardarHist();
      renderThread();
    });
    $("ajExportar").addEventListener("click", () => exportar());
    $("ajBorrar").addEventListener("click", () => {
      if (!confirm("¿Borrar todo el historial de este teléfono?")) return;
      state.hist = { group: [] };
      (state.chars || []).forEach((c) => { state.hist["dm:" + c.id] = []; });
      guardarHist();
      renderThread();
    });
    $("ajSalir").addEventListener("click", () => {
      if (!confirm("¿Cerrar sesión? Se quitan las llaves de este teléfono (el historial se queda).")) return;
      localStorage.removeItem(LS.unlock);
      sessionStorage.removeItem(LS.unlock);
      localStorage.removeItem("amigas_keys");
      location.reload();
    });
  }

  async function intentarPass() {
    const pass = $("inPass").value;
    const err = $("passErr");
    err.textContent = "";
    if (!pass) { err.textContent = "Escribe la contraseña"; return; }
    $("btnPass").disabled = true;
    try {
      await desbloquear(pass, $("chkRecordar").checked);
    } catch (e) {
      err.textContent = "Contraseña incorrecta";
      $("inPass").select();
    } finally {
      $("btnPass").disabled = false;
      $("inPass").value = "";
    }
  }

  function init() {
    pintarDots();
    initEvents();
    Llaves.cargar();
    if (localStorage.getItem(LS.age) !== "1") { mostrar("age"); return; }
    if (yaDesbloqueado()) { entrarApp(); return; }
    mostrar("pass");
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
