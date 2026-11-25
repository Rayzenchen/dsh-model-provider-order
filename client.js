/**
 * Model provider order — browser half.
 *
 * Purpose: make the provider cards on Settings → Models reorderable by drag,
 * which the shipped page does not offer (its provider order comes from the
 * host's configurable-provider directory: account and official DeepSeek first,
 * then the catalog order, then hand-declared routes in configuration order).
 *
 * How it fits the shipped page
 * ----------------------------
 * 1. The page declares two extension seats, and this plugin fills both:
 *    `settings.models.provider-card` (keyed by the row's settings namespace)
 *    renders inside every provider card, and `settings.models.footer` renders
 *    after the rows. No host markup is replaced.
 * 2. Each card occurrence registers its own ancestor `<li>` with one shared
 *    manager. From inside that row, the manager only touches the row it was
 *    given: it tags it, attaches one pointer listener, and sets the CSS `order`
 *    property the shipped `.rows` flex column already honours. React does not
 *    manage that inline property, so re-renders keep the order.
 * 3. The durable order lives in this plugin's Host entry as the volatile
 *    `providerOrder` Config field; it is read and written through the shared
 *    settings form (`ctx.configForms.get(entryId)`), the same transport the
 *    Models page itself uses. A write needs no reload and survives restarts.
 *
 * Interaction
 * -----------
 * Drag a card by its title row (the head row, not its buttons), or focus the
 * grip in a card's lower-left corner and use ↑/↓. The insertion line follows
 * the pointer, and dragging near the list's edge scrolls it; Escape cancels.
 * The footer exposes the hint, a visible save/refusal notice and a reset.
 *
 * Consistency with the chat box
 * -----------------------------
 * The composer's model menu and `/model` read one shared per-session catalog
 * (`ctx.modelDirectories`), so this half also leads that catalog's provider
 * groups with the saved order. DeepSeek Account and DeepSeek stay in the first
 * two rows because the shipped picker pins them there; the Models page mirrors
 * that pin (no grip, no drag) so both lists always agree.
 *
 * Limits
 * ------
 * The visual order is CSS order, so keyboard Tab order and the accessibility
 * tree keep the shipped order, and a future DSH release that stops rendering
 * `.rows` as a flex column would silently fall back to the shipped order. Both
 * risks are presentation-only: the saved value stays intact and editable.
 */

