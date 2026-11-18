// Tests for src/generate.js (placeholders, requests, and vetting options). Run with: node --test figma-plugin/test/*.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const engine = require("../src/engine.js");
const gen = require("../src/generate.js");
const rulesJson = JSON.parse(readFileSync(new URL("../../rules.json", import.meta.url), "utf8"));
const compiled = engine.compile(rulesJson);
const contexts = [{ id: "body", label: "Body text", parent: null }].concat(
  JSON.parse(readFileSync(new URL("../config/contexts.json", import.meta.url), "utf8")).contexts.map((c) => ({ id: c.id, label: c.label, parent: c.parent || null })));

test("placeholders start with Lorem ipsum and carry an optional instruction", () => {
  assert.deepEqual(gen.parsePlaceholder("Lorem Ipsum a body warning progress will be lost if user exits"), { instruction: "a body warning progress will be lost if user exits" });
  assert.deepEqual(gen.parsePlaceholder("lorem ipsum: button to save the payment"), { instruction: "button to save the payment" });
  assert.deepEqual(gen.parsePlaceholder("Lorem ipsum - heading for the receipt page"), { instruction: "heading for the receipt page" });
  assert.deepEqual(gen.parsePlaceholder("Lorem ipsum (error when the card is declined)"), { instruction: "error when the card is declined" });
  assert.deepEqual(gen.parsePlaceholder("  Lorem ipsum   tells   them  why "), { instruction: "tells them why" });
});

test("standard filler is a placeholder without an instruction", () => {
  assert.deepEqual(gen.parsePlaceholder("Lorem ipsum"), { instruction: "" });
  assert.deepEqual(gen.parsePlaceholder("Lorem ipsum dolor sit amet, consectetur adipiscing elit."), { instruction: "" });
  assert.deepEqual(gen.parsePlaceholder("LOREM IPSUM DOLOR"), { instruction: "" });
});

test("real copy is not a placeholder", () => {
  assert.equal(gen.parsePlaceholder("Make a payment"), null);
  assert.equal(gen.parsePlaceholder("Our lorem ipsum guide"), null, "Lorem ipsum must come first");
  assert.equal(gen.parsePlaceholder("Loremipsum"), null);
  assert.equal(gen.parsePlaceholder(""), null);
});

test("the first type named in an instruction wins", () => {
  assert.equal(gen.typeFromInstruction("a body warning progress will be lost if user exits"), "body");
  assert.equal(gen.typeFromInstruction("heading for the error page"), "heading");
  assert.equal(gen.typeFromInstruction("error when the card is declined"), "error");
  assert.equal(gen.typeFromInstruction("text button to view history"), "text-button");
  assert.equal(gen.typeFromInstruction("table header for the amount"), "table-header");
  assert.equal(gen.typeFromInstruction("tells them the payment is late"), null);
  assert.equal(gen.typeFromInstruction(""), null);
});

test("sensitive values are masked", () => {
  const s = gen.redact("Card 4111 1111 1111 1111, SSN 123-45-6789, jo@example.com, (555) 123-4567, acct 98765432");
  assert.doesNotMatch(s, /4111|6789|jo@|555|98765432/);
  assert.match(s, /\[card number\].*\[SSN\].*\[email\].*\[phone\].*\[number\]/);
  assert.equal(gen.redact("Pay $45.00 by May 5"), "Pay $45.00 by May 5");
});

const frame = {
  id: "F1", name: "Leave payment",
  items: [
    { id: "1", name: "Title", text: "Lorem ipsum heading asking if they want to leave", context: "heading", contextLabel: "Heading" },
    { id: "2", name: "Body", text: "Lorem Ipsum a body warning progress will be lost if user exits", context: "body", contextLabel: "Body text" },
    { id: "3", name: "Label", text: "Lorem ipsum", context: "button", contextLabel: "Button" },
    { id: "4", name: "Label", text: "Lorem ipsum body text", context: "button", contextLabel: "Button" },
    { id: "5", name: "Amount", text: "Amount due: $45.00", context: "body", contextLabel: "Body text" },
    { id: "6", name: "Old", text: "Stay on this page", context: "button", contextLabel: "Button", placeholder: "Lorem ipsum button to stay" }
  ]
};

test("slots come from placeholders; other text is context", () => {
  const { slots, context } = gen.findSlots(frame, contexts);
  assert.deepEqual(slots.map((s) => s.id), ["1", "2", "3", "4"]);
  assert.deepEqual(context, [{ type: "body", text: "Amount due: $45.00" }, { type: "button", text: "Stay on this page" }]);
  const [title, body, button, mismatch] = slots;
  assert.equal(title.type, "heading");
  assert.equal(body.type, "body");
  assert.equal(body.instruction, "a body warning progress will be lost if user exits");
  assert.equal(button.type, "button", "with no instruction, the detected type is used");
  assert.equal(button.mismatch, false);
  assert.equal(mismatch.type, "body", "the typed instruction wins over the detected type");
  assert.equal(mismatch.mismatch, true);
  assert.equal(mismatch.detectedLabel, "Button");
});

