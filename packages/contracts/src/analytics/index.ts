/** Typed analytics taxonomy (MASTER_PROMPT <seo_and_analytics>). Sent only after consent. */
export const ANALYTICS_EVENTS = [
  'product_view',
  '3d_model_interact',
  '3d_tier_selected',
  'scale_toggle',
  'lighting_preset_change',
  'ar_preview',
  'search_performed',
  'search_zero_results',
  'search_result_click',
  'add_to_cart',
  'checkout_step_view',
  'checkout_step_error',
  'payment_method_selected',
  'purchase',
  'withdrawal_started',
  'claim_started',
  'help_wizard_resolved',
] as const;
export type AnalyticsEvent = (typeof ANALYTICS_EVENTS)[number];