window.__ModuleLoader__.load({
  id: '@local/dsh-model-provider-order',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useLayoutEffect, useRef } = React

    /* ------------------------------------------------------------------ *
     * Constants
     * ------------------------------------------------------------------ */

    /** Host loader row id, which is also the settings namespace this half writes. */
    const ENTRY_ID = 'model-provider-order'
    /** Locale namespace owned by this plugin. */
    const LOCALE_NS = 'model-provider-order'
    /** The one Config field, a volatile array of provider route ids. */
    const FIELD = 'providerOrder'
    /**
     * Settings namespaces the Models page keys provider cards by. The page
     * dispatches the card seat with `entryKey = settingsNs`, so one
     * registration per adapter family covers every row of that family,
     * shipped rows and hand-declared routes alike.
     */
    const PROVIDER_NAMESPACES = ['llm-pi-ai', 'llm-deepseek', 'llm-deepseek-account', 'llm-deepseek-api-key']
    /**
     * Providers the shipped model picker pins to its first two rows, in that
     * order (`orderModelProviders` in ui-model-selection). The Models page
     * mirrors the pin: these rows offer no drag affordance and always stay
     * above the user's order, so the Settings list and the composer list agree.
     */
    const PINNED_PROVIDER_IDS = Object.freeze(['deepseek-account', 'deepseek-official'])

    /**
     * Whether one provider is fixed at the top instead of being part of the
     * user-arranged order.
     * @param providerId - provider route id.
     * @returns true for the two shipped pinned providers.
     */
    function isPinnedProvider(providerId) {
      return PINNED_PROVIDER_IDS.includes(providerId)
    }

    /**
     * Normalize a stored order: unique, trimmed, non-empty route ids, without
     * the pinned providers (a legacy value may still name them).
     * @param raw - the stored `providerOrder` value, of unknown shape.
     * @returns the ids the user's own sequence consists of.
     */
    function normalizeSavedOrder(raw) {
      if (!Array.isArray(raw)) return []
      const order = []
      const seen = new Set()
      for (const entry of raw) {
        if (typeof entry !== 'string') continue
        const id = entry.trim()
        if (id.length === 0 || seen.has(id) || isPinnedProvider(id)) continue
        seen.add(id)
        order.push(id)
      }
      return order
    }

    /**
     * Decide which provider id each list slot shows.
     *
     * Pinned providers keep the first slots in their shipped order, the saved
     * sequence arranges the remaining managed slots, and slots this plugin does
     * not manage keep their own place. Kept pure so the arrangement can be
     * asserted without a DOM.
     * @param slotIds - one entry per list child in DOM order; null for unmanaged children.
     * @param saved - saved provider ids, most preferred first.
     * @returns one id (or null) per slot, in display order.
     */
    function planOrder(slotIds, saved) {
      const present = new Set(slotIds.filter(id => typeof id === 'string'))
      const desired = []
      const used = new Set()
      for (const id of PINNED_PROVIDER_IDS) {
        if (!present.has(id) || used.has(id)) continue
        used.add(id)
        desired.push(id)
      }
      for (const id of saved) {
        if (isPinnedProvider(id) || !present.has(id) || used.has(id)) continue
        used.add(id)
        desired.push(id)
      }
      for (const id of slotIds) {
        if (typeof id !== 'string' || used.has(id)) continue
        used.add(id)
        desired.push(id)
      }
      let next = 0
      return slotIds.map((id) => {
        if (typeof id !== 'string') return null
        const planned = desired[next]
        next += 1
        return planned === undefined ? id : planned
      })
    }
    /** Row marker: every `<li>` this plugin manages carries it. */
    const ROW_ATTRIBUTE = 'data-dsh-mpo-row'
    /** Marks the row's head row, the drag surface that behaves like a title bar. */
    const HEAD_ATTRIBUTE = 'data-dsh-mpo-head'
    /** The in-card grip (rendered by this half, absolutely positioned). */
    const RAIL_ATTRIBUTE = 'data-dsh-mpo-rail'
    /** Marks rows whose drag affordance is live (ready, writable, a peer to swap with). */
    const CAN_DRAG_ATTRIBUTE = 'data-dsh-mpo-can-drag'
    /** The row currently being dragged. */
    const SOURCE_ATTRIBUTE = 'data-dsh-mpo-source'
    /** Insertion marker: `before` or `after` on the hovered row. */
    const DROP_ATTRIBUTE = 'data-dsh-mpo-drop'
    /** Document-level flag that reveals the rails and locks text selection. */
    const DRAG_ROOT_ATTRIBUTE = 'data-dsh-mpo-dragging'
    /** Controls whose own gesture must win over the row drag. */
    const INTERACTIVE_SELECTOR = [
      'button', 'a[href]', 'input', 'select', 'textarea',
      '[contenteditable="true"]', '[role="button"]', '[role="switch"]',
      '[role="combobox"]', '[role="link"]', '[role="menuitem"]',
    ].join(', ')
    /** How far the pointer must move before a press becomes a drag. */
    const DRAG_THRESHOLD_PX = 6
    /** How long a footer notice stays visible. */
    const NOTICE_MS = 4000
    /** Marks a row whose press may still become a drag (text selection stays off). */
    const ARMED_ATTRIBUTE = 'data-dsh-mpo-armed'
    /** Distance from the list's edge where an in-flight drag scrolls it. */
    const EDGE_SCROLL_ZONE_PX = 56
    /** Pixels one edge-scroll frame moves. */
    const EDGE_SCROLL_STEP_PX = 14

    /* ------------------------------------------------------------------ *
     * Copy
     * ------------------------------------------------------------------ */

    /** Bilingual copy; the shared locale service picks the active one. */
    const DICTIONARIES = {
      zh: {
        'grip': '调整「{name}」的顺序：拖动，或按上下方向键移动',
        'gripHelp': '拖动这一行，或按上下方向键，就能改变这个提供商在列表中的位置。',
        'hint': '按住提供商名字那一行上下拖动即可调整顺序；DeepSeek 账号和 DeepSeek 官方固定在最上两行、不可拖动。聚焦卡片左下角拖动钮后可用 ↑/↓ 微调。',
        'reset': '恢复默认顺序',
        'readOnly': '当前配置只读，排序无法保存。',
        'unavailable': '排序设置暂时不可用（配置服务未就绪）。',
        'saved': '已保存新的提供商顺序。',
        'resetDone': '已恢复默认提供商顺序。',
        'saveFailed': '排序没有保存成功，请再试一次。',
        'moved': '已移到第 {position} 位（共 {total} 位）。',
      },
      en: {
        'grip': 'Reorder {name}: drag, or press the up and down arrow keys',
        'gripHelp': 'Drag this row, or press the up and down arrow keys, to move this provider in the list.',
        'hint': "Drag the row with the provider's name to reorder providers; DeepSeek Account and DeepSeek stay fixed in the first two rows. Focus the grip in a card's lower-left corner to move it with ↑/↓.",
        'reset': 'Reset order',
        'readOnly': 'Configuration is read-only, so the order cannot be saved.',
        'unavailable': 'Ordering is unavailable because the settings service is not ready.',
        'saved': 'Provider order saved.',
        'resetDone': 'Default provider order restored.',
        'saveFailed': 'The order was not saved. Try again.',
        'moved': 'Moved to position {position} of {total}.',
      },
    }

    /** Static fallback when the locale service is unavailable. */
    function fallbackTranslate(key, params) {
      const dictionary = (navigator.language ?? '').toLowerCase().startsWith('zh')
        ? DICTIONARIES.zh
        : DICTIONARIES.en
      const template = dictionary[key] ?? key
      if (params === undefined) return template
      return template.replace(/\{(\w+)\}/g, (match, name) => (name in params ? String(params[name]) : match))
    }

    /** The snapshot a surface reads while its manager is missing. */
    const IDLE_SNAPSHOT = Object.freeze({
      status: 'unavailable',
      ready: false,
      writable: false,
      rows: 0,
      saved: Object.freeze([]),
      notice: null,
    })
    const readIdleSnapshot = () => IDLE_SNAPSHOT
    const subscribeNothing = () => () => {}

    /**
     * React 18's store hook, with a behaviour-compatible fallback for a build
     * without it. A missing manager must degrade to "feature absent", never to
     * a crashed slot entry, so every store read goes through this pair.
     */
    const useStoreSnapshot = typeof React.useSyncExternalStore === 'function'
      ? function useReactStoreSnapshot(subscribe, getSnapshot) {
        return React.useSyncExternalStore(subscribe, getSnapshot)
      }
      : function useFallbackStoreSnapshot(subscribe, getSnapshot) {
        const [snapshot, setSnapshot] = React.useState(getSnapshot)
        React.useEffect(() => subscribe(() => { setSnapshot(getSnapshot()) }), [subscribe, getSnapshot])
        return snapshot
      }

    /* ------------------------------------------------------------------ *
     * Styles
     * ------------------------------------------------------------------ */

    const CSS = `
/* The managed row is the positioning context for the grip and the marker. */
[${ROW_ATTRIBUTE}] { position: relative; }

/* Only a row that can actually be dragged behaves like a title bar, and it
 * reserves the grip's slot at the start of the head row, mirroring the shipped
 * model-row handle. */
[${CAN_DRAG_ATTRIBUTE}] [${HEAD_ATTRIBUTE}] { cursor: grab; padding-left: 28px; }
[${SOURCE_ATTRIBUTE}], [${SOURCE_ATTRIBUTE}] > * { cursor: grabbing !important; }
[${SOURCE_ATTRIBUTE}] { opacity: 0.55; }

/* Insertion marker: drawn as a pseudo-element in the 8px gap between cards, so
 * the card's large corner radius never clips it. */
[${ROW_ATTRIBUTE}]::before,
[${ROW_ATTRIBUTE}]::after {
  content: '';
  position: absolute;
  z-index: 2;
  left: 0;
  right: 0;
  height: 2px;
  border-radius: 1px;
  background: var(--dsw-alias-state-business-primary);
  opacity: 0;
  pointer-events: none;
}
[${ROW_ATTRIBUTE}]::before { top: -5px; }
[${ROW_ATTRIBUTE}]::after { bottom: -5px; }
[${DROP_ATTRIBUTE}="before"]::before,
[${DROP_ATTRIBUTE}="after"]::after { opacity: 1; }

/* While a drag is live, no text selection and one consistent cursor. */
html[${DRAG_ROOT_ATTRIBUTE}], html[${DRAG_ROOT_ATTRIBUTE}] * {
  cursor: grabbing !important;
  user-select: none !important;
}
/* A press that may become a drag must not start selecting the name either. */
[${ARMED_ATTRIBUTE}] [${HEAD_ATTRIBUTE}] { user-select: none; }

/* The grip: out of flow so the card keeps its shipped height, sitting in the
 * head row's reserved 28px slot. It stays visible at a quiet opacity and comes
 * forward on hover/focus. */
.dsh-mpo-rail {
  position: absolute;
  top: 12px;
  left: 12px;
  z-index: 1;
  display: flex;
  align-items: center;
  opacity: 0.55;
  pointer-events: none;
  transition: opacity 120ms ease;
}
[${CAN_DRAG_ATTRIBUTE}] .dsh-mpo-rail {
  pointer-events: auto;
}
/* A row that cannot be dragged (setup card, read-only settings, single row)
 * shows no grip at all, so nothing implies a gesture that would do nothing. */
[${ROW_ATTRIBUTE}]:not([${CAN_DRAG_ATTRIBUTE}]) .dsh-mpo-rail {
  display: none;
}
.dsh-mpo-rail:focus-within,
html[${DRAG_ROOT_ATTRIBUTE}] .dsh-mpo-rail {
  opacity: 1;
}
@media (hover: hover) {
  [${ROW_ATTRIBUTE}]:hover .dsh-mpo-rail { opacity: 1; }
  .dsh-mpo-grip:hover:not(:disabled) {
    background: var(--dsw-alias-interactive-bg-hover);
    color: var(--dsw-alias-label-primary);
  }
  .dsh-mpo-reset:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); }
}
@media (prefers-reduced-motion: reduce) {
  .dsh-mpo-rail { transition: none; }
}
.dsh-mpo-grip {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border: none;
  border-radius: var(--dsw-radius-sm, 6px);
  background: transparent;
  color: var(--dsw-alias-label-tertiary);
  cursor: grab;
  touch-action: none;
}
.dsh-mpo-grip:focus-visible {
  outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 1px;
}

/* Footer: one hint line, the reset action, and the status/live line. */
.dsh-mpo-footer {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  margin-top: 2px;
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-tertiary);
}
.dsh-mpo-hint { flex: 1 1 auto; min-width: 0; }
.dsh-mpo-note { color: var(--dsw-alias-state-warn-label); }
.dsh-mpo-notice { color: var(--dsw-alias-state-success-primary); }
.dsh-mpo-notice.is-error { color: var(--dsw-alias-state-error-primary); }
.dsh-mpo-notice:empty { display: none; }
.dsh-mpo-reset {
  flex: none;
  box-sizing: border-box;
  height: 28px;
  padding: 0 10px;
  border: 0.5px solid var(--dsw-alias-border-l3);
  border-radius: var(--dsw-radius-sm, 6px);
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font: inherit;
  cursor: pointer;
}
.dsh-mpo-reset:disabled { opacity: 0.4; cursor: default; }
`

    /* ------------------------------------------------------------------ *
     * Order manager
     * ------------------------------------------------------------------ */

    /** Stable empty snapshot pieces. */
    const EMPTY_ORDER = Object.freeze([])

    /**
     * Lead provider groups with the saved order; providers the order does not
     * name keep their catalog-relative position afterwards.
     *
     * Returns the input array itself when it already matches, so the catalog
     * store can compare by identity and the reorder never loops on its own
     * publication.
     * @param groups - provider groups in catalog order.
     * @param saved - saved provider ids, most preferred first.
     * @returns the reordered array, or `groups` when nothing moved.
     */
    function reorderProviderGroups(groups, saved) {
      // Pinned providers are ordered by the shipped picker itself, so they are
      // not part of the user's sequence here either.
      const movable = saved.filter(id => !isPinnedProvider(id))
      if (movable.length === 0 || groups.length < 2) return groups
      const byId = new Map()
      for (const group of groups) {
        if (!byId.has(group.id)) byId.set(group.id, group)
      }
      const desired = []
      const used = new Set()
      for (const id of movable) {
        const group = byId.get(id)
        if (group === undefined || used.has(id)) continue
        used.add(id)
        desired.push(group)
      }
      for (const group of groups) {
        if (used.has(group.id)) continue
        used.add(group.id)
        desired.push(group)
      }
      if (desired.length !== groups.length) return groups
      for (let index = 0; index < groups.length; index += 1) {
        if (desired[index] !== groups[index]) return desired
      }
      return groups
    }

    /**
     * Shared registry of the provider rows this plugin decorates, plus the
     * persisted order and the drag gesture. One instance per plugin fiber.
     *
     * @param ctx - the Client plugin context; `configForms` must be injected.
     * @param t - current translate function.
     * @returns the manager surface used by the two slot components.
     */
    function createOrderManager(ctx, t) {
      const form = ctx.configForms.get(ENTRY_ID)
      /** Managed row element -> provider route id. */
      const rows = new Map()
      /** Managed row element -> its current head element (absent on setup cards). */
      const headers = new Map()
      /** Managed row element -> the child-list observer that re-derives its head. */
      const observers = new Map()
      const listeners = new Set()
      let state = Object.freeze({
        status: 'loading',
        ready: false,
        writable: false,
        rows: 0,
        movable: 0,
        saved: EMPTY_ORDER,
        notice: null,
        noticeTone: 'info',
      })
      let drag = null
      let noticeTimer = null
      let announceTimer = null
      let writeGeneration = 0
      /** Writes issued but not settled yet; a stale snapshot must not reorder during them. */
      let pendingWrites = 0

      const subscribe = (listener) => {
        listeners.add(listener)
        return () => { listeners.delete(listener) }
      }
      const getSnapshot = () => state

      /** Publish only real changes, so a re-render storm stays impossible. */
      function publish(patch) {
        let changed = false
        for (const key of Object.keys(patch)) {
          if (!Object.is(state[key], patch[key])) { changed = true; break }
        }
        if (!changed) return
        state = Object.freeze({ ...state, ...patch })
        for (const listener of [...listeners]) {
          try {
            listener()
          } catch (_listenerError) {
            /* one broken subscriber must not starve the others */
          }
        }
      }

      function orderEquals(left, right) {
        if (left === right) return true
        if (left.length !== right.length) return false
        for (let index = 0; index < left.length; index += 1) {
          if (left[index] !== right[index]) return false
        }
        return true
      }

      /**
       * Normalize the stored field into unique, non-empty route ids.
       *
       * Pinned providers are dropped here: a legacy value may still name them
       * from before the pin was mirrored, and they never belong to the sequence.
       */
      function decodeOrder(section) {
        const raw = section !== null && typeof section === 'object' ? section[FIELD] : undefined
        return normalizeSavedOrder(raw)
      }

      /** Read the shared form and fold it into the snapshot + applied order. */
      function syncFromForm() {
        const snapshot = form.getSnapshot()
        const ready = snapshot.status === 'ready'
        publish({
          status: snapshot.status,
          ready,
          writable: ready && snapshot.writable === true,
        })
        // While a write is in flight the mirror can still answer the previous
        // revision; applying it would flip the optimistic order back and forth.
        if (pendingWrites > 0) {
          syncAffordance()
          return
        }
        // A not-yet-served (or failed) namespace must not throw away the last
        // order this page already showed: keep it until the Host answers again.
        const saved = ready ? decodeOrder(snapshot.value) : state.saved
        if (!orderEquals(state.saved, saved)) publish({ saved })
        // A host refresh must not move rows under an in-flight drag; the drop
        // (or its cancellation) applies the freshest snapshot when it settles.
        if (drag === null) applyOrder()
        syncAffordance()
      }

      /** The managed `<li>` elements under one list, in DOM order. */
      function domRows(parent) {
        if (parent === null) return []
        return Array.from(parent.children).filter(element => element.nodeType === 1 && rows.has(element))
      }

      /** The same rows in visual order — the order users actually see. */
      function visualRows(parent) {
        const list = domRows(parent)
        return list
          .map(element => ({ element, top: element.getBoundingClientRect().top }))
          .sort((left, right) => left.top - right.top)
          .map(entry => entry.element)
      }

      /** Every list that currently hosts at least one managed row. */
      function trackedParents() {
        const parents = new Set()
        for (const row of rows.keys()) {
          if (row.isConnected && row.parentElement !== null) parents.add(row.parentElement)
        }
        return parents
      }

      /**
       * The managed rows of one list that the user may arrange: everything but
       * the providers the picker pins (and this page pins with it).
       */
      function movableRows(parent) {
        if (parent === null) return []
        return domRows(parent).filter(row => !isPinnedProvider(rows.get(row)))
      }

      /**
       * Apply the persisted order by setting each child's flex `order`.
       *
       * The pinned providers always take the first two slots in their shipped
       * order; the saved sequence arranges the remaining providers. Every
       * element child of the list gets a value, so a provider card this plugin
       * does not manage keeps its own DOM slot instead of floating to the top
       * by default `order: 0`. An empty save clears the property and restores
       * the shipped order.
       */
      function applyOrder(saved = state.saved) {
        for (const parent of trackedParents()) {
          const children = Array.from(parent.children).filter(element => element.nodeType === 1)
          if (children.length === 0) continue
          if (saved.length === 0) {
            for (const child of children) {
              if (child.style.order !== '') child.style.order = ''
            }
            continue
          }
          const slotIds = children.map((child) => {
            const id = rows.get(child)
            return typeof id === 'string' ? id : null
          })
          const planned = planOrder(slotIds, saved)
          const byId = new Map()
          children.forEach((child, index) => {
            const id = slotIds[index]
            if (id !== null && !byId.has(id)) byId.set(id, child)
          })
          children.forEach((child, position) => {
            const slotId = planned[position]
            const element = slotId === null || slotId === undefined
              ? child
              : (byId.get(slotId) ?? child)
            const value = String(position)
            if (element.style.order !== value) element.style.order = value
          })
        }
      }

      /** The connected row of one provider route, or null. */
      function rowOf(providerId) {
        for (const [row, id] of rows) {
          if (id === providerId && row.isConnected) return row
        }
        return null
      }

      /**
       * Mirror "this row can be dragged right now" onto the row itself, so the
       * grab cursor and the grip only appear when a gesture would do something
       * (settings ready and writable, a peer movable row, and a head row).
       * Pinned providers never qualify: the picker fixes them at the top.
       * The footer reads the movable-row count published here.
       */
      function syncAffordance() {
        let movableCount = 0
        for (const parent of trackedParents()) {
          movableCount = Math.max(movableCount, movableRows(parent).length)
        }
        for (const row of rows.keys()) {
          const id = rows.get(row)
          const parent = row.parentElement
          const groupSize = parent === null ? 0 : movableRows(parent).length
          const live = row.isConnected && state.ready && state.writable
            && !isPinnedProvider(id) && groupSize > 1 && headers.has(row)
          if (live) row.setAttribute(CAN_DRAG_ATTRIBUTE, '')
          else row.removeAttribute(CAN_DRAG_ATTRIBUTE)
        }
        if (state.movable !== movableCount) publish({ movable: movableCount })
      }

      function announce(text, tone) {
        if (noticeTimer !== null) clearTimeout(noticeTimer)
        if (announceTimer !== null) clearTimeout(announceTimer)
        // Clear first and set the wording on the next task: one batched render
        // cannot re-announce the previous sentence when the new one repeats it.
        publish({ notice: null })
        announceTimer = setTimeout(() => {
          announceTimer = null
          publish({ notice: text, noticeTone: tone })
          noticeTimer = setTimeout(() => {
            noticeTimer = null
            publish({ notice: null })
          }, NOTICE_MS)
        }, 0)
      }

      /** Optimistically apply `order`, persist it, and settle onto the answer. */
      function commit(order, notice) {
        // Pinned providers are never part of the saved sequence.
        const movable = order.filter(id => !isPinnedProvider(id))
        if (!state.writable || movable.length === 0) return
        const generation = (writeGeneration += 1)
        applyOrder(movable)
        publish({ saved: movable })
        pendingWrites += 1
        void form.set(FIELD, movable).then(
          (accepted) => {
            pendingWrites = Math.max(0, pendingWrites - 1)
            if (generation !== writeGeneration) return
            if (!accepted) {
              announce(t('saveFailed'), 'error')
              syncFromForm()
              return
            }
            announce(notice ?? t('saved'), 'success')
            syncFromForm()
          },
          () => {
            pendingWrites = Math.max(0, pendingWrites - 1)
            if (generation !== writeGeneration) return
            announce(t('saveFailed'), 'error')
            syncFromForm()
          },
        )
      }

      /** Move one provider by one visual slot. */
      function moveBy(providerId, delta) {
        if (drag !== null || isPinnedProvider(providerId)) return
        if (!state.ready || !state.writable || delta === 0) return
        const row = rowOf(providerId)
        if (row === null || row.parentElement === null) return
        const parent = row.parentElement
        const order = visualRows(parent)
          .map(element => rows.get(element))
          .filter(id => typeof id === 'string' && !isPinnedProvider(id))
        const from = order.indexOf(providerId)
        const to = from + delta
        if (from < 0 || to < 0 || to >= order.length) return
        const [moved] = order.splice(from, 1)
        order.splice(to, 0, moved)
        // Report the position the user sees, pinned rows included.
        const all = domRows(parent)
        const pinned = all.filter(element => isPinnedProvider(rows.get(element))).length
        commit(order, t('moved', { position: pinned + to + 1, total: all.length }))
      }

      /* ---------------- drag ---------------- */

      function onPointerMove(event) {
        if (drag === null) return
        if (!drag.row.isConnected) { cancelDrag(); return }
        drag.lastY = event.clientY
        if (!drag.active) {
          if (Math.abs(event.clientY - drag.startY) < DRAG_THRESHOLD_PX) return
          drag.active = true
          document.documentElement.setAttribute(DRAG_ROOT_ATTRIBUTE, '')
          drag.row.setAttribute(SOURCE_ATTRIBUTE, '')
        }
        if (typeof event.preventDefault === 'function') event.preventDefault()
        updateEdgeScroll(event.clientY)
        updateDropTarget(event.clientY)
      }

      /**
       * The nearest ancestor that actually scrolls, so a drag near the list's
       * edge can walk past the visible rows.
       * @param row - a managed row.
       * @returns the scrolling ancestor, or null when the list fits.
       */
      function scrollContainerOf(row) {
        let node = row.parentElement
        while (node !== null) {
          if (node instanceof HTMLElement) {
            const overflow = window.getComputedStyle(node).overflowY
            if ((overflow === 'auto' || overflow === 'scroll' || overflow === 'overlay')
              && node.scrollHeight > node.clientHeight + 1) return node
          }
          node = node.parentElement
        }
        return null
      }

      /** Scroll one step toward the pointer's edge, then recompute the slot. */
      function tickEdgeScroll() {
        if (drag === null) return
        if (drag.edge === 0 || drag.scroller === null) {
          drag.frame = 0
          return
        }
        drag.scroller.scrollBy({ top: drag.edge * EDGE_SCROLL_STEP_PX })
        updateDropTarget(drag.lastY)
        drag.frame = window.requestAnimationFrame(tickEdgeScroll)
      }

      /** Start or stop the edge-scroll loop for the pointer's position. */
      function updateEdgeScroll(clientY) {
        if (drag === null || drag.scroller === null) return
        const rect = drag.scroller.getBoundingClientRect()
        const edge = clientY < rect.top + EDGE_SCROLL_ZONE_PX ? -1
          : clientY > rect.bottom - EDGE_SCROLL_ZONE_PX ? 1 : 0
        if (edge === drag.edge) return
        drag.edge = edge
        if (edge !== 0 && drag.frame === 0 && typeof window.requestAnimationFrame === 'function') {
          drag.frame = window.requestAnimationFrame(tickEdgeScroll)
        }
      }

      function updateDropTarget(clientY) {
        const others = drag.order.filter(row => row !== drag.row && row.isConnected)
        let insertIndex = others.length
        let target = null
        let half = 'before'
        for (let index = 0; index < others.length; index += 1) {
          const rect = others[index].getBoundingClientRect()
          if (clientY < rect.top + rect.height / 2) {
            insertIndex = index
            target = others[index]
            half = 'before'
            break
          }
        }
        if (target === null && others.length > 0) {
          target = others[others.length - 1]
          half = 'after'
        }
        if (drag.target !== target) {
          if (drag.target !== null) drag.target.removeAttribute(DROP_ATTRIBUTE)
          drag.target = target
        }
        if (target !== null && target.getAttribute(DROP_ATTRIBUTE) !== half) {
          target.setAttribute(DROP_ATTRIBUTE, half)
        }
        drag.insertIndex = insertIndex
      }

      function stopListening() {
        window.removeEventListener('pointermove', onPointerMove, true)
        window.removeEventListener('pointerup', onPointerUp, true)
        window.removeEventListener('pointercancel', cancelDrag, true)
        window.removeEventListener('keydown', onKeyDown, true)
        window.removeEventListener('blur', cancelDrag)
        document.removeEventListener('visibilitychange', onVisibilityChange)
      }

      /** A drag must not survive the page being backgrounded. */
      function onVisibilityChange() {
        if (document.visibilityState === 'hidden') cancelDrag()
      }

      /** Escape abandons a drag without saving, like the shipped row handle. */
      function onKeyDown(event) {
        if (event.key !== 'Escape' || drag === null) return
        event.preventDefault()
        event.stopPropagation()
        cancelDrag()
      }

      /** Release a pointer capture set at drag start, when the browser kept it. */
      function releaseCapture(finished) {
        try {
          if (typeof finished.row.hasPointerCapture === 'function'
            && finished.pointerId !== undefined
            && finished.row.hasPointerCapture(finished.pointerId)) {
            finished.row.releasePointerCapture(finished.pointerId)
          }
        } catch (_unavailable) {
          /* the element may already be gone */
        }
      }

      /** Drop every visual mark of one finished drag. */
      function clearDragMarks(finished) {
        if (finished.frame !== undefined && finished.frame !== 0
          && typeof window.cancelAnimationFrame === 'function') {
          window.cancelAnimationFrame(finished.frame)
          finished.frame = 0
        }
        finished.edge = 0
        finished.row.removeAttribute(SOURCE_ATTRIBUTE)
        finished.row.removeAttribute(ARMED_ATTRIBUTE)
        if (finished.target !== null) finished.target.removeAttribute(DROP_ATTRIBUTE)
        document.documentElement.removeAttribute(DRAG_ROOT_ATTRIBUTE)
      }

      function onPointerUp(event) {
        if (drag === null) return
        // A release from another pointer (a second finger, a stray mouseup)
        // must not settle this gesture.
        if (event !== undefined && typeof event.pointerId === 'number'
          && drag.pointerId !== undefined && event.pointerId !== drag.pointerId) return
        const finished = drag
        drag = null
        stopListening()
        releaseCapture(finished)
        clearDragMarks(finished)
        if (!finished.active) {
          // A plain press: re-apply what the host may have pushed meanwhile.
          applyOrder()
          return
        }
        const others = finished.order.filter(row => row !== finished.row)
        const order = others.map(row => rows.get(row)).filter(id => typeof id === 'string')
        const insertAt = Math.max(0, Math.min(finished.insertIndex, order.length))
        order.splice(insertAt, 0, finished.id)
        const current = finished.order.map(row => rows.get(row)).filter(id => typeof id === 'string')
        // A press that passed the threshold but landed back in its own slot is
        // not an edit: skip the write, its notice, and the page refresh.
        if (orderEquals(order, current)) return
        // Report the position the user sees, pinned rows included.
        const parent = finished.row.parentElement
        const all = parent === null ? [] : domRows(parent)
        const pinned = all.filter(element => isPinnedProvider(rows.get(element))).length
        commit(order, t('moved', { position: pinned + insertAt + 1, total: all.length }))
      }

      function cancelDrag() {
        if (drag === null) return
        const finished = drag
        drag = null
        stopListening()
        releaseCapture(finished)
        clearDragMarks(finished)
        // The host snapshot may have moved while the gesture was alive.
        applyOrder()
      }

      /** Start one row drag from a pointer press that already passed its gate. */
      function beginDrag(providerId, event) {
        if (drag !== null || !state.ready || !state.writable || isPinnedProvider(providerId)) return
        if (typeof event.button === 'number' && event.button !== 0) return
        const row = rowOf(providerId)
        if (row === null || row.parentElement === null) return
        // Only movable rows join the drag: a pinned provider has no slot in the
        // saved sequence, so dropping above one means "first movable row".
        const order = visualRows(row.parentElement).filter(element => !isPinnedProvider(rows.get(element)))
        if (order.length < 2) return
        drag = {
          id: providerId,
          row,
          order,
          startY: event.clientY,
          lastY: event.clientY,
          active: false,
          insertIndex: order.indexOf(row),
          target: null,
          scroller: scrollContainerOf(row),
          edge: 0,
          frame: 0,
          pointerId: typeof event.pointerId === 'number' ? event.pointerId : undefined,
        }
        // A press that may become a drag must not select the provider's name.
        row.setAttribute(ARMED_ATTRIBUTE, '')
        // Pointer capture keeps the gesture alive while the pointer leaves the
        // row; the window blur listener below is the fallback when the release
        // itself happens outside the page.
        try {
          if (drag.pointerId !== undefined && typeof row.setPointerCapture === 'function') {
            row.setPointerCapture(drag.pointerId)
          }
        } catch (_unavailable) {
          /* capture is an optimisation, the window listeners still work */
        }
        window.addEventListener('pointermove', onPointerMove, { capture: true, passive: false })
        window.addEventListener('pointerup', onPointerUp, true)
        window.addEventListener('pointercancel', cancelDrag, true)
        window.addEventListener('keydown', onKeyDown, true)
        window.addEventListener('blur', cancelDrag)
        document.addEventListener('visibilitychange', onVisibilityChange)
      }

      /** A press on the row head (but not on its controls) arms a drag. */
      function onRowPointerDown(event) {
        // A touch press on the head row is a page scroll to the browser; touch
        // users reorder through the grip, which sets `touch-action: none`.
        if (event.pointerType === 'touch') return
        const row = event.currentTarget
        if (!(row instanceof HTMLElement)) return
        const providerId = rows.get(row)
        if (providerId === undefined) return
        // Re-detect instead of trusting only the attach-time mark: the page
        // reuses a row when its first-run posture changes, which replaces the
        // head element and carries the old mark away with it.
        const header = reconcileHeader(row)
        if (header === null || !header.contains(event.target)) return
        if (event.target instanceof Element && event.target.closest(INTERACTIVE_SELECTOR) !== null) return
        beginDrag(providerId, event)
      }

      /* ---------------- row registration ---------------- */

      /** Whether one element looks like a provider head row (a title bar). */
      function looksLikeHeader(element) {
        if (!(element instanceof HTMLElement)) return false
        if (element.querySelector('input, textarea, select, [contenteditable="true"], [role="switch"], [role="combobox"]') !== null) {
          return false
        }
        if (element.children.length < 1 || element.children.length > 3) return false
        // A setup card's first child is the whole editor, not a one-line title.
        return element.getBoundingClientRect().height <= 96
      }

      /**
       * Re-derive and mark one row's head element.
       * @param row - the managed `<li>`.
       * @returns its head element, or null when the row has none (a setup card).
       */
      function reconcileHeader(row) {
        const previous = headers.get(row)
        const next = row.firstElementChild
        const valid = next instanceof HTMLElement && looksLikeHeader(next)
        if (previous !== undefined && previous !== next) previous.removeAttribute(HEAD_ATTRIBUTE)
        if (!valid) {
          headers.delete(row)
          return null
        }
        if (!next.hasAttribute(HEAD_ATTRIBUTE)) next.setAttribute(HEAD_ATTRIBUTE, '')
        headers.set(row, next)
        return next
      }

      /**
       * Register one rendered card with the manager.
       * @param providerId - the row's provider route id.
       * @param root - this occurrence's own root element.
       * @returns the disposer removing every mark and listener it added.
       */
      function attach(providerId, root) {
        if (typeof providerId !== 'string' || providerId.length === 0) return () => {}
        const row = root !== null && typeof root.closest === 'function' ? root.closest('li') : null
        if (row === null || rows.has(row)) return () => {}
        rows.set(row, providerId)
        row.setAttribute(ROW_ATTRIBUTE, '')
        reconcileHeader(row)
        row.addEventListener('pointerdown', onRowPointerDown, true)
        // The page swaps a setup card for a normal row in place, so the head
        // element can be replaced without remounting this component.
        const observer = typeof MutationObserver === 'function'
          ? new MutationObserver(() => {
            reconcileHeader(row)
            syncAffordance()
          })
          : null
        if (observer !== null) {
          observers.set(row, observer)
          observer.observe(row, { childList: true })
        }
        applyOrder()
        publish({ rows: rows.size })
        syncAffordance()
        return () => {
          if (observer !== null) {
            observer.disconnect()
            observers.delete(row)
          }
          row.removeEventListener('pointerdown', onRowPointerDown, true)
          rows.delete(row)
          const header = headers.get(row)
          if (header !== undefined) header.removeAttribute(HEAD_ATTRIBUTE)
          headers.delete(row)
          row.removeAttribute(ROW_ATTRIBUTE)
          row.removeAttribute(CAN_DRAG_ATTRIBUTE)
          if (row.style.order !== '') row.style.order = ''
          if (drag !== null && drag.row === row) cancelDrag()
          publish({ rows: rows.size })
          applyOrder()
          syncAffordance()
        }
      }

      /* ---------------- lifecycle ---------------- */

      /** Follow the shared form (idempotent). @returns its disposer. */
      function follow() {
        const stop = form.subscribe(syncFromForm)
        syncFromForm()
        return stop
      }

      function dispose() {
        cancelDrag()
        stopListening()
        document.documentElement.removeAttribute(DRAG_ROOT_ATTRIBUTE)
        if (noticeTimer !== null) { clearTimeout(noticeTimer); noticeTimer = null }
        if (announceTimer !== null) { clearTimeout(announceTimer); announceTimer = null }
        for (const observer of observers.values()) observer.disconnect()
        observers.clear()
        const parents = new Set()
        for (const row of rows.keys()) {
          if (row.parentElement !== null) parents.add(row.parentElement)
          row.removeAttribute(ROW_ATTRIBUTE)
          row.removeAttribute(CAN_DRAG_ATTRIBUTE)
          row.removeAttribute(ARMED_ATTRIBUTE)
          const header = headers.get(row)
          if (header !== undefined) header.removeAttribute(HEAD_ATTRIBUTE)
          row.removeAttribute(SOURCE_ATTRIBUTE)
          row.removeAttribute(DROP_ATTRIBUTE)
          if (row.style.order !== '') row.style.order = ''
        }
        // `applyOrder` also stamped unmanaged siblings, so clear the whole list.
        for (const parent of parents) {
          for (const child of parent.children) {
            if (child instanceof HTMLElement && child.style.order !== '') child.style.order = ''
          }
        }
        headers.clear()
        rows.clear()
        listeners.clear()
      }

      /** Diagnostic convenience: current saved order (already normalized). */
      function currentOrder() {
        return state.saved
      }

      /** Force one re-render of the subscribed surfaces (locale switches). */
      function touch() {
        publish({ revision: (state.revision ?? 0) + 1 })
      }

      return {
        subscribe,
        getSnapshot,
        follow,
        dispose,
        attach,
        beginDrag,
        moveBy,
        touch,
        reset: () => {
          if (!state.writable) return
          const generation = (writeGeneration += 1)
          pendingWrites += 1
          void form.unset(FIELD).then(
            (accepted) => {
              pendingWrites = Math.max(0, pendingWrites - 1)
              if (generation !== writeGeneration) return
              if (!accepted) { announce(t('saveFailed'), 'error'); return }
              announce(t('resetDone'), 'success')
              syncFromForm()
            },
            () => {
              pendingWrites = Math.max(0, pendingWrites - 1)
              if (generation !== writeGeneration) return
              announce(t('saveFailed'), 'error')
            },
          )
        },
        currentOrder,
      }
    }

    /* ------------------------------------------------------------------ *
     * Components
     * ------------------------------------------------------------------ */

    /** Subscribe one component to the manager without React state plumbing. */
    function useManagerSnapshot(manager) {
      const present = manager !== undefined && manager !== null
      return useStoreSnapshot(
        present ? manager.subscribe : subscribeNothing,
        present ? manager.getSnapshot : readIdleSnapshot,
      )
    }

    /** A translate function even when the injected seat is missing. */
    function translateOf(props) {
      return typeof props.t === 'function' ? props.t : fallbackTranslate
    }

    /** Six-dot grip glyph; `currentColor` keeps it themed. */
    function GripIcon() {
      return h('svg', {
        viewBox: '0 0 12 14', width: 11, height: 13, 'aria-hidden': true,
        style: { display: 'block' },
      },
      h('g', { fill: 'currentColor' },
        h('circle', { cx: 4, cy: 3, r: 1.1 }),
        h('circle', { cx: 8, cy: 3, r: 1.1 }),
        h('circle', { cx: 4, cy: 7, r: 1.1 }),
        h('circle', { cx: 8, cy: 7, r: 1.1 }),
        h('circle', { cx: 4, cy: 11, r: 1.1 }),
        h('circle', { cx: 8, cy: 11, r: 1.1 })))
    }

    /**
     * One provider card's reorder affordance: the grip in the head row's
     * reserved slot, and the seam through which the card's row joins the
     * shared manager.
     */
    function ProviderOrderGrip(props) {
      const manager = props.manager
      const t = translateOf(props)
      const provider = props.provider
      const configured = props.configured !== false
      const providerId = provider !== null && typeof provider === 'object' ? provider.provider : undefined
      const providerName = provider !== null && typeof provider === 'object' && typeof provider.displayName === 'string'
        ? provider.displayName
        : providerId
      const railRef = useRef(null)
      const state = useManagerSnapshot(manager)
      const canTrack = manager !== undefined && manager !== null
        && configured && typeof providerId === 'string'

      useLayoutEffect(() => {
        if (!canTrack) return undefined
        return manager.attach(providerId, railRef.current)
      }, [canTrack, providerId, manager])

      if (!canTrack) return null
      const canReorder = state.ready && state.writable && state.rows > 1
        && !isPinnedProvider(providerId)
      const gripLabel = t('grip', { name: providerName })
      return h('div', { ref: railRef, className: 'dsh-mpo-rail', [RAIL_ATTRIBUTE]: '' },
        canReorder
          ? h('button', {
            type: 'button',
            className: 'dsh-mpo-grip',
            'aria-label': gripLabel,
            'aria-description': t('gripHelp'),
            'aria-keyshortcuts': 'ArrowUp ArrowDown',
            title: gripLabel,
            onPointerDown: (event) => { manager.beginDrag(providerId, event) },
            onKeyDown: (event) => {
              if (event.key === 'ArrowUp') {
                event.preventDefault()
                manager.moveBy(providerId, -1)
                return
              }
              if (event.key === 'ArrowDown') {
                event.preventDefault()
                manager.moveBy(providerId, 1)
              }
            },
          }, h(GripIcon, null))
          : null)
    }

    /** Models-page footer: what the feature does, whether it can save, and reset. */
    function ProviderOrderFooter(props) {
      const manager = props.manager
      const t = translateOf(props)
      const state = useManagerSnapshot(manager)
      if (manager === undefined || manager === null || state.rows < 1) return null
      // Before the settings answer arrives there is nothing true to say yet.
      if (!state.ready && state.status === 'loading') return null
      const writable = state.ready && state.writable
      const statusText = state.ready ? (writable ? null : t('readOnly')) : t('unavailable')
      // The hint only promises a gesture that exists: two movable providers.
      const showHint = writable && state.movable > 1
      const showReset = writable && state.saved.length > 0
      if (!showHint && !showReset && statusText === null) return null
      return h('div', { className: 'dsh-mpo-footer' },
        showHint ? h('span', { className: 'dsh-mpo-hint' }, t('hint')) : null,
        statusText === null ? null : h('span', { className: 'dsh-mpo-note' }, statusText),
        showReset
          ? h('button', {
            type: 'button',
            className: 'dsh-mpo-reset',
            onClick: () => { manager.reset() },
          }, t('reset'))
          : null,
        h('span', {
          className: `dsh-mpo-notice${state.noticeTone === 'error' ? ' is-error' : ''}`,
          role: 'status',
          'aria-live': 'polite',
        }, state.notice ?? ''))
    }

    /* ------------------------------------------------------------------ *
     * Plugin
     * ------------------------------------------------------------------ */

    return {
      inject: ['slots', 'configForms'],
      apply(ctx) {
        /* The locale seam is bound lazily: this fiber's activation order does not
         * guarantee that ui-locale is mounted yet, and a late `ctx.inject`
         * callback still registers the dictionaries and re-renders the copy. */
        let translate = fallbackTranslate
        const t = (key, params) => translate(key, params)

        ctx.effect(() => {
          const style = document.createElement('style')
          style.setAttribute('data-dsh-mpo-style', '')
          style.textContent = CSS
          document.head.appendChild(style)
          return () => { style.remove() }
        }, 'model-provider-order: styles')

        const manager = createOrderManager(ctx, t)
        ctx.effect(() => {
          const stop = manager.follow()
          return () => { stop(); manager.dispose() }
        }, 'model-provider-order: durable order')

        ctx.inject(['locale'], (localeCtx) => {
          const locale = localeCtx.locale
          if (typeof locale.bind === 'function') {
            const bound = locale.bind(LOCALE_NS)
            translate = (key, params) => {
              try {
                return bound(key, params)
              } catch (_unavailable) {
                return fallbackTranslate(key, params)
              }
            }
            manager.touch()
          }
          localeCtx.effect(
            () => locale.register(LOCALE_NS, DICTIONARIES),
            'model-provider-order: dictionaries',
          )
          localeCtx.effect(
            () => locale.subscribe(() => { manager.touch() }),
            'model-provider-order: locale switches',
          )
        })

        /* The composer's model menu and the /model popup both render the shared
         * per-session catalog (`ctx.modelDirectories`), whose provider groups
         * arrive in Host registration order. Lead those groups with the saved
         * order here, so the arrangement chosen in Settings also reaches the
         * chat box. The shipped picker still pins DeepSeek Account and DeepSeek
         * to its first two rows; that pin lives in the picker, not in the data. */
        ctx.inject(['modelDirectories'], (directoryCtx) => {
          const service = directoryCtx.modelDirectories
          const catalog = service !== undefined && service !== null ? service.catalog : undefined
          const store = catalog !== undefined && catalog !== null ? catalog.store : undefined
          if (store === undefined || store === null
            || typeof store.getSnapshot !== 'function'
            || typeof store.set !== 'function'
            || typeof store.subscribe !== 'function') {
            return
          }
          let scheduled = false
          const applyNow = () => {
            const snapshot = store.getSnapshot()
            const value = snapshot !== null && typeof snapshot === 'object' ? snapshot.value : undefined
            if (value === null || typeof value !== 'object' || !Array.isArray(value.groups)) return
            const groups = reorderProviderGroups(value.groups, manager.getSnapshot().saved)
            if (groups === value.groups) return
            store.set({
              ...snapshot,
              value: {
                ...value,
                groups,
                ...Array.isArray(value.routableProviders)
                  ? { routableProviders: groups.map(group => group.id) }
                  : {},
              },
            })
          }
          const schedule = () => {
            if (scheduled) return
            scheduled = true
            queueMicrotask(() => {
              scheduled = false
              try {
                applyNow()
              } catch (_pickerUnavailable) {
                /* picker ordering is cosmetic; never break the page over it */
              }
            })
          }
          directoryCtx.effect(() => {
            const stopCatalog = store.subscribe(schedule)
            const stopOrder = manager.subscribe(schedule)
            schedule()
            return () => { stopCatalog(); stopOrder() }
          }, 'model-provider-order: model picker order')
        })

        const injected = () => ({ manager, t })


        /* The shipped page dispatches the card seat with `entryKey = settingsNs`,
         * which is the adapter family's entry id. The shipped families are
         * listed statically; any other served `llm-*` namespace (a future
         * adapter, or a renamed row) is followed from the settings mirror, so a
         * new provider family still gets a grip instead of silently losing it. */
        const describeFace = typeof ctx.configForms.describe === 'function'
          ? ctx.configForms.describe()
          : undefined
        const cardSlots = new Map()
        const registerCardSlot = (namespace) => ctx.slots.inject('settings.models.provider-card', () => ctx.slots.register({
          name: 'settings.models.provider-card',
          key: namespace,
          inject: injected,
        }, ProviderOrderGrip))
        const syncCardSlots = () => {
          const wanted = new Set(PROVIDER_NAMESPACES)
          try {
            const snapshot = describeFace?.getSnapshot?.()
            const namespaces = snapshot?.view?.namespaces
            if (Array.isArray(namespaces)) {
              for (const view of namespaces) {
                if (typeof view?.ns === 'string' && view.ns.startsWith('llm-')) wanted.add(view.ns)
              }
            }
          } catch (_settingsUnavailable) {
            /* the static families still register; nothing else is at stake */
          }
          for (const [namespace, dispose] of cardSlots) {
            if (wanted.has(namespace)) continue
            dispose()
            cardSlots.delete(namespace)
          }
          for (const namespace of wanted) {
            if (cardSlots.has(namespace)) continue
            cardSlots.set(namespace, registerCardSlot(namespace))
          }
        }
        ctx.effect(() => {
          syncCardSlots()
          const stop = describeFace !== undefined && typeof describeFace.subscribe === 'function'
            ? describeFace.subscribe(syncCardSlots)
            : null
          return () => {
            if (stop !== null) stop()
            for (const dispose of cardSlots.values()) dispose()
            cardSlots.clear()
          }
        }, 'model-provider-order: provider card seats')

        ctx.slots.inject('settings.models.footer', () => ctx.slots.register({
          name: 'settings.models.footer',
          id: 'model-provider-order',
          order: 20,
          inject: injected,
        }, ProviderOrderFooter))
      },
      /**
       * Test seam: the pure arrangement helpers, asserted by
       * `tools/verify-core.mjs`. They have no runtime effect on their own.
       */
      __internals: {
        PINNED_PROVIDER_IDS,
        isPinnedProvider,
        normalizeSavedOrder,
        planOrder,
        reorderProviderGroups,
      },
    }
  },
})
