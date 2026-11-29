import React, { useState, useEffect, useRef } from 'react';
import { usePOSCart } from '../../contexts/POSCartContext';
import { useStore } from '../../contexts/StoreContext';
import { useAuth } from '../../contexts/AuthContext';
import { useLocale } from '../../lib/i18n/locale-provider';
import { PaymentMethodType } from '../../types/payment';
import { orderApi, paymentApi } from '../../lib/api/api-client';
import { ApiError } from '../../lib/api/http';
import { idempotencyKey } from '../../lib/api/http';
import { toOrder, toReceipt } from '../../lib/api/adapters';
import { checkoutPromotionErrorKey } from '../../lib/cart/promotion';
import type { BackendConversionPreview, BackendOrder, BackendPayment } from '../../lib/api/backend-types';
import { Receipt } from '../../types/receipt';
import { Order } from '../../types/order';
import {
  X,
  Banknote,
  QrCode,
  CreditCard,
  Loader2,
  ArrowRight,
  AlertTriangle,
} from 'lucide-react';

interface PaymentModalProps {
  isOpen: boolean;
  onClose: () => void;
  onPaymentSuccess: (order: Order, receipt: Receipt) => void;
}

const DECIMAL_STRING_RE = /^\d{1,9}(\.\d{1,4})?$/;

/**
 * Backend-authoritative payment flow (Checkpoint 12).
 *
 * The client performs NO currency conversion, NO change computation and NO
 * rate arithmetic. It renders the server's total, asks the backend for a
 * tender-currency preview, sends the physical tender as a decimal STRING, and
 * treats the returned PaymentResponse (with its immutable conversion snapshot)
 * as the single truth for settlement, rate and change.
 */
