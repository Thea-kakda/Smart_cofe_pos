import React from 'react';
import { Receipt } from '../../types/receipt';
import { useLocale } from '../../lib/i18n/locale-provider';
import { Printer, Check, X, Coffee } from 'lucide-react';

interface ReceiptModalProps {
  receipt: Receipt | null;
  onClose: () => void;
}

export const ReceiptModal: React.FC<ReceiptModalProps> = ({ receipt, onClose }) => {
  const { resolveText, formatCurrency, formatDateTime, t } = useLocale();

  if (!receipt) return null;

  const storeName = resolveText(receipt.storeName);
  const storeAddress = resolveText(receipt.storeAddress);
  const storeHeader = receipt.headerMessage ? resolveText(receipt.headerMessage) : '';
  const storeFooter = receipt.footerMessage ? resolveText(receipt.footerMessage) : '';

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="w-full max-w-md bg-card text-card-foreground rounded-3xl shadow-2xl border border-border overflow-hidden flex flex-col max-h-[92vh]">
        {/* Top Control Bar */}
        <div className="p-4 bg-muted/60 border-b border-border flex items-center justify-between shrink-0 print:hidden">
          <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400 text-xs font-bold">
            <div className="w-6 h-6 rounded-full bg-emerald-500/20 flex items-center justify-center">
              <Check className="w-3.5 h-3.5" />
            </div>
            <span>{t('receipt.paymentConfirmed')}</span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-primary text-primary-foreground text-xs font-bold hover:bg-primary/90 shadow-xs active:scale-95 transition-all"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{t('receipt.printReceipt')}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-xl text-muted-foreground hover:text-foreground hover:bg-muted"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* 80mm Thermal Receipt Canvas */}
        <div className="p-6 overflow-y-auto bg-muted/30 flex-1 flex justify-center print:p-0 print:bg-white">
          <div
            id="thermal-receipt"
            className="w-full max-w-[320px] bg-white p-5 rounded-xl shadow-xs border border-stone-200 font-mono text-xs text-stone-900 space-y-3 print:border-none print:shadow-none print:p-0 print:w-full"
          >
            {/* Header */}
            <div className="text-center space-y-1 pb-2 border-b border-dashed border-stone-300">
              <div className="w-8 h-8 rounded-full bg-stone-900 text-white flex items-center justify-center mx-auto mb-1">
                <Coffee className="w-4 h-4" />
              </div>
              <h3 className="font-bold text-sm text-stone-900 uppercase font-sans tracking-wider">{storeName}</h3>
              <p className="text-[10px] text-stone-600">{storeAddress}</p>
              <p className="text-[10px] text-stone-600">Tel: {receipt.storePhone}</p>
              {storeHeader && <p className="text-[10px] italic text-stone-500 mt-1">{storeHeader}</p>}
            </div>

            {/* Receipt & Order Metadata */}
            <div className="text-[11px] space-y-0.5 text-stone-700 pb-2 border-b border-dashed border-stone-300">
              <div className="flex justify-between">
                <span>Receipt #:</span>
                <span className="font-bold">{receipt.receiptNumber}</span>
              </div>
              <div className="flex justify-between">
                <span>Order #:</span>
                <span className="font-bold text-base text-stone-900 font-sans">{receipt.orderNumber}</span>
              </div>
              <div className="flex justify-between">
                <span>Date:</span>
                <span>{formatDateTime(receipt.issuedAt)}</span>
              </div>
              <div className="flex justify-between">
                <span>Cashier:</span>
                <span>{receipt.cashierName}</span>
              </div>
              <div className="flex justify-between">
                <span>Type:</span>
                <span className="font-bold uppercase font-sans">{t(`orderType.${receipt.orderType}`)}</span>
              </div>
              {receipt.tableNumber && (
                <div className="flex justify-between">
                  <span>Table:</span>
                  <span className="font-bold">{receipt.tableNumber}</span>
                </div>
              )}
            </div>

            {/* Line Items */}
            <div className="space-y-2 pb-2 border-b border-dashed border-stone-300">
              {receipt.items.map((item, idx) => {
                const name = resolveText(item.name);
                return (
                  <div key={idx} className="space-y-0.5">
                    <div className="flex justify-between items-start">
                      <span className="flex-1 pr-2">
                        {item.quantity}x {name}
                      </span>
                      <span className="font-bold">{formatCurrency(item.lineTotal, receipt.currencyCode)}</span>
                    </div>

                    {item.customizations && item.customizations.length > 0 && (
                      <div className="text-[10px] text-stone-500 pl-4 space-y-0.2">
                        {item.customizations.map((c, ci) => (
                          <div key={ci}>• {resolveText(c.optionName)}</div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
              <p className="text-[9px] text-stone-400 pt-1">Line amounts include applicable tax.</p>
            </div>

            {/* Financial Totals */}
            <div className="space-y-1 text-[11px] pb-2 border-b border-dashed border-stone-300">
              <div className="flex justify-between">
                <span>Subtotal:</span>
                <span>{formatCurrency(receipt.subtotal, receipt.currencyCode)}</span>
              </div>

              {receipt.discount > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>Discount ({receipt.promotionCode}):</span>
                  <span>-{formatCurrency(receipt.discount, receipt.currencyCode)}</span>
                </div>
              )}

              <div className="flex justify-between">
                <span>{t('receipt.tax')}</span>
                <span>{formatCurrency(receipt.taxAmount, receipt.currencyCode)}</span>
              </div>

              <div className="flex justify-between text-sm font-bold pt-1 border-t border-stone-300 text-stone-900">
                <span>TOTAL ({receipt.currencyCode}):</span>
                <span className="text-base">{formatCurrency(receipt.total, receipt.currencyCode)}</span>
              </div>

              {/* Secondary figure only when the server actually applied a
                  cross-currency conversion. The settled settlement-currency amount
                  and applied rate come straight from the immutable payment snapshot
                  — the POS never multiplies by a rate itself (Checkpoint 12). */}
              {receipt.cashTender &&
                receipt.cashTender.currencyCode !== receipt.currencyCode &&
                receipt.cashTender.tenderInStoreCurrency != null && (
                  <div className="flex justify-between text-[11px] text-stone-600">
                    <span>
                      Rate {receipt.cashTender.exchangeRate} {receipt.cashTender.currencyCode}/{receipt.currencyCode}
                    </span>
                    <span className="font-bold">
                      {formatCurrency(receipt.cashTender.tenderInStoreCurrency, receipt.currencyCode)}
                    </span>
                  </div>
                )}
            </div>

            {/* Payment Details */}
            <div className="space-y-0.5 text-[11px] text-stone-700 pb-2 border-b border-dashed border-stone-300">
              <div className="flex justify-between font-bold">
                <span>Payment Method:</span>
                <span>{receipt.paymentMethod}</span>
              </div>

              {receipt.cashTender && (
                <>
                  <div className="flex justify-between">
                    <span>{t('receipt.tendered')} ({receipt.cashTender.currencyCode}):</span>
                    <span>
                      {formatCurrency(receipt.cashTender.amountTendered ?? 0, receipt.cashTender.currencyCode)}
                    </span>
                  </div>
                  <div className="flex justify-between font-bold text-emerald-700">
                    <span>{t('receipt.change')}:</span>
                    {/* Physical change is the amount the server returned in the
                        tender currency. The settlement-currency equivalent is shown
                        alongside only when tender and settlement currencies differ —
                        both values come from the payment snapshot, never a client
                        conversion (Checkpoint 12). */}
                    <span>
                      {formatCurrency(
                        receipt.cashTender.changeDueTenderCurrency ?? 0,
                        receipt.cashTender.currencyCode,
                      )}
                      {receipt.cashTender.currencyCode !== receipt.currencyCode && (
                        <>
                          {' '}
                          ({formatCurrency(receipt.cashTender.changeDueStoreCurrency ?? 0, receipt.currencyCode)})
                        </>
                      )}
                    </span>
                  </div>
                </>
              )}
            </div>

            {/* Footer barcode & message */}
            <div className="text-center space-y-1.5 pt-1 text-[10px] text-stone-600">
              {storeFooter && <p className="italic">{storeFooter}</p>}
              <p className="font-bold">THANK YOU / អរគុណ / CẢM ƠN / TERIMA KASIH</p>
              <div className="font-mono text-[9px] tracking-widest text-stone-400">||| |||| ||| ||||||| |||| |||</div>
              <p className="text-[9px] text-stone-400">SMART Coffee POS v1.0.0</p>
            </div>
          </div>
        </div>

        {/* Bottom Done Action */}
        <div className="p-4 bg-muted/60 border-t border-border flex items-center justify-end shrink-0 print:hidden">
          <button
            type="button"
            onClick={onClose}
            className="px-6 py-2.5 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground font-bold text-xs shadow-xs"
          >
            {t('action.done')}
          </button>
        </div>
      </div>
    </div>
  );
};
