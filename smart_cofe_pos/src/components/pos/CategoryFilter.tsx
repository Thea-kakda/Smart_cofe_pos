import React from 'react';
import { Category } from '../../types/product';
import { useLocale } from '../../lib/i18n/locale-provider';
import { Coffee, Flame, Cake, Sparkles, CupSoda, Layers } from 'lucide-react';

interface CategoryFilterProps {
  categories: Category[];
  selectedCategoryId: string | null;
  onSelectCategory: (categoryId: string | null) => void;
  totalProductCount: number;
}

export const CategoryFilter: React.FC<CategoryFilterProps> = ({
  categories,
  selectedCategoryId,
  onSelectCategory,
  totalProductCount,
}) => {
  const { resolveText, t } = useLocale();

  const getCategoryIcon = (code: string) => {
    switch (code) {
      case 'CAT_COFFEE_ESPRESSO':
      case 'CAT_COFFEE_COLD':
        return <Coffee className="w-4 h-4" />;
      case 'CAT_TEA':
      case 'CAT_SMOOTHIE':
        return <CupSoda className="w-4 h-4" />;
      case 'CAT_BAKERY_PASTRY':
      case 'CAT_BAKERY_CAKE':
        return <Cake className="w-4 h-4" />;
      case 'CAT_HOT_KITCHEN':
        return <Flame className="w-4 h-4" />;
      default:
        return <Sparkles className="w-4 h-4" />;
    }
  };

  return (
    <div className="flex items-center gap-2 overflow-x-auto pb-2 scrollbar-thin">
      {/* "All" button */}
      <button
        type="button"
        onClick={() => onSelectCategory(null)}
        className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all shadow-2xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
          selectedCategoryId === null
            ? 'bg-primary text-primary-foreground'
            : 'bg-card border border-border text-foreground/80 hover:bg-muted'
        }`}
      >
        <span className={`text-[10px] px-1 py-0.2 rounded font-mono font-bold ${selectedCategoryId === null ? 'bg-primary-foreground/20' : 'bg-muted text-muted-foreground'}`}>
          1
        </span>
        <Layers className="w-4 h-4" />
        <span>{t('catalog.allCategories')}</span>
        <span
          className={`px-1.5 py-0.2 rounded-md text-[10px] ${
            selectedCategoryId === null ? 'bg-primary-foreground/20 text-primary-foreground' : 'bg-muted text-muted-foreground'
          }`}
        >
          {totalProductCount}
        </span>
      </button>

      {/* Category buttons */}
      {categories.map((cat, idx) => {
        const isSelected = selectedCategoryId === cat.id;
        const name = resolveText(cat.name);
        const shortcutNumber = idx + 2;

        return (
          <button
            key={cat.id}
            type="button"
            onClick={() => onSelectCategory(cat.id)}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all shadow-2xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
              isSelected
                ? 'bg-primary text-primary-foreground'
                : 'bg-card border border-border text-foreground/80 hover:bg-muted'
            }`}
          >
            {shortcutNumber <= 9 && (
              <span className={`text-[10px] px-1 py-0.2 rounded font-mono font-bold ${isSelected ? 'bg-primary-foreground/20' : 'bg-muted text-muted-foreground'}`}>
                {shortcutNumber}
              </span>
            )}
            <span className={isSelected ? 'text-primary-foreground' : 'text-primary'}>{getCategoryIcon(cat.code)}</span>
            <span>{name}</span>
          </button>
        );
      })}
    </div>
  );
};
