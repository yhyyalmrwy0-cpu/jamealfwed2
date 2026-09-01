/**
 * Native Android & Cross-Platform Backup & Export Engine for جامع الفوائد.
 * Ensures 100% native compatibility when the web application is wrapped into an Android App
 * (via Android Studio, WebView, Capacitor, Cordova, TWA, or PWA).
 */

export interface ExportBackupResult {
  success: boolean;
  method: 'android_bridge' | 'web_share' | 'file_picker' | 'blob_download' | 'clipboard' | 'modal';
  message: string;
}

/**
 * Detects if the current environment is Android or Android WebView
 */
export function isAndroidDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || navigator.vendor || (window as any).opera || '';
  return /android/i.test(ua);
}

/**
 * Detects if running inside an Android WebView container (Android Studio app wrapper)
 */
export function isAndroidWebView(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return isAndroidDevice() && (/wv|\.0\.0\.0|Version\/[\d.]+/i.test(ua) || !!(window as any).Android || !!(window as any).AndroidInterface || !!(window as any).AndroidBridge);
}

/**
 * Universal Native Export Function:
 * 1. Checks Android Studio JavaScript Interface bridges (`window.Android`, `window.AndroidInterface`, etc.)
 * 2. Checks Web Share API with File payload (Supported natively on Android OS to save to Files/Drive/WhatsApp)
 * 3. Checks File System Access API (showSaveFilePicker)
 * 4. Fallbacks to DOM Blob Object URL download with proper cleanup
 */
export async function exportBackupFile(
  dataStr: string,
  filename: string = `جامع_الفوائد_احتياطي_${new Date().toISOString().split('T')[0]}.json`,
  options?: {
    title?: string;
    description?: string;
    forceDownloadOnly?: boolean;
    onFallbackModalNeeded?: (dataStr: string, filename: string) => void;
  }
): Promise<ExportBackupResult> {
  const title = options?.title || 'نسخة احتياطية - جامع الفوائد';
  const description = options?.description || `ملف النسخة الاحتياطية لتطبيق جامع الفوائد (${filename})`;

  // 1. Check for Android Studio JavaScript Bridge (@JavascriptInterface)
  try {
    const android = (window as any).Android || (window as any).AndroidInterface || (window as any).AndroidBridge || (window as any).JSBridge || (window as any).AppBridge;
    if (android) {
      if (typeof android.saveBackup === 'function') {
        android.saveBackup(dataStr, filename);
        return { success: true, method: 'android_bridge', message: 'تم حفظ النسخة عبر نظام أندرويد بنجاح! 📱' };
      }
      if (typeof android.saveFile === 'function') {
        android.saveFile(filename, dataStr, 'application/json');
        return { success: true, method: 'android_bridge', message: 'تم حفظ الملف عبر نظام أندرويد بنجاح! 📱' };
      }
      if (typeof android.shareFile === 'function') {
        android.shareFile(filename, dataStr);
        return { success: true, method: 'android_bridge', message: 'تم فتح خيارات المشاركة والحفظ في أندرويد! 📲' };
      }
      if (typeof android.exportData === 'function') {
        android.exportData(dataStr, filename);
        return { success: true, method: 'android_bridge', message: 'تم تصدير البيانات بنجاح! 📱' };
      }
      if (typeof android.downloadFile === 'function') {
        android.downloadFile(dataStr, filename, 'application/json');
        return { success: true, method: 'android_bridge', message: 'تم بدء التنزيل بنجاح! 📥' };
      }
    }
  } catch (e) {
    console.warn('[جامع الفوائد] Android bridge error:', e);
  }

  // 2. Try Native Android Web Share API with File (Supported in Android WebView & Android Chrome)
  // This opens Android's native share/save sheet allowing user to Save to Device / Drive / Files / Apps
  if (!options?.forceDownloadOnly && typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      const blob = new Blob([dataStr], { type: 'application/json;charset=utf-8' });
      const file = new File([blob], filename, { type: 'application/json' });

      // Check if navigator can share files
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          title,
          text: description,
          files: [file],
        });
        return { success: true, method: 'web_share', message: 'تمت مشاركة وحفظ النسخة الاحتياطية بنجاح! 📲' };
      }
    } catch (shareErr: any) {
      // If user cancelled the share dialog, do not treat as error
      if (shareErr.name === 'AbortError') {
        return { success: true, method: 'web_share', message: 'تم إلغاء المشاركة من قِبل المستخدم.' };
      }
      console.warn('[جامع الفوائد] Web Share API with file not completed, falling back to direct download:', shareErr);
    }
  }

  // 3. Try File System Access API (showSaveFilePicker)
  if (!isAndroidDevice() && typeof window !== 'undefined' && 'showSaveFilePicker' in window) {
    try {
      const handle = await (window as any).showSaveFilePicker({
        suggestedName: filename,
        types: [{
          description: 'ملف نسخة احتياطية JSON',
          accept: { 'application/json': ['.json'] },
        }],
      });
      const writable = await handle.createWritable();
      await writable.write(dataStr);
      await writable.close();
      return { success: true, method: 'file_picker', message: 'تم حفظ النسخة الاحتياطية بنجاح في المكان المحدد! 💾' };
    } catch (fsErr: any) {
      if (fsErr.name === 'AbortError') {
        return { success: true, method: 'file_picker', message: 'تم إلغاء الحفظ.' };
      }
      console.warn('[جامع الفوائد] showSaveFilePicker failed, trying Blob download:', fsErr);
    }
  }

  // 4. Reliable Blob Object URL Download (with DOM attachment and delayed cleanup)
  try {
    const blob = new Blob([dataStr], { type: 'application/json;charset=utf-8' });
    const objectUrl = URL.createObjectURL(blob);

    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = filename;
    link.setAttribute('target', '_blank');
    link.setAttribute('rel', 'noopener noreferrer');
    link.style.display = 'none';

    document.body.appendChild(link);
    link.click();

    setTimeout(() => {
      try {
        document.body.removeChild(link);
        URL.revokeObjectURL(objectUrl);
      } catch (cleanupErr) {
        // ignore cleanup error
      }
    }, 1500);

    return { success: true, method: 'blob_download', message: 'تم بدء تحميل النسخة الاحتياطية على جهازك! 📥' };
  } catch (downloadErr) {
    console.error('[جامع الفوائد] Direct download failed:', downloadErr);
    
    // 5. If everything failed, copy to clipboard or invoke fallback callback
    if (options?.onFallbackModalNeeded) {
      options.onFallbackModalNeeded(dataStr, filename);
      return { success: true, method: 'modal', message: 'يرجى اختيار طريقة حفظ النسخة الاحتياطية.' };
    }

    try {
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(dataStr);
        return { success: true, method: 'clipboard', message: 'تم نسخ نص النسخة الاحتياطية إلى الحافظة لتعذر التنزيل التلقائي! 📋' };
      }
    } catch (clipErr) {
      console.error('Clipboard copy also failed:', clipErr);
    }

    return { success: false, method: 'blob_download', message: 'تعذر تنزيل النسخة الاحتياطية، يرجى المحاولة لاحقاً.' };
  }
}
