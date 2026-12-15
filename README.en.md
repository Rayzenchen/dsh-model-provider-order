# Provider drag order (@local/dsh-model-provider-order)

English | [中文](README.md)

On DeepSeek Harness' **Settings → Models** page, drag the row that carries a provider's name to
reorder providers, keeping the ones you use most on top — no more editing configuration files.

The **same order reaches the chat box**: the composer's model menu and the `/model` popup read one
shared model catalog, and the plugin arranges its provider groups in your order, so Settings, the
menu and `/model` all agree.

DeepSeek Account and DeepSeek are pinned to the first two rows by DSH itself (the model picker hard-codes
that), so the plugin cannot move them — and for the same reason it offers **no drag** on those two
cards, keeping both lists on one rule.

<p><img src="icon.svg" width="72" height="72" alt="Reorder icon: a list of rows with one row lifted by an up arrow"></p>

## Install

**Requirement**: DeepSeek Harness `0.3.0-rc.2` or newer (`engines.dsh` declares `^0.3.0-rc.2`; older
versions refuse the install). Plain JavaScript, no build step.

From GitHub (`v1.0.1` is the tag; you may track `main` instead):

```sh
dsh plugin --profile <profile> add github:Rayzenchen/dsh-model-provider-order#v1.0.1
```

From a local directory:

```sh
dsh plugin --profile <profile> add /path/to/dsh-model-provider-order
```

In the Desktop app, an agent can install the same spec through `plugin_manager`'s `install_bundle`.
Reload the page afterwards (everything runs in the browser). Remove it with
`dsh plugin --profile <profile> remove @local/dsh-model-provider-order`.

## Use it

One rule: **drag the row with the provider's name on Settings → Models**.

1. Open **Settings → Models**.
2. Drag a card by its title row (not by its Edit/Delete buttons). A **blue line** between cards marks
   where it will land; near the list's top or bottom edge the list scrolls itself. Press `Esc` to cancel.
3. Or focus the grip in a card's lower-left corner and move a provider with `↑` / `↓`.
4. **Reset order** at the bottom of the page restores the shipped arrangement.

Saves, refusals and resets are reported in a visible status line (and announced to screen readers).

## Where the order applies

| Surface | Behaviour |
|---|---|
| Settings → Models | Cards follow your order; DeepSeek Account / DeepSeek stay in the first two rows with no drag |
| Composer model menu | Same provider-group order, same first two rows |
| `/model` popup | Same catalogue, same order |
| Every open session | Session directories follow the shared catalogue, so old and new sessions update together |

Ordering is **presentation only**: provider settings, API keys, model lists and the default model are untouched.

## Why all three surfaces agree

DSH keeps two separate chains: the Settings page renders the Host's configurable-provider directory
(account and official first, then catalogue order), while the composer menu and `/model` render one
shared session catalogue whose picker pins DeepSeek Account/DeepSeek to the first two rows.

The plugin joins both: card display order comes from CSS `order` on the settings rows, and the shared
catalogue's `groups` are reordered in place (the pinned pair is left to the picker). The result is the
same list everywhere.

## Where the order lives

In the current profile's configuration, under `providerOrder`:

```yaml
- id: model-provider-order
  name: "@local/dsh-model-provider-order"
  config:
    providerOrder:
      - mistral
      - opendesign-go
      - opencode-go
```

It survives restarts and can be edited by hand. **Reset order** deletes the field.

## How it works

| Seam | Purpose |
|---|---|
| `settings.models.provider-card` (keyed, `entryKey = row.adapterNs`) | Per-card extension seat; the plugin finds its own `<li>` from there and attaches drag/keyboard gestures |
| `settings.models.footer` | Hint, status line and **Reset order** |
| `ctx.configForms.get('model-provider-order')` | Reads and writes this plugin's volatile config field over the settings transport |
| `ctx.modelDirectories` → `catalog.store` | Shared model catalogue; reordering `groups` updates the menu and `/model` |
| Row `style.order` | The shipped `.rows` is a flex column (`gap: 12px`), so `order` changes what is shown |

