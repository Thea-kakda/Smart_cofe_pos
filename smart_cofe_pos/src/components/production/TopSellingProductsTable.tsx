import React from 'react';
import { TopSellingProduct } from '../../types/metrics';
import { useLocale } from '../../lib/i18n/locale-provider';
import {
  TrendingUp,
  Coffee,
  Utensils,
  Cake,
  Package,
  Award,
  Calendar,
} from 'lucide-react';

interface TopSellingProductsTableProps {
  products: TopSellingProduct[];
  currencyCode?: string;
  rangeLabel?: string;
  isLoading?: boolean;
}

export const TopSellingProductsTable: React.FC<TopSellingProductsTableProps> = ({
  products,
  currencyCode = 'USD',
  rangeLabel = 'Selected Period',
  isLoading = false,
}) => {
  const { resolveText, formatCurrency } = useLocale();

  const totalUnits = React.useMemo(() => {
    return products.reduce((sum, p) => sum + p.quantitySold, 0);
  }, [products]);

  const totalRevenue = React.useMemo(() => {
    return products.reduce((sum, p) => sum + p.totalRevenue, 0);
  }, [products]);

  const maxQuantity = React.useMemo(() => {
    return products.length > 0 ? Math.max(...products.map((p) => p.quantitySold)) : 1;
  }, [products]);

  const getStationBadge = (station: string) => {
    switch (station) {
      case 'BARISTA':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-amber-500/15 text-amber-800 dark:text-amber-200 border border-amber-500/25">
            <Coffee className="w-3 h-3" />
            <span>Barista</span>
          </span>
        );
      case 'BAKERY':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-rose-500/15 text-rose-800 dark:text-rose-200 border border-rose-500/25">
            <Cake className="w-3 h-3" />
            <span>Bakery</span>
          </span>
        );
      case 'KITCHEN':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 border border-emerald-500/25">
            <Utensils className="w-3 h-3" />
            <span>Kitchen</span>
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-muted text-muted-foreground border border-border">
            <Package className="w-3 h-3" />
            <span>{station}</span>
          </span>
        );
    }
  };

  const getRankBadge = (rank: number) => {
    if (rank === 1) {
      return (
        <span className="w-6 h-6 rounded-full bg-amber-500 text-amber-950 font-black text-xs flex items-center justify-center shadow-xs ring-2 ring-amber-500/30">
          1
        </span>
      );
    }
    if (rank === 2) {
      return (
        <span className="w-6 h-6 rounded-full bg-slate-300 dark:bg-slate-700 text-slate-800 dark:text-slate-200 font-black text-xs flex items-center justify-center">
          2
        </span>
      );
    }
    if (rank === 3) {
      return (
        <span className="w-6 h-6 rounded-full bg-orange-200 dark:bg-orange-900/60 text-orange-900 dark:text-orange-200 font-black text-xs flex items-center justify-center">
          3
        </span>
      );
    }
    return (
      <span className="w-6 h-6 rounded-full bg-muted text-muted-foreground font-semibold text-xs flex items-center justify-center">
        {rank}
      </span>
    );
  };

  return (
    <div
      id="top-selling-products-card"
      className="bg-card text-card-foreground rounded-2xl border border-border p-5 sm:p-6 shadow-xs space-y-4"
    >
      {/* Header Section */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <div className="w-8 h-8 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
              <Award className="w-4 h-4" />
            </div>
            <h3 className="font-bold text-base text-foreground tracking-tight">
              Top Selling Products
            </h3>
            <span className="px-2 py-0.5 rounded-full bg-primary/10 text-primary text-xs font-bold font-mono">
              Top 5 by Quantity
            </span>
          </div>
          <p className="text-xs text-muted-foreground flex items-center gap-1.5 pl-10">
            <Calendar className="w-3.5 h-3.5 text-muted-foreground/70" />
            <span>Performance for:</span>
            <strong className="text-foreground font-medium">{rangeLabel}</strong>
          </p>
        </div>

        {/* Aggregate KPI Summary Pills */}
        {!isLoading && products.length > 0 && (
          <div className="flex items-center gap-2 flex-wrap self-start sm:self-auto text-xs">
            <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-muted/60 border border-border">
              <span className="text-muted-foreground">Top 5 Volume:</span>
              <span className="font-mono font-bold text-foreground">{totalUnits} units</span>
            </div>
            <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-muted/60 border border-border">
              <span className="text-muted-foreground">Top 5 Revenue:</span>
              <span className="font-mono font-bold text-foreground">
                {formatCurrency(totalRevenue, currencyCode)}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Table Content */}
      {isLoading ? (
        <div className="py-12 flex flex-col items-center justify-center gap-2 text-muted-foreground">
          <div className="w-6 h-6 border-2 border-primary border-t-transparent rounded-full animate-spin" />
          <p className="text-xs font-medium">Aggregating top product sales...</p>
        </div>
      ) : products.length === 0 ? (
        <div className="py-10 text-center text-muted-foreground bg-muted/20 rounded-xl border border-dashed border-border p-6 space-y-1">
          <Package className="w-8 h-8 mx-auto text-muted-foreground/50 mb-2" />
          <p className="text-sm font-semibold text-foreground">No product sales records</p>
          <p className="text-xs">No product transactions recorded for {rangeLabel}.</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border/70">
          <table
            id="top-selling-products-table"
            className="w-full text-left border-collapse min-w-[620px]"
          >
            <thead>
              <tr className="bg-muted/40 border-b border-border/80 text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                <th className="py-3 px-3.5 w-12 text-center">#</th>
                <th className="py-3 px-3.5">Product</th>
                <th className="py-3 px-3.5">Station</th>
                <th className="py-3 px-3.5 text-right">Unit Price</th>
                <th className="py-3 px-3.5 w-52">Units Sold</th>
                <th className="py-3 px-3.5 text-right">Total Revenue</th>
                <th className="py-3 px-3.5 text-right w-24">Share</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50 text-xs">
              {products.map((item, index) => {
                const rank = index + 1;
                const progressWidth = Math.max(8, Math.round((item.quantitySold / maxQuantity) * 100));

                return (
                  <tr
                    key={item.productId}
                    id={`top-product-row-${item.productId}`}
                    className="hover:bg-muted/30 transition-colors group"
                  >
                    {/* Rank */}
                    <td className="py-3 px-3.5 text-center align-middle">
                      <div className="flex items-center justify-center">
                        {getRankBadge(rank)}
                      </div>
                    </td>

                    {/* Product Name & SKU */}
                    <td className="py-3 px-3.5 align-middle">
                      <div className="flex items-center gap-3">
                        {item.imageUrl ? (
                          <img
                            src={item.imageUrl}
                            alt={resolveText(item.name)}
                            referrerPolicy="no-referrer"
                            className="w-10 h-10 rounded-lg object-cover border border-border/80 shrink-0 bg-muted"
                          />
                        ) : (
                          <div className="w-10 h-10 rounded-lg bg-muted flex items-center justify-center border border-border/80 shrink-0 text-muted-foreground">
                            <Package className="w-5 h-5" />
                          </div>
                        )}
                        <div className="space-y-0.5">
                          <p className="font-bold text-foreground text-sm group-hover:text-primary transition-colors">
                            {resolveText(item.name)}
                          </p>
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-[10px] text-muted-foreground px-1.5 py-0.2 rounded bg-muted">
                              {item.sku}
                            </span>
                            {item.categoryName && (
                              <span className="text-[10px] text-muted-foreground">
                                {resolveText(item.categoryName)}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </td>

                    {/* Station */}
                    <td className="py-3 px-3.5 align-middle">
                      {getStationBadge(item.station)}
                    </td>

                    {/* Unit Price */}
                    <td className="py-3 px-3.5 text-right font-mono text-muted-foreground align-middle">
                      {formatCurrency(item.basePrice, currencyCode)}
                    </td>

                    {/* Quantity Sold with relative volume bar */}
                    <td className="py-3 px-3.5 align-middle">
                      <div className="space-y-1">
                        <div className="flex items-center justify-between font-mono">
                          <span className="font-black text-foreground text-sm">
                            {item.quantitySold}
                          </span>
                          <span className="text-[10px] text-muted-foreground font-sans">
                            units
                          </span>
                        </div>
                        <div className="w-full bg-muted/80 rounded-full h-1.5 overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-500 ${
                              rank === 1
                                ? 'bg-amber-500'
                                : rank === 2
                                ? 'bg-primary'
                                : 'bg-primary/75'
                            }`}
                            style={{ width: `${progressWidth}%` }}
                          />
                        </div>
                      </div>
                    </td>

                    {/* Total Revenue */}
                    <td className="py-3 px-3.5 text-right align-middle">
                      <span className="font-mono font-bold text-foreground text-sm">
                        {formatCurrency(item.totalRevenue, currencyCode)}
                      </span>
                    </td>

                    {/* Volume Share % */}
                    <td className="py-3 px-3.5 text-right align-middle">
                      <span className="inline-block px-2 py-0.5 rounded-md font-mono text-[11px] font-bold bg-muted/60 text-foreground">
                        {item.percentageOfTopSold.toFixed(1)}%
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
