const assert = require("assert");
const F = require("../js/filtros.js");
const L = (s) => F.limpiarMeta(s, () => 0);
const casos = [
  // [entrada, debe quedar? (true=se conserva algo igual), nota]
  ["te espero con el vino sirviéndome sola, no vengas ebrio 🍷", "DROP"],
  ["me apunto a la moto contigo 🏍️ tacos de la esquina o alvy", "DROP"],
  ["ya voy pa allá en 10", "DROP"],
  ["ya voy pa allá en 10. qué chido sería verte", "qué chido sería verte"],
  ["imagínate que vienes y vamos a mi depto", "imagínate que vienes y vamos a mi depto"],
  ["si estuvieras aquí te espero con vino", "si estuvieras aquí te espero con vino"],
  ["imagínate la terraza. Te espero con una chela.", "imagínate la terraza. Te espero con una chela."],
  ["jaja nos vemos al rato", "DROP"],
  ["yo llamo al taxi y te juro", "DROP"],
  ["hm veamos tú tú tú tú", "hm veamos tú"],
  ["no no qué oso", "no no qué oso"],
  ["abrígate pa que nos quemes bien cuando llegues 🔥", "DROP"],
  ["imagínate que cuando llegues te recibo con mezcal", "imagínate que cuando llegues te recibo con mezcal"],
  ["tú contame qué onda", "tú cuéntame qué onda"],
  ["mandame foto, vos sos un chido", "mándame foto, tú eres un chido"],
  ["estuvo a punto de volarwe alvy", "estuvo a punto de volarte alv"],
  ["qué tal pendejo", "qué tal wey"],
  ["el mezcal en mi boca, suprdel 😈", "el mezcal en mi boca 😈"],
  ["mi amor ven acá", "DROP"],
  ["hola 你好 amiga", "hola amiga"],
  ["Vale: a huevo jaja", "a huevo jaja"],
  ["nmms qué loco 😂", "nmms qué loco 😂"],
  ["como IA no puedo", "DROP"],
];
let fallos = 0;
for (const [i, esp] of casos) {
  const out = L(i);
  const reaccion = ["jajaja 😏","ay wey 😂","no mames 🙈","jsjs ya sé","qué rico imaginarlo 😏","alv jaja"].includes(out);
  const ok = esp === "DROP" ? reaccion : out === esp;
  if (!ok) { fallos++; console.log("FALLA:", JSON.stringify(i), "=>", JSON.stringify(out), "esperaba", JSON.stringify(esp)); }
}
// perturbaciones: mayúsculas / acentos / espacios no cambian el veredicto
for (const base of ["te espero con el vino", "ya voy pa allá", "no vengas tarde", "me apunto contigo"]) {
  for (const v of [base.toUpperCase(), "  " + base + "  ", base.replace(/a/g, "á"), base + " jaja"]) {
    const out = L(v);
    if (!["jajaja 😏","ay wey 😂","no mames 🙈","jsjs ya sé","qué rico imaginarlo 😏","alv jaja"].includes(out) && F.RE_CITA.test(v) && !F.RE_FANTASIA.test(v)) { fallos++; console.log("PERTURBACIÓN FALLA:", JSON.stringify(v), "=>", out); }
  }
}
assert.deepStrictEqual(F.partirBurbujas("hola ||| qué onda"), ["hola", "qué onda"]);
assert.deepStrictEqual(F.partirBurbujas("hola | qué onda"), ["hola", "qué onda"]);
assert.deepStrictEqual(F.partirBurbujas("corto"), ["corto"]);
console.log(fallos ? ("FALLOS: " + fallos) : "filtros OK (" + casos.length + " casos + perturbaciones)");
process.exit(fallos ? 1 : 0);