Deliberate details:

- **Pinned providers** are never written to the saved array and are filtered on read, so Settings and
  the picker can never disagree.
- The **insertion line** is drawn in the gap between cards, not as an inset shadow: the shipped cards
  have a 20px corner radius that would clip an inset line.
- Buttons, inputs and switches inside the title row win over the drag; a 6px threshold prevents
  accidents; text selection is suppressed while a press may become a drag.
- `setPointerCapture` plus `pointercancel` / `blur` / `visibilitychange` cancel in-flight drags, so
  releasing outside the window cannot wedge the UI.
- **Optimistic order**: the drop is applied first and persisted after; a refused write rolls back and
  reports it, and stale settings snapshots are ignored while a write is in flight.
- **Unmanaged adapter families**: besides the four shipped `llm-*` namespaces, any other served
  `llm-*` namespace is followed from the settings mirror, so a future adapter still gets a grip.
- **Copy and a11y** go through the locale service; the grip is a `button` with the provider name,
  `aria-keyshortcuts` and a description; drops are announced through `role="status"`; colours and
  focus rings use the `--dsw-*` tokens.

## Known limits

- **DeepSeek Account / DeepSeek cannot be reordered**: the picker pins them; the Settings page mirrors
  the pin instead of fighting it.
- **Display order uses CSS `order`**, so the Tab order and the accessibility tree keep the shipped order.
- **First-run setup cards** have no title row, so they show no grip (they still take part in the order);
  once the provider is configured the card becomes a normal row and the grip appears.
- **Touch screens**: a vertical drag on the title row is taken by page scrolling; use the grip and arrows.
- **Host layout coupled**: if a future DSH release changes `.rows` or removes these seats, dragging
  silently degrades to "no reorder"; the saved order stays in the configuration file.
- One drag moves one card; edge scrolling helps, but a very long list needs a few drags.
- The order is per profile; it is not synced to your account.

## Verify

```sh
npm run verify
# = node --check index.js && node --check client.js && node tools/verify-core.mjs
```

The suite covers the manifest and locale structure, icon/detail resources, and the three pure ordering
helpers (pin filtering, slot planning, catalogue regrouping) including idempotence. The UI still needs a
human look:

1. Settings → Models: the first two rows have no grip; the others show one on hover;
2. Drag a row: the line follows, the drop lands where shown, a green "saved" appears;
3. Reload the page and restart DSH: the order persists;
4. Open the composer menu and `/model`: both match Settings (first two rows still DeepSeek);
5. Press **Reset order**: all three surfaces return to the shipped arrangement;
6. Try dark theme and a narrow window: no overflow.

## Compatibility

| Item | Value |
|---|---|
| Declared support | DSH `^0.3.0-rc.2` (`engines.dsh`) |
| Last checked | DSH `0.3.0-rc.2` |
| Settings page | `settings.section` = `models`; child seats `settings.models.provider-card` (keyed) and `settings.models.footer` (list) |
| Card rows | Shipped `.rows` flex column (`gap: 12px`) and row `<li>`; the plugin only writes its own `style.order` |
| Settings transport | A `volatile` config field through `ctx.configForms`, persisted in the profile's `cordis.patch.yml` |
| Model menu | Provider groups of `ctx.modelDirectories.catalog.store`; the pinned pair is decided by the picker's `orderModelProviders` |
| Pinned providers | `deepseek-account`, `deepseek-official` |

These seams carry no compatibility promise: a rename in a future DSH release degrades the feature to
"no reorder / unchanged order". Re-run the suite and walk the checklist after upgrading.

## Layout

```
index.js             Host half: volatile Config (providerOrder)
client.js            Browser half: drag layer, settings UI, catalogue reorder
cordis.patch.yml     Bundle patch inserting the model-provider-order row
locale/*.json        Plugin-page metadata (8 languages)
docs/                Detail-page image
tools/verify-core.mjs  Verification suite
icon.svg             Plugin icon
```

## License

[MIT](LICENSE) © 2026 Rayzenchen
