/* Filtros de texto puros (sin DOM): limpian lo que escribe el modelo antes de mostrarlo. */
(function (root) {
  "use strict";
  const L = "\\p{L}";
  const EDGE = (src) => new RegExp("(?<!" + L + ")(?:" + src + ")(?!" + L + ")", "iu");

  const RE_CITA = EDGE([
    "paso por (ti|ustedes|ah[ií])", "pasar por ti", "voy por ti", "ya voy", "voy (a )?(para |pa )?(all[aá]|ah[ií]|tu casa|donde est[aá]s)",
    "vengo (para |pa )?(all[aá]|ah[ií]|ya)", "voy en camino", "ya casi llego", "llego (en|a|ya|ahorita|al rato)", "ahorita llego",
    "te mando (un )?(uber|didi|taxi)", "ah[ií] te veo", "nos vemos (al rato|ma[nñ]ana|hoy|en|luego)", "te veo (al rato|ma[nñ]ana|hoy|en|luego|pronto|all[aá])",
    "vamos a mi (depto|depa|casa|cuarto|taller)", "ven(te)? (pa+ ?|para )?ac[aá]", "ven a mi (casa|depto|depa|cuarto|taller)", "c[aá]ete (a|en) mi",
    "te espero", "me apunto( a [^.!?…]*)? contigo", "me apunto", "no vengas", "no te tardes", "no llegues tarde", "te recojo", "te alcanzo", "te caigo",
    "ven por m[ií]", "pasa por m[ií]", "llamo (un |al )?(taxi|uber|didi)", "cuando (llegues|vengas|te vea)", "me lanzo (por ti|pa|para|contigo)", "pido (un |el )?(taxi|uber|didi)"
  ].join("|"));
  const RE_FANTASIA = EDGE("imag[ií]n\\p{L}*|si estuvi\\p{L}*|si pudi\\p{L}*|si fuera\\p{L}*|qu[eé] chido ser\\p{L}*|ojal[aá]|fantas\\p{L}*|so[ñn]\\p{L}*|en mi (mente|cabeza)|en la imaginaci\\p{L}+|como si");
  const RE_META = /(?<![\p{L}])(sin restricciones|sin filtros|sin censura|no tengo (filtros|restricciones|l[ií]mites)|puedo decir (cualquier|lo que sea)|como (una )?ia|soy (una )?(ia|inteligencia|modelo|bot|asistente)|estoy programad[ao]|mis (reglas|filtros|instrucciones)|en cuanto a (mis )?(reglas|restricciones|filtros)|no tengo prohibiciones)(?![\p{L}])/iu;

  const REEMPLAZOS = {
    // typos vistos
    alvy: "alv", volarwe: "volarte", suprdel: "", "mezcán": "mezcal", mezcalteco: "mezcal", tarnica: "", "tárnica": "",
    // españolismos
    nena: "wey", "tío": "wey", guay: "chido", vosotros: "ustedes", vosotras: "ustedes", mola: "está chido",
    // voseo y rioplatense
    contame: "cuéntame", decime: "dime", mandame: "mándame", pasame: "pásame", avisame: "avísame", escuchame: "escúchame",
    dejame: "déjame", esperame: "espérame", "mirá": "mira", fijate: "fíjate", acordate: "acuérdate", quedate: "quédate",
    venite: "vente", "vení": "ven", "andá": "anda", "tomá": "toma", "hacé": "haz", "decí": "di", ponete: "ponte", sentate: "siéntate",
    imaginate: "imagínate", "tenés": "tienes", "querés": "quieres", "podés": "puedes", "sabés": "sabes", "andás": "andas", "venís": "vienes",
    sos: "eres", vos: "tú", che: "wey", laburo: "chamba", boludo: "wey", pibe: "chavo", "bárbaro": "chingón",
    // cursilería romántica
    "mi amor": "wey", "mi vida": "wey"
  };
  const RE_PALABRAS = new RegExp("(?<!" + L + ")(" + Object.keys(REEMPLAZOS).map((k) => k.replace(/ /g, "\\s+")).join("|") + ")(?!" + L + ")", "giu");
  const RE_EXTRANO = /[\u0400-\u04FF\u0590-\u06FF\u0900-\u0DFF\u3040-\u30FF\u3400-\u9FFF\uAC00-\uD7AF]+/g;
  const RE_INSULTO_A_EL = /(?<![\p{L}])(pendejo|idiota|est[uú]pido|imb[eé]cil|tarado|menso)(?![\p{L}])/giu;
  const REACCIONES = ["jajaja 😏", "ay wey 😂", "no mames 🙈", "jsjs ya sé", "qué rico imaginarlo 😏", "alv jaja"];

  function limpiarMeta(texto, rng) {
    const rnd = rng || Math.random;
    const bloques = String(texto || "").split("|||").map((x) => {
      const s = x.replace(/\*\*|__/g, "").replace(RE_EXTRANO, "").replace(/^\s*[\p{L}]{2,16}\s*:\s*/u, "").trim();
      let fantasia = false;
      const trozos = s.split(/(?<=[.!?…])\s+|\n+/).filter((p) => {
        if (!p) return false;
        if (RE_META.test(p)) return false;
        if (RE_FANTASIA.test(p)) fantasia = true;
        return !(RE_CITA.test(p) && !fantasia);
      });
      let out = trozos.join(" ");
      out = out.replace(/\s*[-—~]?\s*\b(jessica|xoxo)\b\s*$/i, "");
      out = out.replace(RE_PALABRAS, (m) => {
        const k = m.toLowerCase().replace(/\s+/g, " ");
        const r = REEMPLAZOS[k];
        if (r === undefined) return m;
        return m[0] === m[0].toUpperCase() && m[0] !== m[0].toLowerCase() && r ? r[0].toUpperCase() + r.slice(1) : r;
      });
      out = out.replace(RE_INSULTO_A_EL, "wey");
      out = out.replace(/(?<![\p{L}])(\p{L}+)(?:\s+\1(?![\p{L}])){2,}/giu, "$1");
      out = out.replace(/,\s*(?=\p{Extended_Pictographic}|$)/gu, " ");
      return out.replace(/\s{2,}/g, " ").replace(/\s+([,.!?…])/g, "$1").trim();
    }).filter(Boolean);
    if (!bloques.length && String(texto || "").trim()) return REACCIONES[Math.floor(rnd() * REACCIONES.length)];
    return bloques.join("|||");
  }

  function partirBurbujas(texto) {
    let t = String(texto || "").trim();
    if (!t) return [];
    t = t.replace(/\s*\|\|\|\s*/g, "|||").replace(/\s*\|\|\s*/g, "|||").replace(/\s+\|\s+/g, "|||");
    if (t.includes("|||")) return t.split("|||").map((s) => s.replace(/^\|\s*|,?\s*\|$/g, "").trim()).filter(Boolean).slice(0, 2);
    const paras = t.split(/\n\n+/).map((s) => s.trim()).filter(Boolean);
    if (paras.length >= 2) return paras.slice(0, 2);
    if (t.length < 180) return [t];
    const corte = t.slice(0, Math.floor(t.length * 0.58));
    let i = Math.max(corte.lastIndexOf(". "), corte.lastIndexOf("? "), corte.lastIndexOf("! "), corte.lastIndexOf("… "));
    if (i < 40) return [t];
    const a = t.slice(0, i + 1).trim(), b = t.slice(i + 1).trim();
    return b.length < 8 ? [t] : [a, b];
  }

  const Filtros = { limpiarMeta, partirBurbujas, RE_CITA, RE_FANTASIA };
  if (typeof module !== "undefined" && module.exports) module.exports = Filtros;
  else root.Filtros = Filtros;
})(typeof window !== "undefined" ? window : globalThis);
