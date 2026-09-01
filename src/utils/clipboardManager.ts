import type { ClipboardItem } from '../types';

export const CLIPBOARD_STORAGE_KEY = 'jame_fawaid_clipboard_items';
export const CLIPBOARD_UPDATE_EVENT = 'jame_fawaid_clipboard_updated';

// Get all clipboard items from storage
export function getSavedClipboardItems(): ClipboardItem[] {
  try {
    const saved = localStorage.getItem(CLIPBOARD_STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed)) {
        return parsed;
      }
    }
  } catch (e) {
    console.error('Failed to load clipboard items:', e);
  }
  return [];
}

// Save all clipboard items to storage and notify listeners
export function saveClipboardItems(items: ClipboardItem[]): void {
  try {
    localStorage.setItem(CLIPBOARD_STORAGE_KEY, JSON.stringify(items.slice(0, 100))); // Keep last 100 items
    window.dispatchEvent(new CustomEvent(CLIPBOARD_UPDATE_EVENT, { detail: items }));
  } catch (e) {
    console.error('Failed to persist clipboard items:', e);
  }
}

// Add a single item (with duplicate prevention based on trimmed text)
export function addClipboardItem(text: string, html?: string, sourceLabel?: string): boolean {
  if (!text || !text.trim()) return false;
  const trimmedText = text.trim();
  const currentItems = getSavedClipboardItems();

  // Check if top item is already identical to avoid redundant duplicates
  if (currentItems.length > 0 && currentItems[0].text.trim() === trimmedText) {
    // If it now has richer HTML, update top item
    if (html && !currentItems[0].html) {
      currentItems[0].html = html;
      saveClipboardItems(currentItems);
    }
    return false;
  }

  // Remove existing older copy of the exact same text if present to bump to top
  const filtered = currentItems.filter(item => item.text.trim() !== trimmedText);

  const newItem: ClipboardItem = {
    id: `clip_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    text: trimmedText,
    html: html && html !== trimmedText ? html : undefined,
    createdAt: Date.now(),
    sourceLabel
  };

  saveClipboardItems([newItem, ...filtered]);
  return true;
}

// Global auto-sync function: Reads device clipboard in background when permitted
export async function syncFromSystemClipboard(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.clipboard) return false;

  try {
    // Attempt rich clipboard read if supported
    if (navigator.clipboard.read) {
      try {
        const clipboardItems = await navigator.clipboard.read();
        for (const item of clipboardItems) {
          let htmlContent: string | undefined;
          let textContent: string | undefined;

          if (item.types.includes('text/html')) {
            const blob = await item.getType('text/html');
            htmlContent = await blob.text();
          }

          if (item.types.includes('text/plain')) {
            const blob = await item.getType('text/plain');
            textContent = await blob.text();
          }

          if (textContent && textContent.trim()) {
            return addClipboardItem(textContent, htmlContent);
          }
        }
      } catch (err) {
        // Fallback to readText if read() permission differs
      }
    }

    // Fallback to readText
    if (navigator.clipboard.readText) {
      const text = await navigator.clipboard.readText();
      if (text && text.trim()) {
        return addClipboardItem(text);
      }
    }
  } catch (err) {
    // Permission might be denied or window not focused; silently ignore in background
  }
  return false;
}

// Global listener initializer for automatic clipboard tracking
let isListenerInitialized = false;

export function initGlobalClipboardTracker(): () => void {
  if (isListenerInitialized || typeof window === 'undefined') {
    return () => {};
  }
  isListenerInitialized = true;

  // 1. Intercept any copy event within the app to capture rich HTML & plain text instantly
  const handleCopy = (e: ClipboardEvent) => {
    try {
      const selection = window.getSelection();
      if (!selection || selection.rangeCount === 0) return;

      const plainText = selection.toString();
      if (!plainText || !plainText.trim()) return;

      // Extract HTML formatting from the selected range
      const container = document.createElement('div');
      for (let i = 0; i < selection.rangeCount; i++) {
        container.appendChild(selection.getRangeAt(i).cloneContents());
      }
      const richHtml = container.innerHTML;

      // Add to clipboard storage immediately without delay
      setTimeout(() => {
        addClipboardItem(plainText, richHtml);
      }, 10);
    } catch (err) {
      console.warn('Error capturing copy event:', err);
    }
  };

  // 2. Window focus & visibilitychange listener: Auto-detects texts copied outside the app
  const handleFocusOrVisibility = () => {
    if (document.visibilityState === 'visible' || document.hasFocus()) {
      syncFromSystemClipboard();
    }
  };

  window.addEventListener('copy', handleCopy);
  window.addEventListener('focus', handleFocusOrVisibility);
  document.addEventListener('visibilitychange', handleFocusOrVisibility);

  // Initial sync on startup
  syncFromSystemClipboard();

  return () => {
    window.removeEventListener('copy', handleCopy);
    window.removeEventListener('focus', handleFocusOrVisibility);
    document.removeEventListener('visibilitychange', handleFocusOrVisibility);
    isListenerInitialized = false;
  };
}