test("layers Generate filled before can be included again", () => {
  const { slots } = gen.findSlots(frame, contexts, { includeFilled: true });
  const old = slots.find((s) => s.id === "6");
  assert.ok(old);
  assert.equal(old.filled, true);
  assert.equal(old.text, "Stay on this page", "the current text is what's checked before writing");
  assert.equal(old.placeholder, "Lorem ipsum button to stay");
  assert.equal(old.instruction, "button to stay");
});

test("a text-only button keeps its parent type for rules", () => {
  const { slots } = gen.findSlots({ id: "F", name: "F", items: [{ id: "1", name: "L", text: "Lorem ipsum", context: "text-button", contextLabel: "Text-only button" }] }, contexts);
  assert.equal(slots[0].parent, "button");
});

test("requests carry the rules for each type, picks, and context, with values masked", () => {
  const { slots, context } = gen.findSlots(frame, contexts);
  const req = gen.buildRequest({ slots, context, frameName: "Leave payment", purpose: "user is leaving a payment for 4111111111111111", rulesJson, picks: { "1": "Leave this page?" } });
  assert.equal(req.schema, gen.SCHEMA);
  assert.equal(req.count, 3);
  assert.equal(req.rulesVersion, rulesJson.version);
  assert.match(req.frame.purpose, /\[card number\]/);
  assert.deepEqual(req.picks, [{ id: "1", type: "heading", text: "Leave this page?" }]);
  assert.equal(req.slots.length, 4);
  const button = req.slots.find((s) => s.id === "3");
  assert.ok(button.rules.some((r) => /click/i.test(r.rule)), "button rules are included");
  assert.ok(!req.slots.find((s) => s.id === "2").rules.some((r) => /click/i.test(r.rule)), "body text doesn't get button rules");
  assert.equal(req.slots[1].order, 2);

  const only = gen.buildRequest({ slots, context, rulesJson, only: ["3"], avoid: { "3": ["Leave"] }, feedback: { "3": [{ text: "Click here", problems: ["Don’t use “click” in buttons"] }] } });
  assert.deepEqual(only.slots.map((s) => s.id), ["3"]);
  assert.deepEqual(only.slots[0].avoid, ["Leave"]);
  assert.deepEqual(only.slots[0].rejected, [{ text: "Click here", problems: ["Don’t use “click” in buttons"] }]);
});

test("responses are validated", () => {
  assert.deepEqual(gen.parseResponse({ slots: [{ id: "1", options: ["A", 2, "B"] }, { id: 3 }] }), { "1": ["A", "B"] });
  assert.throws(() => gen.parseResponse({}), /unexpected response/);
  assert.throws(() => gen.parseResponse(null), /unexpected response/);
});

test("options that break rules are dropped and returned as feedback", () => {
  const slot = { type: "button", parent: null };
  const v = gen.vetOptions(engine, compiled, slot, ["Click here", "Save payment", "save payment", "Lorem ipsum", "  ", "Make a payment"]);
  assert.deepEqual(v.options.map((o) => o.text), ["Save payment", "Make a payment"], "duplicates, blanks, and placeholders are dropped too");
  assert.equal(v.rejected.length, 1);
  assert.equal(v.rejected[0].text, "Click here");
  assert.ok(v.rejected[0].problems.some((p) => /click/i.test(p)));
});

test("options with fewer warnings come first", () => {
  const slot = { type: "button", parent: null };
  const v = gen.vetOptions(engine, compiled, slot, ["OK", "Submit", "Pay bill"]);
  assert.deepEqual(v.options.map((o) => o.text), ["Pay bill", "Submit", "OK"], "clean first, then suggestions, then warnings");
  assert.ok(v.options[2].warnings.length >= 1, "generic labels like OK are warnings");
  assert.ok(v.options[1].suggestions.length >= 1);
});

test("demo options pass the style guide for every type", () => {
  const { slots } = gen.findSlots({ id: "F", name: "F", items: contexts.map((c, i) => ({ id: String(i), name: c.label, text: "Lorem ipsum", context: c.id, contextLabel: c.label })) }, contexts);
  const res = gen.parseResponse(gen.demoGenerate(gen.buildRequest({ slots, rulesJson })));
  for (const s of slots) {
    const v = gen.vetOptions(engine, compiled, s, res[s.id]);
    assert.deepEqual(v.rejected, [], `demo options for ${s.type} break a rule`);
    assert.ok(v.options.length >= 1, `no demo options for ${s.type}`);
  }
  const body = gen.findSlots(frame, contexts).slots[1];
  const demo = gen.parseResponse(gen.demoGenerate(gen.buildRequest({ slots: [body], rulesJson })));
  assert.equal(demo["2"][0], "Progress will be lost if user exits.", "demo body copy uses the instruction");
  const typeOnly = gen.findSlots(frame, contexts).slots[3]; // "Lorem ipsum body text"
  const demo2 = gen.parseResponse(gen.demoGenerate(gen.buildRequest({ slots: [typeOnly], rulesJson })));
  assert.ok(!demo2["4"].includes("Text."), "an instruction that only names a type isn't echoed");
});
