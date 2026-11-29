import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CustomizationGroup,
  CustomizationOption,
  GroupAvailability,
  ProductDetails,
  ProductVariant,
} from '../../types/product';
import { LocalizedText } from '../../types/locale';
import { useLocale } from '../../lib/i18n/locale-provider';
import { X, Plus, Minus, Check, MessageSquare, Coffee, RefreshCw, TriangleAlert } from 'lucide-react';
import { DynamicSweetnessControl } from './DynamicSweetnessControl';
import { isSugarGroup } from '../../lib/cart/sugar-selection';
import {
  applyAvailability,
  buildAddItemPayload,
  classifyAddItemError,
  computeAdvisoryTotal,
  computeAdvisoryUnitPrice,
  computeMissingSelections,
  detectStaleSelections,
  initSelectionState,
  selectVariant,
  toggleOption,
  type SelectionState,
} from '../../lib/cart/product-selection';

/* ------------------------------------------------------------------ helpers */

export interface CustomizationAddParams {
  product: ProductDetails;
  quantity: number;
  selectedOptions: CustomizationOption[];
  customizationGroups: CustomizationGroup[];
  customerNotes?: string;
  /** Slice 4B: chosen variant UUID (null/undefined = product-level item, no variant). */
  variantId?: string | null;
}

/**
 * INVARIANT: `product` MUST be the authoritative product-details mapping
 * (toProductDetails) — never the catalog list item. Only the details mapping
 * populates customizationGroupIds, and this filter is what renders the required
 * groups; a list item would render zero groups, skip required-selection
 * validation and let a customization-less item reach the server (HTTP 400
 * "Required customization is missing"). Enforced by
 * src/tests/pos-customization-flow.test.ts.
 */
export function applicableCustomizationGroups(
  product: ProductDetails,
  groups: CustomizationGroup[],
): CustomizationGroup[] {
  return groups.filter((g) => product.customizationGroupIds.includes(g.id));
}

/** Flatten the selected ids per group into the option objects submitted to the cart. */
export function flattenSelectedOptions(
  applicableGroups: CustomizationGroup[],
  selectedOptionsMap: Record<string, string[]>,
): CustomizationOption[] {
  const list: CustomizationOption[] = [];
  applicableGroups.forEach((grp) => {
    const selectedIds = selectedOptionsMap[grp.id] || [];
    grp.options.forEach((opt) => {
      if (selectedIds.includes(opt.id)) {
        list.push(opt);
      }
    });
  });
  return list;
}

/**
 * Required-selection validation driven purely by the backend contract
 * (isRequired / minSelections), never by a hard-coded option name. Kept as the
 * group-only predicate the regression test pins; the modal itself uses the
 * superset computeMissingSelections (groups + variant + invalid defaults).
 */
export function computeMissingRequiredGroups(
  applicableGroups: CustomizationGroup[],
  selectedOptionsMap: Record<string, string[]>,
  resolveText: (text: LocalizedText) => string,
): string[] {
  const missing: string[] = [];
  applicableGroups.forEach((grp) => {
    const min = grp.minSelections && grp.minSelections > 0 ? grp.minSelections : grp.isRequired ? 1 : 0;
    if (min <= 0) return;
    const chosen = (selectedOptionsMap[grp.id] || []).length;
    if (chosen < min) missing.push(resolveText(grp.name));
  });
  return missing;
}

/**
 * Confirm-gate coordinator used by the modal. Blocks submission while a
 * required selection is missing OR a previous add is still in flight (double-click
 * fires at most one request). The add result is awaited: only on success does
 * the modal close; a rejected add (backend validation error) keeps the modal
 * open with the cashier's selections intact so the verbatim backend message can
 * be shown and the item retried.
 */
export async function dispatchConfirm(options: {
  missingRequired: string[];
  isSubmitting: boolean;
  addToCart: () => unknown;
  setSubmitting: (submitting: boolean) => void;
  onAccepted: () => void;
  onRejected: () => void;
}): Promise<void> {
  if (options.missingRequired.length > 0 || options.isSubmitting) return;
  options.setSubmitting(true);
  try {
    const result = await options.addToCart();
    if (result === false) options.onRejected();
    else options.onAccepted();
  } finally {
    options.setSubmitting(false);
  }
}

/* ------------------------------------------------------------------ modal */

