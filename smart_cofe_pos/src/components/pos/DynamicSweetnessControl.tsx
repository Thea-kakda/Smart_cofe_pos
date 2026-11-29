import React from 'react';
import { CustomizationGroup, CustomizationOption } from '../../types/product';
import { SugarManagementBox } from './SugarManagementBox';

interface DynamicSweetnessControlProps {
  group: CustomizationGroup;
  selectedOptionId: string | undefined;
  onSelectOption: (option: CustomizationOption) => void;
  currencyCode: string;
}

export const DynamicSweetnessControl: React.FC<DynamicSweetnessControlProps> = ({
  group,
  selectedOptionId,
  onSelectOption,
  currencyCode,
}) => {
  return (
    <div className="w-full flex justify-center">
      <SugarManagementBox
        group={group}
        selectedOptionId={selectedOptionId}
        onSelectOption={onSelectOption}
        currencyCode={currencyCode}
        className="w-full max-w-none"
      />
    </div>
  );
};
export { SugarManagementBox };
