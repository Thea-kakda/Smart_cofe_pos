import React from 'react';
import { Product } from '../../types/product';
import { useLocale } from '../../lib/i18n/locale-provider';
import { Coffee, Utensils, Cake, Plus, AlertCircle } from 'lucide-react';

interface ProductCardProps {
  product: Product;
  onSelect: (product: Product) => void;
  currencyCode: string;
}

export const ProductCard: React.FC<ProductCardProps> = ({ product, onSelect, currencyCode }) => {
  const { resolveText, formatCurrency, t } = useLocale();

  const name = resolveText(product.name);
  const description = product.description ? resolveText(product.description) : '';

  const getStationBadge = () => {
    switch (product.station) {
      case 'BARISTA':
        return {
          icon: <Coffee className="w-3 h-3" />,
          label: t('station.BARISTA'),
          bg: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
        };
      case 'BAKERY':
        return {
          icon: <Cake className="w-3 h-3" />,
          label: t('station.BAKERY'),
          bg: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30',
        };
      case 'KITCHEN':
      default:
        return {
          icon: <Utensils className="w-3 h-3" />,
          label: t('station.KITCHEN'),
          bg: 'bg-orange-500/15 text-orange-700 dark:text-orange-300 border-orange-500/30',
        };
    }
  };

  const station = getStationBadge();

  return (
    <button
      type="button"
      onClick={() => onSelect(product)}
      disabled={!product.isAvailable}
      className={`group relative flex flex-col justify-between p-3.5 rounded-2xl bg-card border border-border hover:border-primary hover:shadow-md transition-all text-left select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
        !product.isAvailable ? 'opacity-50 grayscale cursor-not-allowed' : 'active:scale-98'
      }`}
    >
      <div>
        {/* Top badges */}
        <div className="flex items-center justify-between gap-1 mb-2">
          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold border ${station.bg}`}>
            {station.icon}
            <span>{station.label}</span>
          </span>
          <span className="text-[10px] font-mono text-muted-foreground">{product.sku}</span>
        </div>

        {/* Product Image preview / fallback */}
        <div className="relative w-full h-28 rounded-xl overflow-hidden mb-2.5 bg-muted/60 flex items-center justify-center border border-border">
          {product.imageUrl ? (
            <img
              src={product.imageUrl}
              alt={name}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
            />
          ) : (
            <Coffee className="w-10 h-10 text-muted-foreground/40" />
          )}

          {!product.isAvailable && (
            <div className="absolute inset-0 bg-background/80 backdrop-blur-xs flex items-center justify-center text-foreground text-xs font-bold gap-1">
              <AlertCircle className="w-4 h-4 text-destructive" />
              <span>{t('catalog.outOfStock')}</span>
            </div>
          )}
        </div>

        {/* Name & short description */}
        <h4 className="font-bold text-sm text-foreground line-clamp-1 leading-snug group-hover:text-primary transition-colors">
          {name}
        </h4>
        {description && <p className="text-[11px] text-muted-foreground line-clamp-2 mt-0.5">{description}</p>}
      </div>

      {/* Bottom price and add button */}
      <div className="flex items-center justify-between pt-3 border-t border-border mt-2">
        <div>
          <span className="text-xs text-muted-foreground block leading-none">{t('catalog.price')}</span>
          <span className="font-bold text-base text-primary">{formatCurrency(product.basePrice, currencyCode)}</span>
        </div>

        <div className="w-8 h-8 rounded-xl bg-muted group-hover:bg-primary group-hover:text-primary-foreground text-foreground flex items-center justify-center transition-colors shadow-2xs">
          <Plus className="w-4 h-4" />
        </div>
      </div>
    </button>
  );
};
