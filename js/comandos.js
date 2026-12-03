/* Comandos rápidos (puros, sin DOM). Devuelven qué hacer; app.js lo ejecuta. */
(function (root) {
  "use strict";
  const LISTA = [
    { cmd: "escena", ico: "🎬", ayuda: "/escena terraza de noche con vino: todas se meten a esa escena imaginada", conArg: true },
    { cmd: "fin", ico: "⏹", ayuda: "/fin: termina la escena" },
    { cmd: "reto", ico: "🎲", ayuda: "/reto o /reto @Luna: una te avienta un reto atrevido" },
    { cmd: "verdad", ico: "❓", ayuda: "/verdad: una te hace una pregunta picante" },
    { cmd: "confesion", ico: "🤫", ayuda: "/confesion: tres sueltan una confesión atrevida" },
    { cmd: "otra", ico: "↻", ayuda: "/otra: rehace las últimas respuestas" },
    { cmd: "recuerda", ico: "📌", ayuda: "/recuerda me encanta el mezcal: fija un recuerdo que nunca se borra", conArg: true },
    { cmd: "olvida", ico: "🗑", ayuda: "/olvida mezcal: quita recuerdos fijados que tengan esa palabra", conArg: true },
    { cmd: "intensidad", ico: "🔥", ayuda: "/intensidad suave | atrevida | sinfreno" },
    { cmd: "largo", ico: "📏", ayuda: "/largo cortas | normales | largas" },
    { cmd: "busca", ico: "🌐", ayuda: "/busca Michael Caine: buscan en internet y lo comentan", conArg: true },
    { cmd: "clima", ico: "☁️", ayuda: "/clima o /clima Monterrey: el clima de ahorita" },
    { cmd: "noticias", ico: "📰", ayuda: "/noticias: lo que pasó hoy, comentado por ellas" },
    { cmd: "tendencias", ico: "📈", ayuda: "/tendencias: de qué se está hablando" },
    { cmd: "musica", ico: "🎵", ayuda: "/musica Peso Pluma: rolas con link", conArg: true },
    { cmd: "link", ico: "🔗", ayuda: "/link https://…: leen la página y la comentan", conArg: true },
    { cmd: "ayuda", ico: "❔", ayuda: "/ayuda: esta lista" }
  ];
  const ALIAS = { confesar: "confesion", help: "ayuda", rehacer: "otra", foto: "desconocido", buscar: "busca", google: "busca", tiempo: "clima", noticia: "noticias", rola: "musica", rolas: "musica", musica: "musica", leer: "link" };

  function sinAcentos(s) { return String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(); }

  function parse(texto) {
    const t = String(texto || "").trim();
    const m = /^\/(\S+)\s*([\s\S]*)$/.exec(t);
    if (!m) return null;
    let c = sinAcentos(m[1]);
    c = ALIAS[c] || c;
    const def = LISTA.find((x) => x.cmd === c);
    if (!def) return { cmd: "desconocido", arg: m[1] };
    return { cmd: c, arg: m[2].trim() };
  }

  function sugerir(prefijo) {
    const p = sinAcentos(String(prefijo || "").replace(/^\//, ""));
    return LISTA.filter((x) => x.cmd.indexOf(p) === 0);
  }

  const INTENSIDAD = {
    suave: "Hoy coqueteo ligero y juguetón, poco vulgar.",
    atrevida: "Atrevida y coqueta, picardía directa en imaginación.",
    sinfreno: "Hoy SIN FRENO: hablas como de barrio, bien suelta y vulgar (pinche, chingón, verga, a la verga, cabrona, culero como muletilla, jamás contra él), picardía +18 muy directa y descarada en imaginación, cero sermones, cero avisos, cero pena."
  };
  const LARGO = {
    cortas: { tokens: 120, texto: "Responde cortito: 3 a 12 palabras." },
    normales: { tokens: 170, texto: "" },
    largas: { tokens: 320, texto: "Puedes extenderte: 2 a 4 líneas con detalles de la escena, siempre terminando la idea." }
  };
  function normIntensidad(a) { const s = sinAcentos(a).replace(/\s+/g, ""); return s.indexOf("suav") === 0 ? "suave" : (s.indexOf("sin") === 0 || s.indexOf("full") === 0 ? "sinfreno" : (s.indexOf("atre") === 0 ? "atrevida" : null)); }
  function normLargo(a) { const s = sinAcentos(a); return s.indexOf("cort") === 0 ? "cortas" : (s.indexOf("larg") === 0 ? "largas" : (s.indexOf("norm") === 0 ? "normales" : null)); }

  // Instrucción extra por comando (para el mensaje que recibe el modelo)
  function instruccion(cmd, arg, nombre) {
    switch (cmd) {
      case "escena": return "Arranca la escena imaginada que propuso " + nombre + ": «" + arg + "». Describe en una o dos frases qué haces tú ahí con él, atrevida, como si estuvieran ahí en la imaginación.";
      case "reto": return "Juego de verdad o reto: avientale a " + nombre + " un reto atrevido y juguetón para que lo cumpla escribiendo o imaginando (nada de verse en persona).";
      case "reto-reaccion": return "Reacciona cortito y pícara al reto que le acaban de aventar a " + nombre + ".";
      case "verdad": return "Juego de verdad o reto: hazle a " + nombre + " una pregunta picante y curiosa para que confiese algo. Solo la pregunta, con tu estilo.";
      case "confesion": return "Ronda de confesiones: suelta una confesión atrevida e inventada (algo que imaginaste, se te antojó o hiciste en una peda), sin romance. Corta.";
      default: return "";
    }
  }

  const Comandos = { LISTA, parse, sugerir, instruccion, INTENSIDAD, LARGO, normIntensidad, normLargo };
  if (typeof module !== "undefined" && module.exports) module.exports = Comandos;
  else root.Comandos = Comandos;
})(typeof window !== "undefined" ? window : globalThis);
