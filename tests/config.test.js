import test from "node:test";
import assert from "node:assert/strict";
import { CONFIG } from "../js/engine/config.js";

test("fftSize is a power of two", () => {
  assert.equal(CONFIG.fftSize & (CONFIG.fftSize - 1), 0);
});

test("analysis windows overlap", () => {
  assert.ok(CONFIG.hopSize > 0 && CONFIG.hopSize < CONFIG.fftSize);
});
