/**
 * Host half of `@local/dsh-model-provider-order`.
 *
 * Purpose: own the durable provider order that the Models page's drag layer
 * (the browser half) writes. The order is a single plugin Config field,
 * `providerOrder`, declared `.volatile()`:
 *
 *   - volatile fields are the only ones the shared settings forms expose, so
 *     the browser writes this value through the same settings transport the
 *     Models page itself uses (no bespoke route, no direct file rewriting);
 *   - a volatile write updates in place instead of restarting the plugin, so
 *     the Models page keeps its state and the order applies immediately;
 *   - the write lands in this profile's Cordis patch through the config editor,
 *     which is also why the field stays readable and editable by hand.
 *
 * The Host half registers nothing else. It needs no service: the value is read
 * by the Client half from the settings mirror, and the Models page renders the
 * provider rows.
 */
import Schema from '@deepseek-ai/schemastery'

/** Loader row id, which is also the settings namespace the Client half writes. */
export const name = 'model-provider-order'

/**
 * The one durable field: provider route ids, most preferred first.
 *
 * An empty array means "no custom order" — the Models page then keeps the
 * shipped order, and its reset action restores exactly this value. The two
 * providers the shipped model picker pins to its first rows are not stored
 * here: the page keeps them fixed instead of arranging them.
 */
export const Config = Schema.object({
  providerOrder: Schema.array(Schema.string())
    .description('Provider route ids, most preferred first. DeepSeek Account and DeepSeek stay pinned above this order.')
    .default([])
    .volatile(),
})

/** No services, no registrations: the settings document is the whole contract. */
export function apply() {}
