/* KUBRA Copy Audit: copy generation helpers. Runs in the plugin UI and in the Node tests (test/generate.test.mjs).
 *
 * Designers mark layers that need copy by starting them with "Lorem ipsum", optionally followed by what the text should say:
 *   "Lorem ipsum a body warning progress will be lost if user exits"
 * This module finds those placeholders, builds the request sent to the copy service, and checks every option the
 * service returns against the style guide (with the audit engine) before a designer sees it.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.CopyGenerate = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var SCHEMA = 1;
  var OPTION_COUNT = 3;
  var MAX_SLOTS = 60;        // per frame, per request
  var MAX_CONTEXT = 40;      // existing copy sent as context, per frame
  var MAX_CONTEXT_CHARS = 200;

  // ---------- placeholders ----------
  // Standard filler words. Text after "Lorem ipsum" made only of these is filler, not an instruction.
  var FILLER = ("lorem ipsum dolor sit amet consectetur consectetuer adipiscing adipisicing elit sed do eiusmod tempor incididunt ut labore et " +
    "dolore magna aliqua enim ad minim veniam quis nostrud exercitation ullamco laboris nisi aliquip ex ea commodo consequat duis aute irure in " +
    "reprehenderit voluptate velit esse cillum fugiat nulla pariatur excepteur sint occaecat cupidatat non proident sunt culpa qui officia deserunt " +
    "mollit anim id est laborum vestibulum ante primis faucibus orci luctus ultrices posuere cubilia curae donec nec nunc vitae mauris " +
    "pellentesque habitant morbi tristique senectus netus malesuada fames ac turpis egestas integer etiam aliquam erat volutpat").split(" ");
  var FILLER_SET = {};
  FILLER.forEach(function (w) { FILLER_SET[w] = true; });

  var MARKER = /^\s*lorem[\s\u00a0]+ipsum\b/i;

  // Returns null if the text isn't a placeholder, or { instruction } ("" when there's no instruction).
  function parsePlaceholder(text) {
    if (typeof text !== "string" || !MARKER.test(text)) return null;
    var rest = text.replace(MARKER, "");
    // Separators designers might type: "Lorem ipsum: ...", "Lorem ipsum - ...", "Lorem ipsum (...)".
    rest = rest.replace(/^[\s:\-–—,.;]+/, "").trim();
    if (/^\(.*\)$/.test(rest)) rest = rest.slice(1, -1).trim();
    else if (/^\(/.test(rest) && rest.indexOf(")") === -1) rest = rest.slice(1).trim();
    var words = rest.toLowerCase().match(/[a-z]+/g) || [];
    if (!words.length || words.every(function (w) { return FILLER_SET[w]; })) return { instruction: "" };
    return { instruction: rest.replace(/\s+/g, " ") };
  }

  // ---------- what the designer asked for ----------
  // The first type mentioned in an instruction wins ("a body warning..." is body text that warns).
  var TYPE_WORDS = [
    { id: "text-button", re: /\b(text[- ]?only button|text button|link button|tertiary button|ghost button)\b/i },
    { id: "table-header", re: /\b(table header|column header|table heading)\b/i },
    { id: "menu-placeholder", re: /\b(dropdown placeholder|select placeholder)\b/i },
    { id: "rich-tooltip", re: /\brich tooltip\b/i },
    { id: "label", re: /\b(field label|input label|form label|label)\b/i },
    { id: "helper", re: /\b(helper text|helper|hint text|hint)\b/i },
    { id: "placeholder", re: /\bplaceholder\b/i },
    { id: "button", re: /\b(button|cta|call to action)\b/i },
    { id: "link", re: /\b(hyperlink|link)\b/i },
    { id: "heading", re: /\b(heading|headline|header|title|subheading|subhead)\b/i },
    { id: "error", re: /\berror\b/i },
    { id: "success", re: /\bsuccess\b/i },
    { id: "banner", re: /\b(banner|alert)\b/i },
    { id: "tooltip", re: /\btooltip\b/i },
    { id: "modal", re: /\b(modal|dialog)\b/i },
    { id: "toggle", re: /\b(toggle|switch)\b/i },
    { id: "checkbox", re: /\b(checkbox|check box|radio)\b/i },
    { id: "tab", re: /\btab\b/i },
    { id: "menu", re: /\b(menu item|dropdown option|menu)\b/i },
    { id: "body", re: /\b(body|paragraph|description|body text|body copy)\b/i }
  ];

  function typeFromInstruction(instruction) {
    if (!instruction) return null;
    var best = null;
    TYPE_WORDS.forEach(function (t) {
      var m = t.re.exec(instruction);
      if (!m) return;
      if (!best || m.index < best.index || (m.index === best.index && m[0].length > best.length)) best = { id: t.id, index: m.index, length: m[0].length };
    });
    return best ? best.id : null;
  }

  // ---------- privacy ----------
  // Masks values that must never leave Figma. Names can't be detected reliably; the UI asks designers not to type them.
  function redact(s) {
    return String(s || "")
      .replace(/\b(?:\d[ -]?){13,19}\b/g, "[card number]")
      .replace(/\b\d{3}-\d{2}-\d{4}\b/g, "[SSN]")
      .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[email]")
      .replace(/(?:\+?1[ .-]?)?\(?\b\d{3}\)?[ .-]\d{3}[ .-]\d{4}\b/g, "[phone]")
      .replace(/\b\d{6,}\b/g, "[number]");
  }

  // ---------- slots ----------
  // frame: { id, name, items } where items come from the main thread (describe() plus position and saved placeholder).
  // contexts: [{ id, label, parent }]. Returns { slots, context } in reading order.
  function findSlots(frame, contexts, opts) {
    var byId = {};
    (contexts || []).forEach(function (c) { byId[c.id] = c; });
    var includeFilled = !!(opts && opts.includeFilled);
    var slots = [], context = [];
    (frame.items || []).forEach(function (item) {
      var p = parsePlaceholder(item.text);
      var filled = false;
      if (!p && includeFilled && item.placeholder) {
        p = parsePlaceholder(item.placeholder);
        filled = !!p;
      }
      if (!p) {
        if (item.text && item.text.trim()) context.push({ type: item.context, text: item.text });
        return;
      }
      var asked = typeFromInstruction(p.instruction);
      var type = asked || item.context || "body";
      var def = byId[type] || { id: type, label: type === "body" ? "Body text" : type, parent: null };
      slots.push({
        id: item.id,
        name: item.name,
        text: item.text,                       // what's in the layer now; checked again before writing
        placeholder: filled ? item.placeholder : item.text,
        instruction: p.instruction,
        filled: filled,
        type: def.id,
        typeLabel: def.label,
        parent: def.parent || null,
        detected: item.context || "body",
        detectedLabel: item.contextLabel || "Body text",
        mismatch: !!asked && asked !== (item.context || "body") && (item.context || "body") !== "body"
      });
    });
    return { slots: slots.slice(0, MAX_SLOTS), truncated: slots.length > MAX_SLOTS, context: context };
  }

  // The rules that apply to one type of text, from rules.json. Rules for every type are left to the copy service,
  // which has the whole guide.
  function rulesFor(rulesJson, type, parent) {
    var seen = {}, out = [];
    ((rulesJson && rulesJson.rules) || []).forEach(function (r) {
      if (r.category === "grammar" || !Array.isArray(r.contexts)) return;
      if (r.contexts.indexOf(type) === -1 && (!parent || r.contexts.indexOf(parent) === -1)) return;
      if (seen[r.message]) return;
      seen[r.message] = true;
      out.push(r.detail ? { rule: r.message, why: r.detail } : { rule: r.message });
    });
    return out;
  }

  // Builds what's sent to the copy service for one frame.
  //   picks:    { slotId: text } chosen so far in this frame, so the rest stays consistent with them
  //   only:     slot ids to generate (Regenerate, or a retry); all slots when omitted
  //   feedback: { slotId: [{ text, problems: [message] }] } options that broke rules last time
  //   avoid:    { slotId: [text] } options the designer already saw and passed on
  function buildRequest(args) {
    var slots = args.slots || [], picks = args.picks || {}, only = args.only || null;
    var feedback = args.feedback || {}, avoid = args.avoid || {};
    return {
      schema: SCHEMA,
      rulesVersion: (args.rulesJson && args.rulesJson.version) || null,
      count: OPTION_COUNT,
      frame: { name: redact(args.frameName || ""), purpose: redact(args.purpose || "") },
      context: (args.context || []).slice(0, MAX_CONTEXT).map(function (c) { return { type: c.type, text: redact(c.text).slice(0, MAX_CONTEXT_CHARS) }; }),
      picks: slots.filter(function (s) { return picks[s.id] != null; }).map(function (s) { return { id: s.id, type: s.type, text: redact(picks[s.id]) }; }),
      slots: slots.filter(function (s) { return !only || only.indexOf(s.id) !== -1; }).map(function (s) {
        var out = { id: s.id, order: slots.indexOf(s) + 1, type: s.type, typeLabel: s.typeLabel, layerName: redact(s.name), instruction: redact(s.instruction), rules: rulesFor(args.rulesJson, s.type, s.parent) };
        if (feedback[s.id] && feedback[s.id].length) out.rejected = feedback[s.id].map(function (f) { return { text: redact(f.text), problems: f.problems }; });
        if (avoid[s.id] && avoid[s.id].length) out.avoid = avoid[s.id].map(redact);
        return out;
      })
    };
  }

  // Accepts { slots: [{ id, options: [string] }] }. Returns { slotId: [string] }, or throws with a readable message.
  function parseResponse(json) {
    if (!json || !Array.isArray(json.slots)) throw new Error("The copy service sent an unexpected response.");
    var out = {};
    json.slots.forEach(function (s) {
      if (!s || typeof s.id !== "string" || !Array.isArray(s.options)) return;
      out[s.id] = s.options.filter(function (o) { return typeof o === "string"; });
    });
    return out;
  }

  // ---------- vetting ----------
  // Runs each option through the audit engine as that type of text. Options with errors are dropped (and returned as
  // feedback for a retry); the rest are sorted by how many warnings and suggestions they have.
  function vetOptions(engine, compiled, slot, options) {
    var seen = {}, kept = [], rejected = [];
    (options || []).forEach(function (raw, n) {
      var text = String(raw || "").replace(/^\s+|\s+$/g, "");
      if (!text || seen[text.toLowerCase()] || parsePlaceholder(text)) return;
      seen[text.toLowerCase()] = true;
      var issues = compiled ? engine.check(compiled, { text: text, context: slot.type, contextParent: slot.parent }) : [];
      var errors = issues.filter(function (i) { return i.severity === "error"; });
      if (errors.length) { rejected.push({ text: text, problems: uniq(errors.map(function (i) { return i.message; })) }); return; }
      kept.push({
        text: text, n: n,
        warnings: issues.filter(function (i) { return i.severity === "warning"; }).map(function (i) { return i.message; }),
        suggestions: issues.filter(function (i) { return i.severity === "suggestion"; }).map(function (i) { return i.message; })
      });
    });
    kept.sort(function (a, b) { return a.warnings.length - b.warnings.length || a.suggestions.length - b.suggestions.length || a.n - b.n; });
    return { options: kept.slice(0, OPTION_COUNT), rejected: rejected };
  }
  function uniq(list) { return list.filter(function (x, i) { return list.indexOf(x) === i; }); }

  // ---------- demo provider ----------
  // Used when no copy service is set up, so the workflow can be tried and tested. The options are canned, not written
  // for the screen, and the UI says so.
  var DEMO = {
    "button": ["Continue", "Make a payment", "Save changes"],
    "text-button": ["View payment history", "Change payment method", "Go back"],
    "link": ["View your bill", "Learn about AutoPay", "See payment options"],
    "heading": ["Make a payment", "Review your payment", "Payment details"],
    "label": ["Email address", "Phone number", "Account number"],
    "helper": ["We’ll send your receipt here.", "Use the number on your bill.", "You can change this later."],
    "placeholder": ["name@example.com", "Enter an amount", "Search payments"],
    "menu-placeholder": ["Select a payment method", "Select a state", "Select an account"],
    "error": ["Enter a valid email address.", "Enter an amount of $1.00 or more.", "Select a payment method."],
    "success": ["Your payment is scheduled.", "Your changes are saved.", "We sent your receipt."],
    "banner": ["Your payment is due tomorrow.", "Scheduled maintenance is on Saturday from 1:00 to 3:00 AM ET.", "Your AutoPay is on."],
    "tooltip": ["Your account number is on your bill.", "This is the amount due now.", "We use this to send receipts."],
    "rich-tooltip": ["Your account number is on the top right of your bill.", "This is the total due, including fees.", "We use this only to send receipts."],
    "modal": ["Leave without saving?", "Cancel this payment?", "Turn off AutoPay?"],
    "toggle": ["AutoPay", "Paperless billing", "Text alerts"],
    "checkbox": ["Save this payment method", "Email me a receipt", "Make this my default"],
    "tab": ["Bills", "Payments", "Settings"],
    "menu": ["Edit", "Make a copy", "Delete"],
    "table-header": ["Date", "Amount", "Status"],
    "body": ["Your payment is scheduled.", "You can make a payment any time.", "Changes may take up to 1 business day."]
  };
  function sentence(s) {
    // "a body warning progress will be lost if user exits" -> "Progress will be lost if user exits."
    // An instruction that only names a type ("body text") has nothing to echo, so it returns "".
    var t = s.replace(/^((an?|the)\s+)?((body|helper|hint|error|success|warning|banner|alert|tooltip|text|message|copy|that|saying|says)(\s+|$))+/i, "")
      .replace(/\s+/g, " ").trim();
    if (!t) return "";
    t = t.charAt(0).toUpperCase() + t.slice(1);
    return /[.!?]$/.test(t) ? t : t + ".";
  }
  function demoGenerate(request) {
    return {
      slots: request.slots.map(function (s) {
        var base = (DEMO[s.type] || DEMO.body).slice();
        var echo = s.instruction && /^(body|helper|error|success|banner|tooltip|rich-tooltip)$/.test(s.type) ? sentence(s.instruction) : "";
        if (echo) base.unshift(echo);
        if (s.avoid) base = base.filter(function (o) { return s.avoid.indexOf(o) === -1; }).concat(base.filter(function (o) { return s.avoid.indexOf(o) !== -1; }));
        return { id: s.id, options: base.slice(0, OPTION_COUNT) };
      })
    };
  }

  return {
    SCHEMA: SCHEMA, OPTION_COUNT: OPTION_COUNT, MAX_SLOTS: MAX_SLOTS,
    parsePlaceholder: parsePlaceholder, typeFromInstruction: typeFromInstruction, redact: redact,
    findSlots: findSlots, rulesFor: rulesFor, buildRequest: buildRequest, parseResponse: parseResponse,
    vetOptions: vetOptions, demoGenerate: demoGenerate
  };
});
