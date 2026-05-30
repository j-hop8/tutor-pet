#!/usr/bin/env node
/**
 * Scheduled insert helper — reads vocab JSON from stdin, inserts into DB.
 * Usage: echo '[{...}]' | node _scheduled_insert.mjs
 *
 * Input (stdin): JSON array of { url, title, language_id, items: [{word, reading, example_sentence, translation, sentence_translation}] }
 */

import { insertVocabBatch } from "./db.js";

const raw = await new Promise((res, rej) => {
  let buf = "";
  process.stdin.on("data", (d) => (buf += d));
  process.stdin.on("end", () => res(buf));
  process.stdin.on("error", rej);
});

const batches = JSON.parse(raw);
let total = 0;

for (const batch of batches) {
  const { url, title, language_id, items } = batch;
  if (!items?.length) continue;

  const rows = items.map((item) => ({
    word: (item.word ?? "").trim(),
    reading: item.reading ?? null,
    example_sentence: (item.example_sentence ?? "").trim(),
    translation: (item.translation ?? "").trim(),
    sentence_translation: item.sentence_translation ?? null,
    url,
    title,
  })).filter((r) => r.word && r.example_sentence);

  const count = insertVocabBatch(rows, language_id);
  total += count;
  console.log(`Inserted ${count} items for "${title}" [${language_id}]`);
}

console.log(`Total inserted: ${total}`);
