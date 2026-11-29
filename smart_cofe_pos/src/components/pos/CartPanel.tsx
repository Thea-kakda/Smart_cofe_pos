import React from 'react';
import { usePOSCart } from '../../contexts/POSCartContext';
import { useStore } from '../../contexts/StoreContext';
import { useLocale } from '../../lib/i18n/locale-provider';
import { advisoryTotal, promotionReasonKey } from '../../lib/cart/promotion';
import { OrderType } from '../../types/order';
import {
  ShoppingBag,
  Trash2,
  Plus,
  Minus,
  UtensilsCrossed,
  ShoppingBag as TakeawayIcon,
  Tag,
  User,
  X,
  AlertTriangle,
  Loader2,
} from 'lucide-react';

interface CartPanelProps {
  onProceedToPayment: () => void;
}

export const CartPanel: React.FC<CartPanelProps> = ({ onProceedToPayment }) => {
  const { activeStore } = useStore();
  const { resolveText, formatCurrency, t } = useLocale();
  const {
    cartItems,
    customer,
    orderType,
    tableNumber,
    totals,
    isLoadingQuote,
    promotion,
    isPromotionLoading,
    promotionErrorKey: promotionFailureKey,
    promotionCode,
    cartError,
    updateCartItemQuantity,
    removeCartItem,
    clearCart,
    setCustomer,
    setOrderType,
    setTableNumber,
    setPromotionCode,
    applyPromotion,
    removePromotion,
  } = usePOSCart();

  const activePromotion = promotion?.eligible && !promotion.stale ? promotion : null;
  const mustRevalidate = promotion?.eligible === true && promotion.stale;
  // Single polite live region: quoting, verdicts and failures are announced
  // once per state change instead of relying on colour or hover text.
  const promotionAnnouncement = isPromotionLoading
    ? t('cart.promotionApplying')
    : promotion
      ? promotion.eligible
        ? promotion.stale
          ? t('cart.promotionStale')
          : `${promotion.code} — ${t('cart.promotionEligibleAnnounce')}`
        : t(promotionReasonKey(promotion.reasonCode))
      : promotionFailureKey
        ? t(promotionFailureKey)
        : '';

  return (
    <div className="flex flex-col h-full bg-card text-card-foreground rounded-3xl border border-border shadow-sm overflow-hidden">
      {/* Top Header: Order Type & Customer */}
      <div className="p-4 bg-muted/50 border-b border-border space-y-3 shrink-0">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShoppingBag className="w-5 h-5 text-primary" />
            <h3 className="font-bold text-sm text-foreground">{t('pos.cart')}</h3>
            <span className="px-2 py-0.5 rounded-full bg-primary/15 text-primary text-[11px] font-bold">
              {totals.itemCount}
            </span>
          </div>

          {cartItems.length > 0 && (
            <button
              type="button"
              onClick={clearCart}
              className="text-[11px] font-semibold text-destructive hover:underline transition-colors flex items-center gap-1"
              title="Shortcut: Shift + Delete"
            >
              <span>{t('cart.clear')}</span>
              <kbd className="px-1 py-0.2 rounded bg-destructive/10 border border-destructive/20 text-[9px] font-mono font-bold">
                ⇧Del
              </kbd>
            </button>
          )}
        </div>

        {/* Order Type Toggle (Dine-in / Takeaway) */}
        <div className="grid grid-cols-2 gap-1.5 p-1 bg-card rounded-xl border border-border text-xs font-semibold">
          {(['DINE_IN', 'TAKEAWAY'] as OrderType[]).map((type) => {
            const isSelected = orderType === type;
            return (
              <button
                key={type}
                type="button"
                onClick={() => setOrderType(type)}
                className={`flex items-center justify-center gap-1.5 py-1.5 rounded-lg transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                  isSelected ? 'bg-primary text-primary-foreground shadow-2xs font-bold' : 'text-muted-foreground hover:bg-muted'
                }`}
              >
                {type === 'DINE_IN' && <UtensilsCrossed className="w-3.5 h-3.5" />}
                {type === 'TAKEAWAY' && <TakeawayIcon className="w-3.5 h-3.5" />}
                <span className="text-[11px]">{t(`orderType.${type}`)}</span>
              </button>
            );
          })}
        </div>

        {/* Customer & Table Inputs */}
        <div className="grid grid-cols-2 gap-2">
          {orderType === 'DINE_IN' && (
            <div>
              <label className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block mb-0.5">
                {t('cart.table')}
              </label>
              <input
                type="text"
                value={tableNumber}
                onChange={(e) => setTableNumber(e.target.value)}
                placeholder="e.g. Table 04"
                className="w-full px-2.5 py-1.5 rounded-lg border border-border text-xs bg-card text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
              />
            </div>
          )}

          <div className={orderType === 'DINE_IN' ? '' : 'col-span-2'}>
            <label className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block mb-0.5">
              {t('cart.customer')}
            </label>
            <div className="relative">
              <input
                type="text"
                value={customer.name}
                onChange={(e) => setCustomer({ ...customer, name: e.target.value })}
                placeholder="Guest Name"
                className="w-full px-2.5 py-1.5 pl-7 rounded-lg border border-border text-xs bg-card text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
              />
              <User className="w-3.5 h-3.5 text-muted-foreground absolute left-2 top-2" />
            </div>
          </div>
        </div>
      </div>

      {/* Middle: Cart Line Items (Scrollable) */}
      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {cartError && (
          <div className="p-3 bg-destructive/15 text-destructive text-[11px] font-semibold rounded-xl border border-destructive/30">
            {cartError}
          </div>
        )}
        {cartItems.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center p-6 text-muted-foreground">
            <ShoppingBag className="w-12 h-12 stroke-1 mb-2 opacity-30" />
            <p className="font-bold text-sm text-foreground/80">{t('pos.emptyCart')}</p>
            <p className="text-xs text-muted-foreground mt-0.5">{t('pos.emptyCartDesc')}</p>
          </div>
        ) : (
          cartItems.map((item) => {
            const name = resolveText(item.productName);

            return (
              <div
                key={item.cartItemId}
                className="p-3 bg-muted/40 rounded-2xl border border-border space-y-2 hover:border-primary/40 transition-all"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h5 className="font-bold text-xs text-foreground leading-tight">{name}</h5>
                    {item.variantName && (
                      <p className="text-[10px] font-semibold text-foreground/70 leading-tight mt-0.5">
                        {item.variantName}
                      </p>
                    )}
                    <span className="text-[11px] font-semibold text-primary">
                      {formatCurrency(item.unitPrice, totals.currencyCode)}
                    </span>
                  </div>

                  <span className="font-bold text-xs text-foreground">
                    {formatCurrency(item.lineTotal, totals.currencyCode)}
                  </span>
                </div>

                {/* Customizations tags */}
                {item.customizations.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {item.customizations.map((c, i) => {
                      const text = resolveText(c.optionName);
                      const isSweetness = text.includes('%') || c.optionId.includes('sugar');
                      const isZeroSugar = text.includes('0%') || c.optionId.includes('sugar-0');

                      return (
                        <span
                          key={i}
                          className={`px-2 py-0.5 rounded-lg border text-[10px] font-medium transition-all ${
                            isZeroSugar
                              ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-800 dark:text-emerald-300 font-bold'
                              : isSweetness
                              ? 'bg-amber-500/15 border-amber-500/30 text-amber-900 dark:text-amber-300 font-semibold'
                              : 'bg-card border-border text-muted-foreground'
                          }`}
                        >
                          {text}
                          {c.priceDelta > 0 && ` (+${formatCurrency(c.priceDelta, totals.currencyCode)})`}
                        </span>
                      );
                    })}
                  </div>
                )}

                {item.customerNotes && (
                  <p className="text-[10px] italic text-amber-800 dark:text-amber-300 bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/20">
                    "{item.customerNotes}"
                  </p>
                )}

                {/* Quantity Controls & Delete */}
                <div className="flex items-center justify-between pt-1 border-t border-border">
                  <button
                    type="button"
                    onClick={() => removeCartItem(item.cartItemId)}
                    className="text-destructive hover:opacity-80 p-1 rounded-md transition-opacity"
                    title="Remove item"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => updateCartItemQuantity(item.cartItemId, -1)}
                      className="w-6 h-6 rounded-lg bg-card border border-border flex items-center justify-center text-foreground hover:bg-muted"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <span className="w-5 text-center font-bold text-xs text-foreground">{item.quantity}</span>
                    <button
                      type="button"
                      onClick={() => updateCartItemQuantity(item.cartItemId, 1)}
                      className="w-6 h-6 rounded-lg bg-card border border-border flex items-center justify-center text-foreground hover:bg-muted"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Bottom: Promotion quote & Totals Breakdown & Checkout Button */}
      <div className="p-4 bg-muted/50 border-t border-border space-y-3 shrink-0">
        {/* Promotion — advisory quote only; checkout revalidates and reserves
            server-side. No discount is ever computed or applied here. */}
        <div className="space-y-2">
          <label
            htmlFor="pos-promotion-code"
            className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1"
          >
            <Tag className="w-3 h-3" aria-hidden="true" />
            {t('cart.promotionTitle')}
          </label>
          <div className="flex gap-1.5">
            <input
              id="pos-promotion-code"
              type="text"
              value={promotionCode}
              onChange={(e) => setPromotionCode(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void applyPromotion(promotionCode);
                }
              }}
              placeholder={t('cart.promotionPlaceholder')}
              disabled={isPromotionLoading}
              aria-describedby="pos-promotion-hint pos-promotion-status"
              aria-invalid={promotion !== null && !promotion.eligible ? true : undefined}
              className="flex-1 min-w-0 min-h-9 px-2.5 py-1.5 rounded-lg border border-border text-xs uppercase bg-card text-foreground focus:outline-none focus:ring-1 focus:ring-ring disabled:opacity-60"
            />
            <button
              type="button"
              onClick={() => void applyPromotion(promotionCode)}
              disabled={!promotionCode.trim() || isPromotionLoading || cartItems.length === 0}
              aria-describedby="pos-promotion-hint pos-promotion-status"
              className="min-h-9 px-3 py-1.5 rounded-lg bg-primary text-primary-foreground text-[11px] font-bold disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {isPromotionLoading ? (
                <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
              ) : mustRevalidate ? (
                t('cart.promotionReapply')
              ) : (
                t('cart.applyPromo')
              )}
            </button>
            {promotion && (
              <button
                type="button"
                onClick={removePromotion}
                title={t('cart.promotionRemove')}
                aria-label={t('cart.promotionRemove')}
                className="min-h-9 min-w-9 px-2 py-1.5 rounded-lg border border-border text-muted-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
          <p id="pos-promotion-hint" className="sr-only">
            {t('cart.promotionApplyHint')}
          </p>
          <p id="pos-promotion-status" role="status" aria-live="polite" className="sr-only">
            {promotionAnnouncement}
          </p>

          {promotion && promotion.eligible && (
            <div
              className={`p-2.5 rounded-xl border text-[11px] space-y-1 ${
                promotion.stale
                  ? 'bg-amber-500/10 border-amber-500/30'
                  : 'bg-emerald-500/10 border-emerald-500/30'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-foreground truncate">{promotion.name ?? promotion.code}</span>
                <span className="font-mono text-[10px] text-muted-foreground">{promotion.code}</span>
              </div>
              <div className="flex items-center justify-between text-muted-foreground">
                <span>{t('cart.promotionEligibleSubtotal')}</span>
                <span>{formatCurrency(promotion.eligibleSubtotal, promotion.currencyCode)}</span>
              </div>
              <div className="flex items-center justify-between font-semibold text-emerald-700 dark:text-emerald-300">
                <span>
                  {t('cart.promotionDiscount')} · {t('cart.promotionAdvisory')}
                </span>
                <span>-{formatCurrency(promotion.discountAmount, promotion.currencyCode)}</span>
              </div>
              {promotion.stale && (
                <p className="flex items-start gap-1 pt-0.5 font-semibold text-amber-800 dark:text-amber-300">
                  <AlertTriangle className="w-3 h-3 mt-0.5 shrink-0" />
                  {t('cart.promotionStale')}
                </p>
              )}
            </div>
          )}

          {promotion && !promotion.eligible && (
            <p className="p-2 rounded-lg bg-destructive/10 border border-destructive/30 text-[11px] font-semibold text-destructive">
              {t(promotionReasonKey(promotion.reasonCode))}
            </p>
          )}

          {promotionFailureKey && (
            <p className="text-[11px] font-semibold text-destructive">{t(promotionFailureKey)}</p>
          )}
        </div>

        {/* Financial Breakdown */}
        <div className="space-y-1.5 text-xs pt-1 border-t border-border">
          <div className="flex items-center justify-between text-muted-foreground">
            <span>{t('cart.subtotal')}</span>
            <span>{formatCurrency(totals.subtotal, totals.currencyCode)}</span>
          </div>

          {(activePromotion || totals.discount > 0) && (
            <div className="flex items-center justify-between text-emerald-700 dark:text-emerald-300 font-semibold">
              <span>
                {t('cart.discount')}
                {activePromotion ? ` · ${t('cart.promotionAdvisory')}` : ''}
              </span>
              <span>
                -{formatCurrency(activePromotion ? activePromotion.discountAmount : totals.discount, totals.currencyCode)}
              </span>
            </div>
          )}

          {/* The backend cart is a PRE-TAX quote by design (tax is applied
              authoritatively at checkout, Checkpoint 3C). Showing a fabricated
              "(0%)" rate or a "$0.00" tax here would imply no tax is due while
              the server actually adds it at payment — so we state plainly that
              tax is finalized at checkout instead of inventing a number. */}
          <div className="flex items-center justify-between text-muted-foreground">
            <span>{t('cart.tax')}</span>
            <span className="text-[11px] italic">{t('cart.taxAtCheckout')}</span>
          </div>

          <div className="flex items-center justify-between text-sm font-black text-foreground pt-1.5 border-t border-border">
            <span>
              {activePromotion ? t('cart.promotionEstimatedTotal') : t('cart.total')}
            </span>
            <span className="text-base text-primary">
              {formatCurrency(
                activePromotion ? advisoryTotal(totals.total, activePromotion.discountAmount) : totals.total,
                totals.currencyCode,
              )}
            </span>
          </div>
          <p className="text-[10px] text-muted-foreground italic pt-0.5">
            {activePromotion ? t('cart.promotionEstimateNote') : t('cart.taxNoteAtCheckout')}
          </p>
        </div>

        {mustRevalidate && (
          <p id="pos-charge-hint" className="sr-only">
            {t('cart.promotionStale')}
          </p>
        )}
        {/* Proceed to Payment Action */}
        <button
          type="button"
          disabled={cartItems.length === 0 || isLoadingQuote || mustRevalidate}
          aria-describedby={mustRevalidate ? 'pos-charge-hint' : undefined}
          onClick={onProceedToPayment}
          className="w-full py-3 rounded-2xl bg-primary hover:bg-primary/90 text-primary-foreground font-bold text-sm shadow-md active:scale-98 transition-all flex items-center justify-between px-4 disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <div className="flex items-center gap-1.5">
            <kbd className="px-1.5 py-0.5 rounded bg-primary-foreground/20 text-primary-foreground text-[10px] font-mono font-bold">
              Space / F4
            </kbd>
            <span>{t('pos.charge')}</span>
          </div>

          {isLoadingQuote ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <span className="text-base font-black">
              {formatCurrency(
                activePromotion ? advisoryTotal(totals.total, activePromotion.discountAmount) : totals.total,
                totals.currencyCode,
              )}
            </span>
          )}
        </button>
      </div>
    </div>
  );
};