export const PaymentModal: React.FC<PaymentModalProps> = ({ isOpen, onClose, onPaymentSuccess }) => {
  const { activeStore } = useStore();
  const { user } = useAuth();
  const { formatCurrency, t } = useLocale();
  const {
    cartId,
    cartItems,
    orderType,
    tableNumber,
    specialInstructions,
    totals,
    promotion,
    checkoutPromotionCode,
    invalidatePromotion,
    resetCart,
  } = usePOSCart();

  // A quote invalidated by a cart change must be re-applied before charging;
  // otherwise the order would silently settle without the expected discount.
  const promotionMustRevalidate = promotion?.eligible === true && promotion.stale;

  const [selectedMethod, setSelectedMethod] = useState<PaymentMethodType>('CASH');
  const [isProcessing, setIsProcessing] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  // Cash tender state — the amount is a decimal STRING end-to-end (no floats).
  const [tenderCurrency, setTenderCurrency] = useState<string>(activeStore.currencyCode);
  const [tenderInput, setTenderInput] = useState<string>('');

  // Server-provided conversion preview (display guidance only, never trusted).
  const [preview, setPreview] = useState<BackendConversionPreview | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState('');
  // True while the modal auto-finalizes the ticket (server checkout) on open.
  const [isCheckingOut, setIsCheckingOut] = useState(false);

  // Authoritative artifacts produced mid-flow and reused on safe retries.
  const [backendOrder, setBackendOrder] = useState<BackendOrder | null>(null);
  const [khqrPayment, setKhqrPayment] = useState<BackendPayment | null>(null);
  // Set when the settled rate differs from the previewed rate: the cashier must
  // review the backend's authoritative numbers before the ticket is closed.
  const [rateReview, setRateReview] = useState<{ preview: BackendConversionPreview; payment: BackendPayment } | null>(null);

  const checkoutKeyRef = useRef<string>('');
  const payKeyRef = useRef<string>('');
  // In-flight guard for the auto-finalize (checkout-on-open). It is a ref — NOT
  // derived state — so the finalize effect never re-runs (and never cancels its
  // own request) merely because the loading flag flips. `isCheckingOut` is kept
  // purely for the button/loader presentation and is always cleared on completion.
  const finalizingRef = useRef(false);

  const orderCurrency = backendOrder?.currencyCode ?? totals.currencyCode;
  const needsConversion = selectedMethod === 'CASH' && tenderCurrency !== orderCurrency;
  // Authoritative Amount Due: once the server has created the order, its
  // response is the single truth — it is the exact figure the cash payment
  // settles against. Before that resolves we optimistically show the server
  // cart subtotal, clearly labelled as finalizing. The client NEVER computes a
  // tax-inclusive total itself (Checkpoint 12).
  const dueAmount = backendOrder ? backendOrder.totalAmount : totals.total;
  const dueTax = backendOrder ? backendOrder.taxAmount : totals.tax;
  // Once the order exists its discount is authoritative; the cart/quote value
  // is only a pre-checkout estimate.
  const appliedDiscount = backendOrder ? backendOrder.discountAmount : totals.discount;
  const appliedPromotionCode = backendOrder?.promotionCode ?? checkoutPromotionCode ?? null;

  // Any cart mutation invalidates a previously created order AND its idempotency
  // key: a new ticket must be built from scratch. The applied promotion code is
  // part of the signature so applying/removing a code also starts a new ticket.
  const cartSignature = `${cartId ?? ''}|${totals.itemCount}|${totals.total}|${orderCurrency}|${checkoutPromotionCode ?? ''}`;
  const lastSignatureRef = useRef(cartSignature);
  useEffect(() => {
    if (lastSignatureRef.current !== cartSignature) {
      lastSignatureRef.current = cartSignature;
      setBackendOrder(null);
      setKhqrPayment(null);
      setRateReview(null);
      checkoutKeyRef.current = '';
      payKeyRef.current = '';
    }
  }, [cartSignature]);

  // Reset transient state whenever the modal closes.
  useEffect(() => {
    if (!isOpen) {
      // Closing only clears transient entry state. The created order, its
      // idempotency key and any pending KHQR are deliberately PRESERVED so that
      // reopening the same ticket re-uses the authoritative order instead of
      // checking out twice (the cart is already CHECKED_OUT → 409) or orphaning
      // a KHQR. They reset only when the cart contents change (signature
      // effect below) or after a successful payment (fresh cart → new signature).
      setErrorMessage('');
      setRateReview(null);
      setTenderInput('');
      setPreview(null);
      setSelectedMethod('CASH');
      setTenderCurrency(activeStore.currencyCode);
    }
  }, [isOpen, activeStore.currencyCode]);

  // Server-side conversion preview whenever the tender differs from the order currency.
  useEffect(() => {
    if (!isOpen || !needsConversion || !backendOrder || dueAmount <= 0 || !cartId) {
      setPreview(null);
      setPreviewError('');
      return;
    }
    let cancelled = false;
    setPreviewLoading(true);
    paymentApi
      .previewConversion({
        storeId: activeStore.id,
        sourceCurrency: orderCurrency,
        targetCurrency: tenderCurrency,
        amount: String(dueAmount),
      })
      .then((res) => {
        if (!cancelled) setPreview(res.data);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setPreview(null);
          setPreviewError(err instanceof Error ? err.message : 'Conversion preview unavailable.');
        }
      })
      .finally(() => {
        if (!cancelled) setPreviewLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, needsConversion, tenderCurrency, orderCurrency, backendOrder, dueAmount, cartId, activeStore.id]);

  const describeError = (err: unknown): string => {
    const promotionKey = checkoutPromotionErrorKey(err);
    if (promotionKey) {
      return t(promotionKey, 'The promotion could not be applied. Re-apply the code and try again.');
    }
    if (err instanceof ApiError) {
      switch (err.code) {
        case 'RATE_STALE':
          return t('payment.error.rateStale', 'The exchange rate changed. Re-preview the conversion and submit the tender again.');
        case 'CURRENCY_MISMATCH':
          return t('payment.error.currencyMismatch', 'This tender currency does not match the branch settlement currency.');
        case 'STORE_MISMATCH':
          return t('payment.error.storeMismatch', 'This order belongs to a different branch.');
        case 'PRICE_CHANGED':
          return t('payment.error.priceChanged', 'A menu price changed. Remove and re-add the affected item.');
        case 'INSUFFICIENT_TENDER':
          return t('payment.error.insufficient', 'The tender does not cover the settlement total.');
        case 'FORBIDDEN':
          return t('payment.error.forbidden', 'Your account is not permitted to perform this payment.');
        default:
          return `${err.code}: ${err.message}`;
      }
    }
    return err instanceof Error ? err.message : 'Payment processing error.';
  };

  /** Surface a failure and invalidate a rejected promotion quote. */
  const reportError = (err: unknown) => {
    if (checkoutPromotionErrorKey(err)) invalidatePromotion();
    setErrorMessage(describeError(err));
  };

  /** Step 1 — server checkout, reused across safe retries via the stable key. */
  const ensureOrder = async (): Promise<BackendOrder> => {
    if (backendOrder) return backendOrder;
    if (!cartId) throw new Error(t('payment.error.noCart', 'The server cart is not ready yet.'));
    if (promotionMustRevalidate) throw new Error(t('cart.promotionStale'));
    if (!checkoutKeyRef.current) checkoutKeyRef.current = idempotencyKey();
    const fulfillmentType = orderType === 'TAKEAWAY' ? 'PICKUP' : 'DINE_IN';
    const res = await orderApi.checkout(
      {
        cartId,
        fulfillmentType,
        specialInstructions: specialInstructions || undefined,
        promotionCode: checkoutPromotionCode ?? undefined,
      },
      checkoutKeyRef.current,
    );
    setBackendOrder(res.data);
    return res.data;
  };

  // Entering the payment step finalizes the ticket on the server (Checkpoint 12
  // step 1: "load real order total and currency"). Checkout is idempotent and
  // its result is cached in `backendOrder`, so the Amount Due shown below is the
  // authoritative, tax-inclusive server total — the cart's pre-tax subtotal is
  // never presented as the final amount, and nothing is computed client-side.
  useEffect(() => {
    if (!isOpen || backendOrder) return;
    if (!cartId || cartItems.length === 0) return;
    if (finalizingRef.current) return;
    finalizingRef.current = true;
    setIsCheckingOut(true);
    setErrorMessage('');
    ensureOrder()
      .catch((err) => reportError(err))
      .finally(() => {
        // Always release both flags: clearing them even if the modal closed
        // mid-flight is harmless and prevents a stuck "Finalizing…" loader on
        // the NEXT ticket (the signature effect resets backendOrder but must not
        // inherit a stale isCheckingOut/finalizing pair).
        finalizingRef.current = false;
        setIsCheckingOut(false);
      });
    // ensureOrder/describeError are redefined each render; only the gate deps
    // below meaningfully drive this one-shot finalize. isCheckingOut is
    // deliberately excluded (see finalizingRef) so the effect cannot cancel and
    // then leak its own loading flag.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, backendOrder, cartId, cartItems.length]);

  if (!isOpen) return null;

  const finishWithPayment = async (order: BackendOrder, payment: BackendPayment) => {
    // If we showed a preview rate and the backend settled on a different rate,
    // the cashier must acknowledge the authoritative numbers before closing.
    if (
      payment.conversion &&
      preview &&
      preview.exchangeRateId &&
      payment.conversion.appliedExchangeRate != null &&
      payment.conversion.appliedExchangeRate !== preview.appliedRate
    ) {
      setRateReview({ preview, payment });
      setIsProcessing(false);
      return;
    }
    await commitSuccess(order, payment);
  };

  const commitSuccess = async (order: BackendOrder, payment: BackendPayment) => {
    const uiOrder = toOrder(order, {
      store: activeStore,
      cashierName: user?.name ?? '',
      orderType,
      tableNumber: orderType === 'DINE_IN' ? tableNumber : undefined,
    });
    const receipt = toReceipt(order, payment, {
      store: activeStore,
      cashierName: user?.name ?? '',
      orderType,
      tableNumber: orderType === 'DINE_IN' ? tableNumber : undefined,
    });
    await resetCart();
    onPaymentSuccess(uiOrder, receipt);
  };

  const handleExecutePayment = async () => {
    setIsProcessing(true);
    setErrorMessage('');
    try {
      const order = await ensureOrder();

      if (selectedMethod === 'CASH') {
        const amount = tenderInput.trim();
        if (!DECIMAL_STRING_RE.test(amount)) {
          throw new Error(t('payment.error.tenderFormat', 'Enter the physical cash amount as a plain decimal number.'));
        }
        if (!payKeyRef.current) payKeyRef.current = idempotencyKey();
        const payRes = await paymentApi.processCash(
          {
            orderId: order.orderId,
            storeId: activeStore.id,
            amountReceived: amount,
            tenderCurrency,
          },
          payKeyRef.current,
        );
        await finishWithPayment(order, payRes.data);
        return;
      }

      if (selectedMethod === 'KHQR') {
        if (!khqrPayment) {
          if (!payKeyRef.current) payKeyRef.current = idempotencyKey();
          const res = await paymentApi.createKhqr(order.orderId, payKeyRef.current);
          setKhqrPayment(res.data);
          setIsProcessing(false);
          return; // wait for the customer to scan; Confirm below verifies
        }
        const verifyRes = await paymentApi.verifyKhqr(khqrPayment.paymentId);
        if (verifyRes.data.status !== 'PAID' && verifyRes.data.status !== 'SUCCESS') {
          setErrorMessage(t('payment.error.khqrPending', 'Payment not detected yet. Ask the customer to complete the scan, then confirm again.'));
          setIsProcessing(false);
          return;
        }
        await finishWithPayment(order, verifyRes.data);
        return;
      }

      throw new Error(
        t('payment.error.cardGap', 'Card payment is not available right now. Settle this order with CASH or KHQR.'),
      );
    } catch (err) {
      reportError(err);
    } finally {
      setIsProcessing(false);
    }
  };

  const confirmReviewedPayment = async () => {
    if (!rateReview || !backendOrder) return;
    setIsProcessing(true);
    try {
      await commitSuccess(backendOrder, rateReview.payment);
    } catch (err) {
      reportError(err);
    } finally {
      setIsProcessing(false);
    }
  };

  /** Exact-tender preset: the server's own target amount, never client math.
   *  For same-currency cash it is only offered once the order is confirmed, so
   *  an "Exact" preset can never suggest the pre-tax subtotal. */
  const exactTenderString = needsConversion
    ? preview
      ? String(preview.targetAmount)
      : ''
    : backendOrder
      ? String(dueAmount)
      : '';

  const tenderPresets: Array<{ label: string; value: string; currency: string }> = [
    ...(exactTenderString ? [{ label: `Exact ${exactTenderString}`, value: exactTenderString, currency: tenderCurrency }] : []),
    ...(tenderCurrency === 'USD'
      ? [5, 10, 20, 50, 100].map((v) => ({ label: `$${v}`, value: String(v), currency: 'USD' }))
      : [10000, 20000, 50000, 100000].map((v) => ({ label: `៛${v.toLocaleString()}`, value: String(v), currency: tenderCurrency }))),
  ];

  const cashHelper = needsConversion
    ? previewLoading
      ? t('payment.previewLoading', 'Requesting the official conversion preview from the server…')
      : previewError
        ? `${t('payment.previewFailed', 'Conversion preview failed')}: ${previewError}`
        : preview
          ? t('payment.previewHint', 'Expected tender below is computed by the server from its active rate — guidance only, the settlement uses the rate applied at payment.')
          : ''
    : t('payment.sameCurrency', 'Tender matches the branch currency — the backend settles 1:1 with no conversion.');

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="w-full max-w-2xl bg-card text-card-foreground rounded-3xl shadow-2xl border border-border overflow-hidden flex flex-col max-h-[92vh]">
        {/* Top Header */}
        <div className="p-5 bg-muted/60 border-b border-border flex items-center justify-between shrink-0">
          <div>
            <h3 className="font-bold text-lg text-foreground">{t('pos.payment')}</h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              {cartItems.length} items • {t(`orderType.${orderType}`)} • {backendOrder ? t('payment.orderCreated', 'Order') + ` ${backendOrder.orderNumber}` : t('payment.orderPending', 'Order created at payment')}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Rate-review gate: backend settled on a different rate than previewed */}
        {rateReview && (
          <div className="p-5 bg-amber-500/15 border-b border-amber-500/30 space-y-2 shrink-0">
            <div className="flex items-center gap-2 text-amber-800 dark:text-amber-300 font-bold text-sm">
              <AlertTriangle className="w-4 h-4" />
              {t('payment.rateChangedTitle', 'Exchange rate changed during payment')}
            </div>
            <p className="text-xs text-amber-900 dark:text-amber-200">
              {t('payment.rateChangedBody', 'The preview showed one rate; the backend settled with another. The numbers below are the server-authoritative settlement — review them with the cashier before closing the ticket.')}
            </p>
            <div className="text-xs font-mono bg-card border border-border rounded-xl p-3 space-y-1">
              <p>{t('payment.previewedRate', 'Previewed rate')}: {rateReview.preview.appliedRate} ({rateReview.preview.baseCurrency}→{rateReview.preview.quoteCurrency})</p>
              <p>{t('payment.appliedRate', 'Applied rate')}: {rateReview.payment.conversion?.appliedExchangeRate} ({rateReview.payment.conversion?.rateBaseCurrency}→{rateReview.payment.conversion?.rateQuoteCurrency}{rateReview.payment.conversion?.exchangeRateInverted ? ' ⨅ inverted' : ''})</p>
              <p>{t('payment.settlementReceived', 'Settlement received')}: {formatCurrency(rateReview.payment.conversion?.settlementAmountReceived ?? 0, orderCurrency)}</p>
              <p>{t('payment.changeInTender', 'Change in tender')}: {formatCurrency(rateReview.payment.conversion?.tenderChangeAmount ?? 0, rateReview.payment.conversion?.tenderCurrency ?? tenderCurrency)}</p>
              <p>{t('payment.changeInSettlement', 'Change in settlement')}: {formatCurrency(rateReview.payment.conversion?.settlementChangeAmount ?? 0, orderCurrency)}</p>
            </div>
            <button
              type="button"
              onClick={confirmReviewedPayment}
              disabled={isProcessing}
              className="w-full py-2.5 rounded-xl bg-amber-600 text-white font-bold text-xs hover:bg-amber-700 disabled:opacity-50"
            >
              {isProcessing ? <Loader2 className="w-4 h-4 animate-spin mx-auto" /> : t('payment.acceptBackend', 'Accept backend settlement & complete')}
            </button>
          </div>
        )}

        {/* Content Body */}
        <div className="p-6 overflow-y-auto space-y-6 flex-1">
          {/* Total Amount Card — the authoritative server order total once the
              ticket is finalized; the pre-tax cart subtotal only while opening. */}
          <div className="p-5 bg-primary text-primary-foreground rounded-2xl flex items-center justify-between shadow-md">
            <div>
              <span className="text-xs text-primary-foreground/80 uppercase font-bold tracking-wider block">
                {t('payment.amountDue')}
              </span>
              <div className="flex items-baseline gap-2 mt-0.5">
                {isCheckingOut && !backendOrder ? (
                  <span className="text-base font-bold flex items-center gap-2">
                    <Loader2 className="w-4 h-4 animate-spin" /> {t('payment.finalizing')}
                  </span>
                ) : (
                  <>
                    <span className="text-3xl font-black">{formatCurrency(dueAmount, orderCurrency)}</span>
                    <span className="text-xs text-primary-foreground/70 font-mono">{orderCurrency}</span>
                  </>
                )}
              </div>
              {backendOrder && (
                <p className="text-[10px] text-primary-foreground/70 mt-1">
                  {t('payment.orderConfirmed')} {backendOrder.orderNumber}
                </p>
              )}
              {appliedPromotionCode && (
                <p className="text-[10px] text-primary-foreground/70 mt-0.5 font-mono">{appliedPromotionCode}</p>
              )}
            </div>
            <div className="text-right text-xs text-primary-foreground/80">
              <p>
                {t('cart.tax')}: {formatCurrency(dueTax, orderCurrency)}
              </p>
              {appliedDiscount > 0 && (
                <p className="text-emerald-300">-{formatCurrency(appliedDiscount, orderCurrency)}</p>
              )}
            </div>
          </div>

          {/* Payment Method Selector */}
          <div className="grid grid-cols-3 gap-3">
            {[
              { id: 'CASH', label: t('payment.cash'), icon: <Banknote className="w-5 h-5" /> },
              { id: 'KHQR', label: t('payment.khqr'), icon: <QrCode className="w-5 h-5" /> },
              { id: 'CARD', label: t('payment.card'), icon: <CreditCard className="w-5 h-5" /> },
            ].map((method) => {
              const isSelected = selectedMethod === method.id;
              return (
                <button
                  key={method.id}
                  type="button"
                  onClick={() => setSelectedMethod(method.id as PaymentMethodType)}
                  className={`flex flex-col items-center justify-center p-3.5 rounded-2xl border text-xs font-bold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                    isSelected
                      ? 'border-primary bg-primary/15 text-foreground ring-2 ring-primary/40 shadow-xs'
                      : 'border-border bg-card hover:bg-muted text-muted-foreground'
                  }`}
                >
                  <div className={isSelected ? 'text-primary' : 'text-muted-foreground'}>{method.icon}</div>
                  <span className="mt-1.5">{method.label}</span>
                </button>
              );
            })}
          </div>

          {/* CASH METHOD VIEW */}
          {selectedMethod === 'CASH' && (
            <div className="space-y-4 p-4 bg-muted/40 rounded-2xl border border-border">
              <div>
                <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground block mb-1">
                  {t('payment.tenderCurrency', 'Tender currency')}
                </label>
                <div className="flex rounded-xl bg-card border border-border p-1 text-xs font-bold w-fit">
                  {Array.from(new Set([orderCurrency, 'USD', 'KHR'])).map((code) => (
                    <button
                      key={code}
                      type="button"
                      onClick={() => setTenderCurrency(code)}
                      className={`px-3 py-1.5 rounded-lg transition-all ${
                        tenderCurrency === code ? 'bg-primary text-primary-foreground' : 'text-muted-foreground'
                      }`}
                    >
                      {code}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground block mb-1">
                  {t('payment.tenderAmount')} ({tenderCurrency})
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={tenderInput}
                  onChange={(e) => setTenderInput(e.target.value)}
                  placeholder={exactTenderString || '0.00'}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-border font-bold text-base bg-card text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                />
                <p className="text-[10px] text-muted-foreground mt-1.5 leading-relaxed">{cashHelper}</p>
                {needsConversion && preview && (
                  <div className="mt-2 p-2.5 rounded-lg bg-card border border-border text-[11px] font-mono space-y-0.5 text-muted-foreground">
                    <p>
                      {t('payment.expectedTender', 'Expected tender (server)')}: <span className="text-foreground font-bold">{formatCurrency(preview.targetAmount, preview.targetCurrency)}</span>
                    </p>
                    <p>
                      {t('payment.serverRate', 'Server rate')}: {preview.appliedRate} ({preview.baseCurrency}→{preview.quoteCurrency}{preview.inversionUsed ? ' · inverted' : ''} · {preview.rateSource})
                    </p>
                    <p>
                      {t('payment.roundingRule', 'Rounding')}: {preview.roundingMode} @ {preview.targetScale} {t('payment.decimals', 'decimals')}
                    </p>
                    <p className="italic">{t('payment.previewEstimate', 'This is an estimate — final settlement uses the rate applied by the backend at payment time.')}</p>
                  </div>
                )}
              </div>

              {/* Quick tender suggestions (literal physical denominations) */}
              <div>
                <span className="text-[11px] font-semibold text-muted-foreground block mb-1.5">
                  {t('payment.quickTender', 'Quick Tender Presets:')}
                </span>
                <div className="flex flex-wrap gap-2">
                  {tenderPresets.map((preset) => (
                    <button
                      key={`${preset.currency}-${preset.value}`}
                      type="button"
                      onClick={() => {
                        setTenderCurrency(preset.currency);
                        setTenderInput(preset.value);
                      }}
                      className="px-3 py-1.5 rounded-xl bg-card border border-border text-xs font-bold hover:border-primary text-foreground"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Change is computed ONLY by the backend at settlement; the POS
                  deliberately shows no client-computed change here. */}
              <div className="p-3 bg-card rounded-xl border border-border flex items-start gap-2 text-[11px] text-muted-foreground">
                <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0 text-primary" />
                <span>
                  {t(
                    'payment.changeNotice',
                    'Change and settlement are calculated by the server when the payment is recorded and printed on the receipt exactly as settled.',
                  )}
                </span>
              </div>
            </div>
          )}

          {/* KHQR METHOD VIEW */}
          {selectedMethod === 'KHQR' && (
            <div className="p-6 bg-muted/40 rounded-2xl border border-border flex flex-col items-center justify-center text-center space-y-4">
              <div className="relative p-4 bg-card rounded-2xl border border-border shadow-sm">
                <div className="w-48 h-48 bg-stone-900 rounded-xl p-3 flex flex-col items-center justify-center text-white relative">
                  <QrCode className="w-36 h-36 text-white" />
                  <div className="absolute inset-0 flex items-center justify-center">
                    <div className="w-10 h-10 rounded-lg bg-red-600 border-2 border-white flex items-center justify-center text-white font-black text-xs">
                      KHQR
                    </div>
                  </div>
                </div>
              </div>
              {khqrPayment ? (
                <div className="space-y-2 w-full max-w-sm">
                  <p className="text-xs font-bold text-foreground">
                    {t('payment.khqrCreated', 'KHQR created by the server for')} {formatCurrency(khqrPayment.amount, khqrPayment.currencyCode)}
                  </p>
                  {khqrPayment.expiresAt && (
                    <p className="text-[11px] text-muted-foreground">
                      {t('payment.khqrExpires', 'Expires at')}: {khqrPayment.expiresAt}
                    </p>
                  )}
                  <p className="text-[10px] font-mono bg-card border border-border rounded-lg p-2 break-all text-muted-foreground max-h-20 overflow-y-auto">
                    {khqrPayment.qrPayload}
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    {t('payment.khqrScan', 'Customer scans with any Bakong-enabled banking app, then press Confirm to verify with the server.')}
                  </p>
                </div>
              ) : (
                <p className="text-xs text-muted-foreground max-w-xs">
                  {t('payment.khqrIdle', 'Press the payment button to create the KHQR through the backend, then have the customer scan it.')}
                </p>
              )}
            </div>
          )}

          {/* CARD METHOD VIEW — honest gap, not a fake terminal */}
          {selectedMethod === 'CARD' && (
            <div className="p-6 bg-muted/40 rounded-2xl border border-border text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-amber-500/20 text-amber-600 flex items-center justify-center mx-auto">
                <CreditCard className="w-6 h-6" />
              </div>
              <div>
                <h4 className="font-bold text-sm text-foreground">{t('payment.cardUnavailable')}</h4>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {t('payment.cardGapBody', 'Card payment is not available right now. Settle this order with CASH or KHQR.')}
                </p>
              </div>
            </div>
          )}

          {errorMessage && (
            <div className="p-3 bg-destructive/15 text-destructive text-xs font-semibold rounded-xl border border-destructive/30">
              {errorMessage}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="p-5 bg-muted/60 border-t border-border flex items-center justify-between shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl text-xs font-semibold text-muted-foreground hover:bg-muted"
          >
            {t('action.cancel')}
          </button>

          <button
            type="button"
            disabled={isProcessing || selectedMethod === 'CARD' || (selectedMethod === 'CASH' && !tenderInput.trim())}
            onClick={handleExecutePayment}
            className="flex items-center gap-2 px-8 py-3 rounded-2xl bg-primary hover:bg-primary/90 text-primary-foreground font-bold text-sm shadow-md active:scale-98 transition-all disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {isProcessing ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <>
                <span>
                  {selectedMethod === 'KHQR' && khqrPayment
                    ? t('payment.confirmKhqr', 'Confirm KHQR payment')
                    : t('payment.completePayment')}
                </span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