interface ProductCustomizationModalProps {
  product: ProductDetails | null;
  customizationGroups: CustomizationGroup[];
  /** Slice 4B: variant projection from the SAME product-details response. */
  variants?: ProductVariant[];
  /** Slice 4B: optionAvailability block from the SAME product-details response. */
  optionAvailability?: GroupAvailability[];
  /**
   * Slice 4B §4: the id the cashier actually clicked (the grid item). The modal
   * refuses to submit when the details product disagrees — a mismatch means a
   * stale/raced fetch, and guessing the id is worse than refusing.
   */
  clickedProductId?: string;
  currencyCode: string;
  /** Verbatim last backend cart error (cartError), surfaced without closing the modal. */
  addErrorMessage?: string | null;
  /** Slice 4B: re-fetch authoritative details; resolves with the refreshed bundle. */
  onRefresh?: () => Promise<{ product: ProductDetails; customizationGroups: CustomizationGroup[]; variants: ProductVariant[]; optionAvailability: GroupAvailability[] }>;
  /** Called after a refresh so the workspace can store the fresh projection. */
  onRefreshed?: (bundle: { product: ProductDetails; customizationGroups: CustomizationGroup[]; variants: ProductVariant[]; optionAvailability: GroupAvailability[] }) => void;
  onClose: () => void;
  onAddToCart: (params: CustomizationAddParams) => void | Promise<boolean>;
}

interface ProductCustomizationModalContentProps {
  product: ProductDetails;
  customizationGroups: CustomizationGroup[];
  variants: ProductVariant[];
  optionAvailability: GroupAvailability[];
  clickedProductId?: string;
  currencyCode: string;
  addErrorMessage?: string | null;
  onRefresh?: ProductCustomizationModalProps['onRefresh'];
  onRefreshed?: ProductCustomizationModalProps['onRefreshed'];
  onClose: () => void;
  onAddToCart: (params: CustomizationAddParams) => void | Promise<boolean>;
}

