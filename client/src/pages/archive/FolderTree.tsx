import { useState } from 'react';
import { ChevronDown, ChevronLeft, Folder as FolderIcon, FolderOpen } from 'lucide-react';
import type { Folder } from './archiveApi';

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
          className={`flex items-center gap-1.5 py-1.5 pl-2 rounded-lg cursor-pointer text-sm transition-colors ${
            isSelected ? 'bg-iph-burgundy text-white' : 'text-slate-700 hover:bg-iph-gold-cream'
          }`}
          style={{ paddingRight: `${depth * 16 + 6}px` }}
          onClick={() => onSelect(folder.id)}
        >
          {kids.length > 0 ? (
            <button
              type="button"
              onClick={e => { e.stopPropagation(); toggle(folder.id); }}
              className="p-0.5 rounded hover:bg-black/10"
              aria-label={isOpen ? 'طي' : 'توسيع'}
            >
              {isOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronLeft className="w-3.5 h-3.5" />}
            </button>
          ) : (
            <span className="w-4.5 inline-block" />
          )}
          {isSelected ? <FolderOpen className="w-4 h-4 shrink-0" /> : <FolderIcon className="w-4 h-4 shrink-0 text-iph-gold-dark" />}
          <span className="truncate flex-1">{folder.name}</span>
          {folder.recordCount > 0 && (
            <span className={`text-xs px-1.5 rounded ${isSelected ? 'bg-white/20' : 'bg-slate-100 text-slate-500'}`}>{folder.recordCount}</span>
          )}
        </div>
        {kids.length > 0 && isOpen && <ul>{kids.map(k => renderNode(k, depth + 1))}</ul>}
      </li>
    );
  };

  const roots = childrenOf(null);
  if (roots.length === 0) {
    return <p className="text-sm text-slate-400 text-center py-8">لا توجد مجلدات متاحة لك</p>;
  }
  return <ul className="space-y-0.5">{roots.map(r => renderNode(r, 0))}</ul>;
};

export default FolderTree;
