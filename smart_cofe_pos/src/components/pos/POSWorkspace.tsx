import React, { useState, useEffect, useRef } from 'react';
import { Category, CustomizationGroup, GroupAvailability, Product, ProductDetails, ProductVariant } from '../../types/product';
import { productApi } from '../../lib/api/api-client';
import type { ProductDetailsBundle } from '../../lib/api/adapters';
import { applyAvailability } from '../../lib/cart/product-selection';
import { useStore } from '../../contexts/StoreContext';
import { usePOSCart } from '../../contexts/POSCartContext';
import { useLocale } from '../../lib/i18n/locale-provider';
import { CategoryFilter } from './CategoryFilter';
import { ProductCard } from './ProductCard';
import { CustomizationAddParams, ProductCustomizationModal } from './ProductCustomizationModal';
import { CartPanel } from './CartPanel';
import { PaymentModal } from './PaymentModal';
import { ReceiptModal } from './ReceiptModal';
import { POSShortcutsModal } from './POSShortcutsModal';
import { Receipt } from '../../types/receipt';
import { Order } from '../../types/order';
import { EmptyState, LoadingSkeleton } from '../common/EmptyState';
import { Search, ShoppingBag, X, Keyboard, Sparkles } from 'lucide-react';

/**
 * THE product-click bug location, exported so the regression test
 * (src/tests/pos-customization-flow.test.ts) can drive the REAL handler with
 * captured state setters instead of a copy of the logic.
 *
 * A grid ProductCard hands over the LIST item only as the lookup identifier:
 * customization groups (and the authoritative store-override price) come from
 * GET product-details, and the modal MUST be opened with `res.data.product`
 * (ProductDetails). Handing it the grid product would render zero groups — the
 * list mapping intentionally has no customizationGroupIds — skip required
 * validation, and let the server reject a customization-less item with HTTP 400
 * "Required customization is missing". See types/product.ts for the contract.
 */
export interface GridProductSelectionDeps {
  storeId: string;
  fetchDetails: (storeId: string, productId: string) => Promise<{ data: ProductDetailsBundle }>;
  setCustomizingProduct: (product: ProductDetails) => void;
  setSelectedProductGroups: (groups: CustomizationGroup[]) => void;
  /** Slice 4B: variant + optionAvailability projections carried to the modal. */
  setSelectedProductVariants: (variants: ProductVariant[]) => void;
  setSelectedOptionAvailability: (availability: GroupAvailability[]) => void;
  /** Slice 4B: the clicked grid id, kept so the modal can guard the ID match. */
  setClickedProductId: (productId: string) => void;
  addToCart: (params: CustomizationAddParams) => Promise<unknown>;
  setCatalogError: (message: string) => void;
  /** Localizes the pre-open guard messages; defaults to the stable wire strings. */
  translate?: (key: string, fallback?: string) => string;
}

