# KUBRA Copy Audit (Figma plugin)

Checks the text in a Figma file against the [KUBRA Content Style Guide](https://haydenharrison-kubra.github.io/), plus general grammar, spelling, and punctuation. Every issue links to the guideline behind it, and many come with a one-click fix.

## What it checks

| Category | Examples |
|---|---|
| **Style guide** | “click” in buttons, generic labels (Submit, OK), Yes/No buttons, button length (3 words, or 5 for text-only buttons), sentence case on buttons, headings, labels, and menus, heading and button punctuation, vague link text, slashes, “&”, quotation marks, dashes, parenthetical plurals, all caps (including Figma’s Uppercase and Title Case text settings), underline that isn’t a link, “Oops” and emoji, exclamation points, “Are you sure?”, blaming language, vague timing and fees, “a.m.”/“p.m.” and ET, field label rules, glossary product names, legal document names (Terms of Use, Terms and Conditions, Privacy Policy) that must be capitalized and linked, and internal terms like PAN and RTN |
| **Compliance** | SMS opt-in disclosures and the standard error message must match [Standard Copy](https://haydenharrison-kubra.github.io/#standard-copy) word for word, plus full card numbers and SSNs |
| **Grammar** | Misspellings, repeated words, a/an, sentence capitalization, spacing around punctuation, doubled punctuation, commonly confused words (its/it’s, then/than, setup/set up), and curly quotes and apostrophes (Chicago style) |

**Severity:** *Error* means it breaks a hard rule (fix before handoff). *Warning* is very likely wrong. *Suggestion* is worth a look but may be fine in context.

Text that matches approved Standard Copy is exempt from the other checks, so the required “STOP” and “HELP” quotes in SMS disclosures aren’t flagged.

It doesn’t judge tone, clarity, or whether a message is the right type. Those still need a writer’s review.

## Test it locally

You need the **Figma desktop app**. Development plugins can’t be imported in the browser.

1. Open any design file in Figma desktop.
2. Main menu → **Plugins → Development → Import plugin from manifest…**
3. Choose `figma-plugin/manifest.json` from this repo.
4. Run it from **Plugins → Development → KUBRA Copy Audit**.

Changes you make to the plugin files show up the next time you run it. Rebuild first if you edited anything in `src/`, `rules/`, or `config/` (see below).

### Using it

- Select frames or layers and choose **Scan selection**, or choose **Scan page**.
- Click a layer’s header to select and zoom to it on the canvas.
- The menu on the right of each layer shows what kind of text the plugin thinks it is (hover for why). If it’s wrong, pick the right type. That’s saved on the layer, so the next scan uses it too. Choose *Detect automatically* to undo.
- **Fix** applies one suggestion. **Fix N safe** applies every fix that’s safe in bulk, such as spacing, spelling, punctuation, product names, and time formats. Undo with Cmd/Ctrl+Z.
- **Ignore** hides an issue on that layer. It’s saved in the Figma file, so teammates won’t see it either. Turn on *Show ignored issues* in settings to restore one.
- **Turn off in file** stops checking a rule anywhere in this Figma file. Turn it back on under *Rules turned off in this file* in settings.
- **Copy approved text** copies the closest approved Standard Copy.
- **Copy report** copies a summary of every issue, grouped by rule with layer names and guide links, for design reviews.
- **Guide** opens the exact guideline.
- Settings (the sliders icon) turns categories on or off and can include hidden layers.
- If the style guide has new checks that your copy of the plugin can’t run, a note under the header says to update the plugin.

## Generate copy

The **Generate** tab writes copy into placeholder layers, one layer at a time.

1. In each text layer that needs copy, type **Lorem ipsum** followed by what it should say:
   - `Lorem ipsum a body warning progress will be lost if user exits`
   - `Lorem ipsum button to save the payment`
   - `Lorem ipsum: heading for the receipt page` (a colon, dash, or parentheses after “Lorem ipsum” also works)
   - Plain `Lorem ipsum`, or standard filler like `Lorem ipsum dolor sit amet…`, has no instruction. The copy is written from the layer’s type and the rest of the frame.
2. Select one or more frames. Optionally say what the screen is for, then choose **Generate copy**.
3. The plugin selects each placeholder in reading order (top to bottom, left to right) and shows up to 3 options. Pick one (click, or press 1–3) and it’s written into the layer right away. Then the plugin moves to the next layer, and on to the next frame.
   - **Skip** leaves the placeholder. **Back** returns to the previous layer. **Regenerate** gets new options, based on what you’ve picked so far in the frame.
   - **Or write your own** puts your text in instead.
   - **Accept top picks for frame** fills every remaining layer in the frame with its first option.
4. At the end, **Check these frames** runs the audit on them. Undo any change with Cmd/Ctrl+Z.

How it decides what to write:
- **Type.** If the instruction names a type, the first one mentioned wins: “a body warning…” is body text, and “heading for the error page” is a heading. Otherwise the layer’s detected type is used (see below). If the instruction disagrees with a detected control, like body text inside a Button, the plugin says so.
- **Rules.** Each request carries the rules for that layer’s type from `rules.json`. Every option that comes back is checked with the audit engine as that type of text. Options with errors are dropped, and the plugin asks once more with the reasons. Options are sorted by fewest warnings, then fewest suggestions.
- **Consistency.** Each frame is written in one request, with the frame’s other text as context, so the heading, body, and buttons fit together. The next frame is fetched while you work on the current one.
- **Placeholders are kept.** The original “Lorem ipsum…” text is saved on the layer. Turn on *Also redo layers Generate filled before* to write them again later.
- **The audit skips placeholders,** so instructions aren’t flagged for spelling or style.

**Privacy.** Instructions, the frame name, the screen purpose, and the frame’s other text are sent to the copy service. Card numbers, SSNs, emails, phone numbers, and long numbers are masked first. Names can’t be detected, so don’t type real customer details into instructions.

### Demo mode and the copy service

With no copy service set up, Generate runs in **demo mode**: options are canned sample text, nothing leaves Figma, and a note says so. Use it to try the workflow.

To connect a service, set `generateUrl` in `config/plugin.json` to an `https://` URL and rebuild. The build adds its domain to the manifest’s network access. Don’t put an AI provider key in the plugin; anyone with the plugin can read it. The URL should point to a small service that holds the key, adds the style guide to the prompt, and calls an approved model.

The plugin sends `POST <generateUrl>` with JSON:

```json
{
  "schema": 1,
  "rulesVersion": "3f28efda",
  "count": 3,
  "frame": { "name": "Leave payment", "purpose": "user is leaving a payment" },
  "context": [{ "type": "body", "text": "Amount due: $45.00" }],
  "picks": [{ "id": "12:3", "type": "heading", "text": "Leave this page?" }],
  "slots": [
    {
      "id": "12:4", "order": 2, "type": "body", "typeLabel": "Body text", "layerName": "Body",
      "instruction": "a body warning progress will be lost if user exits",
      "rules": [{ "rule": "Don’t use “click” in buttons", "why": "…" }],
      "avoid": ["Options the designer already saw (Regenerate)"],
      "rejected": [{ "text": "An option that broke a rule", "problems": ["Use sentence case"] }]
    }
  ]
}
```

`avoid` and `rejected` are only there on Regenerate and retries. `picks` are copy already chosen in this frame; keep the new options consistent with them.

It expects `{ "slots": [{ "id": "12:4", "options": ["…", "…", "…"] }] }`. The service should:
- write each slot as its `type`, following its `instruction` and `rules`, plus the full guide (the pages in `content/pages/`, glossary, and Standard Copy),
- answer from the plugin’s `null` origin (Figma plugin windows have no origin), so allow it in CORS,
- respond within 45 seconds.

### Testing checklist

- [ ] Scan a screen with buttons, headings, form fields, and an error or alert. Check that each layer’s tag (Button, Heading, Field label…) is right.
- [ ] Apply a fix on text with mixed styling (for example, a bold amount in a sentence). The styling should stay put.
- [ ] Try **Fix N safe**, then undo.
- [ ] Ignore an issue, close and reopen the plugin, and scan again. It should stay ignored.
- [ ] Change a layer’s type in its menu. Its issues should update right away and stay that way after a rescan.
- [ ] Use **Turn off in file** on an issue, then turn the rule back on in settings.
- [ ] Use **Copy report** and paste it into a message.
- [ ] Paste in an approved SMS disclosure with a real client name. It should pass. Change a word, and it should be flagged.
- [ ] Open a Guide link.
- [ ] Try it in dark mode.
- [ ] Generate: fill a frame with “Lorem ipsum …” layers (with and without instructions), select it, and step through. Each pick should land in the right layer with its styling, and the canvas should follow along.
- [ ] Generate: try Skip, Back, Regenerate, Write your own, and Accept top picks for frame. Then undo.
- [ ] Generate: select two frames. The plugin should move on to the second when the first is done.
- [ ] Generate: put an instruction in a Button that asks for body text. The mismatch note should show.

If a layer gets the wrong tag, adjust `config/contexts.json` (below).

## How it decides what kind of text a layer is

Rules like “no ‘click’ in buttons” only run on the right kind of text. The plugin reads:

1. the components the text sits in (names and variant values, like `Button` or `Type=Error`),
2. the text style name (like `Heading/H2`),
3. the layer name, if someone renamed it.

The patterns live in `config/contexts.json`. Edit them to match the design library, then rebuild. Text that matches nothing is treated as body text. A type set by hand in the plugin always wins.

**Dropdown placeholders:** a placeholder layer inside a menu or dropdown component gets the dropdown placeholder rules too (for example, start with “Select”).

**Text-only buttons:** a button counts as text-only (up to 5 words instead of 3) if one of its variant values is something like `Text`, `Tertiary`, `Ghost`, or `Link`, or if the button has no visible background or border. The layer tag says “Text-only button” and why. Adjust the variant names under `textOnlyButtons` in `config/contexts.json`.

**Icons:** text set in an icon font or icon text style (like “chevron-up” or “wallet”) isn’t copy, so it’s skipped. Icons mixed into a sentence are blanked out before checking. The footer shows how many icon layers were skipped. Add your icon font or style names to `ignore` in `config/contexts.json` if any slip through.

**Links:** legal document names count as linked if they’re **blue**, have a Figma link, use a text style or color (style or variable) with “link” or “blue” in its name, or are underlined. Blue means any clearly blue text color, plus KUBRA blue (#037EB4). Adjust this under `links` in `config/contexts.json`: add exact link colors to `colors`, or set `blueText` to `false` to stop treating all blue text as links.

## Where the rules come from

The plugin downloads `rules.json` from the style guide site each time it runs, so guide updates reach designers without reinstalling. It falls back to the last copy it saved, or the copy built into the plugin, when offline. The status in the plugin’s header shows which one it’s using.

`rules.json` is generated by `build.mjs` from:

- the site’s **Glossary** and **Standard Copy** (`content/glossary.json`, `content/standard-copy.json`) — product names, banned variants, internal terms, approved messages,
- `rules/style-guide.mjs` — hard rules from the guide, each linked to the heading it enforces,
- `rules/grammar.mjs` and `rules/data.mjs` — grammar checks and word lists.

After changing the glossary, standard copy, or any rule file, push the site. The publish workflow rebuilds `rules.json` (and adds a changelog version) automatically, and designers get the new rules the next time they run the plugin. Changes to `src/engine.js` (how checks work) need a plugin update. `rules.json` lists the checks and fixers it uses (`requires`), so an older plugin shows “Update the plugin” instead of quietly skipping them.

## Developing

From the repo root:

```
node figma-plugin/build.mjs                 # builds rules.json, manifest.json, and dist/
node --test figma-plugin/test/*.test.mjs    # engine tests, main-thread tests against a fake Figma document, and guide examples
```

The build fails if a rule links to a heading that doesn’t exist in the guide, so links can’t silently break when headings change. Heading matches ignore capitalization.

`test/guide.test.mjs` runs every Do example in the guide through the plugin. If a Do example gets an error or warning, the guide and the plugin disagree: fix the example or the rule. Known disagreements waiting on a guide fix are listed in `KNOWN` at the top of that file.

- `src/code.js` — runs inside Figma: finds text layers, detects context, applies fixes, saves ignores, layer types, and rules turned off for the file, and collects and fills placeholders for Generate.
- `src/ui.html` — the plugin window.
- `src/engine.js` — the checks. Shared by the plugin window and the tests.
- `src/generate.js` — Generate’s placeholders, requests, privacy masking, option checks, and demo options. Shared by the plugin window and the tests.
- `dist/` — generated. Don’t edit by hand.

## Before publishing

- **Plugin ID:** `config/plugin.json` has a placeholder ID (`kubra-copy-audit-dev`). When you publish, Figma assigns a real one. Put it in `config/plugin.json` and rebuild.
- **Private publishing:** on a Figma Organization or Enterprise plan, publish it privately to KUBRA so only your organization can install it.
- **If the site moves** (for example, into the Kubra-hq organization or to a custom domain), update `siteUrl` in `config/plugin.json` and rebuild. That updates the guide links and the network permission in the manifest.
- **If the site starts requiring a login,** the plugin can’t download live rules and will use its saved or built-in copy. Keep `rules.json` somewhere public, or rebuild the plugin whenever rules change.

## Known limits

- Scans the current page, up to 3,000 text layers at a time.
- Sentence case keeps glossary product names, common brands, months, days, and acronyms capitalized. It also skips people’s names when they’re addressed directly (“Welcome, Joe,” “Hi Dana,” “Thanks for paying, Joe Smith”) and placeholders like `{firstName}` or `[Amount]`. Other proper nouns, like a utility’s name or a name mid-sentence, may still be flagged. Ignore those or add them to `properNouns` in `rules/data.mjs`.
- Fixes inherit the styling of the text around them.
