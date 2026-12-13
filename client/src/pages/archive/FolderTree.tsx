import { useState } from 'react';
import { ChevronDown, ChevronRight, Folder as FolderIcon, FolderOpen } from 'lucide-react';
import type { Folder } from './archiveApi';
import { t } from '../../i18n';

type Props = {
  folders: Folder[];
  selectedId: number | null;
  onSelect: (id: number) => void;
};

const FolderTree = ({ folders, selectedId, onSelect }: Props) => {
  const [collapsed, setCollapsed] = useState<Set<number>>(new Set());
  const childrenOf = (parentId: number | null) => folders.filter(f => f.parentId === parentId);

  const toggle = (id: number) =>
    setCollapsed(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });

  const renderNode = (folder: Folder, depth: number) => {
    const kids = childrenOf(folder.id);
    const isOpen = !collapsed.has(folder.id);
    const isSelected = folder.id === selectedId;
    return (
      <li key={folder.id}>
        <div
          role="treeitem"
          tabIndex={0}
          aria-selected={isSelected}
          aria-expanded={kids.length > 0 ? isOpen : undefined}
          className={`relative flex items-center gap-1.5 min-h-10 pe-2 rounded-lg cursor-pointer text-sm transition-colors duration-150 ${
            isSelected ? 'bg-ink text-white font-semibold shadow-sm' : 'text-text hover:bg-iph-gold-cream'
          }`}
          style={{ paddingInlineStart: `${depth * 18 + 6}px` }}
          onClick={() => onSelect(folder.id)}
          onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(folder.id); } }}
        >
          {depth > 0 && <span className="absolute top-0 bottom-0 border-s border-dashed border-rule-strong" style={{ insetInlineStart: `${depth * 18 - 6}px` }} aria-hidden="true" />}
          {kids.length > 0 ? (
            <button
              type="button"
              onClick={e => { e.stopPropagation(); toggle(folder.id); }}
              className="w-6 h-6 inline-flex items-center justify-center rounded hover:bg-black/10"
              aria-label={isOpen ? t('طي', 'Collapse') : t('توسيع', 'Expand')}
            >
              {isOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5 rtl:-scale-x-100" />}
            </button>
          ) : (
            <span className="w-6 inline-block" />
          )}
          {isSelected ? <FolderOpen className="w-4 h-4 shrink-0 text-iph-gold-base" aria-hidden="true" /> : <FolderIcon className="w-4 h-4 shrink-0 text-seal" aria-hidden="true" />}
          <span className="truncate flex-1">{folder.name}</span>
          {folder.recordCount > 0 && (
            <span className={`text-xs px-1.5 min-w-6 text-center rounded tabular-nums ${isSelected ? 'bg-white/15' : 'bg-paper text-text-muted border border-rule'}`}>{folder.recordCount}</span>
          )}
        </div>
        {kids.length > 0 && isOpen && <ul role="group">{kids.map(k => renderNode(k, depth + 1))}</ul>}
      </li>
    );
  };

  const roots = childrenOf(null);
  if (roots.length === 0) {
    return <p className="text-sm text-text-muted text-center py-8">{t('لا توجد مجلدات متاحة لك', 'No folders available to you')}</p>;
  }
  return <ul role="tree" aria-label={t('المجلدات', 'Folders')} className="space-y-0.5">{roots.map(r => renderNode(r, 0))}</ul>;
};

export default FolderTree;
