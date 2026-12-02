import { Benefit, CATEGORIES } from './types';
import JSZip from 'jszip';
import {
  Document,
  Packer,
  Paragraph,
  TextRun,
  AlignmentType,
  PageBreak
} from 'docx';

export function stripHtml(html: string): string {
  if (!html) return '';
  const doc = new DOMParser().parseFromString(html, 'text/html');
  return doc.body.textContent || '';
}

export function isHtmlContent(str: string): boolean {
  if (!str) return false;
  return /<[a-z][\s\S]*>/i.test(str);
}

/**
 * Highlights matches in HTML content while safely preserving all HTML tags, styling, colors, and font sizes.
 */
export function highlightHtmlText(html: string, query: string | undefined): string {
  if (!html) return '';
  if (!query || !query.trim()) return html;

  try {
    if (typeof window === 'undefined') return html;
    const parser = new DOMParser();
    const doc = parser.parseFromString(`<div>${html}</div>`, 'text/html');
    const container = doc.body.firstElementChild;
    if (!container) return html;

    const walker = doc.createTreeWalker(container, NodeFilter.SHOW_TEXT, null);
    const textNodes: Node[] = [];
    let currentNode: Node | null;
    while ((currentNode = walker.nextNode())) {
      textNodes.push(currentNode);
    }

    textNodes.forEach((node) => {
      const text = node.nodeValue || '';
      if (!text.trim()) return;

      const spans = getHighlightSpans(text, query);
      if (spans.length === 0) return;

      const fragment = doc.createDocumentFragment();
      let lastIndex = 0;

      spans.forEach((span) => {
        if (span.start > lastIndex) {
          fragment.appendChild(doc.createTextNode(text.substring(lastIndex, span.start)));
        }
        const mark = doc.createElement('mark');
        mark.className = 'bg-yellow-200 text-yellow-950 font-bold px-0.5 rounded-sm';
        mark.textContent = text.substring(span.start, span.end);
        fragment.appendChild(mark);
        lastIndex = span.end;
      });

      if (lastIndex < text.length) {
        fragment.appendChild(doc.createTextNode(text.substring(lastIndex)));
      }

      if (node.parentNode) {
        node.parentNode.replaceChild(fragment, node);
      }
    });

    return container.innerHTML;
  } catch (e) {
    console.error('Error highlighting HTML text:', e);
    return html;
  }
}

export async function copyRichText(plainText: string, html?: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      if (html && navigator.clipboard.write) {
        try {
          const blobPlain = new Blob([plainText], { type: 'text/plain' });
          const blobHtml = new Blob([html], { type: 'text/html' });
          await navigator.clipboard.write([
            new ClipboardItem({
              'text/plain': blobPlain,
              'text/html': blobHtml,
            })
          ]);
          return true;
        } catch (e) {
          // Fallback to writeText
        }
      }
      if (navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(plainText);
        return true;
      }
    }
  } catch (err) {
    console.warn('Clipboard copy error:', err);
  }
  return false;
}

/**
 * Converts a standard Gregorian date string (YYYY-MM-DD) into a dual Hijri and Gregorian Arabic formatted string.
 * Example: "2026-06-25" -> "١٠ محرم ١٤٤٨ هـ - الموافق ٢٥ يونيو ٢٠٢٦ م"
 */
export function formatToHijriAndGregorian(dateStr: string): string {
  if (!dateStr) return '';
  
  try {
    // Safe parse to avoid UTC timezone-shift issues
    const parts = dateStr.split('-');
    let dateObj: Date;
    if (parts.length === 3) {
      const year = parseInt(parts[0], 10);
      const month = parseInt(parts[1], 10) - 1; // 0-indexed
      const day = parseInt(parts[2], 10);
      // Create at noon to prevent day-shifting with timezone offsets
      dateObj = new Date(year, month, day, 12, 0, 0);
    } else {
      dateObj = new Date(dateStr);
    }

    if (isNaN(dateObj.getTime())) {
      return dateStr;
    }

    // Format Hijri using Saudi Arabia's official Um Al-Qura calendar
    const hijriFormatter = new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura', {
      day: 'numeric',
      month: 'long',
      year: 'numeric'
    });
    
    // Format Gregorian in Arabic locale
    const gregorianFormatter = new Intl.DateTimeFormat('ar-EG', {
      day: 'numeric',
      month: 'long',
      year: 'numeric'
    });

    const hijriFormatted = hijriFormatter.format(dateObj);
    const gregorianFormatted = gregorianFormatter.format(dateObj);

    return `${hijriFormatted} هـ - الموافق ${gregorianFormatted} م`;
  } catch (error) {
    return dateStr;
  }
}

/**
 * Returns today's date in Gregorian format (YYYY-MM-DD)
 */
export function getTodayGregorianString(): string {
  const today = new Date();
  return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
}

/**
 * Helper to get only the current Hijri year or full Hijri text for labels
 */
export function getCurrentHijriDateString(): string {
  return formatToHijriAndGregorian(getTodayGregorianString());
}

/**
 * Generates an elegant print-ready frame which renders beautifully on desktop and mobile.
 * Allows the user to download a high-quality Arabic PDF with correct font shaping, RTL, page-breaks,
 * and professional grid formatting. Supports:
 * 1. Grid Table Layout (جدول منظم)
 * 2. Scientific Book Layout (كتاب علمي مطبوع) with optional cover page and numbered pages.
 */
