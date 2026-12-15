# Changelog

All notable changes to this plugin are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.1] - 2026-12-15

Compatibility update for DSH `0.3.0-rc.2`: declared `engines.dsh: ^0.3.0-rc.2`
and refreshed the compatibility documentation. No behaviour change.

## [1.0.0] - 2026-11-26

First public release.

### Added

- **Drag to reorder providers on Settings → Models.** Grab a provider card by
  its title row; a blue line in the gap between cards shows the landing slot,
  and dragging near either edge scrolls the list. Escape cancels a drag.
- **Keyboard reorder.** Focus the grip in a card's lower-left corner and use
  `↑` / `↓`; the new position is announced through a live status region.
- **The order reaches the chat box.** The composer's model menu and the
  `/model` popup read the same shared model catalogue, so reordering on the
  Settings page also reorders both pickers.
- **Pinned providers.** DeepSeek Account and DeepSeek stay in the first two
  rows (the shipped picker hard-codes that), so the Settings page mirrors the
  pin: those two cards show no grip and cannot be dragged, keeping both lists
  on one rule.
- **Durable, hand-editable order.** The sequence is stored as the volatile
  `providerOrder` config field of the `model-provider-order` row, written
  through the settings transport into the profile's Cordis patch and applied
  without a restart.
- **Reset order** clears the field and restores the shipped arrangement on all
  three surfaces.
- Visible save/refusal/reset status, live-region announcements, themed styling
  through `--dsw-*` tokens, reduced-motion support, and Chinese plus English
  interface copy within all eight metadata locales.

### Notes

- Display order uses CSS `order` on the shipped flex list, so the Tab order and
  the accessibility tree keep the shipped order.
- First-run setup cards have no title row and therefore no grip; they still take
  part in the ordering.
- Ordering is per profile and is not synced to the account.

[1.0.0]: https://github.com/Rayzenchen/dsh-model-provider-order/releases/tag/v1.0.0
[1.0.1]: https://github.com/Rayzenchen/dsh-model-provider-order/releases/tag/v1.0.1