export async function selectGridProduct(
  product: Product,
  deps: GridProductSelectionDeps,
): Promise<void> {
  const t = deps.translate ?? ((_key: string, fallback?: string) => fallback ?? '');
  try {
    const res = await deps.fetchDetails(deps.storeId, product.id);
    const bundle = res.data;
    // §4 ID match: the details product MUST be the item that was clicked. A
    // mismatch is a raced/stale fetch — refusing beats configuring the wrong
    // product, so nothing opens, nothing is added, and the cashier retries.
    if (bundle.product.id !== product.id) {
      deps.setCatalogError(t('pos.custom.fetchFailed'));
      return;
    }
    // §4 sellability guard driven ONLY by the backend verdict — never by name
    // sniffing or a locally recomputed stock figure. Reason codes are stable
    // contract strings; map them through the frozen pos.reason.* namespace.
    if (bundle.product.orderable === false) {
      const codes = bundle.product.reasonCodes ?? [];
      const reasons = codes.map((c) => t(`pos.reason.${c}`, c)).filter(Boolean).join(', ');
      deps.setCatalogError(
        reasons ? `${t('pos.custom.notOrderable')}: ${reasons}` : t('pos.custom.notOrderable'),
      );
      return;
    }
    deps.setClickedProductId(product.id);
    deps.setSelectedProductVariants(bundle.variants);
    deps.setSelectedOptionAvailability(bundle.optionAvailability);
    const groups = applyAvailability(
      bundle.customizationGroups.filter((g) => bundle.product.customizationGroupIds.includes(g.id)),
      bundle.optionAvailability,
    );
    // Customizations, variants (and the authoritative price) come from server
    // product details. Only open the modal when the backend actually defines
    // groups OR variants — a variant product must never be added blindly.
    if (groups.length > 0 || bundle.variants.length > 0) {
      deps.setSelectedProductGroups(groups);
      // Pass the DETAILS product, not the grid list product: only the details
      // mapping carries customizationGroupIds (the list adapter leaves them
      // empty). The modal filters groups by product.customizationGroupIds, so
      // the list product would render zero groups, skip required-selection
      // validation, and POST the item with no customizations — which the
      // server rejects with "Required customization is missing" (HTTP 400).
      deps.setCustomizingProduct(bundle.product);
    } else {
      deps.setSelectedProductGroups([]);
      await deps.addToCart({
        product: bundle.product,
        quantity: 1,
        selectedOptions: [],
        customizationGroups: [],
        variantId: null,
      });
    }
  } catch (err) {
    // Details failed: keep the modal CLOSED (never open it with the incomplete
    // list product), never call addToCart, and surface an actionable message —
    // the cashier can simply retry the click.
    deps.setCatalogError(err instanceof Error ? err.message : t('pos.custom.fetchFailed'));
  }
}

