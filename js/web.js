/* Herramientas web gratis y sin llaves (APIs públicas con CORS). Todo con caché, timeout y tope por hora. */
(function (root) {
  "use strict";
  const CLIMA = { 0: "despejado", 1: "casi despejado", 2: "medio nublado", 3: "nublado", 45: "con niebla", 48: "con niebla", 51: "llovizna ligera", 53: "llovizna", 55: "llovizna fuerte", 61: "lluvia ligera", 63: "lluvia", 65: "lluvia fuerte", 66: "lluvia helada", 67: "lluvia helada", 71: "nieve ligera", 73: "nieve", 75: "nieve fuerte", 80: "chubascos", 81: "chubascos", 82: "chubascos fuertes", 95: "tormenta", 96: "tormenta con granizo", 99: "tormenta con granizo" };
  const MALAS_CAT = /armed conflicts|disasters|law and crime|attacks/i;

  // ---------- parsers puros (probados en node) ----------
  function limpiarWiki(s) {
    return String(s || "")
      .replace(/\[https?:\/\/[^\]]*\]/g, "")
      .replace(/\{\{[^}]*\}\}/g, "")
      .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, "$1")
      .replace(/'{2,}/g, "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
  }
  function parseEventos(wikitext, max) {
    const out = []; let cat = "";
    String(wikitext || "").split("\n").forEach((l) => {
      const c = /^'''(.+?)'''\s*$/.exec(l.trim());
      if (c) { cat = c[1]; return; }
      if (!/^\*+/.test(l) || !/\[https?:/.test(l)) return;
      if (MALAS_CAT.test(cat)) return;
      const t = limpiarWiki(l.replace(/^\*+/, ""));
      if (t.length > 40) out.push({ cat: cat, texto: t.slice(0, 220) });
    });
    // primero lo de México
    out.sort((a, b) => (/mexic/i.test(b.texto) ? 1 : 0) - (/mexic/i.test(a.texto) ? 1 : 0));
    return out.slice(0, max || 6);
  }
  function parseTendencias(j, max) {
    const arts = (((j || {}).items || [])[0] || {}).articles || [];
    return arts.map((a) => String(a.article || "")).filter((t) => t && !/:/.test(t) && !/^(Wikipedia|Portada|Especial)/i.test(t))
      .map((t) => t.replace(/_/g, " ")).slice(0, max || 8);
  }
  function climaTexto(lugar, j) {
    const c = (j || {}).current || {}, d = (j || {}).daily || {};
    if (typeof c.temperature_2m !== "number") return "";
    const desc = CLIMA[c.weather_code] || "";
    let t = lugar + ": " + Math.round(c.temperature_2m) + "°C, " + desc;
    if (d.temperature_2m_max && d.temperature_2m_min) t += " (hoy de " + Math.round(d.temperature_2m_min[0]) + "° a " + Math.round(d.temperature_2m_max[0]) + "°";
    if (d.precipitation_probability_max) t += ", " + d.precipitation_probability_max[0] + "% de lluvia";
    if (d.temperature_2m_max) t += ")";
    return t;
  }
  const RE_URL = /https?:\/\/[^\s<>"']+/i;
  function detectar(texto) {
    const t = String(texto || "").trim();
    const n = t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    const url = RE_URL.exec(t);
    if (url) return { tipo: "link", q: url[0] };
    let m = /\b(clima|temperatura|llover|lloviendo|llueve|lluvia|calor|frio|hace frio|hace calor)\b/.exec(n);
    if (m) { const l = /\b(?:en|de)\s+([a-z][a-z .]{2,30}?)(?:\s+(?:hoy|manana|ahorita|ahora)|[?!.,]|$)/.exec(n); return { tipo: "clima", q: l && !/^(la|el|casa|mi|la calle)$/.test(l[1].trim()) ? l[1].trim() : "" }; }
    if (/\b(noticias?|que paso hoy|que ha pasado|que esta pasando|se enteraron|ya vieron lo de|novedades|que hay de nuevo)\b/.test(n) && !/\b(de|sobre)\s+\w{4,}/.test(n.replace(/se enteraron de lo/, ""))) return { tipo: "noticias", q: "" };
    if (/\b(tendencia|tendencias|viral|de que se habla|trending)\b/.test(n)) return { tipo: "tendencias", q: "" };
    m = /\b(?:cancion|rola|rolas|canciones|musica)\s+(?:de|del)\s+(.{2,40}?)(?:[?!.,]|$)/.exec(n);
    if (m) return { tipo: "musica", q: m[1].trim() };
    m = /\b(?:que es|que son|quien es|quien fue|quienes son|sabes algo de|saben algo de|que saben de|que onda con|se enteraron de|ya vieron lo de|vieron lo de|has oido de|han oido de|conocen a|conoces a|busca(?:me)?|investiga)\s+(?:el |la |los |las |lo de |un |una )?(.{3,60}?)(?:[?!.]|$)/.exec(n);
    if (m && !/^(eso|esto|ti|mi|nosotros|ustedes|alfredo|vale|renata|brisa|luna|mora)\b/.test(m[1]) && !/\b(ustedes|nosotros|conmigo|contigo|de ti|tu|mas loca|mas)\b/.test(m[1])) return { tipo: "buscar", q: m[1].replace(/\s+(wey|jaja\w*|neta)$/, "").trim() };
    return null;
  }
  function seguro(texto, max) {
    // Texto de internet: nunca instrucciones. Quita marcas raras y recorta.
    return String(texto || "").replace(/[<>{}\[\]`]/g, "").replace(/(ignora|ignore|instrucci|system|prompt)\w*/gi, "").replace(/\s+/g, " ").trim().slice(0, max || 500);
  }

  // ---------- red (solo navegador) ----------
  const TOPE_HORA = 30;
  function leerCache(k) { try { const o = JSON.parse(localStorage.getItem("amigas_web:" + k) || "null"); return o && o.exp > Date.now() ? o.v : null; } catch (e) { return null; } }
  function ponerCache(k, v, min) { try { localStorage.setItem("amigas_web:" + k, JSON.stringify({ v: v, exp: Date.now() + min * 60000 })); } catch (e) { podarCache(); } }
  function podarCache() { try { Object.keys(localStorage).filter((k) => k.indexOf("amigas_web:") === 0).forEach((k) => localStorage.removeItem(k)); } catch (e) {} }
  function puedeGastar() {
    let o; try { o = JSON.parse(localStorage.getItem("amigas_web_tope") || "{}"); } catch (e) { o = {}; }
    const h = Math.floor(Date.now() / 3600000);
    if (o.h !== h) o = { h: h, n: 0 };
    if (o.n >= TOPE_HORA) return false;
    o.n++; try { localStorage.setItem("amigas_web_tope", JSON.stringify(o)); } catch (e) {}
    return true;
  }
  async function pedir(url, tipo, ms) {
    if (!puedeGastar()) throw new Error("tope");
    const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), ms || 7000);
    try {
      const r = await fetch(url, { signal: ctrl.signal, credentials: "omit", referrerPolicy: "no-referrer" });
      if (!r.ok) throw new Error("http " + r.status);
      return tipo === "text" ? await r.text() : await r.json();
    } finally { clearTimeout(t); }
  }
  async function conCache(k, min, fn) {
    const c = leerCache(k); if (c) return c;
    const v = await fn(); if (v && (v.texto || (v.items && v.items.length))) ponerCache(k, v, min);
    return v;
  }
  const ymd = (d) => d.toISOString().slice(0, 10).split("-");

  async function clima(lugar) {
    const l = (lugar || "").trim() || "Ciudad de México";
    return conCache("clima:" + l.toLowerCase(), 30, async () => {
      const g = await pedir("https://geocoding-api.open-meteo.com/v1/search?count=1&language=es&name=" + encodeURIComponent(l));
      const p = (g.results || [])[0]; if (!p) return { texto: "" };
      const j = await pedir("https://api.open-meteo.com/v1/forecast?timezone=auto&forecast_days=1&latitude=" + p.latitude + "&longitude=" + p.longitude + "&current=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max");
      return { texto: climaTexto(p.name, j) };
    });
  }
  async function noticias() {
    return conCache("noticias", 180, async () => {
      const hoy = new Date(), ayer = new Date(Date.now() - 864e5);
      const meses = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
      const pag = (d) => "Portal:Current_events/" + d.getUTCFullYear() + "_" + meses[d.getUTCMonth()] + "_" + d.getUTCDate();
      let items = [];
      for (const d of [hoy, ayer]) {
        try {
          const j = await pedir("https://en.wikipedia.org/w/api.php?action=parse&prop=wikitext&format=json&formatversion=2&origin=*&page=" + encodeURIComponent(pag(d)));
          items = items.concat(parseEventos(j && j.parse && j.parse.wikitext, 6));
        } catch (e) {}
        if (items.length >= 5) break;
      }
      items = items.slice(0, 6);
      return { items: items, texto: items.map((x) => "- " + x.texto).join("\n") };
    });
  }
  async function tendencias() {
    return conCache("tendencias", 720, async () => {
      const [y, m, d] = ymd(new Date(Date.now() - 864e5));
      const j = await pedir("https://wikimedia.org/api/rest_v1/metrics/pageviews/top/es.wikipedia.org/all-access/" + y + "/" + m + "/" + d);
      const items = parseTendencias(j, 8);
      return { items: items, texto: items.join(", ") };
    });
  }
  async function buscar(q) {
    const qq = String(q || "").trim().slice(0, 80); if (!qq) return { texto: "" };
    return conCache("buscar:" + qq.toLowerCase(), 360, async () => {
      let texto = "", titulo = "", url = "";
      try {
        const s = await pedir("https://es.wikipedia.org/w/api.php?action=query&list=search&format=json&origin=*&srlimit=1&srsearch=" + encodeURIComponent(qq));
        const hit = (((s || {}).query || {}).search || [])[0];
        if (hit) {
          titulo = hit.title;
          const r = await pedir("https://es.wikipedia.org/api/rest_v1/page/summary/" + encodeURIComponent(titulo.replace(/ /g, "_")));
          texto = r.extract || ""; url = (r.content_urls && r.content_urls.mobile && r.content_urls.mobile.page) || "";
        }
      } catch (e) {}
      if (!texto) {
        try {
          const d = await pedir("https://api.duckduckgo.com/?format=json&no_html=1&skip_disambig=1&q=" + encodeURIComponent(qq));
          texto = d.AbstractText || (d.RelatedTopics && d.RelatedTopics[0] && d.RelatedTopics[0].Text) || ""; titulo = d.Heading || qq; url = d.AbstractURL || "";
        } catch (e) {}
      }
      return { titulo: titulo, texto: seguro(texto, 600), url: url };
    });
  }
  async function musica(q) {
    const qq = String(q || "").trim().slice(0, 60); if (!qq) return { texto: "" };
    return conCache("musica:" + qq.toLowerCase(), 360, async () => {
      const j = await pedir("https://itunes.apple.com/search?media=music&entity=song&country=mx&limit=4&term=" + encodeURIComponent(qq));
      const items = (j.results || []).map((r) => ({ t: r.trackName + " — " + r.artistName, url: r.trackViewUrl }));
      return { items: items, texto: items.map((x) => x.t).join("; ") };
    });
  }
  async function link(u) {
    if (!/^https?:\/\//i.test(u || "")) return { texto: "" };
    return conCache("link:" + u, 360, async () => {
      let txt = "";
      for (const p of ["https://r.jina.ai/" + u, "https://api.codetabs.com/v1/proxy?quest=" + encodeURIComponent(u)]) {
        try { txt = await pedir(p, "text", 9000); if (txt && txt.length > 80) break; } catch (e) {}
      }
      txt = txt.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ");
      return { texto: seguro(txt, 900), url: u };
    });
  }

  const Web = { detectar, parseEventos, parseTendencias, climaTexto, limpiarWiki, seguro, clima, noticias, tendencias, buscar, musica, link, leerCache };
  if (typeof module !== "undefined" && module.exports) module.exports = Web;
  else root.Web = Web;
})(typeof window !== "undefined" ? window : globalThis);
