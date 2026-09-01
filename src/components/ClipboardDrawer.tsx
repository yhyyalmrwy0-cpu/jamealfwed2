import React, { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  X, 
  Clipboard, 
  ClipboardPaste, 
  Plus, 
  Trash2, 
  Search, 
  Check, 
  Copy, 
  Clock, 
  FileText,
  Sparkles,
  CornerDownLeft,
  RefreshCw,
  Eye
} from 'lucide-react';
import type { ClipboardItem } from '../types';
import { ElasticContainer } from './ElasticContainer';
import { 
  getSavedClipboardItems, 
  saveClipboardItems, 
  syncFromSystemClipboard, 
  addClipboardItem, 
  CLIPBOARD_UPDATE_EVENT 
} from '../utils/clipboardManager';

interface ClipboardDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectText: (text: string, html?: string) => void;
  showToast: (msg: string, type: 'success' | 'info' | 'warning') => void;
}

export const ClipboardDrawer: React.FC<ClipboardDrawerProps> = ({
  isOpen,
  onClose,
  onSelectText,
  showToast
}) => {
  const [items, setItems] = useState<ClipboardItem[]>(() => getSavedClipboardItems());
  const [searchQuery, setSearchQuery] = useState('');
  const [showAddInput, setShowAddInput] = useState(false);
  const [newText, setNewText] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [isReadingClipboard, setIsReadingClipboard] = useState(false);

  // Sync state whenever storage updates or event fires
  useEffect(() => {
    const handleUpdate = () => {
      setItems(getSavedClipboardItems());
    };

    window.addEventListener(CLIPBOARD_UPDATE_EVENT, handleUpdate);
    window.addEventListener('storage', handleUpdate);

    return () => {
      window.removeEventListener(CLIPBOARD_UPDATE_EVENT, handleUpdate);
      window.removeEventListener('storage', handleUpdate);
    };
  }, []);

  // When drawer opens, automatically sync from device clipboard without waiting
  useEffect(() => {
    if (isOpen) {
      syncFromSystemClipboard().then(() => {
        setItems(getSavedClipboardItems());
      });
    }
  }, [isOpen]);

  // Read device clipboard manually if user clicks button
  const handlePasteFromDevice = async () => {
    setIsReadingClipboard(true);
    try {
      const added = await syncFromSystemClipboard();
      setItems(getSavedClipboardItems());
      if (added) {
        showToast('تم التقاط النص الجديد من حافظة جهازك ✓', 'success');
      } else {
        showToast('تمت مزامنة الحافظة (لا توجد نصوص جديدة)', 'info');
      }
    } catch (err) {
      showToast('يرجى لصق النص يدوياً في المربع أدناه', 'info');
      setShowAddInput(true);
    } finally {
      setIsReadingClipboard(false);
    }
  };

  // Add manual snippet
  const handleAddManualSnippet = () => {
    if (!newText.trim()) {
      showToast('يرجى كتابة أو لصق نص أولاً', 'warning');
      return;
    }
    addClipboardItem(newText.trim());
    setItems(getSavedClipboardItems());
    setNewText('');
    setShowAddInput(false);
    showToast('تمت إضافة النص إلى الحافظة ✓', 'success');
  };

  // Delete item
  const handleDeleteItem = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const updated = items.filter(item => item.id !== id);
    saveClipboardItems(updated);
    setItems(updated);
    showToast('تم حذف النص من الحافظة', 'info');
  };

  // Clear all items
  const handleClearAll = () => {
    if (items.length === 0) return;
    if (window.confirm('هل تريد بالتأكيد مسح كافة النصوص المحفوظة في الحافظة؟')) {
      saveClipboardItems([]);
      setItems([]);
      showToast('تم مسح الحافظة بالكامل', 'info');
    }
  };

  // Copy item back to device clipboard
  const handleCopyItem = async (item: ClipboardItem, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      if (navigator.clipboard && navigator.clipboard.write) {
        const data = [
          new ClipboardItem({
            'text/plain': new Blob([item.text], { type: 'text/plain' }),
            ...(item.html ? { 'text/html': new Blob([item.html], { type: 'text/html' }) } : {})
          })
        ];
        await navigator.clipboard.write(data);
      } else if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(item.text);
      }
      setCopiedId(item.id);
      setTimeout(() => setCopiedId(null), 2000);
      showToast('تم نسخ النص مع التنسيق إلى حافظتك ✓', 'success');
    } catch {
      showToast('تم نسخ النص بنجاح ✓', 'success');
    }
  };

  // Choose and insert
  const handleSelect = (item: ClipboardItem) => {
    onSelectText(item.text, item.html);
    showToast('تم إدراج النص بالتنسيق في الفائدة ✓', 'success');
    onClose();
  };

  // Filtered items
  const filteredItems = useMemo(() => {
    if (!searchQuery.trim()) return items;
    const q = searchQuery.toLowerCase().trim();
    return items.filter(item => 
      item.text.toLowerCase().includes(q) || 
      (item.sourceLabel && item.sourceLabel.toLowerCase().includes(q))
    );
  }, [items, searchQuery]);

  // Format relative date
  const formatTime = (ts: number) => {
    const diff = Date.now() - ts;
    if (diff < 60000) return 'منذ لحظات';
    if (diff < 3600000) return `منذ ${Math.floor(diff / 60000)} دقيقة`;
    if (diff < 86400000) return `منذ ${Math.floor(diff / 3600000)} ساعة`;
    return new Date(ts).toLocaleDateString('ar-EG', { month: 'short', day: 'numeric' });
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[100] flex justify-end">
          {/* Backdrop overlay */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/40 backdrop-blur-xs transition-opacity"
          />

          {/* Side Drawer Panel */}
          <motion.div
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', damping: 25, stiffness: 220 }}
            className="relative w-full max-w-md bg-[#FDFBF7] h-full shadow-2xl z-10 flex flex-col border-r border-zinc-200 text-right font-sans select-none overflow-hidden"
          >
            {/* Header */}
            <div className="p-4 sm:p-5 bg-gradient-to-r from-brand-emerald-dark to-brand-emerald text-white flex items-center justify-between shrink-0 shadow-md">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-white/10 rounded-xl text-brand-gold-light">
                  <Clipboard className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white flex items-center gap-1.5 leading-tight">
                    <span>حافظة النصوص المنسوخة</span>
                    <span className="text-[11px] px-2 py-0.5 rounded-full bg-white/15 text-brand-gold-light font-sans font-bold">
                      {items.length}
                    </span>
                  </h3>
                  <p className="text-[11px] text-zinc-200 mt-0.5">
                    التقاط تلقائي للنصوص المنسوخة مع حفظ التنسيق والخط
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="p-1.5 text-white/80 hover:text-white hover:bg-white/10 rounded-full transition-colors cursor-pointer"
                title="إغلاق الحافظة"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Action Bar (Auto Sync & Add manual) */}
            <div className="p-3.5 bg-white border-b border-zinc-200 space-y-3 shrink-0">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handlePasteFromDevice}
                  disabled={isReadingClipboard}
                  className="flex items-center justify-center gap-1.5 py-2.5 px-3 bg-brand-emerald hover:bg-brand-emerald-dark text-white rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer active:scale-98"
                >
                  <RefreshCw className={`w-4 h-4 text-brand-gold-light ${isReadingClipboard ? 'animate-spin' : ''}`} />
                  <span>تحديث الحافظة الآن</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowAddInput(!showAddInput)}
                  className="flex items-center justify-center gap-1.5 py-2.5 px-3 bg-brand-cream/60 hover:bg-brand-cream border border-brand-gold/30 text-brand-emerald-dark rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer active:scale-98"
                >
                  <Plus className="w-4 h-4 text-brand-gold" />
                  <span>{showAddInput ? 'إخفاء الحقل' : '+ إضافة نص جديد'}</span>
                </button>
              </div>

              {/* Collapsible Manual Input Box */}
              <AnimatePresence>
                {showAddInput && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    className="overflow-hidden space-y-2 pt-1"
                  >
                    <textarea
                      value={newText}
                      onChange={(e) => setNewText(e.target.value)}
                      placeholder="الصق أو اكتب النص هنا لحفظه في الحافظة..."
                      className="w-full p-3 rounded-xl border border-zinc-300 focus:border-brand-emerald focus:ring-2 focus:ring-brand-emerald/15 text-xs text-zinc-800 bg-zinc-50/50 outline-none resize-none h-20 font-sans"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setShowAddInput(false)}
                        className="px-3 py-1.5 text-xs text-zinc-500 hover:bg-zinc-100 rounded-lg transition-colors cursor-pointer"
                      >
                        إلغاء
                      </button>
                      <button
                        type="button"
                        onClick={handleAddManualSnippet}
                        className="px-4 py-1.5 bg-brand-emerald text-white text-xs font-bold rounded-lg hover:bg-brand-emerald-dark transition-all cursor-pointer shadow-xs"
                      >
                        حفظ في الحافظة
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Quick Search */}
              <div className="relative">
                <Search className="w-4 h-4 text-zinc-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="بحث في النصوص المنسوخة..."
                  className="w-full pr-9 pl-8 py-2 bg-zinc-50 border border-zinc-200 focus:border-brand-emerald focus:ring-2 focus:ring-brand-emerald/10 rounded-xl text-xs text-zinc-800 outline-none transition-all font-sans"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 p-0.5 text-zinc-400 hover:text-zinc-600 rounded-full"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* List of Copied Texts */}
            <ElasticContainer className="flex-1 overflow-y-auto p-3.5 space-y-3 custom-scroll">
              {filteredItems.length === 0 ? (
                <div className="py-12 px-4 text-center">
                  <div className="w-12 h-12 rounded-2xl bg-brand-cream/60 flex items-center justify-center mx-auto mb-3 text-brand-emerald">
                    <FileText className="w-6 h-6" />
                  </div>
                  <h4 className="text-sm font-bold text-zinc-700">
                    {searchQuery ? 'لا توجد نتائج مطابقة لبحثك' : 'الحافظة فارغة حالياً'}
                  </h4>
                  <p className="text-xs text-zinc-400 mt-1 max-w-xs mx-auto leading-relaxed font-sans">
                    {searchQuery
                      ? 'جرب البحث بكلمات أخرى من نص الفائدة'
                      : 'عند نسخ أي نص من أي تطبيق أو كتاب، سيتم حفظه هنا تلقائياً مع خطه وألوانه وتنسيقه.'}
                  </p>
                </div>
              ) : (
                filteredItems.map((item) => (
                  <motion.div
                    key={item.id}
                    layout
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.95 }}
                    className="group bg-white rounded-2xl p-3.5 border border-zinc-200 hover:border-brand-emerald/40 hover:shadow-md transition-all shadow-xs flex flex-col justify-between gap-3 text-right"
                  >
                    {/* Item Body Text with rich preview if HTML exists */}
                    <div 
                      onClick={() => handleSelect(item)}
                      className="cursor-pointer"
                      title="اضغط لإدراج هذا النص مع تنسيقه في الفائدة"
                    >
                      {item.html ? (
                        <div 
                          className="text-xs sm:text-[13px] leading-relaxed line-clamp-4 select-text hover:opacity-90 transition-opacity"
                          dangerouslySetInnerHTML={{ __html: item.html }}
                        />
                      ) : (
                        <p className="text-xs sm:text-[13px] text-zinc-800 font-sans leading-relaxed line-clamp-4 select-text hover:text-brand-emerald-dark transition-colors">
                          {item.text}
                        </p>
                      )}
                    </div>

                    {/* Metadata & Actions */}
                    <div className="flex items-center justify-between pt-2 border-t border-zinc-100 text-[11px] text-zinc-400">
                      <div className="flex items-center gap-2 font-sans">
                        <span className="flex items-center gap-1">
                          <Clock className="w-3 h-3 text-zinc-400" />
                          <span>{formatTime(item.createdAt)}</span>
                        </span>
                        {item.html && (
                          <span className="px-1.5 py-0.5 bg-brand-gold/10 text-brand-emerald-dark text-[10px] font-bold rounded-md flex items-center gap-1">
                            <Sparkles className="w-2.5 h-2.5 text-brand-gold" />
                            <span>منسق</span>
                          </span>
                        )}
                        <span>•</span>
                        <span>{item.text.length} حرف</span>
                      </div>

                      <div className="flex items-center gap-1">
                        {/* Copy button */}
                        <button
                          type="button"
                          onClick={(e) => handleCopyItem(item, e)}
                          className="p-1.5 text-zinc-500 hover:text-brand-emerald hover:bg-brand-cream/60 rounded-lg transition-colors cursor-pointer"
                          title="نسخ النص مع التنسيق"
                        >
                          {copiedId === item.id ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>

                        {/* Delete button */}
                        <button
                          type="button"
                          onClick={(e) => handleDeleteItem(item.id, e)}
                          className="p-1.5 text-zinc-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                          title="حذف هذا النص من الحافظة"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>

                        {/* Insert Button */}
                        <button
                          type="button"
                          onClick={() => handleSelect(item)}
                          className="flex items-center gap-1 px-2.5 py-1 bg-brand-emerald text-white hover:bg-brand-emerald-dark rounded-lg font-bold text-[11px] transition-all shadow-2xs cursor-pointer active:scale-95 ml-1"
                        >
                          <span>إدراج</span>
                          <CornerDownLeft className="w-3 h-3 text-brand-gold-light" />
                        </button>
                      </div>
                    </div>
                  </motion.div>
                ))
              )}
            </ElasticContainer>

            {/* Footer */}
            {items.length > 0 && (
              <div className="p-3 bg-zinc-50 border-t border-zinc-200 flex items-center justify-between shrink-0 text-xs">
                <span className="text-zinc-500 font-sans text-[11px]">
                  مجموع النصوص: <strong className="text-zinc-700">{items.length}</strong>
                </span>
                <button
                  type="button"
                  onClick={handleClearAll}
                  className="text-[11px] text-red-500 hover:text-red-700 font-bold hover:underline cursor-pointer flex items-center gap-1"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>مسح كافة نصوص الحافظة</span>
                </button>
              </div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