export const POSWorkspace: React.FC = () => {
  const { activeStore } = useStore();
  const { resolveText, t } = useLocale();
  const {
    addToCart,
    totals,
    cartItems,
    cartError,
    promotion,
    orderType,
    setOrderType,
    updateCartItemQuantity,
    clearCart,
  } = usePOSCart();

  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  // Customization groups belong to the selected product (server product details),
  // not to a global static list. Slice 4B: the variant and option-availability
  // projections travel with them from the SAME details response.
  const [selectedProductGroups, setSelectedProductGroups] = useState<CustomizationGroup[]>([]);
  const [selectedProductVariants, setSelectedProductVariants] = useState<ProductVariant[]>([]);
  const [selectedOptionAvailability, setSelectedOptionAvailability] = useState<GroupAvailability[]>([]);
  // The grid id the cashier actually clicked — the modal guards the ID match.
  const [clickedProductId, setClickedProductId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [catalogError, setCatalogError] = useState<string | null>(null);

  // Filters
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  // Modals
  // Slice 4B: typed as the authoritative ProductDetails contract (the modal and
  // the refresh handler both need the availability block).
  const [customizingProduct, setCustomizingProduct] = useState<ProductDetails | null>(null);
  const [isPaymentOpen, setIsPaymentOpen] = useState(false);
  const [activeReceipt, setActiveReceipt] = useState<Receipt | null>(null);
  const [isMobileCartOpen, setIsMobileCartOpen] = useState(false);
  const [isShortcutsOpen, setIsShortcutsOpen] = useState(false);

  const searchInputRef = useRef<HTMLInputElement>(null);

  // The effective catalog is PER BRANCH: reload whenever the active store changes.
  useEffect(() => {
    setIsLoading(true);
    setCatalogError(null);
    Promise.all([productApi.getProducts(activeStore.id), productApi.getCategories()])
      .then(([prodRes, catRes]) => {
        setProducts(prodRes.data);
        setCategories(catRes.data);
      })
      .catch((err) => {
        setCatalogError(err instanceof Error ? err.message : 'Failed to load the branch catalog.');
      })
      .finally(() => setIsLoading(false));
  }, [activeStore.id]);

  // Global POS Keyboard Shortcut Key System
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const activeTag = document.activeElement?.tagName?.toLowerCase();
      const isTyping = activeTag === 'input' || activeTag === 'textarea' || activeTag === 'select';

      // 1. Search focus (/ or F2)
      if ((e.key === '/' || e.key === 'F2') && !isTyping) {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
        return;
      }

      // 2. Open Shortcuts Cheat Sheet (? or F1)
      if ((e.key === '?' || e.key === 'F1') && !isTyping) {
        e.preventDefault();
        setIsShortcutsOpen((prev) => !prev);
        return;
      }

      // 3. Escape key (Dismiss modals or clear search)
      if (e.key === 'Escape') {
        if (isShortcutsOpen) {
          setIsShortcutsOpen(false);
          return;
        }
        if (customizingProduct) {
          setCustomizingProduct(null);
          return;
        }
        if (isPaymentOpen) {
          setIsPaymentOpen(false);
          return;
        }
        if (activeReceipt) {
          setActiveReceipt(null);
          return;
        }
        if (searchQuery) {
          setSearchQuery('');
          searchInputRef.current?.blur();
          return;
        }
        searchInputRef.current?.blur();
        return;
      }

      // 4. Quick Checkout / Charge (Space or F4)
      if ((e.key === ' ' || e.key === 'F4') && !isTyping) {
        const promotionMustRevalidate = promotion?.eligible === true && promotion.stale;
        if (cartItems.length > 0 && !isPaymentOpen && !customizingProduct && !activeReceipt
            && !promotionMustRevalidate) {
          e.preventDefault();
          setIsPaymentOpen(true);
          return;
        }
      }

      // 5. Category Quick Jump (1-9)
      if (!isTyping && !isPaymentOpen && !customizingProduct && !activeReceipt) {
        if (e.key === '1') {
          e.preventDefault();
          setSelectedCategoryId(null);
          return;
        }
        const digit = parseInt(e.key, 10);
        if (!isNaN(digit) && digit >= 2 && digit <= 9) {
          const catIndex = digit - 2;
          if (categories[catIndex]) {
            e.preventDefault();
            setSelectedCategoryId(categories[catIndex].id);
            return;
          }
        }
      }

      // 6. Quantity +/- for top cart item (delta semantics; server re-prices)
      if (!isTyping && cartItems.length > 0 && !isPaymentOpen && !customizingProduct) {
        if (e.key === '+' || e.key === '=') {
          e.preventDefault();
          updateCartItemQuantity(cartItems[0].cartItemId, 1);
          return;
        }
        if (e.key === '-') {
          e.preventDefault();
          updateCartItemQuantity(cartItems[0].cartItemId, -1);
          return;
        }
      }

      // 7. Toggle Order Type (T / t)
      if (!isTyping && (e.key === 't' || e.key === 'T') && !isPaymentOpen && !customizingProduct) {
        e.preventDefault();
        setOrderType(orderType === 'DINE_IN' ? 'TAKEAWAY' : 'DINE_IN');
        return;
      }

      // 8. Clear Cart (Shift + Delete or Ctrl + Backspace)
      if (!isTyping && (e.shiftKey && e.key === 'Delete') || (e.ctrlKey && e.key === 'Backspace')) {
        e.preventDefault();
        if (cartItems.length > 0) {
          clearCart();
        }
        return;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    isShortcutsOpen,
    customizingProduct,
    isPaymentOpen,
    activeReceipt,
    searchQuery,
    cartItems,
    categories,
    orderType,
    setOrderType,
    updateCartItemQuantity,
    clearCart,
  ]);

  // Filter products by selected category and search
  const filteredProducts = products.filter((p) => {
    if (selectedCategoryId && p.categoryId !== selectedCategoryId) {
      return false;
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const name = resolveText(p.name).toLowerCase();
      const sku = p.sku.toLowerCase();
      return name.includes(q) || sku.includes(q);
    }
    return true;
  });

  const handleProductSelect = (product: Product): Promise<void> =>
    selectGridProduct(product, {
      storeId: activeStore.id,
      fetchDetails: (storeId, productId) => productApi.getProductDetails(storeId, productId),
      setCustomizingProduct,
      setSelectedProductGroups,
      setSelectedProductVariants,
      setSelectedOptionAvailability,
      setClickedProductId,
      addToCart: (params) => addToCart(params),
      setCatalogError: (message) => setCatalogError(message),
      translate: t,
    });

  /**
   * Slice 4B stale-catalog reconciliation: re-read the authoritative details for
   * the product being configured and hand the fresh bundle back to the modal.
   * The modal diffs its own selections against it (detectStaleSelections) and
   * then calls onRefreshed so THIS side stores the fresh projections — one store
   * path, never two racing writes.
   */
  const handleCatalogRefresh = async (): Promise<{
    product: ProductDetails;
    customizationGroups: CustomizationGroup[];
    variants: ProductVariant[];
    optionAvailability: GroupAvailability[];
  }> => {
    if (!customizingProduct) {
      throw new Error(t('pos.custom.fetchFailed'));
    }
    const res = await productApi.getProductDetails(activeStore.id, customizingProduct.id);
    const bundle = res.data;
    return {
      product: bundle.product,
      customizationGroups: bundle.customizationGroups,
      variants: bundle.variants,
      optionAvailability: bundle.optionAvailability,
    };
  };

  const handleCatalogRefreshed = (bundle: {
    product: ProductDetails;
    customizationGroups: CustomizationGroup[];
    variants: ProductVariant[];
    optionAvailability: GroupAvailability[];
  }) => {
    setCustomizingProduct(bundle.product);
    setSelectedProductVariants(bundle.variants);
    setSelectedOptionAvailability(bundle.optionAvailability);
    setSelectedProductGroups(bundle.customizationGroups);
  };

  const handlePaymentSuccess = (order: Order, receipt: Receipt) => {
    setIsPaymentOpen(false);
    setActiveReceipt(receipt);
  };

  return (
    <div className="h-[calc(100vh-80px)] flex flex-col lg:flex-row gap-4 relative">
      {/* Left: Product Catalog */}
      <div className="flex-1 flex flex-col min-w-0 space-y-3 h-full">
        {/* Search Bar & Category Filter Header */}
        <div className="bg-card p-4 rounded-3xl border border-border shadow-xs space-y-3 shrink-0">
          <div className="flex items-center gap-3">
            <div className="relative flex-1">
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={`${t('catalog.search')} (Press '/' or 'F2')`}
                className="w-full px-4 py-2.5 pl-10 pr-16 rounded-2xl border border-border text-xs bg-muted/60 text-foreground focus:bg-card focus:outline-none focus:ring-2 focus:ring-ring"
              />
              <Search className="w-4 h-4 text-muted-foreground absolute left-3.5 top-3" />
              
              <div className="absolute right-3 top-2.5 flex items-center gap-1">
                {searchQuery ? (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="text-muted-foreground hover:text-foreground"
                  >
                    <X className="w-4 h-4" />
                  </button>
                ) : (
                  <kbd className="hidden sm:inline-block px-1.5 py-0.5 rounded bg-muted border border-border text-[10px] font-mono font-bold text-muted-foreground">
                    /
                  </kbd>
                )}
              </div>
            </div>

            {/* Shortcuts Cheat Sheet Trigger Button */}
            <button
              type="button"
              onClick={() => setIsShortcutsOpen(true)}
              className="flex items-center gap-1.5 px-3 py-2.5 rounded-2xl bg-muted hover:bg-muted/80 text-muted-foreground hover:text-foreground border border-border text-xs font-bold transition-all shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              title="Keyboard Shortcuts Cheat Sheet (Press ? or F1)"
            >
              <Keyboard className="w-4 h-4 text-primary" />
              <span className="hidden sm:inline">Shortcuts</span>
              <kbd className="px-1.5 py-0.2 rounded bg-card border border-border text-[10px] font-mono font-bold">
                ?
              </kbd>
            </button>
          </div>

          <CategoryFilter
            categories={categories}
            selectedCategoryId={selectedCategoryId}
            onSelectCategory={setSelectedCategoryId}
            totalProductCount={products.length}
          />
        </div>

        {/* Product Cards Grid (Scrollable) */}
        <div className="flex-1 overflow-y-auto pr-1 pb-16 lg:pb-0">
          {catalogError && (
            <div className="mb-3 p-3 bg-destructive/15 text-destructive text-xs font-semibold rounded-xl border border-destructive/30">
              {catalogError}
            </div>
          )}
          {isLoading ? (
            <LoadingSkeleton count={6} />
          ) : filteredProducts.length === 0 ? (
            <EmptyState
              title={t('catalog.noProducts')}
              description="No menu items matched your search or category filter."
            />
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-3.5">
              {filteredProducts.map((prod) => (
                <ProductCard
                  key={prod.id}
                  product={prod}
                  onSelect={handleProductSelect}
                  currencyCode={activeStore.currencyCode}
                />
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Right: Desktop Cart Panel (Pinned) */}
      <div className="hidden lg:block w-96 shrink-0 h-full">
        <CartPanel onProceedToPayment={() => setIsPaymentOpen(true)} />
      </div>

      {/* Mobile Floating Cart Trigger Button */}
      <div className="lg:hidden fixed bottom-16 right-4 z-30">
        <button
          type="button"
          onClick={() => setIsMobileCartOpen(true)}
          className="flex items-center gap-2 px-5 py-3 rounded-full bg-primary text-primary-foreground font-bold text-xs shadow-xl active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ShoppingBag className="w-5 h-5" />
          <span>View Cart ({totals.itemCount})</span>
        </button>
      </div>

      {/* Mobile Cart Drawer */}
      {isMobileCartOpen && (
        <div className="lg:hidden fixed inset-0 z-50 bg-background/80 backdrop-blur-xs flex justify-end">
          <div className="w-full max-w-md bg-card text-card-foreground h-full shadow-2xl flex flex-col border-l border-border">
            <div className="p-3 bg-muted/60 border-b border-border flex justify-between items-center">
              <span className="font-bold text-sm text-foreground">Order Cart</span>
              <button
                type="button"
                onClick={() => setIsMobileCartOpen(false)}
                className="p-1 rounded-lg text-muted-foreground hover:text-foreground"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-hidden">
              <CartPanel
                onProceedToPayment={() => {
                  setIsMobileCartOpen(false);
                  setIsPaymentOpen(true);
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Customization Modal */}
      <ProductCustomizationModal
        product={customizingProduct}
        customizationGroups={selectedProductGroups}
        variants={selectedProductVariants}
        optionAvailability={selectedOptionAvailability}
        clickedProductId={clickedProductId ?? undefined}
        currencyCode={activeStore.currencyCode}
        addErrorMessage={cartError}
        onRefresh={handleCatalogRefresh}
        onRefreshed={handleCatalogRefreshed}
        onClose={() => setCustomizingProduct(null)}
        onAddToCart={addToCart}
      />

      {/* Payment Modal */}
      <PaymentModal
        isOpen={isPaymentOpen}
        onClose={() => setIsPaymentOpen(false)}
        onPaymentSuccess={handlePaymentSuccess}
      />

      {/* Receipt Modal */}
      <ReceiptModal receipt={activeReceipt} onClose={() => setActiveReceipt(null)} />

      {/* POS Shortcuts Modal */}
      <POSShortcutsModal isOpen={isShortcutsOpen} onClose={() => setIsShortcutsOpen(false)} />
    </div>
  );
};
