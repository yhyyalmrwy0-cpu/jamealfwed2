import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import { Download, Share2, Copy, Check, X, FileText, Smartphone, AlertCircle, RefreshCw, Upload } from 'lucide-react';
import { exportBackupFile } from '../utils/nativeExport';

interface AndroidBackupModalProps {
  isOpen: boolean;
  onClose: () => void;
  backupDataString: string;
  filename?: string;
  onRestoreBackup?: (backupDataStr: string) => boolean | void;
  showToast: (msg: string, type: 'success' | 'info' | 'warning') => void;
}

export const AndroidBackupModal: React.FC<AndroidBackupModalProps> = ({
  isOpen,
  onClose,
  backupDataString,
  filename = `جامع_الفوائد_احتياطي_${new Date().toISOString().split('T')[0]}.json`,
  onRestoreBackup,
  showToast,
}) => {
  const [activeTab, setActiveTab] = useState<'export' | 'import_text'>('export');
  const [copied, setCopied] = useState(false);
  const [pastedText, setPastedText] = useState('');
  const [isExporting, setIsExporting] = useState(false);

  if (!isOpen) return null;

  const handleShareNative = async () => {
    setIsExporting(true);
    try {
      const result = await exportBackupFile(backupDataString, filename, {
        title: 'نسخة احتياطية - جامع الفوائد',
        description: `نسخة احتياطية لبيانات ومدونات جامع الفوائد (${filename})`,
      });
      if (result.success) {
        showToast(result.message, 'success');
      } else {
        showToast(result.message, 'warning');
      }
    } catch (e) {
      showToast('تعذرت المشاركة عبر نظام أندرويد.', 'warning');
    } finally {
      setIsExporting(false);
    }
  };

  const handleDirectDownload = async () => {
    setIsExporting(true);
    try {
      const result = await exportBackupFile(backupDataString, filename, {
        forceDownloadOnly: true,
      });
      if (result.success) {
        showToast('تم بدء تحميل ملف النسخة الاحتياطية على جهازك! 📥', 'success');
      } else {
        showToast('فشل التنزيل المباشر، يمكنك استخدام زر المشاركة أو نسخ النص.', 'warning');
      }
    } finally {
      setIsExporting(false);
    }
  };

  const handleCopyText = async () => {
    try {
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(backupDataString);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = backupDataString;
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
      }
      setCopied(true);
      showToast('تم نسخ كامل نص النسخة الاحتياطية إلى الحافظة بنجاح! 📋✨', 'success');
      setTimeout(() => setCopied(false), 3000);
    } catch (e) {
      showToast('فشل نسخ النص، يرجى المحاولة يدوياً.', 'warning');
    }
  };

  const handleRestoreFromPastedText = () => {
    if (!pastedText.trim()) {
      showToast('يرجى لصق نص النسخة الاحتياطية أولاً!', 'warning');
      return;
    }

    try {
      const parsed = JSON.parse(pastedText.trim());
      if (!parsed || (!Array.isArray(parsed.benefits) && !Array.isArray(parsed.queries))) {
        showToast('النص الملصق غير صالح، تأكد من نسخه من تطبيق جامع الفوائد بدقة.', 'warning');
        return;
      }

      if (onRestoreBackup) {
        const success = onRestoreBackup(pastedText.trim());
        if (success !== false) {
          showToast('تمت استعادة النسخة الاحتياطية بنجاح من النص الملصق! 🎉', 'success');
          setPastedText('');
          onClose();
        }
      }
    } catch (err) {
      showToast('خطأ في قراءة صيغة البيانات، تأكد من صحة النص واكتماله.', 'warning');
    }
  };

  return (
    <AnimatePresence>
      {isOpen && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 z-[99999] flex items-center justify-center p-3 sm:p-4 font-sans text-right">
          {/* Backdrop with blur */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/65 backdrop-blur-md cursor-pointer"
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 0 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 0 }}
            transition={{ type: 'spring', damping: 25, stiffness: 300 }}
            className="bg-white rounded-3xl shadow-2xl border border-zinc-200 w-full max-w-lg overflow-hidden flex flex-col max-h-[90vh] relative z-10"
          >
        {/* Header */}
        <div className="bg-gradient-to-r from-brand-emerald-dark to-brand-emerald p-4 text-white flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Smartphone className="w-5 h-5 text-brand-gold-light" />
            <div>
              <h3 className="font-bold text-sm">تصدير واستعادة النسخة الاحتياطية (Android)</h3>
              <p className="text-[10px] text-emerald-100/90">متوافق مع تطبيقات أندرويد وجميع الأجهزة</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 hover:bg-white/10 rounded-lg transition-colors text-white/80 hover:text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Switcher */}
        <div className="flex border-b border-zinc-200 bg-zinc-50 p-1.5 gap-1.5">
          <button
            type="button"
            onClick={() => setActiveTab('export')}
            className={`flex-1 py-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
              activeTab === 'export'
                ? 'bg-white text-brand-emerald-dark shadow-sm border border-zinc-200'
                : 'text-zinc-500 hover:text-zinc-800'
            }`}
          >
            <Download className="w-3.5 h-3.5" />
            <span>خيارات تصدير النسخة 📤</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('import_text')}
            className={`flex-1 py-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
              activeTab === 'import_text'
                ? 'bg-white text-brand-emerald-dark shadow-sm border border-zinc-200'
                : 'text-zinc-500 hover:text-zinc-800'
            }`}
          >
            <Upload className="w-3.5 h-3.5" />
            <span>استيراد بلصق النص 📋</span>
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-5 overflow-y-auto space-y-4 text-right">
          {activeTab === 'export' ? (
            <div className="space-y-3">
              <div className="p-3 bg-brand-cream/30 border border-brand-cream/60 rounded-xl text-xs text-zinc-700 leading-relaxed">
                💡 <span className="font-bold">لتطبيق Android Studio:</span> يمكنك استخدام زر <strong>المشاركة والحفظ لنظام أندرويد</strong> ليفتح لك نظام الهاتف نافذة الحفظ المباشر في الذاكرة، أو مجلد التنزيلات، أو مشاركتها عبر جوجل درايف والواتساب مباشرة كأي تطبيق أصلي!
              </div>

              {/* 1. Android Native System Share & Save */}
              <button
                type="button"
                onClick={handleShareNative}
                disabled={isExporting}
                className="w-full p-3.5 bg-gradient-to-r from-brand-emerald to-brand-emerald-light hover:opacity-95 text-white rounded-xl font-bold text-xs flex items-center justify-between shadow-md transition-all active:scale-[0.98] cursor-pointer"
              >
                <div className="flex items-center gap-2.5">
                  <div className="p-2 bg-white/20 rounded-lg">
                    <Share2 className="w-4 h-4 text-brand-gold-light" />
                  </div>
                  <div className="text-right">
                    <span className="block text-xs font-bold">مشاركة وحفظ في ملفات الأندرويد 📲</span>
                    <span className="block text-[10px] text-emerald-100 font-normal">
                      يحفظ في مدير ملفات أندرويد، جوجل درايف، أو المشاركة
                    </span>
                  </div>
                </div>
                <span className="text-[10px] bg-white/20 px-2 py-0.5 rounded-full font-bold">موصى به للأندرويد ✨</span>
              </button>

              {/* 2. Direct File Download */}
              <button
                type="button"
                onClick={handleDirectDownload}
                disabled={isExporting}
                className="w-full p-3 bg-zinc-50 hover:bg-zinc-100 border border-zinc-200 text-zinc-800 rounded-xl font-bold text-xs flex items-center justify-between transition-all active:scale-[0.98] cursor-pointer"
              >
                <div className="flex items-center gap-2.5">
                  <div className="p-2 bg-zinc-200 rounded-lg text-zinc-700">
                    <Download className="w-4 h-4" />
                  </div>
                  <div className="text-right">
                    <span className="block text-xs font-bold">تنزيل مباشر كملف (.json) 📥</span>
                    <span className="block text-[10px] text-zinc-500 font-normal">
                      حفظ الملف مباشرة في مجلد التنزيلات
                    </span>
                  </div>
                </div>
              </button>

              {/* 3. Copy Full Backup JSON Text */}
              <button
                type="button"
                onClick={handleCopyText}
                className={`w-full p-3 border rounded-xl font-bold text-xs flex items-center justify-between transition-all active:scale-[0.98] cursor-pointer ${
                  copied
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                    : 'bg-zinc-50 hover:bg-zinc-100 border-zinc-200 text-zinc-800'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <div className={`p-2 rounded-lg ${copied ? 'bg-emerald-200 text-emerald-800' : 'bg-zinc-200 text-zinc-700'}`}>
                    {copied ? <Check className="w-4 h-4 text-emerald-700" /> : <Copy className="w-4 h-4" />}
                  </div>
                  <div className="text-right">
                    <span className="block text-xs font-bold">
                      {copied ? 'تم نسخ نص النسخة الاحتياطية بنجاح! 📋' : 'نسخ نص النسخة الاحتياطية كاملاً 📋'}
                    </span>
                    <span className="block text-[10px] text-zinc-500 font-normal">
                      يمكنك لصقها في الملاحظات أو إرسالها وحفظها
                    </span>
                  </div>
                </div>
                {copied && <span className="text-[10px] font-bold text-emerald-700">تم النسخ ✅</span>}
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 leading-relaxed">
                📋 <span className="font-bold">استعادة فورية عبر النص:</span> إذا قمت بنسخ نص النسخة الاحتياطية سابقاً، الصقه في المربع أدناه ثم اضغط استعادة ليتم استرجاع كامل الفوائد والبيانات فوراً.
              </div>

              <div>
                <label className="block text-xs font-bold text-zinc-700 mb-1.5">
                  الصق نص ملف النسخة الاحتياطية (JSON):
                </label>
                <textarea
                  value={pastedText}
                  onChange={(e) => setPastedText(e.target.value)}
                  placeholder='{"benefits": [...], "queries": [...]}'
                  dir="ltr"
                  rows={6}
                  className="w-full p-3 rounded-xl border border-zinc-300 text-xs font-mono bg-zinc-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-emerald resize-none"
                />
              </div>

              <button
                type="button"
                onClick={handleRestoreFromPastedText}
                className="w-full py-3 bg-brand-emerald hover:bg-brand-emerald-light text-white font-bold text-xs rounded-xl flex items-center justify-center gap-2 shadow-md transition-all cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
                <span>استعادة البيانات والفوائد الآن 🔄</span>
              </button>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-3.5 bg-zinc-50 border-t border-zinc-200 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 text-xs font-bold text-zinc-600 hover:bg-zinc-200 rounded-xl transition-all cursor-pointer"
          >
            إغلاق
          </button>
        </div>
      </motion.div>
    </div>,
    document.body
    )}
  </AnimatePresence>
  );
};
