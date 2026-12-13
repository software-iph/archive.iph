import React, { useState, useRef, useEffect } from 'react';
import { ChevronDown, Search } from 'lucide-react';
import { t } from '../i18n';

interface Option {
  value: string | number;
  label: string;
  group?: string;
}

interface SearchableSelectProps {
  options: Option[];
  value: string | number;
  onChange: (value: string | number) => void;
  placeholder?: string;
  className?: string;
  disabled?: boolean;
}

const SearchableSelect: React.FC<SearchableSelectProps> = ({
  options,
  value,
  onChange,
  placeholder = t('اختر...', 'Select...'),
  className = '',
  disabled = false
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState('');
  const wrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const selectedOption = options.find(o => o.value.toString() === value.toString());
  
  // Custom filter: checks if label or group contains the search string (case insensitive)
  const filteredOptions = options.filter(o => 
    o.label.toLowerCase().includes(search.toLowerCase()) || 
    (o.group && o.group.toLowerCase().includes(search.toLowerCase()))
  );

  const groupedOptions = filteredOptions.reduce((acc, opt) => {
    const group = opt.group || '';
    if (!acc[group]) acc[group] = [];
    acc[group].push(opt);
    return acc;
  }, {} as Record<string, Option[]>);

  return (
    <div ref={wrapperRef} className={`relative ${className}`}>
      <div 
        onClick={() => !disabled && setIsOpen(!isOpen)}
        role="combobox"
        aria-expanded={isOpen}
        aria-haspopup="listbox"
        tabIndex={disabled ? -1 : 0}
        onKeyDown={e => { if (!disabled && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); setIsOpen(!isOpen); } else if (e.key === 'Escape') setIsOpen(false); }}
        className={`field flex justify-between items-center gap-2 text-start ${
          disabled ? '!bg-slate-100 !text-slate-400 cursor-not-allowed' : 'cursor-pointer'
        } ${isOpen ? '!border-seal shadow-[0_0_0_3px_rgba(170,122,81,0.2)]' : ''}`}
      >
        <span className={`truncate ${selectedOption ? '' : 'text-[#9a8b7e]'}`}>{selectedOption ? selectedOption.label : placeholder}</span>
        <ChevronDown className={`w-4 h-4 shrink-0 transition-transform ${isOpen ? 'rotate-180 text-seal' : 'text-slate-400'}`} aria-hidden="true" />
      </div>
      
      {isOpen && !disabled && (
        <div className="absolute z-50 w-full min-w-[14rem] mt-1.5 bg-sheet border border-rule-strong rounded-xl shadow-[0_18px_40px_-18px_rgba(84,28,44,0.45)] max-h-72 overflow-y-auto fade-in">
          <div className="sticky top-0 bg-sheet p-2 border-b border-rule z-10">
            <div className="relative">
              <Search className="w-4 h-4 absolute start-2.5 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
              <input
                type="text"
                className="field field-sm !ps-8"
                aria-label={t('البحث في الخيارات', 'Search options')}
                placeholder={t('بحث...', 'Search...')}
                value={search}
                onChange={e => setSearch(e.target.value)}
                autoFocus
                onClick={e => e.stopPropagation()}
              />
            </div>
          </div>
          <div className="py-1">
            {filteredOptions.length === 0 ? (
              <div className="px-4 py-3 text-sm text-slate-500 text-center">{t('لا توجد نتائج', 'No results found')}</div>
            ) : (
              Object.entries(groupedOptions).map(([group, groupOptions]) => (
                <div key={group || 'ungrouped'} className="mb-1">
                  {group && (
                    <div className="px-3 py-1.5 text-[11px] font-semibold text-seal-text uppercase tracking-[0.08em] bg-[#f3ece0]/95 sticky top-[53px] z-10 backdrop-blur-sm">
                      {group}
                    </div>
                  )}
                  {groupOptions.map(opt => (
                    <div
                      key={opt.value}
                      onClick={() => { 
                        onChange(opt.value); 
                        setIsOpen(false); 
                        setSearch(''); 
                      }}
                      role="option"
                      aria-selected={value.toString() === opt.value.toString()}
                      className={`mx-1 px-3 py-2 text-sm rounded-lg cursor-pointer transition-colors ${
                        value.toString() === opt.value.toString() 
                          ? 'bg-iph-gold-cream font-semibold text-ink ring-1 ring-inset ring-iph-gold-light' 
                          : 'text-slate-700 hover:bg-slate-100 hover:text-ink'
                      }`}
                    >
                      {opt.label}
                    </div>
                  ))}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default SearchableSelect;
