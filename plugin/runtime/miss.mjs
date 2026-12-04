// Agora - mark words the tutor saw you miss, so the flashcards drill them.
//
//   miss.mjs "tener" "nueve" "catorce"
//
// For each word, finds the matching card in the ACTIVE deck by its front and
// demotes it to box 1, the same as `wl missed`. Matching is exact first (case
// ignored, accents kept, since si = "if" and sí = "yes" are different words).
// Only if nothing matches exactly does it retry without accents, and if that
// finds more than one card it skips the word instead of guessing.
// Words that aren't in the deck are reported, never added: decks stay curated.
// Fail-silent like the rest of the runtime: prints one summary line, never throws.
import fs from "fs";
import os from "os";
import path from "path";
import { deck, Scheduler, loadSrs, saveSrs } from "./store.mjs";

function exact(s) {
  return String(s || "").normalize("NFC").toLowerCase().replace(/[¿?¡!.,;:"']/g, "").trim();
}
function loose(s) {
  return exact(s).normalize("NFD").replace(/\p{M}/gu, "");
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

  const byExact = {}, byLoose = {};
  deck.cards.forEach(function (c) {
    const e = exact(c.front), l = loose(c.front);
    if (e && !byExact[e]) byExact[e] = c;
    if (l) (byLoose[l] = byLoose[l] || []).push(c);
  });

  const deckId = deck.id || "deck";
  // Never overwrite progress we couldn't read: loadSrs returns {} for a corrupt
  // file, and saving on top of that would wipe the user's whole history.
  const srsFile = path.join(os.homedir(), ".agora", "srs." + String(deckId).replace(/[^a-zA-Z0-9._-]/g, "_") + ".json");
  if (fs.existsSync(srsFile)) {
    let raw;
    try { raw = JSON.parse(fs.readFileSync(srsFile, "utf8")); } catch (e) { raw = null; }
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      console.log("Agora: couldn't read your progress file (" + srsFile + "), so nothing was changed.");
      process.exit(0);
    }
  }
  const srs = loadSrs(deckId);
  const now = Date.now();
  const hit = [], notFound = [], ambiguous = [];
  const seen = {};

  words.forEach(function (w) {
    let card = byExact[exact(w)];
    if (!card) {
      const m = byLoose[loose(w)] || [];
      if (m.length > 1) {
        ambiguous.push(w + " (" + m.map(function (c) { return c.front; }).join(" / ") + ")");
        return;
      }
      card = m[0];
    }
    if (!card) { notFound.push(w); return; }
    if (seen[card.id]) return; // same word twice in one call: demote once
    seen[card.id] = true;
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
  if (ambiguous.length) parts.push("Skipped, add the accent to pick one: " + ambiguous.join(", "));
  if (notFound.length) parts.push("Not in this deck (kept in your tutor notes only): " + notFound.join(", "));
  console.log(parts.length ? parts.join(". ") + "." : "Nothing to update.");
} catch (e) {
  console.log("Agora: couldn't update the deck.");
}