export function exportBenefitsToPDF(
  benefits: any[],
  style: 'grid' | 'book',
  bookTitle: string,
  authorName: string,
  appEmail: string,
  includeCover: boolean = true,
  selectedCategory: string = 'all',
  pdfTheme: string = 'emerald',
  isPreviewOnly: boolean = false
) {
  const printWindow = window.open('', '_blank');
  if (!printWindow) {
    alert('الرجاء السماح بالنوافذ المنبثقة (Popups) لتتمكن من تصدير ملف PDF.');
    return;
  }

  const currentDateText = formatToHijriAndGregorian(getTodayGregorianString());
  const hijriYearOnly = currentDateText.includes('١٤٤') ? currentDateText.match(/١٤٤\d/)?.[0] || '١٤٤٨' : '١٤٤٨';

  const printedBenefits = selectedCategory === 'all'
    ? benefits
    : benefits.filter(b => b.category === selectedCategory);

  const totalCount = printedBenefits.length;

  // Resolve which categories to process
  let categoriesToProcess: string[] = [];
  if (selectedCategory === 'all') {
    categoriesToProcess = CATEGORIES.filter(cat => printedBenefits.some(b => b.category === cat));
    
    // Check if there are any benefits with other categories not inside CATEGORIES
    printedBenefits.forEach(b => {
      if (b.category && !CATEGORIES.includes(b.category as any) && !categoriesToProcess.includes(b.category)) {
        categoriesToProcess.push(b.category);
      }
    });
  } else {
    categoriesToProcess = [selectedCategory];
  }

  // Dynamic Design Customizations based on chosen theme and style
  let primaryColor = '#1e3a2b';
  let accentColor = '#b5944e';
  let rowEvenColor = '#faf8f5';
  let borderColor = '#d4cfc5';
  
  let bookBg = '#fdfbf7';
  let bookPrimary = '#1e3a2b';
  let bookAccent = '#b5944e';
  let bookTextColor = '#111111';
  let bookBorder = '14px double #1e3a2b';
  let bookOutline = '3px solid #b5944e';
  let bookHeadingFont = "'Tajawal', sans-serif";
  let bookContentFont = "'Amiri', serif";
  let coverCardBg = '#fdfcf9';
  let coverAuthorBoxBg = '#f7f3e8';
  let coverAuthorBoxBorder = '1px solid #dcd3b8';
  let tableHeaderBg = '#1e3a2b';
  let tableHeaderTextColor = '#ffffff';

  if (style === 'grid') {
    if (pdfTheme === 'sapphire') {
      primaryColor = '#1e3a8a';
      accentColor = '#06b6d4';
      rowEvenColor = '#f1f5f9';
      borderColor = '#cbd5e1';
      tableHeaderBg = '#1e3a8a';
    } else if (pdfTheme === 'ruby') {
      primaryColor = '#7f1d1d';
      accentColor = '#c2410c';
      rowEvenColor = '#fff5f5';
      borderColor = '#fca5a5';
      tableHeaderBg = '#7f1d1d';
    } else if (pdfTheme === 'charcoal') {
      primaryColor = '#18181b';
      accentColor = '#10b981';
      rowEvenColor = '#f4f4f5';
      borderColor = '#e4e4e7';
      tableHeaderBg = '#18181b';
    }
  } else if (style === 'book') {
    if (pdfTheme === 'royal') {
      bookBg = '#faf5ff';
      bookPrimary = '#1e1b4b';
      bookAccent = '#eab308';
      bookTextColor = '#1e1b4b';
      bookBorder = '14px double #1e1b4b';
      bookOutline = '3px solid #eab308';
      coverCardBg = '#faf8ff';
      coverAuthorBoxBg = '#f3e8ff';
      coverAuthorBoxBorder = '1px solid #ddd6fe';
    } else if (pdfTheme === 'minimal') {
      bookBg = '#ffffff';
      bookPrimary = '#18181b';
      bookAccent = '#71717a';
      bookTextColor = '#1c1917';
      bookBorder = '2px solid #27272a';
      bookOutline = '1px dashed #a1a1aa';
      coverCardBg = '#ffffff';
      coverAuthorBoxBg = '#f4f4f5';
      coverAuthorBoxBorder = '1px solid #e4e4e7';
    }
  }

  // Generate Table/Grid layout rows safely
  let rowsHTML = '';
  if (style === 'grid') {
    categoriesToProcess.forEach(category => {
      const catBenefits = printedBenefits.filter(b => b.category === category);
      if (catBenefits.length === 0) return;

      rowsHTML += `
        <div class="category-section-title">📋 قسم ${category}</div>
        <table>
          <colgroup>
            <col style="width: 4%;">
            <col style="width: 16%;">
            <col style="width: 38%;">
            <col style="width: 12%;">
            <col style="width: 15%;">
            <col style="width: 15%;">
          </colgroup>
          <thead>
            <tr>
              <th style="text-align: center; white-space: nowrap;">م</th>
              <th style="white-space: nowrap;">العنوان</th>
              <th>نص الفائدة المقيدة</th>
              <th style="white-space: nowrap;">المصدر / الكتاب</th>
              <th style="text-align: center; white-space: nowrap;">التصنيف</th>
              <th style="text-align: center; white-space: nowrap;">تاريخ القيد</th>
            </tr>
          </thead>
          <tbody>
            ${catBenefits.map((b, idx) => `
              <tr>
                <td style="text-align: center; font-weight: bold; color: ${primaryColor};">${idx + 1}</td>
                <td style="font-weight: bold; color: #1a1a1a; font-family: 'Tajawal', sans-serif;">${b.title}</td>
                <td class="content-cell">${b.content}</td>
                <td style="color: #444; font-family: 'Tajawal', sans-serif;">${b.source || 'غير محدد'}</td>
                <td style="text-align: center; white-space: nowrap;"><span class="badge">${b.category}</span></td>
                <td style="text-align: center; color: #555; direction: rtl; font-size: 11px; white-space: nowrap;">${formatToHijriAndGregorian(b.date).split(' - ')[0]}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      `;
    });
  }

  // Generate Scientific Book chapters/sections
  let bookChaptersHTML = '';
  if (style === 'book') {
    categoriesToProcess.forEach(category => {
      const catBenefits = printedBenefits.filter(b => b.category === category);
      if (catBenefits.length === 0) return;

      bookChaptersHTML += `
        <div class="category-section-title book-category-title">📖 قسم ${category}</div>
      `;

      bookChaptersHTML += catBenefits.map((b, idx) => `
        <div class="book-benefit">
          <div class="book-title-container">
            <span class="book-index">الفائدة (${idx + 1})</span>
            <h3 class="book-benefit-title">${b.title}</h3>
          </div>
          
          <div class="book-benefit-content">${b.content}</div>
          
          <div class="book-benefit-meta">
            <div><strong>المصدر / الكتاب:</strong> ${b.source || 'مسودة شخصية'}</div>
            <div><strong>التصنيف:</strong> ${b.category}</div>
            <div><strong>تاريخ التدوين:</strong> ${formatToHijriAndGregorian(b.date).split(' - ')[0]}</div>
          </div>
        </div>
      `).join('');
    });
  }

  // Generate Book Cover HTML if selected
  const coverHTML = includeCover && style === 'book' ? `
    <div class="book-cover">
      <!-- Decorative Gold Corners -->
      <div class="cover-corner top-right"></div>
      <div class="cover-corner top-left"></div>
      <div class="cover-corner bottom-right"></div>
      <div class="cover-corner bottom-left"></div>

      <div class="cover-top">
        <div class="cover-top-brand">خِزَانَةُ الفَوَائِدِ وَالشَّوَارِدِ العِلميَّة</div>
        <div class="cover-top-sub">« مَنْ كَتَبَ فَقَدْ قَيَّدَ، وَمَنْ حَفِظَ فَقَدْ شَرَدَ »</div>
      </div>
      
      <div class="cover-main">
        <div class="cover-ornament">✦ ❊ ✦</div>
        
        <div class="cover-title-shield">
          <h1 class="cover-title">${bookTitle || 'جامع الفوائد والفرائد العلمية'}</h1>
        </div>
        
        <div class="cover-divider"></div>
        <p class="cover-subtitle">مَجموعٌ مباركٌ يشتمل على نفائس الفوائد، وغرائب النكات، وبواهر الشوارد المستقاة من بطون الدفاتر وحواشي الكتب الأثرية</p>
        
        <div class="cover-author-box">
          <div class="cover-author-label">جَمَعَهُ وَعُنِيَ بِتَقْيِيدِهِ وَتَصْنِيفِهِ الشَّيْخُ:</div>
          <div class="cover-author">${authorName || 'طالب العلم الباحث'}</div>
        </div>
      </div>
      
      <div class="cover-footer">
        <div class="cover-date-badge">عام ${hijriYearOnly} هـ - الموافق ${new Date().getFullYear()} م</div>
        <div class="cover-sys-info">طُبِع وتنسيقه آلِياً بواسطة "تطبيق جامع الفوائد" للهواتف والأجهزة الذكية</div>
      </div>
    </div>
  ` : '';

  const htmlContent = `
    <!DOCTYPE html>
    <html lang="ar" dir="rtl">
    <head>
      <meta charset="UTF-8">
      <title>${bookTitle || 'جامع الفوائد'} - سجل فوائد ${authorName}</title>
      <style>
        @font-face { font-family: 'Amiri'; font-style: normal; font-weight: 400; src: url('${window.location.origin}/fonts/amiri-normal-400-arabic.woff2') format('woff2'), url('${window.location.origin}/fonts/amiri-regular.ttf') format('truetype'); }
        @font-face { font-family: 'Amiri'; font-style: normal; font-weight: 700; src: url('${window.location.origin}/fonts/amiri-normal-700-arabic.woff2') format('woff2'), url('${window.location.origin}/fonts/amiri-bold.ttf') format('truetype'); }
        @font-face { font-family: 'Amiri'; font-style: italic; font-weight: 400; src: url('${window.location.origin}/fonts/amiri-italic-400-arabic.woff2') format('woff2'); }
        @font-face { font-family: 'Amiri'; font-style: italic; font-weight: 700; src: url('${window.location.origin}/fonts/amiri-italic-700-arabic.woff2') format('woff2'); }
        @font-face { font-family: 'Tajawal'; font-style: normal; font-weight: 400; src: url('${window.location.origin}/fonts/tajawal-normal-400-arabic.woff2') format('woff2'); }
        @font-face { font-family: 'Tajawal'; font-style: normal; font-weight: 500; src: url('${window.location.origin}/fonts/tajawal-normal-500-arabic.woff2') format('woff2'); }
        @font-face { font-family: 'Tajawal'; font-style: normal; font-weight: 700; src: url('${window.location.origin}/fonts/tajawal-normal-700-arabic.woff2') format('woff2'); }
        @font-face { font-family: 'Tajawal'; font-style: normal; font-weight: 900; src: url('${window.location.origin}/fonts/tajawal-normal-900-arabic.woff2') format('woff2'); }
        /* General Printing Configurations with Page Numbering */
        @page {
          size: A4 portrait;
          margin: ${style === 'grid' ? '12mm 10mm 15mm 10mm' : '20mm 15mm 20mm 15mm'};
          @bottom-center {
            content: "— " counter(page) " —";
            font-family: 'Amiri', serif;
            font-size: 12px;
            font-weight: bold;
            color: #555;
          }
        }
        
        /* Disable page numbering for the cover page specifically */
        @page :first {
          margin: 0;
          @bottom-center {
            content: "";
          }
        }

        * {
          box-sizing: border-box;
        }

        body {
          font-family: 'Tajawal', 'Amiri', serif;
          background-color: #ffffff;
          color: #2c2c2c;
          margin: 0;
          padding: 0;
          direction: rtl;
          -webkit-print-color-adjust: exact;
          print-color-adjust: exact;
          width: 100%;
        }

        .container {
          width: 100%;
          max-width: 100%;
          padding: 0;
          margin: 0;
        }

        /* Scientific Book Cover Sheet Styling */
        .book-cover {
          page-break-after: always;
          page-break-inside: avoid;
          break-after: page;
          height: 255mm; /* Exact safe height to prevent overflow on first page */
          width: 100%;
          margin: 0 auto;
          padding: 20mm 15mm; /* Spacious classical padding */
          border: ${bookBorder}; /* Thick, rich scholarly double border */
          outline: ${bookOutline};  /* Golden inner geometric border line */
          outline-offset: -20px;       /* Beautifully spaced relative to double border */
          display: flex;
          flex-direction: column;
          justify-content: space-between;
          align-items: center;
          text-align: center;
          background-color: ${bookBg};
          box-sizing: border-box;
          position: relative;
        }

        /* Decorative Gold Corner Borders */
        .cover-corner {
          position: absolute;
          width: 35px;
          height: 35px;
          border-color: ${bookAccent};
          border-style: solid;
          pointer-events: none;
        }
        .cover-corner.top-right {
          top: 22px;
          right: 22px;
          border-width: 4px 4px 0 0;
        }
        .cover-corner.top-left {
          top: 22px;
          left: 22px;
          border-width: 4px 0 0 4px;
        }
        .cover-corner.bottom-right {
          bottom: 22px;
          right: 22px;
          border-width: 0 4px 4px 0;
        }
        .cover-corner.bottom-left {
          bottom: 22px;
          left: 22px;
          border-width: 0 0 4px 4px;
        }

        .cover-top {
          margin-top: 5mm;
          width: 100%;
        }

        .cover-top-brand {
          font-family: 'Tajawal', sans-serif;
          font-size: 15px;
          font-weight: 900;
          color: ${bookPrimary};
          letter-spacing: 1.5px;
          text-transform: uppercase;
        }

        .cover-top-sub {
          font-family: 'Amiri', serif;
          font-size: 11px;
          color: ${bookAccent};
          margin-top: 6px;
          font-weight: bold;
        }

        .cover-ornament {
          font-size: 20px;
          color: ${bookAccent};
          margin: 15px 0;
          letter-spacing: 5px;
        }

        .cover-main {
          width: 100%;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
        }

        .cover-title-shield {
          border: 1px solid ${bookAccent}80;
          background: ${coverCardBg};
          padding: 20px 25px;
          border-radius: 12px;
          box-shadow: 0 4px 12px rgba(30, 58, 43, 0.03);
          max-width: 95%;
          width: 95%;
          margin: 5px auto;
          position: relative;
          box-sizing: border-box;
        }

        .cover-title-shield::before, .cover-title-shield::after {
          content: "";
          position: absolute;
          width: 8px;
          height: 8px;
          border: 1px solid ${bookAccent};
          border-radius: 50%;
        }
        .cover-title-shield::before {
          top: -4px;
          left: 50%;
          transform: translateX(-50%);
          background: ${bookBg};
        }
        .cover-title-shield::after {
          bottom: -4px;
          left: 50%;
          transform: translateX(-50%);
          background: ${bookBg};
        }

        .cover-title {
          font-family: 'Amiri', serif;
          font-size: 38px;
          font-weight: 700;
          color: ${bookPrimary};
          margin: 0;
          line-height: 1.35;
          text-shadow: 0.5px 0.5px 0px rgba(181, 148, 78, 0.2);
        }

        .cover-divider {
          width: 180px;
          height: 3px;
          background: linear-gradient(to left, transparent, ${bookAccent}, transparent);
          margin: 15px auto 15px auto;
        }

        .cover-subtitle {
          font-family: 'Amiri', serif;
          font-size: 15px;
          line-height: 1.75;
          color: #4a4a4a;
          max-width: 85%;
          margin: 0 auto 20px auto;
          text-align: center;
        }

        .cover-author-box {
          background-color: ${coverAuthorBoxBg};
          border: ${coverAuthorBoxBorder};
          border-right: 4px solid ${bookPrimary};
          border-left: 4px solid ${bookPrimary};
          padding: 12px 35px;
          border-radius: 100px;
          display: inline-block;
          max-width: 90%;
          margin: 15px auto 0 auto;
          box-shadow: 0 3px 8px rgba(181, 148, 78, 0.08);
        }

        .cover-author-label {
          font-family: 'Tajawal', sans-serif;
          font-size: 11px;
          color: ${bookAccent};
          margin-bottom: 4px;
          font-weight: 700;
        }

        .cover-author {
          font-family: 'Amiri', serif;
          font-size: 24px;
          font-weight: 700;
          color: ${bookPrimary};
        }

        .cover-footer {
          margin-bottom: 5mm;
          width: 85%;
          border-top: 1px solid ${borderColor};
          padding-top: 15px;
        }

        .cover-date-badge {
          font-family: 'Amiri', serif;
          font-size: 13px;
          font-weight: bold;
          color: ${bookPrimary};
          background-color: #fcfbfa;
          border: 1px solid ${bookAccent};
          padding: 3px 18px;
          border-radius: 30px;
          display: inline-block;
          margin-bottom: 8px;
        }

        .cover-sys-info {
          font-family: 'Tajawal', sans-serif;
          font-size: 9px;
          color: #888;
          line-height: 1.5;
        }
        
        /* Grid Header Styling */
        .pdf-header {
          border-bottom: 2px solid ${accentColor};
          padding-bottom: 12px;
          margin-bottom: 20px;
          display: flex;
          align-items: center;
          justify-content: space-between;
        }
        
        .header-title-box h1 {
          font-family: 'Tajawal', sans-serif;
          font-weight: 900;
          font-size: 24px;
          color: ${primaryColor};
          margin: 0 0 4px 0;
        }
        
        .header-title-box h2 {
          font-family: 'Tajawal', sans-serif;
          font-weight: 700;
          font-size: 14px;
          color: ${accentColor};
          margin: 0;
        }
        
        .header-meta {
          text-align: left;
          font-size: 11px;
          color: #555;
          line-height: 1.6;
        }
        
        .header-meta strong {
          color: ${primaryColor};
        }

        /* Decorative Divider Accent */
        .decorative-bar {
          height: 3px;
          background: linear-gradient(to left, ${primaryColor}, ${accentColor}, ${primaryColor});
          margin-bottom: 20px;
          border-radius: 2px;
        }

        /* Grid Table Layout Styling */
        table {
          width: 100%;
          table-layout: fixed;
          border-collapse: separate;
          border-spacing: 0;
          border: 1px solid ${borderColor};
          border-radius: 8px;
          overflow: hidden;
          margin-top: 10px;
          margin-bottom: 30px;
          box-sizing: border-box;
          word-wrap: break-word;
          overflow-wrap: break-word;
          page-break-inside: auto;
        }
        
        thead {
          display: table-header-group;
        }

        tbody {
          display: table-row-group;
        }

        tr {
          page-break-inside: avoid !important;
          break-inside: avoid !important;
        }
        
        th {
          background-color: ${tableHeaderBg};
          color: ${tableHeaderTextColor};
          font-weight: 700;
          font-size: 12px;
          padding: 10px 8px;
          border-bottom: 1px solid ${borderColor};
          border-left: 1px solid ${borderColor};
          text-align: right;
          font-family: 'Tajawal', sans-serif;
        }
        
        th:first-child {
          text-align: center;
        }

        th:last-child {
          border-left: none;
        }
        
        td {
          padding: 10px 8px;
          border-bottom: 1px solid ${borderColor};
          border-left: 1px solid ${borderColor};
          vertical-align: top;
          line-height: 1.6;
          font-size: 12px;
          word-wrap: break-word;
          overflow-wrap: break-word;
          word-break: break-word;
        }

        td:last-child {
          border-left: none;
        }

        tr:last-child td {
          border-bottom: none;
        }
        
        .content-cell {
          white-space: pre-wrap;
          font-family: 'Amiri', Georgia, serif;
          font-size: 13.5px;
          line-height: 1.7;
          color: #1a1a1a;
          text-align: justify;
        }
        
        tr:nth-child(even) {
          background-color: ${rowEvenColor};
        }
        
        .badge {
          display: inline-block;
          padding: 2px 6px;
          background-color: ${accentColor};
          color: #ffffff;
          border-radius: 4px;
          font-size: 10px;
          font-weight: bold;
          white-space: nowrap;
          font-family: 'Tajawal', sans-serif;
        }

        /* Scientific Book Style Layout Styling */
        .book-container {
          padding: 5px;
        }

        .book-benefit {
          page-break-inside: avoid;
          margin-bottom: 35px;
          padding-bottom: 25px;
          border-bottom: 1px solid ${borderColor};
        }

        .book-benefit:last-child {
          border-bottom: none;
        }

        .book-title-container {
          display: flex;
          align-items: center;
          gap: 12px;
          margin-bottom: 15px;
        }

        .book-index {
          background-color: ${bookPrimary};
          color: #ffffff;
          font-family: 'Tajawal', sans-serif;
          font-size: 11px;
          font-weight: 800;
          padding: 4px 10px;
          border-radius: 4px;
          border-bottom: 2px solid ${bookAccent};
          shrink-0: 0;
        }

        .book-benefit-title {
          font-family: 'Tajawal', sans-serif;
          font-size: 16px;
          font-weight: 800;
          color: ${bookPrimary};
          margin: 0;
        }

        .book-benefit-content {
          font-family: ${bookContentFont};
          font-size: 16px;
          line-height: 1.85;
          color: ${bookTextColor};
          text-align: justify;
          text-indent: 1.2cm;
          white-space: pre-wrap;
          margin-bottom: 18px;
          padding-right: 15px;
          border-right: 2px solid ${borderColor}50;
        }

        .book-benefit-meta {
          font-family: 'Tajawal', sans-serif;
          font-size: 11px;
          color: #666;
          display: flex;
          flex-wrap: wrap;
          gap: 15px;
          background-color: ${rowEvenColor};
          padding: 8px 15px;
          border-radius: 6px;
          border-right: 3px solid ${bookAccent};
        }

        /* App Metadata Footer */
        .pdf-footer {
          margin-top: 40px;
          padding-top: 15px;
          border-top: 2px solid ${accentColor};
          text-align: center;
          font-size: 10.5px;
          color: #555;
          line-height: 1.8;
          page-break-inside: avoid;
        }
        
        .pdf-footer .app-brand {
          font-weight: 800;
          color: ${primaryColor};
          font-size: 13px;
          margin-bottom: 4px;
        }

        /* Responsive Print Adjustments */
        @media print {
          body {
            background-color: #ffffff;
            color: #000000;
          }
          
          table {
            border-collapse: separate;
            border-spacing: 0;
            border: 1px solid ${primaryColor} !important;
            width: 100% !important;
          }
          
          th {
            background-color: ${tableHeaderBg} !important;
            color: ${tableHeaderTextColor} !important;
            border-bottom: 1px solid ${borderColor} !important;
            border-left: 1px solid ${borderColor} !important;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }

          th:last-child {
            border-left: none !important;
          }

          td {
            border-bottom: 1px solid ${borderColor} !important;
            border-left: 1px solid ${borderColor} !important;
          }

          td:last-child {
            border-left: none !important;
          }

          tr:last-child td {
            border-bottom: none !important;
          }
          
          tr:nth-child(even) {
            background-color: ${rowEvenColor} !important;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
          
          .badge {
            background-color: ${accentColor} !important;
            color: #ffffff !important;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }

          .book-cover {
            border: ${bookBorder} !important;
            outline: ${bookOutline} !important;
            background-color: ${bookBg} !important;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }

          .cover-author-box {
            background-color: ${coverAuthorBoxBg} !important;
            border-right: 4px solid ${bookPrimary} !important;
            border-left: 4px solid ${bookPrimary} !important;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
        }

        ${isPreviewOnly ? `
        @media print {
          body * {
            display: none !important;
          }
          body::before {
            content: "عذراً، طباعة وتنزيل ملف PDF متاح حصرياً للنسخة المفعلة والمدفوعة. يرجى تنشيط النسخة للاستمتاع بالطباعة والتصدير اللامحدود. 🔒";
            display: block !important;
            text-align: center;
            font-family: 'Tajawal', sans-serif;
            font-size: 20px;
            font-weight: 800;
            color: #1e3a2b;
            padding: 80px 20px;
            direction: rtl;
            line-height: 1.8;
          }
        }
        ` : ''}

        .category-section-title {
          font-family: 'Tajawal', sans-serif;
          font-size: 16px;
          font-weight: 900;
          color: ${primaryColor};
          background-color: ${rowEvenColor};
          border-right: 5px solid ${accentColor};
          padding: 8px 15px;
          margin-top: 35px;
          margin-bottom: 15px;
          border-radius: 4px;
          page-break-after: avoid;
          page-break-inside: avoid;
          display: block;
          -webkit-print-color-adjust: exact;
          print-color-adjust: exact;
        }

        .book-category-title {
          font-size: 18px;
          border-bottom: 2px solid ${bookPrimary};
          text-align: center;
          border-right: none;
          border-left: none;
          border-top: 2px solid ${bookPrimary};
          background-color: ${bookBg};
          padding: 10px;
          margin-bottom: 25px;
          -webkit-print-color-adjust: exact;
          print-color-adjust: exact;
        }
      </style>
    </head>
    <body style="padding-top: ${isPreviewOnly ? '0' : '0'};">
      ${isPreviewOnly ? `
        <div style="position: sticky; top: 0; z-index: 99999; background: #1e3a2b; color: #ffffff; border-bottom: 3px solid #b5944e; box-shadow: 0 4px 20px rgba(0,0,0,0.15); padding: 12px 20px; display: flex; align-items: center; justify-content: space-between; gap: 15px; font-family: 'Tajawal', sans-serif; direction: rtl; flex-wrap: wrap;">
          <div style="display: flex; align-items: center; gap: 10px;">
            <span style="background: #b5944e; color: #ffffff; font-weight: 800; padding: 4px 12px; border-radius: 8px; font-size: 12px;">👁️ وضع المعاينة الفاخرة</span>
            <span style="font-size: 13px; color: #f3f4f6; font-weight: 700;">هذه معاينة مباشرة لشكل وتنسيق ${style === 'book' ? 'الكتاب العلمي' : 'الجدول المنظم'}. طباعة وتحميل ملف الـ PDF مخصص للنسخة المفعلة.</span>
          </div>
          <button onclick="if(window.opener && !window.opener.closed){ window.opener.focus(); } window.close();" style="background: linear-gradient(135deg, #b5944e 0%, #d4b56a 100%); color: #1e3a2b; border: none; padding: 8px 20px; border-radius: 10px; font-weight: 900; font-size: 12px; cursor: pointer; box-shadow: 0 2px 8px rgba(0,0,0,0.2);">
            🔒 تنشيط النسخة للتحميل والتصدير
          </button>
        </div>
      ` : ''}

      <div class="container" style="padding: ${isPreviewOnly ? '20px' : '0'};">
        
        <!-- Optional Cover Page -->
        ${coverHTML}

        <!-- Layout 1: Academic Structured Grid Table -->
        ${style === 'grid' ? `
          <div class="pdf-header">
            <div class="header-title-box">
              <h1>${bookTitle || 'جَامِع الفَوَائِد'}</h1>
              <h2>سجل مقيدات وفوائد الشيخ / الطالب: ${authorName || 'طالب العلم'}</h2>
            </div>
            <div class="header-meta">
              <div>تاريخ الاستخراج: <strong>${currentDateText}</strong></div>
              <div>إجمالي المقيدات المطبوعة: <strong>${totalCount} فائدة علمية</strong></div>
            </div>
          </div>

          <div class="decorative-bar"></div>

          ${rowsHTML}
        ` : ''}

        <!-- Layout 2: Scholarly Printed Book Style -->
        ${style === 'book' ? `
          <div class="book-container">
            <!-- Continuous Page header (Except first page) -->
            <div class="pdf-header">
              <div class="header-title-box">
                <h1>${bookTitle || 'جَامِع الفَوَائِد'}</h1>
                <h2 style="font-family: 'Amiri', serif; font-size: 14px;">مقيدات الشيخ الموفق: ${authorName}</h2>
              </div>
              <div class="header-meta">
                <div>نسخة مطبوعة بتاريخ: <strong>${currentDateText}</strong></div>
                <div>العدد: <strong>${totalCount} مقيدة علمية</strong></div>
              </div>
            </div>
            
            <div class="decorative-bar"></div>

            <div class="book-body-flow">
              ${bookChaptersHTML}
            </div>
          </div>
        ` : ''}

        <div class="pdf-footer">
          <div class="app-brand">تم التصدير بواسطة تطبيق "جامع الفوائد" لتقييد الأوابد العلمية</div>
          <div>تطبيق ذكي لتدوين الفوائد والاستشكالات والشوارد العلمية واللغوية</div>
          <div>للتواصل والدعم العلمي للمطور: ${appEmail}</div>
        </div>
      </div>
      
      <script>
        ${isPreviewOnly ? `
          window.addEventListener('keydown', function(e) {
            if ((e.ctrlKey || e.metaKey) && e.key === 'p') {
              e.preventDefault();
              alert('عذراً، تنزيل وطباعة ملف PDF متاح حصرياً للنسخة المفعلة والمدفوعة. يمكنك المعاينة على الشاشة فقط. 🔒');
            }
          });
        ` : `
          window.onload = function() {
            setTimeout(function() {
              window.print();
            }, 800);
          };
        `}
      </script>
    </body>
    </html>
  `;

  printWindow.document.open();
  printWindow.document.write(htmlContent);
  printWindow.document.close();
}

/**
 * Helper to normalize colors (e.g. '#1e3a2b', 'rgb(30, 58, 43)', etc.) into a 6-character hex string for Word docx.
 */
function normalizeHexColor(colorStr: string | undefined): string | undefined {
  if (!colorStr) return undefined;
  const cleaned = colorStr.trim();
  if (cleaned.startsWith('#')) {
    const hex = cleaned.substring(1);
    if (hex.length === 3) {
      return `${hex[0]}${hex[0]}${hex[1]}${hex[1]}${hex[2]}${hex[2]}`.toUpperCase();
    }
    if (hex.length === 6) return hex.toUpperCase();
  }
  const rgbMatch = cleaned.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/i);
  if (rgbMatch) {
    const r = parseInt(rgbMatch[1], 10).toString(16).padStart(2, '0');
    const g = parseInt(rgbMatch[2], 10).toString(16).padStart(2, '0');
    const b = parseInt(rgbMatch[3], 10).toString(16).padStart(2, '0');
    return `${r}${g}${b}`.toUpperCase();
  }
  return undefined;
}

/**
 * Universal Arabic font config that avoids missing glyph tofu squares on Android Hancom, MS Word, and WPS.
 */
function getDocxFont(fontName?: string) {
  const f = fontName && ['Amiri', 'Cairo', 'Traditional Arabic'].includes(fontName) ? fontName : 'Simplified Arabic';
  return {
    name: f,
    cs: 'Simplified Arabic',
    ascii: 'Arial',
    hAnsi: 'Arial',
    eastAsia: 'Arial',
  };
}

/**
 * Sanitizes Arabic text thoroughly:
 * 1. Replaces Quranic ornate brackets (﴿ ﴾) with standard quotes (« »)
 * 2. Replaces Islamic honorific ligatures (ﷺ, ﷻ, ﷽, etc.) with clean readable Arabic words
 * 3. Removes non-standard Quranic Waqf/stop marks that cause square glyph errors on mobile
 * 4. Decomposes Unicode Presentation Forms via NFKC normalization into standard Arabic letters
 * 5. Strips zero-width, non-breaking and control characters while preserving RTL markers
 */
function cleanDocxText(text: string): string {
  if (!text) return '';
  return text
    // Replace Quranic ornate brackets with standard Arabic brackets
    .replace(/[\uFD3E\uFD3F]/g, (m) => (m === '\uFD3E' ? '«' : '»'))
    // Replace Islamic honorifics & special ligatures with standard clear text
    .replace(/\uFDFA/g, ' (صلى الله عليه وسلم) ')
    .replace(/\uFDFB/g, ' (جل جلاله) ')
    .replace(/\uFDFD/g, 'بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ')
    .replace(/\uFDF2/g, 'الله')
    .replace(/\uFDF3/g, 'أكبر')
    .replace(/\uFDF4/g, 'محمد')
    .replace(/\u0610/g, ' (صلى الله عليه وسلم) ')
    .replace(/\u0611/g, ' (عليه السلام) ')
    .replace(/\u0612/g, ' (رحمه الله) ')
    .replace(/\u0613/g, ' (رضي الله عنه) ')
    .replace(/\u0618/g, ' (رضي الله عنه) ')
    // Remove Quranic stop marks & recitation symbols that mobile fonts lack
    .replace(/[\u06D6-\u06ED\u0656-\u065F]/g, '')
    // Normalize presentation forms to canonical Arabic letters
    .normalize('NFKC')
    // Remove zero-width spaces, joiners, non-joiners & hidden control chars (Keep \u200F for RTL)
    .replace(/[\u200B-\u200D\uFEFF\u180E\u00AD\u2060\uFFFD]/g, '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u0084\u0086-\u009F]/g, '')
    .replace(/\u00A0/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    // Remove emojis which render as squares in Word mobile viewers
    .replace(/[\u{1F300}-\u{1FAD6}\u{1F600}-\u{1F64F}\u{1F680}-\u{1F6FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/gu, '');
}

/**
 * Ensures a text string starts with the Unicode Right-to-Left Mark (RLM \u200F)
 * so that mobile document viewers (Hancom, Word, WPS) never align numbered or bracketed
 * lines like (1), [2], •, -, or dates to the left.
 */
function ensureRtlText(text: string): string {
  if (!text) return '';
  const trimmed = text.trim();
  if (!trimmed) return text;
  if (text.startsWith('\u200F')) return text;
  return '\u200F' + text;
}

/**
 * Parses rich HTML content or multiline text into formatted docx Paragraphs and TextRuns,
 * preserving font size, colors, boldness/weight, font families, italics, and underlines without any tables or layout grids.
 */
function parseRichContentToParagraphs(
  rawContent: string,
  defaultFont: string = 'Simplified Arabic',
  defaultSize: number = 24, // 12pt (docx uses half-points)
  defaultColor: string = '222222',
  defaultBold: boolean = false
): Paragraph[] {
  if (!rawContent || !rawContent.trim()) {
    return [
      new Paragraph({
        alignment: AlignmentType.RIGHT,
        bidirectional: true,
        children: [
          new TextRun({
            text: ' ',
            font: getDocxFont(defaultFont),
            rightToLeft: true,
            size: defaultSize,
            color: defaultColor,
            bold: defaultBold,
          }),
        ],
      }),
    ];
  }

  // If plain text with no HTML tags
  if (!rawContent.includes('<') || !rawContent.includes('>')) {
    const lines = rawContent.split(/\r?\n/);
    return lines.map((line) => {
      const sanitized = ensureRtlText(cleanDocxText(line));
      return new Paragraph({
        alignment: AlignmentType.RIGHT,
        bidirectional: true,
        spacing: { before: 80, after: 80, line: 360 },
        children: [
          new TextRun({
            text: sanitized || ' ',
            font: getDocxFont(defaultFont),
            rightToLeft: true,
            size: defaultSize,
            color: defaultColor,
            bold: defaultBold,
          }),
        ],
      });
    });
  }

  // Parse HTML in browser environment
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(`<div>${rawContent}</div>`, 'text/html');
    const root = doc.body.firstElementChild || doc.body;

    const paragraphs: Paragraph[] = [];
    let currentRuns: TextRun[] = [];

    const flushCurrentParagraph = () => {
      if (currentRuns.length > 0) {
        paragraphs.push(
          new Paragraph({
            alignment: AlignmentType.RIGHT,
            bidirectional: true,
            spacing: { before: 80, after: 80, line: 360 },
            children: [...currentRuns],
          })
        );
        currentRuns = [];
      }
    };

    interface TraverseState {
      bold: boolean;
      italics: boolean;
      underline: boolean;
      color: string;
      font: string;
      size: number;
    }

    const traverse = (node: Node, state: TraverseState) => {
      if (node.nodeType === Node.TEXT_NODE) {
        const rawText = cleanDocxText(node.textContent || '');
        if (rawText.length > 0) {
          const parts = rawText.split(/\r?\n/);
          parts.forEach((part, idx) => {
            if (idx > 0) {
              flushCurrentParagraph();
            }
            if (part.length > 0) {
              // Ensure the text run starts with RLM if it's the start of paragraph
              const processedText = currentRuns.length === 0 ? ensureRtlText(part) : part;
              currentRuns.push(
                new TextRun({
                  text: processedText,
                  font: getDocxFont(state.font || defaultFont),
                  rightToLeft: true,
                  size: state.size || defaultSize,
                  color: state.color || defaultColor,
                  bold: state.bold,
                  italics: state.italics,
                  underline: state.underline ? {} : undefined,
                })
              );
            }
          });
        }
        return;
      }

      if (node.nodeType === Node.ELEMENT_NODE) {
        const el = node as HTMLElement;
        const tag = el.tagName.toLowerCase();

        const isBlock = ['p', 'div', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'li', 'blockquote', 'section'].includes(tag);
        if (isBlock) {
          flushCurrentParagraph();
        }

        if (tag === 'br') {
          flushCurrentParagraph();
          return;
        }

        const nextState: TraverseState = { ...state };

        if (tag === 'b' || tag === 'strong' || tag === 'h1' || tag === 'h2' || tag === 'h3') {
          nextState.bold = true;
        }
        if (tag === 'i' || tag === 'em') {
          nextState.italics = true;
        }
        if (tag === 'u' || tag === 'ins') {
          nextState.underline = true;
        }

        if (el.style) {
          if (el.style.fontWeight === 'bold' || parseInt(el.style.fontWeight, 10) >= 600) {
            nextState.bold = true;
          }
          if (el.style.fontStyle === 'italic') {
            nextState.italics = true;
          }
          if (el.style.textDecoration && el.style.textDecoration.includes('underline')) {
            nextState.underline = true;
          }
          if (el.style.color) {
            const hex = normalizeHexColor(el.style.color);
            if (hex) nextState.color = hex;
          }
          if (el.style.fontFamily) {
            const cleanFont = el.style.fontFamily.replace(/['"]/g, '').split(',')[0].trim();
            if (cleanFont) nextState.font = cleanFont;
          }
        }

        if (tag === 'font') {
          const fontColor = el.getAttribute('color');
          if (fontColor) {
            const hex = normalizeHexColor(fontColor);
            if (hex) nextState.color = hex;
          }
          const fontFace = el.getAttribute('face');
          if (fontFace) nextState.font = fontFace;
        }

        for (let i = 0; i < el.childNodes.length; i++) {
          traverse(el.childNodes[i], nextState);
        }

        if (isBlock) {
          flushCurrentParagraph();
        }
      }
    };

    traverse(root, {
      bold: defaultBold,
      italics: false,
      underline: false,
      color: defaultColor,
      font: defaultFont,
      size: defaultSize,
    });

    flushCurrentParagraph();

    if (paragraphs.length > 0) {
      return paragraphs;
    }
  } catch (err) {
    console.error('Error parsing rich text for Word document:', err);
  }

  // Fallback to stripHtml if parser encounters an edge case
  const plain = stripHtml(rawContent);
  return plain.split(/\r?\n/).map((line) => {
    const sanitized = ensureRtlText(cleanDocxText(line));
    return new Paragraph({
      alignment: AlignmentType.RIGHT,
      bidirectional: true,
      spacing: { before: 80, after: 80, line: 360 },
      children: [
        new TextRun({
          text: sanitized || ' ',
          font: getDocxFont(defaultFont),
          rightToLeft: true,
          size: defaultSize,
          color: defaultColor,
          bold: defaultBold,
        }),
      ],
    });
  });
}

/**
 * Exports benefits to a clean text-only OpenXML Microsoft Word document (.docx).
 * Eliminates all complex page layouts, tables, and cell grids, saving clean and fluid texts
 * while preserving complete font formatting (colors, weights/boldness, sizes, fonts, RTL, and metadata).
 */
export async function exportBenefitsToWord(
  benefits: Benefit[],
  _style: 'grid' | 'book' = 'book',
  bookTitle: string = 'خِزانة الفوائد والفرائد العلمية',
  authorName: string = 'طالب العلم الباحث',
  authorEmail: string = 'abuosid773@gmail.com',
  includeCover: boolean = true,
  selectedCategory: string = 'all',
  theme: string = 'emerald'
): Promise<void> {
  if (!benefits || benefits.length === 0) return;

  // Filter benefits by category
  let printedBenefits = [...benefits];
  if (selectedCategory !== 'all') {
    printedBenefits = printedBenefits.filter((b) => b.category === selectedCategory);
  }
  if (printedBenefits.length === 0) return;

  // Order categories
  let categoriesToProcess: string[] = [];
  if (selectedCategory === 'all') {
    categoriesToProcess = CATEGORIES.filter((cat) => printedBenefits.some((b) => b.category === cat));
    printedBenefits.forEach((b) => {
      if (b.category && !CATEGORIES.includes(b.category as any) && !categoriesToProcess.includes(b.category)) {
        categoriesToProcess.push(b.category);
      }
    });
  } else {
    categoriesToProcess = [selectedCategory];
  }

  // Theme colors in 6-char hex
  let primaryColor = '1E3A2B';
  let accentColor = 'B5944E';

  if (theme === 'sapphire') {
    primaryColor = '1E3A8A';
    accentColor = '0284C7';
  } else if (theme === 'ruby') {
    primaryColor = '7F1D1D';
    accentColor = 'C2410C';
  } else if (theme === 'charcoal' || theme === 'minimal') {
    primaryColor = '18181B';
    accentColor = '059669';
  } else if (theme === 'royal') {
    primaryColor = '1E1B4B';
    accentColor = 'D97706';
  } else if (theme === 'heritage') {
    primaryColor = '1E3A2B';
    accentColor = 'B5944E';
  }

  const currentDateObj = new Date();
  const currentDateISO = `${currentDateObj.getFullYear()}-${String(currentDateObj.getMonth() + 1).padStart(2, '0')}-${String(currentDateObj.getDate()).padStart(2, '0')}`;
  const currentDateText = formatToHijriAndGregorian(currentDateISO);
  const totalCount = printedBenefits.length;

  const docChildren: Paragraph[] = [];

  // 1. Cover / Title Section (Pure Styled Paragraphs with RTL and universal fonts)
  if (includeCover) {
    // Bismillah
    docChildren.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        bidirectional: true,
        spacing: { before: 300, after: 150 },
        children: [
          new TextRun({
            text: 'بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ',
            font: getDocxFont('Simplified Arabic'),
            rightToLeft: true,
            size: 38,
            bold: true,
            color: primaryColor,
          }),
        ],
      })
    );

    // Book Slogan
    docChildren.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        bidirectional: true,
        spacing: { before: 100, after: 350 },
        children: [
          new TextRun({
            text: 'جَامِعُ الْفَوَائِدِ وَالْفَرَائِدِ العِلْمِيَّةِ',
            font: getDocxFont('Simplified Arabic'),
            rightToLeft: true,
            size: 26,
            bold: true,
            color: accentColor,
          }),
        ],
      })
    );

    // Main Book Title
    docChildren.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        bidirectional: true,
        spacing: { before: 200, after: 150 },
        children: [
          new TextRun({
            text: cleanDocxText(bookTitle || 'خِزانة الفوائد والفرائد العلمية'),
            font: getDocxFont('Simplified Arabic'),
            rightToLeft: true,
            size: 46,
            bold: true,
            color: primaryColor,
          }),
        ],
      })
    );

    // Subtitle
    docChildren.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        bidirectional: true,
        spacing: { before: 80, after: 350 },
        children: [
          new TextRun({
            text: 'سجل جامع ومصنف للفوائد والشوارد والاستنباطات العلمية',
            font: getDocxFont('Simplified Arabic'),
            rightToLeft: true,
            size: 22,
            italics: true,
            color: '555555',
          }),
        ],
      })
    );

    // Author
    docChildren.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        bidirectional: true,
        spacing: { before: 200, after: 150 },
        children: [
          new TextRun({
            text: `جَمْعُ وَتَقْيِيدُ: ${cleanDocxText(authorName || 'طالب العلم الباحث')}`,
            font: getDocxFont('Simplified Arabic'),
            rightToLeft: true,
            size: 30,
            bold: true,
            color: primaryColor,
          }),
        ],
      })
    );

    // Metadata
    docChildren.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        bidirectional: true,
        spacing: { before: 100, after: 400 },
        children: [
          new TextRun({
            text: `تاريخ الإصدار: ${currentDateText}   |   إجمالي الفوائد: ${totalCount} فائدة علمية`,
            font: getDocxFont('Simplified Arabic'),
            rightToLeft: true,
            size: 22,
            color: '666666',
          }),
        ],
      })
    );

    // Page Break after cover
    docChildren.push(
      new Paragraph({
        children: [new PageBreak()],
      })
    );
  }

  // 2. Main Header
  docChildren.push(
    new Paragraph({
      alignment: AlignmentType.RIGHT,
      bidirectional: true,
      spacing: { before: 150, after: 80 },
      children: [
        new TextRun({
          text: cleanDocxText(bookTitle || 'جَامِعُ الفَوَائِد'),
          font: getDocxFont('Simplified Arabic'),
          rightToLeft: true,
          size: 34,
          bold: true,
          color: primaryColor,
        }),
      ],
    })
  );

  docChildren.push(
    new Paragraph({
      alignment: AlignmentType.RIGHT,
      bidirectional: true,
      spacing: { after: 250 },
      children: [
        new TextRun({
          text: `مقيدات الشيخ / الطالب: ${cleanDocxText(authorName || 'طالب العلم')}   |   تاريخ الاستخراج: ${currentDateText}   |   العدد: ${totalCount} فائدة`,
          font: getDocxFont('Simplified Arabic'),
          rightToLeft: true,
          size: 20,
          color: '555555',
        }),
      ],
    })
  );

  // Decorative text divider
  docChildren.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      bidirectional: true,
      spacing: { before: 100, after: 300 },
      children: [
        new TextRun({
          text: '- - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - -',
          font: getDocxFont('Simplified Arabic'),
          rightToLeft: true,
          size: 18,
          color: accentColor,
        }),
      ],
    })
  );

  const fontMap: Record<string, string> = {
    amiri: 'Amiri',
    cairo: 'Cairo',
    traditional: 'Simplified Arabic',
    system: 'Simplified Arabic',
  };

  const sizeMap: Record<string, number> = {
    sm: 20, // 10pt
    base: 24, // 12pt
    lg: 28, // 14pt
    xl: 32, // 16pt
    '2xl': 36, // 18pt
  };

  // 3. Body Content: Categories & Benefits (No Tables, Clean Flow with 100% RTL)
  categoriesToProcess.forEach((category) => {
    const catBenefits = printedBenefits.filter((b) => b.category === category);
    if (catBenefits.length === 0) return;

    // Category / Chapter Heading
    docChildren.push(
      new Paragraph({
        alignment: AlignmentType.RIGHT,
        bidirectional: true,
        spacing: { before: 400, after: 150 },
        children: [
          new TextRun({
            text: ensureRtlText(`[ قسم: ${cleanDocxText(category)} ] (${catBenefits.length} فائدة)`),
            font: getDocxFont('Simplified Arabic'),
            rightToLeft: true,
            size: 30,
            bold: true,
            color: primaryColor,
          }),
        ],
      })
    );

    // Sub-divider for category
    docChildren.push(
      new Paragraph({
        alignment: AlignmentType.RIGHT,
        bidirectional: true,
        spacing: { after: 250 },
        children: [
          new TextRun({
            text: ensureRtlText('------------------------------------------------------------'),
            font: getDocxFont('Simplified Arabic'),
            rightToLeft: true,
            size: 16,
            color: accentColor,
          }),
        ],
      })
    );

    // Benefits in this category
    catBenefits.forEach((b, idx) => {
      const dateText = formatToHijriAndGregorian(b.date).split(' - ')[0];

      // Benefit font settings
      const bFont = (b.fontFamily && fontMap[b.fontFamily]) || 'Simplified Arabic';
      const bSize = (b.fontSize && sizeMap[b.fontSize]) || 24;
      const bBold = b.isBold === true;
      let bColor = '222222';
      if (b.textColor) {
        const parsed = normalizeHexColor(b.textColor);
        if (parsed) bColor = parsed;
      }

      // Benefit Title Paragraph
      docChildren.push(
        new Paragraph({
          alignment: AlignmentType.RIGHT,
          bidirectional: true,
          spacing: { before: 200, after: 100 },
          children: [
            new TextRun({
              text: ensureRtlText(`الفائدة رقم (${idx + 1}): ${cleanDocxText(b.title)}`),
              font: getDocxFont(bFont),
              rightToLeft: true,
              size: 26,
              bold: true,
              color: primaryColor,
            }),
          ],
        })
      );

      // Benefit Content Paragraphs (Parsed with colors, weights, sizes, and font styles)
      const contentParagraphs = parseRichContentToParagraphs(
        b.content,
        bFont,
        bSize,
        bColor,
        bBold
      );

      contentParagraphs.forEach((p) => docChildren.push(p));

      // Benefit Metadata Line
      docChildren.push(
        new Paragraph({
          alignment: AlignmentType.RIGHT,
          bidirectional: true,
          spacing: { before: 100, after: 150 },
          children: [
            new TextRun({
              text: ensureRtlText(`المصدر: ${cleanDocxText(b.source || 'غير محدد')}   |   التصنيف: ${cleanDocxText(b.category)}   |   تاريخ القيد: ${dateText}`),
              font: getDocxFont(bFont),
              rightToLeft: true,
              size: 20,
              color: '666666',
              italics: true,
            }),
          ],
        })
      );

      // Subtle Text Separator between benefits
      docChildren.push(
        new Paragraph({
          alignment: AlignmentType.RIGHT,
          bidirectional: true,
          spacing: { before: 100, after: 250 },
          children: [
            new TextRun({
              text: ensureRtlText('- - - - - - - - - - - - - - - - - - - - - - - - - - - - - -'),
              font: getDocxFont('Simplified Arabic'),
              rightToLeft: true,
              size: 16,
              color: 'A0A0A0',
            }),
          ],
        })
      );
    });
  });

  // 4. Document Closing Footer
  docChildren.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      bidirectional: true,
      spacing: { before: 400, after: 80 },
      children: [
        new TextRun({
          text: ensureRtlText('تم التصدير بواسطة تطبيق "جامع الفوائد" لتقييد الأوابد والشوارد العلمية'),
          font: getDocxFont('Simplified Arabic'),
          rightToLeft: true,
          size: 22,
          bold: true,
          color: primaryColor,
        }),
      ],
    })
  );

  docChildren.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      bidirectional: true,
      spacing: { after: 200 },
      children: [
        new TextRun({
          text: ensureRtlText(`للتواصل والدعم العلمي: ${cleanDocxText(authorEmail || 'abuosid773@gmail.com')}`),
          font: getDocxFont('Simplified Arabic'),
          rightToLeft: true,
          size: 18,
          color: '888888',
        }),
      ],
    })
  );

  try {
    const doc = new Document({
      styles: {
        default: {
          document: {
            run: {
              font: getDocxFont('Simplified Arabic'),
              rightToLeft: true,
              size: 24,
            },
            paragraph: {
              alignment: AlignmentType.RIGHT,
            },
          },
        },
      },
      sections: [
        {
          properties: {
            page: {
              margin: {
                top: 1440,
                bottom: 1440,
                left: 1440,
                right: 1440,
              },
            },
          },
          children: docChildren,
        },
      ],
    });

    const rawBlob = await Packer.toBlob(doc);

    // Patch OpenXML directly with JSZip to enforce 100% Right-to-Left (RTL) Document View in Word, Hancom, and WPS
    let finalBlob: Blob = rawBlob;
    try {
      const zip = await JSZip.loadAsync(rawBlob);
      
      // 1. Enforce <w:bidi/><w:rtlGutter/> on all section properties & runs in document.xml
      let docXml = await zip.file('word/document.xml')?.async('text');
      if (docXml) {
        // Ensure every paragraph has <w:pPr> with <w:bidi/> and <w:jc w:val="right"/>
        docXml = docXml.replace(/<w:p>(?!<w:pPr>)/g, '<w:p><w:pPr><w:bidi/><w:jc w:val="right"/></w:pPr>');
        docXml = docXml.replace(/<w:pPr\/>/g, '<w:pPr><w:bidi/><w:jc w:val="right"/></w:pPr>');
        docXml = docXml.replace(/<w:pPr>(.*?)<\/w:pPr>/gs, (_m, inner) => {
          let newInner = inner;
          if (!newInner.includes('<w:bidi/>')) newInner = '<w:bidi/>' + newInner;
          if (!newInner.includes('<w:jc ')) newInner = '<w:jc w:val="right"/>' + newInner;
          return '<w:pPr>' + newInner + '</w:pPr>';
        });

        // Ensure every text run has <w:rPr> with <w:rtl/> and Arabic locale
        docXml = docXml.replace(/<w:r>(?!<w:rPr>)/g, '<w:r><w:rPr><w:rtl/><w:lang w:val="ar-SA" w:eastAsia="ar-SA" w:bidi="ar-SA"/></w:rPr>');
        docXml = docXml.replace(/<w:rPr\/>/g, '<w:rPr><w:rtl/><w:lang w:val="ar-SA" w:eastAsia="ar-SA" w:bidi="ar-SA"/></w:rPr>');
        docXml = docXml.replace(/<w:rPr>(.*?)<\/w:rPr>/gs, (_m, inner) => {
          let newInner = inner;
          if (!newInner.includes('<w:rtl/>')) newInner = '<w:rtl/>' + newInner;
          if (!newInner.includes('<w:lang ')) newInner = '<w:lang w:val="ar-SA" w:eastAsia="ar-SA" w:bidi="ar-SA"/>' + newInner;
          return '<w:rPr>' + newInner + '</w:rPr>';
        });

        // Ensure section properties are RTL
        docXml = docXml.replace(/<w:sectPr([^>]*)>/g, '<w:sectPr$1><w:bidi/><w:rtlGutter/>');
        zip.file('word/document.xml', docXml);
      }

      // 2. Enforce <w:rtlGutter/> and Arabic locale in settings.xml
      let settingsXml = await zip.file('word/settings.xml')?.async('text');
      if (settingsXml) {
        if (!settingsXml.includes('<w:rtlGutter/>')) {
          settingsXml = settingsXml.replace(/<w:settings([^>]*)>/, '<w:settings$1><w:rtlGutter/><w:themeFontLang w:val="ar-SA" w:eastAsia="ar-SA" w:bidi="ar-SA"/>');
        }
        zip.file('word/settings.xml', settingsXml);
      }

      // 3. Enforce <w:bidi/>, <w:jc w:val="right"/>, <w:rtl/>, and ar-SA in styles.xml default paragraph
      let stylesXml = await zip.file('word/styles.xml')?.async('text');
      if (stylesXml) {
        const normalStyle = '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/><w:pPr><w:bidi/><w:jc w:val="right"/></w:pPr><w:rPr><w:rFonts w:ascii="Simplified Arabic" w:hAnsi="Simplified Arabic" w:cs="Simplified Arabic" w:eastAsia="Simplified Arabic"/><w:sz w:val="24"/><w:szCs w:val="24"/><w:rtl/><w:lang w:val="ar-SA" w:eastAsia="ar-SA" w:bidi="ar-SA"/></w:rPr></w:style>';
        if (!stylesXml.includes('w:styleId="Normal"')) {
          stylesXml = stylesXml.replace(/<\/w:docDefaults>/, '</w:docDefaults>' + normalStyle);
        }

        if (!stylesXml.includes('w:bidi="ar-SA"')) {
          stylesXml = stylesXml.replace(
            /<w:rPrDefault><w:rPr>/,
            '<w:rPrDefault><w:rPr><w:rtl/><w:lang w:val="ar-SA" w:eastAsia="ar-SA" w:bidi="ar-SA"/><w:rFonts w:ascii="Simplified Arabic" w:cs="Simplified Arabic" w:eastAsia="Simplified Arabic" w:hAnsi="Simplified Arabic"/>'
          );
        }
        if (!stylesXml.includes('<w:pPrDefault><w:pPr><w:bidi/>')) {
          stylesXml = stylesXml.replace(
            /<w:pPrDefault><w:pPr>/,
            '<w:pPrDefault><w:pPr><w:bidi/><w:jc w:val="right"/>'
          );
        }
        zip.file('word/styles.xml', stylesXml);
      }

      finalBlob = await zip.generateAsync({
        type: 'blob',
        mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      });
    } catch (zipErr) {
      console.warn('JSZip RTL post-processing notice:', zipErr);
      finalBlob = rawBlob;
    }

    const safeTitle = (bookTitle || 'جامع_الفوائد').trim().replace(/[\s\/\\?%*:|"<>]+/g, '_');
    const fileName = `${safeTitle}_${currentDateISO}.docx`;

    const downloadUrl = URL.createObjectURL(finalBlob);
    const downloadLink = document.createElement('a');
    downloadLink.href = downloadUrl;
    downloadLink.download = fileName;
    document.body.appendChild(downloadLink);
    downloadLink.click();
    document.body.removeChild(downloadLink);
    setTimeout(() => URL.revokeObjectURL(downloadUrl), 5000);
  } catch (error) {
    console.error('Error generating Word docx document:', error);
  }
}

/**
 * Generates a regular expression for smart Arabic search.
 * It ignores tashkeel (diacritics), standardizes hamzas, converts Arabic/Eastern and Western digits interchangeably,
 * and matches space with punctuation/spaces. It also supports Arabic ligatures matching.
 */
export function getArabicSearchRegex(query: string): RegExp | null {
  if (!query || !query.trim()) return null;
  
  // Clean the query: trim, normalize spacing, and decompose compatibility presentation forms via NFKC
  const cleanQuery = query.normalize('NFKC').trim().replace(/\s+/g, ' ');
  if (!cleanQuery) return null;
  
  // Strip diacritics from the search query itself first so they don't interfere
  let diacriticsRemoved = cleanQuery.replace(/[\u064B-\u065F\u0670]/g, '');
  
  // Decompose ligatures in query so the loop handles them properly
  diacriticsRemoved = diacriticsRemoved.replace(/ﷲ/g, 'الله');
  diacriticsRemoved = diacriticsRemoved.replace(/[\uFDF2]/g, 'الله');
  diacriticsRemoved = diacriticsRemoved.replace(/ﻷ/g, 'لأ');
  diacriticsRemoved = diacriticsRemoved.replace(/[\uFEF7\uFEF8]/g, 'لأ');
  diacriticsRemoved = diacriticsRemoved.replace(/ﻹ/g, 'لإ');
  diacriticsRemoved = diacriticsRemoved.replace(/[\uFEF9\uFEFA]/g, 'لإ');
  diacriticsRemoved = diacriticsRemoved.replace(/ﻵ/g, 'لآ');
  diacriticsRemoved = diacriticsRemoved.replace(/[\uFEF5\uFEF6]/g, 'لآ');
  diacriticsRemoved = diacriticsRemoved.replace(/ﻻ/g, 'لا');
  diacriticsRemoved = diacriticsRemoved.replace(/[\uFEFB\uFEFC]/g, 'لا');
  
  let regexStr = '';
  
  for (let i = 0; i < diacriticsRemoved.length; i++) {
    const char = diacriticsRemoved[i];
    const nextChar = diacriticsRemoved[i + 1];
    
    // Check for Lam-Alef sequence to match standard form and ligatures
    if (char === 'ل' && nextChar && /[اأإآ]/.test(nextChar)) {
      if (nextChar === 'أ') {
        regexStr += '(?:ل[\\u064B-\\u065F\\u0670]*أ|[\uFEF7\uFEF8])[\\u064B-\\u065F\\u0670]*';
      } else if (nextChar === 'إ') {
        regexStr += '(?:ل[\\u064B-\\u065F\\u0670]*إ|[\uFEF9\uFEFA])[\\u064B-\\u065F\\u0670]*';
      } else if (nextChar === 'آ') {
        regexStr += '(?:ل[\\u064B-\\u065F\\u0670]*آ|[\uFEF5\uFEF6])[\\u064B-\\u065F\\u0670]*';
      } else {
        regexStr += '(?:ل[\\u064B-\\u065F\\u0670]*[اٱ]|[\uFEFB\uFEFC])[\\u064B-\\u065F\\u0670]*';
      }
      i++; // Skip next character
    } else if (char === 'ا' && diacriticsRemoved.substring(i, i + 4) === 'الله') {
      regexStr += '(?:ا[\\u064B-\\u065F\\u0670]*ل[\\u064B-\\u065F\\u0670]*ل[\\u064B-\\u065F\\u0670]*ه|[\uFDF2])[\\u064B-\\u065F\\u0670]*';
      i += 3; // Skip ل, ل, ه
    } else if (/[اأإآٱ]/.test(char)) {
      regexStr += '[اأإآٱ][\\u064B-\\u065F\\u0670]*';
    } else if (/[هة]/.test(char)) {
      regexStr += '[هة][\\u064B-\\u065F\\u0670]*';
    } else if (/[يىئ]/.test(char)) {
      regexStr += '[يىئ][\\u064B-\\u065F\\u0670]*';
    } else if (/[وؤ]/.test(char)) {
      regexStr += '[وؤ][\\u064B-\\u065F\\u0670]*';
    } else if (char === 'ء') {
      regexStr += '[ءأإآؤئ][\\u064B-\\u065F\\u0670]*';
    } else if (/[0٠]/.test(char)) {
      regexStr += '[0٠]';
    } else if (/[1١]/.test(char)) {
      regexStr += '[1١]';
    } else if (/[2٢]/.test(char)) {
      regexStr += '[2٢]';
    } else if (/[3٣]/.test(char)) {
      regexStr += '[3٣]';
    } else if (/[4٤]/.test(char)) {
      regexStr += '[4٤]';
    } else if (/[5٥]/.test(char)) {
      regexStr += '[5٥]';
    } else if (/[6٦]/.test(char)) {
      regexStr += '[6٦]';
    } else if (/[7٧]/.test(char)) {
      regexStr += '[7٧]';
    } else if (/[8٨]/.test(char)) {
      regexStr += '[8٨]';
    } else if (/[9٩]/.test(char)) {
      regexStr += '[9٩]';
    } else if (char === ' ') {
      regexStr += '[^a-zA-Z0-9\\u0621-\\u064A\\u0660-\\u0669\\u06F0-\\u06F9\\u064B-\\u065F\\u0670]+';
    } else {
      const escaped = char.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');
      regexStr += `${escaped}[\\u064B-\\u065F\\u0670]*`;
    }
  }
  
  try {
    return new RegExp(`(${regexStr})`, 'gi');
  } catch (e) {
    console.error('Error creating Arabic search regex:', e);
    return null;
  }
}

/**
 * Normalizes Arabic text for 100% accurate and reliable search matching.
 * It strips Tashkeel (diacritics), Kashida (tatweel), zero-width characters, 
 * control characters (often copied from Maktaba Shamela), Quranic signs, 
 * standardizes hamzas, converts Taa Marbuta to Haa, and Alef Maqsura to Yaa.
 */
export function normalizeArabicText(text: string): string {
  if (!text) return '';
  
  // Use compatibility normalization (NFKC) to resolve Arabic Presentation Forms-A and Forms-B
  // (e.g. ﺣ, ﺪ, ﺛ, ﻨ, ﺎ, ﷲ, ﻻ, ﻷ, ﻹ, ﻵ) into standard Arabic letters instantly and reliably.
  let normalized = text.normalize('NFKC').toLowerCase();
  
  // 1. Decompose Arabic ligatures (e.g. ﷲ, ﻻ, ﻷ, ﻹ, ﻵ) into separate standard characters (just in case)
  normalized = normalized.replace(/ﷲ/g, 'الله');
  normalized = normalized.replace(/[\uFDF2]/g, 'الله');
  
  normalized = normalized.replace(/ﻷ/g, 'لأ');
  normalized = normalized.replace(/[\uFEF7\uFEF8]/g, 'لأ');
  
  normalized = normalized.replace(/ﻹ/g, 'لإ');
  normalized = normalized.replace(/[\uFEF9\uFEFA]/g, 'لإ');
  
  normalized = normalized.replace(/ﻵ/g, 'لآ');
  normalized = normalized.replace(/[\uFEF5\uFEF6]/g, 'لآ');
  
  normalized = normalized.replace(/ﻻ/g, 'لا');
  normalized = normalized.replace(/[\uFEFB\uFEFC]/g, 'لا');
  
  // 2. Remove Kashida / Tatweel (ـ)
  normalized = normalized.replace(/\u0640/g, '');
  
  // 3. Remove all zero-width characters, soft hyphens, word joiners, and bidi control characters
  normalized = normalized.replace(/[\u200B-\u200D\uFEFF\u200E\u200F\u00AD\u202A-\u202E\u2060\u2066-\u2069\u00a0]/g, ' ');
  
  // 4. Remove standard Arabic diacritics (tashkeel & Quranic signs)
  // Fatha, Damma, Kasra, Shadda, Sukun, Tanween (Fathatayn, Dammatayn, Kasratayn), Superscript Alef
  // Range: \u064B to \u065F, and \u0670. Plus extended Quranic signs: \u06D6 to \u06ED, and \u0610-\u061A
  normalized = normalized.replace(/[\u064B-\u065F\u0670\u0610-\u061A\u06D6-\u06ED]/g, '');
  
  // 5. Normalize hamzas and different shapes of Alef to a plain Alef (ا)
  normalized = normalized.replace(/[أإآٱ]/g, 'ا');
  
  // 6. Normalize Taa Marbuta (ة) to Haa (ه)
  normalized = normalized.replace(/ة/g, 'ه');
  
  // 7. Normalize Alef Maqsura (ى) to Yaa (ي)
  normalized = normalized.replace(/ى/g, 'ي');
  
  // 8. Normalize Hamza variants (ؤ, ئ) to a standalone Hamza (ء)
  normalized = normalized.replace(/[ؤئ]/g, 'ء');
  
  // 9. Remove ornamental Quranic brackets ﴿ ﴾
  normalized = normalized.replace(/[﴿﴾]/g, '');
  
  // 10. Replace punctuation, symbols, and any non-alphanumeric, non-Arabic character with a space to allow clean keyword searching
  normalized = normalized.replace(/[^a-z0-9\u0621-\u064A\u0660-\u0669\u06F0-\u06F9]/g, ' ');
  
  // 11. Collapse multiple spaces into a single space and trim
  normalized = normalized.replace(/\s+/g, ' ').trim();
  
  return normalized;
}

/**
 * Finds matching ranges/spans in original text based on a normalized query.
 * This ensures that even if the original text contains diacritics, presentation forms,
 * ligatures, or punctuation, highlighting will still accurately target the original characters.
 */
export function getHighlightSpans(originalText: string, query: string): { start: number; end: number }[] {
  if (!originalText || !query || !query.trim()) return [];
  
  // Clean query similarly to how we clean text
  const cleanQuery = query.normalize('NFKC').toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0610-\u061A\u06D6-\u06ED]/g, '');
  
  const simplifiedQueryChars: string[] = [];
  for (let i = 0; i < cleanQuery.length; i++) {
    let char = cleanQuery[i];
    if (/[أإآٱ]/.test(char)) {
      char = 'ا';
    } else if (char === 'ة') {
      char = 'ه';
    } else if (char === 'ى') {
      char = 'ي';
    } else if (/[ؤئ]/.test(char)) {
      char = 'ء';
    } else if (/[﴿﴾]/.test(char)) {
      continue;
    } else if (/[^a-z0-9\u0621-\u064A\u0660-\u0669\u06F0-\u06F9]/.test(char)) {
      char = ' ';
    }
    simplifiedQueryChars.push(char);
  }
  
  // Collapse spaces in simplifiedQuery
  const collapsedQueryChars: string[] = [];
  for (let i = 0; i < simplifiedQueryChars.length; i++) {
    const c = simplifiedQueryChars[i];
    if (c === ' ') {
      if (collapsedQueryChars.length > 0 && collapsedQueryChars[collapsedQueryChars.length - 1] !== ' ') {
        collapsedQueryChars.push(' ');
      }
    } else {
      collapsedQueryChars.push(c);
    }
  }
  const finalQuery = collapsedQueryChars.join('').trim();
  if (!finalQuery) return [];
  
  // Now, build clean mapping of the original text
  const cleanTextChars: string[] = [];
  const origIndices: number[] = [];
  
  for (let i = 0; i < originalText.length; i++) {
    const char = originalText[i];
    
    // Check for ignored characters
    const isDiacritic = /[\u064B-\u065F\u0670\u0610-\u061A\u06D6-\u06ED]/.test(char);
    const isKashida = char === '\u0640';
    const isZeroWidthOrBidi = /[\u200B-\u200D\uFEFF\u200E\u200F\u00AD\u202A-\u202E\u2060\u2066-\u2069\u00a0]/.test(char);
    
    if (isDiacritic || isKashida || isZeroWidthOrBidi) {
      continue;
    }
    
    let normalizedChar = char.normalize('NFKC').toLowerCase();
    
    // Manual fallbacks
    if (normalizedChar === 'ﷲ' || normalizedChar === '\uFDF2') {
      normalizedChar = 'الله';
    } else if (normalizedChar === 'ﻷ' || normalizedChar === '\uFEF7' || normalizedChar === '\uFEF8') {
      normalizedChar = 'لأ';
    } else if (normalizedChar === 'ﻹ' || normalizedChar === '\uFEF9' || normalizedChar === '\uFEFA') {
      normalizedChar = 'لإ';
    } else if (normalizedChar === 'ﻵ' || normalizedChar === '\uFEF5' || normalizedChar === '\uFEF6') {
      normalizedChar = 'لآ';
    } else if (normalizedChar === 'ﻻ' || normalizedChar === '\uFEFB' || normalizedChar === '\uFEFC') {
      normalizedChar = 'لا';
    }
    
    for (let j = 0; j < normalizedChar.length; j++) {
      let subChar = normalizedChar[j];
      
      if (/[أإآٱ]/.test(subChar)) {
        subChar = 'ا';
      } else if (subChar === 'ة') {
        subChar = 'ه';
      } else if (subChar === 'ى') {
        subChar = 'ي';
      } else if (/[ؤئ]/.test(subChar)) {
        subChar = 'ء';
      } else if (/[﴿﴾]/.test(subChar)) {
        continue;
      } else if (/[^a-z0-9\u0621-\u064A\u0660-\u0669\u06F0-\u06F9]/.test(subChar)) {
        subChar = ' ';
      }
      
      cleanTextChars.push(subChar);
      origIndices.push(i);
    }
  }
  
  // Collapse spaces and adjust origIndices
  const finalCleanChars: string[] = [];
  const finalOrigIndices: number[] = [];
  
  for (let k = 0; k < cleanTextChars.length; k++) {
    const c = cleanTextChars[k];
    if (c === ' ') {
      if (finalCleanChars.length > 0 && finalCleanChars[finalCleanChars.length - 1] !== ' ') {
        finalCleanChars.push(' ');
        finalOrigIndices.push(origIndices[k]);
      }
    } else {
      finalCleanChars.push(c);
      finalOrigIndices.push(origIndices[k]);
    }
  }
  
  const cleanText = finalCleanChars.join('');
  const spans: { start: number; end: number }[] = [];
  let index = cleanText.indexOf(finalQuery);
  
  while (index !== -1) {
    const matchStartInClean = index;
    const matchEndInClean = index + finalQuery.length - 1;
    
    const startInOrig = finalOrigIndices[matchStartInClean];
    const endInOrig = matchEndInClean < finalOrigIndices.length - 1 
      ? finalOrigIndices[matchEndInClean + 1] 
      : originalText.length;
    
    if (startInOrig !== undefined && endInOrig !== undefined && startInOrig < endInOrig) {
      spans.push({ start: startInOrig, end: endInOrig });
    }
    
    index = cleanText.indexOf(finalQuery, index + 1);
  }
  
  if (spans.length <= 1) return spans;
  
  spans.sort((a, b) => a.start - b.start);
  const merged: { start: number; end: number }[] = [spans[0]];
  for (let i = 1; i < spans.length; i++) {
    const last = merged[merged.length - 1];
    const curr = spans[i];
    if (curr.start <= last.end) {
      last.end = Math.max(last.end, curr.end);
    } else {
      merged.push(curr);
    }
  }
  
  return merged;
}

/**
 * Safely saves backup history items into localStorage while strictly enforcing quota safety.
 * Strips nested recursive payloads and prunes older entries if browser localStorage quota is reached.
 */
export function saveBackupHistorySafely(history: any[]): void {
  if (typeof window === 'undefined') return;
  if (!Array.isArray(history)) return;

  // Clean and sanitize each entry so no item contains nested backupsHistory recursively
  const sanitized = history.map(item => {
    let cleanData = item.data;
    if (cleanData && typeof cleanData === 'string') {
      try {
        const parsed = JSON.parse(cleanData);
        if (parsed && parsed.controlPanel && parsed.controlPanel.backupsHistory) {
          delete parsed.controlPanel.backupsHistory;
          cleanData = JSON.stringify(parsed);
        }
      } catch (e) {
        // ignore parse error if raw text
      }
    }
    return {
      id: item.id || `backup-${Date.now()}`,
      timestamp: item.timestamp || Date.now(),
      trigger: item.trigger || 'manual',
      benefitsCount: item.benefitsCount || 0,
      queriesCount: item.queriesCount || 0,
      data: cleanData,
      code: item.code,
      email: item.email
    };
  });

  // Try saving with different pruning levels to guarantee no QuotaExceededError
  const attempts = [
    sanitized.slice(0, 5),
    sanitized.slice(0, 3),
    sanitized.slice(0, 2),
    sanitized.slice(0, 1),
    sanitized.slice(0, 3).map((it, idx) => (idx === 0 ? it : { ...it, data: '' })),
    sanitized.slice(0, 1).map(it => ({ ...it, data: '' }))
  ];

  for (const list of attempts) {
    try {
      localStorage.setItem('abuosid_backups_history', JSON.stringify(list));
      return; // Successfully saved within quota!
    } catch (e) {
      console.warn('[جامع الفوائد] Quota error saving backup history, attempting smaller batch...', e);
    }
  }
}

/**
 * Creates a comprehensive backup data string containing benefits, queries, programmer name,
 * and all associated dashboard / control panel settings and statistics.
 */
export function createBackupDataString(benefits: any[], queries: any[], programmerName: string): string {
  let controlPanelData: any = {};
  if (typeof window !== 'undefined') {
    try {
      controlPanelData = {
        localAdminPassword: localStorage.getItem('abuosid_local_admin_password') || undefined,
        adminKeysList: localStorage.getItem('abuosid_admin_keys_list') ? JSON.parse(localStorage.getItem('abuosid_admin_keys_list')!) : undefined,
        adminStats: localStorage.getItem('abuosid_admin_stats') ? JSON.parse(localStorage.getItem('abuosid_admin_stats')!) : undefined,
        controlPanelVisible: localStorage.getItem('abuosid_control_panel_visible') === 'true',
        // EXCLUDED: appActivated, activationKey, and deviceSeed are strictly excluded from backups
        // so activation state and paid keys cannot be transferred or bypassed via backup files.
        freePdfCount: localStorage.getItem('abuosid_free_pdf_count') ? parseInt(localStorage.getItem('abuosid_free_pdf_count')!, 10) : undefined,
        ocrFreeUsesCount: localStorage.getItem('abuosid_ocr_free_uses_count') ? parseInt(localStorage.getItem('abuosid_ocr_free_uses_count')!, 10) : undefined,
        customCategories: localStorage.getItem('abuosid_custom_categories_list_v1') ? JSON.parse(localStorage.getItem('abuosid_custom_categories_list_v1')!) : undefined,
        userEmail: localStorage.getItem('abuosid_user_email') || undefined,
        pdfAuthorName: localStorage.getItem('abuosid_pdf_author_name') || undefined,
      };
    } catch (e) {
      console.error("Failed to read control panel values from localStorage for backup:", e);
    }
  }

  return JSON.stringify({
    benefits,
    queries,
    programmerName,
    controlPanel: controlPanelData
  }, null, 2);
}

/**
 * Restores dashboard / control panel states back to localStorage if present in the backup.
 */
export function restoreControlPanelData(parsedBackup: any): void {
  if (typeof window === 'undefined') return;
  try {
    if (parsedBackup && parsedBackup.controlPanel) {
      const cp = parsedBackup.controlPanel;
      if (cp.localAdminPassword !== undefined) {
        localStorage.setItem('abuosid_local_admin_password', cp.localAdminPassword);
      }
      if (cp.adminKeysList !== undefined) {
        localStorage.setItem('abuosid_admin_keys_list', JSON.stringify(cp.adminKeysList));
      }
      if (cp.adminStats !== undefined) {
        localStorage.setItem('abuosid_admin_stats', JSON.stringify(cp.adminStats));
      }
      if (cp.controlPanelVisible !== undefined) {
        localStorage.setItem('abuosid_control_panel_visible', String(cp.controlPanelVisible));
      }
      // EXCLUDED: appActivated, activationKey, and deviceSeed are never restored from backup files
      // to guarantee that restoring a backup on an unactivated device does not activate paid mode.
      if (cp.freePdfCount !== undefined) {
        localStorage.setItem('abuosid_free_pdf_count', String(cp.freePdfCount));
      }
      if (cp.ocrFreeUsesCount !== undefined) {
        localStorage.setItem('abuosid_ocr_free_uses_count', String(cp.ocrFreeUsesCount));
      }
      if (cp.backupsHistory !== undefined && Array.isArray(cp.backupsHistory)) {
        saveBackupHistorySafely(cp.backupsHistory);
      }
      if (cp.customCategories !== undefined) {
        localStorage.setItem('abuosid_custom_categories_list_v1', JSON.stringify(cp.customCategories));
      }
      if (cp.userEmail !== undefined) {
        localStorage.setItem('abuosid_user_email', cp.userEmail);
      }
      if (cp.pdfAuthorName !== undefined) {
        localStorage.setItem('abuosid_pdf_author_name', cp.pdfAuthorName);
      }
    }
  } catch (e) {
    console.error("Failed to restore control panel values to localStorage from backup:", e);
  }
}

export { exportBackupFile, isAndroidDevice, isAndroidWebView } from './utils/nativeExport';