const ProductCustomizationModalContent: React.FC<ProductCustomizationModalContentProps> = ({
  product,
  customizationGroups,
  variants,
  optionAvailability,
  clickedProductId,
  currencyCode,
  addErrorMessage,
  onRefresh,
  onRefreshed,
  onClose,
  onAddToCart,
}) => {
  const { resolveText, formatCurrency, t } = useLocale();

  // Filter groups applicable to this product (see INVARIANT above), then merge
  // the availability verdict onto the options so a stock-out is never clickable.
  const applicableGroups = useMemo(
    () => applyAvailability(applicableCustomizationGroups(product, customizationGroups), optionAvailability),
    [product, customizationGroups, optionAvailability],
  );
  const effectiveVariants = variants;

  // Selection state is initialised STRICTLY from the backend projection via
  // initSelectionState — declared default + available preselects; a declared but
  // unavailable default is RETAINED visibly as invalid (invalidDefault) and the
  // cashier must reselect; no default means unselected. Nothing is ever inferred
  // from option order, price or availability.
  const [state, setState] = useState<SelectionState>(() => initSelectionState(applicableGroups));
  const [quantity, setQuantity] = useState(1);
  const [customerNotes, setCustomerNotes] = useState('');
  // In-flight guard (double-click => at most one POST) and a sticky rejection
  // flag so a backend validation error keeps the modal open with selections kept.
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [rejected, setRejected] = useState(false);
  // Slice 4B stale-catalog reconciliation: ids reported by detectStaleSelections
  // after a manual Refresh, shown until the cashier reselects.
  const [staleNotice, setStaleNotice] = useState<string[] | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const productName = resolveText(product.name);

  const handleOptionToggle = useCallback((group: CustomizationGroup, option: CustomizationOption) => {
    setState((prev) => toggleOption(prev, group, option));
    setStaleNotice(null);
  }, []);

  const handleVariantSelect = useCallback((variantId: string) => {
    setState((prev) => selectVariant(prev, prev.variantId === variantId ? prev.variantId : variantId));
    setStaleNotice(null);
  }, []);

  // Variants are optional as a FEATURE but mandatory as a CHOICE whenever the
  // product projects any. An orderable=false variant is never selectable.
  const variantLabel = t('pos.custom.variantSection');
  const missingSelections = useMemo(
    () =>
      computeMissingSelections({
        applicableGroups,
        state,
        variants: effectiveVariants,
        variantLabel,
        resolveText,
      }),
    [applicableGroups, state, effectiveVariants, variantLabel, resolveText],
  );

  // Advisory price preview ONLY. Backend is authoritative: after the add, the
  // server cart response replaces everything shown here.
  const unitPrice = useMemo(
    () => computeAdvisoryUnitPrice({ ...product, variants: effectiveVariants }, state, applicableGroups),
    [product, state, applicableGroups, effectiveVariants],
  );
  const totalPrice = computeAdvisoryTotal(unitPrice, quantity);

  const selectedOptionsList = useMemo(
    () => flattenSelectedOptions(applicableGroups, state.selectedMap),
    [applicableGroups, state.selectedMap],
  );

  const handleConfirm = () =>
    dispatchConfirm({
      missingRequired: missingSelections,
      isSubmitting,
      addToCart: () => {
        // Build through the pure payload builder so the ID-match guard and the
        // ids/quantities-only contract apply. A null payload means the details
        // product disagrees with the clicked id — refuse rather than guess.
        const payload = buildAddItemPayload({
          storeId: '',
          product: { ...product, variants: effectiveVariants } as ProductDetails,
          clickedProductId: clickedProductId ?? product.id,
          state,
          quantity,
          note: customerNotes,
          applicableGroups,
        });
        if (!payload) {
          setStaleNotice([t('pos.custom.staleSelections')]);
          return Promise.resolve(false);
        }
        return onAddToCart({
          product,
          quantity,
          selectedOptions: selectedOptionsList,
          customizationGroups: applicableGroups,
          customerNotes: customerNotes.trim() ? customerNotes.trim() : undefined,
          variantId: state.variantId,
        });
      },
      setSubmitting: setIsSubmitting,
      // Success closes the modal (current behavior); a rejection keeps it open
      // with the selections untouched so the cashier can fix and retry.
      onAccepted: onClose,
      onRejected: () => setRejected(true),
    });

  const handleRefresh = async () => {
    if (!onRefresh || isRefreshing) return;
    setIsRefreshing(true);
    try {
      const bundle = await onRefresh();
      const stale = detectStaleSelections(state, {
        variants: bundle.variants,
        groups: applyAvailability(
          applicableCustomizationGroups(bundle.product, bundle.customizationGroups),
          bundle.optionAvailability,
        ),
      });
      // Drop stale ids from the working state (never silently re-pick anything).
      setState((prev) => {
        const next: SelectionState = {
          variantId: stale.variantIds.length ? null : prev.variantId,
          selectedMap: {},
          invalidDefault: {},
        };
        Object.keys(prev.selectedMap).forEach((groupId) => {
          const gone = stale.optionIdsByGroup[groupId] || [];
          const kept = prev.selectedMap[groupId].filter((id) => !gone.includes(id));
          if (kept.length) next.selectedMap[groupId] = kept;
        });
        Object.keys(prev.invalidDefault).forEach((groupId) => {
          const gone = stale.optionIdsByGroup[groupId] || [];
          if (!gone.includes(prev.invalidDefault[groupId])) {
            next.invalidDefault[groupId] = prev.invalidDefault[groupId];
          }
        });
        return next;
      });
      const staleLabels: string[] = [];
      if (stale.variantIds.length) staleLabels.push(t('pos.custom.variantUnavailable'));
      Object.keys(stale.optionIdsByGroup).forEach((groupId) => {
        const grp = applicableGroups.find((g) => g.id === groupId);
        staleLabels.push(grp ? resolveText(grp.name) : groupId);
      });
      setStaleNotice(staleLabels.length ? staleLabels : null);
      onRefreshed?.(bundle);
    } finally {
      setIsRefreshing(false);
    }
  };

  /* Accessibility: focus trap + Escape. The dialog takes focus on mount; Tab is
   * cycled inside it; a trailing element returns focus to the container. On close
   * focus is handed back to the element that opened the dialog (the Product grid
   * item) so a keyboard cashier does not lose their place in the catalogue. */
  const dialogRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = dialogRef.current;
    const opener = document.activeElement as HTMLElement | null;
    node?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
        return;
      }
      if (e.key !== 'Tab' || !node) return;
      const focusables = node.querySelectorAll<HTMLElement>(
        'button:not([disabled]):not([aria-disabled="true"]), input:not([disabled]), [tabindex]:not([tabindex="-1"])',
      );
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      // Step 38: restore focus to the invoking Product if it is still mounted;
      // never yank focus to <body>, which strands keyboard users.
      if (opener && opener.isConnected && typeof opener.focus === 'function') {
        opener.focus();
      }
    };
  }, [onClose]);

  const reasonLabel = (code: string): string => t(`pos.reason.${code}`, code);
  const comboText = (parts: string[]): string =>
    parts.filter(Boolean).join(' — ');

  const rejectionKind = rejected && addErrorMessage ? classifyAddItemError(addErrorMessage) : null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-xs animate-in fade-in duration-150">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={comboText([productName, t('pos.custom.dialogLabel')])}
        tabIndex={-1}
        className="w-full max-w-lg bg-card text-card-foreground rounded-3xl shadow-2xl border border-border overflow-hidden flex flex-col max-h-[90vh] focus:outline-none"
      >
        {/* Header */}
        <div className="p-5 bg-muted/60 border-b border-border flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-primary/15 text-primary flex items-center justify-center">
              <Coffee className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-lg text-foreground leading-tight">{productName}</h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                {t('catalog.basePrice')}: {formatCurrency(product.basePrice, currencyCode)}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1">
            {onRefresh && (
              <button
                type="button"
                onClick={handleRefresh}
                disabled={isRefreshing}
                aria-label={t('pos.custom.refreshCatalog')}
                className="p-2 rounded-xl text-muted-foreground hover:text-foreground hover:bg-muted transition-colors disabled:opacity-50"
              >
                <RefreshCw className={`w-5 h-5 ${isRefreshing ? 'animate-spin' : ''}`} />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label={t('action.close')}
              className="p-2 rounded-xl text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body (Scrollable) */}
        <div className="p-6 overflow-y-auto space-y-6 flex-1">
          {/* Quantity selector */}
          <div className="flex items-center justify-between p-3.5 bg-muted/40 rounded-2xl border border-border">
            <span className="text-sm font-bold text-foreground">{t('catalog.quantity')}</span>
            <div className="flex items-center gap-3" role="group" aria-label={t('catalog.quantity')}>
              <button
                type="button"
                onClick={() => setQuantity(Math.max(1, quantity - 1))}
                aria-label={t('pos.custom.decreaseQuantity')}
                className="w-8 h-8 rounded-xl bg-card border border-border flex items-center justify-center text-foreground hover:bg-muted font-bold"
              >
                <Minus className="w-4 h-4" />
              </button>
              <span aria-live="polite" className="w-8 text-center font-bold text-base text-foreground">{quantity}</span>
              <button
                type="button"
                onClick={() => setQuantity(Math.min(99, quantity + 1))}
                aria-label={t('pos.custom.increaseQuantity')}
                className="w-8 h-8 rounded-xl bg-card border border-border flex items-center justify-center text-foreground hover:bg-muted font-bold"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Slice 4B: variant selection — projected by the backend, never inferred */}
          {effectiveVariants.length > 0 && (
            <div className="space-y-2.5" role="radiogroup" aria-label={variantLabel}>
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{variantLabel}</span>
                {/* Slice 4B: the "required" prompt clears once the cashier picks a variant,
                    so it never misleadingly lingers on an already-satisfied selection. */}
                {!state.variantId && (
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-primary/15 text-primary font-bold">
                    {t('pos.custom.variantRequired')}
                  </span>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2">
                {effectiveVariants.map((v) => {
                  const isSelected = state.variantId === v.id;
                  const sellable = v.orderable && v.active;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      role="radio"
                      aria-checked={isSelected}
                      aria-disabled={!sellable}
                      title={sellable ? undefined : comboText(v.reasonCodes.map(reasonLabel)) || t('pos.custom.variantUnavailable')}
                      onClick={() => sellable && handleVariantSelect(v.id)}
                      className={`flex items-center justify-between p-3 rounded-xl border text-xs transition-all text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                        isSelected
                          ? 'border-primary bg-primary/15 text-foreground font-bold ring-1 ring-primary'
                          : 'border-border bg-card hover:bg-muted text-foreground/80'
                      } ${sellable ? '' : 'opacity-50 cursor-not-allowed'}`}
                    >
                      <div className="flex items-center gap-2">
                        <div
                          className={`w-4 h-4 rounded-full border flex items-center justify-center ${
                            isSelected ? 'border-primary bg-primary text-primary-foreground' : 'border-border'
                          }`}
                        >
                          {isSelected && <Check className="w-3 h-3" />}
                        </div>
                        <div className="leading-snug">
                          <span className="block">{resolveText(v.name)}</span>
                          {!sellable && (
                            <span className="block text-[10px] font-semibold text-destructive normal-case">
                              {comboText(v.reasonCodes.map(reasonLabel)) || t('pos.custom.variantUnavailable')}
                            </span>
                          )}
                        </div>
                      </div>
                      <span className="text-[11px] font-semibold text-foreground/80 shrink-0 ml-1">
                        {formatCurrency(v.price, v.currencyCode || currencyCode)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Customization groups */}
          {applicableGroups.map((grp) => {
            const grpTitle = resolveText(grp.name);
            const selectedIds = state.selectedMap[grp.id] || [];
            const invalidDefaultId = state.invalidDefault[grp.id];

            // Dedicated discrete-sugar control. Routed purely by the authoritative
            // backend group code ('SUGAR') — never by id/name sniffing. It filters
            // on isAvailable, which now carries the merged availability verdict.
            if (isSugarGroup(grp)) {
              return (
                <div key={grp.id} className="space-y-2.5">
                  <DynamicSweetnessControl
                    group={grp}
                    selectedOptionId={selectedIds[0]}
                    onSelectOption={(opt) => handleOptionToggle(grp, opt)}
                    currencyCode={currencyCode}
                  />
                  {invalidDefaultId && (
                    <p className="text-[11px] font-semibold text-destructive" role="alert">
                      {t('pos.custom.defaultUnavailable')}
                    </p>
                  )}
                </div>
              );
            }

            return (
              <div key={grp.id} className="space-y-2.5" role="group" aria-label={grpTitle}>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{grpTitle}</span>
                  <span className="text-[10px] px-1.5 py-0.5 rounded font-bold bg-primary/15 text-primary">
                    {grp.isRequired ? t('pos.custom.required') : t('pos.custom.optional')}
                  </span>
                </div>
                {grp.selectionType === 'MULTIPLE' && (grp.minSelections || grp.maxSelections) ? (
                  <p className="text-[10px] text-muted-foreground">
                    {comboText([
                      grp.minSelections ? t('pos.custom.minSelections').replace('{count}', String(grp.minSelections)) : '',
                      grp.maxSelections ? t('pos.custom.maxSelections').replace('{count}', String(grp.maxSelections)) : '',
                    ])}
                  </p>
                ) : null}

                {invalidDefaultId && (
                  <p className="text-[11px] font-semibold text-destructive flex items-center gap-1" role="alert">
                    <TriangleAlert className="w-3.5 h-3.5 shrink-0" />
                    {t('pos.custom.defaultUnavailable')}
                  </p>
                )}

                <div className="grid grid-cols-2 gap-2">
                  {grp.options.map((opt) => {
                    const isSelected = selectedIds.includes(opt.id);
                    const isRetainedInvalid = invalidDefaultId === opt.id;
                    const optLabel = resolveText(opt.name);
                    const reasons = (product.optionAvailability ?? [])
                      .find((a) => a.groupId === grp.id)
                      ?.values.find((x) => x.optionId === opt.id);
                    const unavailableText =
                      comboText((reasons?.reasonCodes ?? []).map(reasonLabel)) || t('pos.custom.optionUnavailable');

                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={isSelected}
                        aria-disabled={!opt.isAvailable}
                        title={opt.isAvailable ? undefined : unavailableText}
                        onClick={() => handleOptionToggle(grp, opt)}
                        className={`flex items-center justify-between p-3 rounded-xl border text-xs transition-all text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                          isRetainedInvalid
                            ? 'border-destructive bg-destructive/10 text-foreground font-bold ring-1 ring-destructive'
                            : isSelected
                              ? 'border-primary bg-primary/15 text-foreground font-bold ring-1 ring-primary'
                              : 'border-border bg-card hover:bg-muted text-foreground/80'
                        } ${opt.isAvailable ? '' : 'opacity-50 cursor-not-allowed'}`}
                      >
                        <div className="flex items-center gap-2">
                          <div
                            aria-hidden="true"
                            className={`w-4 h-4 ${grp.selectionType === 'SINGLE' ? 'rounded-full' : 'rounded-md'} border flex items-center justify-center ${
                              isSelected
                                ? 'border-primary bg-primary text-primary-foreground'
                                : isRetainedInvalid
                                  ? 'border-destructive text-destructive'
                                  : 'border-border'
                            }`}
                          >
                            {(isSelected || isRetainedInvalid) && <Check className="w-3 h-3" />}
                          </div>
                          <span className="leading-snug">
                            {optLabel}
                            {opt.isDefault && !isRetainedInvalid && (
                              <span className="ml-1 text-[10px] text-muted-foreground">({t('pos.custom.defaultBadge')})</span>
                            )}
                            {!opt.isAvailable && (
                              <span className="block text-[10px] font-semibold text-destructive normal-case">
                                {unavailableText}
                              </span>
                            )}
                          </span>
                        </div>

                        {opt.priceDelta > 0 && (
                          <span className="text-[11px] font-semibold text-primary shrink-0 ml-1">
                            +{formatCurrency(opt.priceDelta, currencyCode)}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}

          {/* Customer Special Note */}
          <div className="space-y-1.5">
            <label
              htmlFor="pos-custom-notes"
              className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>{t('cart.customerNotes')}</span>
            </label>
            <input
              id="pos-custom-notes"
              type="text"
              value={customerNotes}
              onChange={(e) => setCustomerNotes(e.target.value)}
              placeholder={t('pos.custom.notesPlaceholder')}
              className="w-full px-3.5 py-2.5 rounded-xl border border-border text-xs bg-muted/40 text-foreground focus:bg-card focus:outline-none focus:ring-2 focus:ring-ring"
            />
          </div>
        </div>

        {/* Status banners (all aria-live so screen readers announce changes) */}
        <div aria-live="polite" className="space-y-1">
          {missingSelections.length > 0 && (
            <div className="px-6 pb-2 -mt-1 shrink-0">
              <p className="text-xs font-semibold text-destructive" role="alert">
                {t('pos.custom.missingSelections').replace('{items}', missingSelections.join(', '))}
              </p>
            </div>
          )}

          {staleNotice && staleNotice.length > 0 && (
            <div className="px-6 pb-2 -mt-1 shrink-0">
              <p className="text-xs font-semibold text-amber-600 dark:text-amber-500" role="alert">
                {t('pos.custom.staleSelections')} — {staleNotice.join(', ')}
              </p>
            </div>
          )}

          {rejected && addErrorMessage && (
            <div className="px-6 pb-2 -mt-1 shrink-0">
              <p className="text-xs font-semibold text-destructive" role="alert">
                {addErrorMessage}
              </p>
              {rejectionKind === 'stale_catalog' && onRefresh && (
                <button
                  type="button"
                  onClick={handleRefresh}
                  disabled={isRefreshing}
                  className="mt-1 text-[11px] font-bold underline text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {t('pos.custom.refreshCatalog')}
                </button>
              )}
            </div>
          )}
        </div>

        {/* Footer actions */}
        <div className="p-5 bg-muted/60 border-t border-border flex items-center justify-between shrink-0">
          <div aria-live="polite">
            <span className="text-xs text-muted-foreground block leading-none">{t('pos.custom.pricePreview')}</span>
            <span className="text-xl font-black text-foreground">{formatCurrency(totalPrice, currencyCode)}</span>
            <span className="block text-[10px] text-muted-foreground leading-tight mt-0.5 max-w-[10rem]">
              {t('pos.custom.priceAdvisoryNote')}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl text-xs font-semibold text-muted-foreground hover:bg-muted"
            >
              {t('action.cancel')}
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              disabled={missingSelections.length > 0 || isSubmitting}
              className="px-6 py-2.5 rounded-xl text-xs font-bold bg-primary hover:bg-primary/90 text-primary-foreground shadow-md active:scale-95 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isSubmitting ? t('pos.custom.adding') : t('catalog.addToOrder')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export const ProductCustomizationModal: React.FC<ProductCustomizationModalProps> = (props) => {
  if (!props.product) return null;
  return (
    <ProductCustomizationModalContent
      key={props.product.id}
      variants={props.variants ?? []}
      optionAvailability={props.optionAvailability ?? []}
      {...props}
      product={props.product}
    />
  );
};
