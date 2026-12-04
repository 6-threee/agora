// Agora - mark words the tutor saw you miss, so the flashcards drill them.
//
//   miss.mjs "tengo" "nueve" "catorce"
//
// For each word, finds the matching card in the ACTIVE deck (by its front,
// ignoring case and accents) and demotes it to box 1, the same as `wl missed`.
// Words that aren't in the deck are reported, never added: decks stay curated.
// Fail-silent like the rest of the runtime: prints one summary line, never throws.
import { deck, Scheduler, loadSrs, saveSrs } from "./store.mjs";

function norm(s) {
  return String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[¿?¡!.,;:"']/g, "").trim();
}

try {
  const words = process.argv.slice(2).map(function (w) { return String(w).trim(); }).filter(Boolean);
  if (!words.length) {
    console.log('Usage: miss.mjs "word" ["word" ...]');
    process.exit(0);
  }
  if (!deck || !Scheduler || !Array.isArray(deck.cards)) {
    console.log("Agora: deck/scheduler not available. Run /agora:setup first.");
    process.exit(0);
  }

  const byFront = {};
  deck.cards.forEach(function (c) {
    const k = norm(c.front);
    if (k && !byFront[k]) byFront[k] = c;
  });

  const deckId = deck.id || "deck";
  const srs = loadSrs(deckId);
  const now = Date.now();
  const hit = [], notFound = [];

  words.forEach(function (w) {
    const card = byFront[norm(w)];
    if (!card) { notFound.push(w); return; }
    const prev = srs[card.id] || {};
    const next = Scheduler.answer(srs[card.id], false, now);
    srs[card.id] = {
      box: next.box,
      dueAt: next.dueAt,
      attempts: (prev.attempts || 0) + 1,
      correct: prev.correct || 0
    };
    hit.push(card.front);
  });

  if (hit.length && !saveSrs(deckId, srs)) {
    console.log("Agora: couldn't save (disk write failed). Nothing changed.");
    process.exit(0);
  }

  const parts = [];
  if (hit.length) parts.push("Drilling in " + (deck.name || deckId) + ": " + hit.join(", "));
  if (notFound.length) parts.push("Not in this deck (kept in your tutor notes only): " + notFound.join(", "));
  console.log(parts.join(". ") + ".");
} catch (e) {
  console.log("Agora: couldn't update the deck.");
}
