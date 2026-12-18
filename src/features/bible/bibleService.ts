import { BibleVerse, BibleTranslationCode, BibleHighlight, BibleBookmark, BibleNote } from '../../types';
import { BIBLE_BOOKS, BIBLE_TRANSLATIONS } from './bibleBooks';
import { CURATED_VERSES, CHAPTER_SECTIONS, VERSE_FOOTNOTES, RED_LETTER_CONFIG } from './bibleContent';
import { offlineEdition, packs } from './offline';
import { ChurchDataStore } from '../../services/churchDataStore';

// Local storage keys
const STORAGE_HIGHLIGHTS = 'bjc_bible_highlights_v1';
const STORAGE_BOOKMARKS = 'bjc_bible_bookmarks_v1';
const STORAGE_NOTES = 'bjc_bible_notes_v1';
const STORAGE_HISTORY = 'bjc_bible_history_v1';

export class BibleService {
  // In-memory cache for parsed chapter verses
  private static memoryCache: Map<string, BibleVerse[]> = new Map();

  // In-memory cache for full book JSONs: key is `${translation}:${bookId}` -> { [chapter]: { [verse]: text } }
  private static bookCache: Map<string, Record<string, Record<string, string>>> = new Map();

  // In-flight fetch promises to prevent duplicate simultaneous network requests
  private static loadingPromises: Map<string, Promise<Record<string, Record<string, string>> | null>> = new Map();

  // Optional API.Bible ID cache for licensed translations (e.g. FSV, MBB when VITE_BIBLE_API_KEY is set)
  private static apiBibleIdCache: Map<string, string | null> = new Map();

  private static async fetchBookChapterFromApiBible(
    bookId: string,
    translation: BibleTranslationCode
  ): Promise<Record<string, Record<string, string>> | null> {
    const apiKey =
      (typeof import.meta !== 'undefined' && (import.meta as any).env?.VITE_BIBLE_API_KEY) || '';
    if (!apiKey || !String(apiKey).trim()) return null;

    const code = translation.toUpperCase();
    try {
      if (!this.apiBibleIdCache.has(code)) {
        const listRes = await fetch('https://api.scripture.api.bible/v1/bibles', {
          headers: { 'api-key': String(apiKey).trim() },
        });
        if (!listRes.ok) {
          this.apiBibleIdCache.set(code, null);
          return null;
        }
        const listJson = await listRes.json();
        const bibles = Array.isArray(listJson?.data) ? listJson.data : [];
        const match = bibles.find((b: any) => {
          const abbr = String(b.abbreviationLocal || b.abbreviation || '').toUpperCase();
          const name = String(b.name || '').toUpperCase();
          if (code === 'FSV') return abbr.includes('FSV') || name.includes('FILIPINO STANDARD');
          if (code === 'MBB') return abbr.includes('MBB') || name.includes('MAGANDANG BALITA');
          return abbr === code;
        });
        this.apiBibleIdCache.set(code, match?.id || null);
      }

      const bibleId = this.apiBibleIdCache.get(code);
      if (!bibleId) return null;

      const chRes = await fetch(
        `https://api.scripture.api.bible/v1/bibles/${encodeURIComponent(bibleId)}/books/${encodeURIComponent(bookId.toUpperCase())}/chapters`,
        { headers: { 'api-key': String(apiKey).trim() } }
      );
      if (!chRes.ok) return null;
      const chJson = await chRes.json();
      const chapterIds = (Array.isArray(chJson?.data) ? chJson.data : [])
        .filter((c: any) => c.number && c.number !== 'intro');

      const chapters: Record<string, Record<string, string>> = {};
      for (const ch of chapterIds) {
        const vRes = await fetch(
          `https://api.scripture.api.bible/v1/bibles/${encodeURIComponent(bibleId)}/chapters/${encodeURIComponent(ch.id)}?content-type=text&include-verse-numbers=true`,
          { headers: { 'api-key': String(apiKey).trim() } }
        );
        if (!vRes.ok) continue;
        const vJson = await vRes.json();
        const rawText: string = vJson?.data?.content || '';
        const verseMap: Record<string, string> = {};
        const matches = Array.from(rawText.matchAll(/\[(\d+)\]\s*([^[\n]+)/g));
        for (const m of matches) {
          verseMap[m[1]] = m[2].replace(/\s+/g, ' ').trim();
        }
        if (Object.keys(verseMap).length > 0) {
          chapters[String(ch.number)] = verseMap;
        }
      }
      return Object.keys(chapters).length > 0 ? chapters : null;
    } catch {
      return null;
    }
  }

  // -------------------------------------------------------------
  // 1. ASYNC BOOK DATA LOADER
  // -------------------------------------------------------------
  static async loadBookData(
    bookId: string,
    translation: BibleTranslationCode = 'NKJV'
  ): Promise<Record<string, Record<string, string>> | null> {
    const key = `${translation.toUpperCase()}:${bookId.toUpperCase()}`;

    // 1. Check in-memory book cache
    if (this.bookCache.has(key)) {
      return this.bookCache.get(key)!;
    }

    // 2. Check in-flight promise
    if (this.loadingPromises.has(key)) {
      return this.loadingPromises.get(key)!;
    }

    // 3. Initiate fetch for local static book file (or external API if key configured)
    const promise = (async () => {
      const transFolder = translation.toLowerCase();
      const primaryUrl = `/bible/${transFolder}/${bookId.toUpperCase()}.json`;

      try {
        const saved = await offlineEdition(translation);
        const local = saved?.[bookId.toUpperCase()];
        if (local) {
          this.bookCache.set(key, local);
          return local;
        }
        if (!navigator.onLine) return null;
        if (!packs[translation]) {
          const api = await this.fetchBookChapterFromApiBible(bookId,translation);
          if (api) this.bookCache.set(key,api);
          return api;
        }
        const res=await fetch(primaryUrl);
        if (res.ok && res.headers.get('content-type')?.includes('application/json')) {
          const chapters=await res.json();
          if (chapters?.[1] && typeof chapters[1]==='object') {
            this.bookCache.set(key,chapters);
            return chapters;
          }
        }
      } catch (err) {
        console.warn(`Could not load scripture file for ${key}:`, err);
      } finally {
        this.loadingPromises.delete(key);
      }

      return null;
    })();

    this.loadingPromises.set(key, promise);
    return promise;
  }

  // -------------------------------------------------------------
  // 2. FETCH CHAPTER VERSES (Complete Scripture)
  // -------------------------------------------------------------
  static async fetchChapterVerses(
    bookId: string,
    chapter: number,
    translation: BibleTranslationCode = 'NKJV'
  ): Promise<BibleVerse[]> {
    await this.loadBookData(bookId, translation);
    return this.getChapterVerses(bookId,chapter,translation);
  }

  // -------------------------------------------------------------
  // 3. SYNCHRONOUS CHAPTER VERSES (Memory or Curated Cache)
  // -------------------------------------------------------------
  static getChapterVerses(
    bookId: string,
    chapter: number,
    translation: BibleTranslationCode = 'NKJV'
  ): BibleVerse[] {
    const cacheKey = `${bookId.toUpperCase()}:${chapter}:${translation.toUpperCase()}`;
    if (this.memoryCache.has(cacheKey)) {
      return this.memoryCache.get(cacheKey)!;
    }

    const book = BIBLE_BOOKS.find(b => b.id.toUpperCase() === bookId.toUpperCase());
    const bookName = book ? book.name : bookId;
    const bookKey = `${translation.toUpperCase()}:${bookId.toUpperCase()}`;

    // 1. Check if the book was already parsed in bookCache
    if (this.bookCache.has(bookKey)) {
      const bookData = this.bookCache.get(bookKey)!;
      const chapterData = bookData[chapter] || bookData[String(chapter)];
      if (chapterData && typeof chapterData === 'object') {
        const chapterKey = `${bookId.toUpperCase()}:${chapter}`;
        const sectionList = CHAPTER_SECTIONS[chapterKey];
        const isGospel = ['MAT', 'MRK', 'LUK', 'JHN'].includes(bookId.toUpperCase());

        const verses: BibleVerse[] = Object.entries(chapterData).map(([vStr, text]) => {
          const vNum = parseInt(vStr, 10);
          const fullKey = `${bookId.toUpperCase()}:${chapter}:${vNum}`;
          const section = sectionList?.find(s => s.verse === vNum);
          const footnote = VERSE_FOOTNOTES[fullKey];
          const redCfg = RED_LETTER_CONFIG[fullKey];

          return {
            book: bookName,
            chapter,
            verse: vNum,
            text: (text || '').replace(/\s+/g, ' ').trim(),
            translation,
            sectionTitle: section?.title,
            isJesusWords: redCfg?.all ?? (isGospel && redCfg ? true : false),
            redSegments: redCfg?.segments,
            hasNote: !!footnote,
            footnote
          };
        });

        verses.sort((a, b) => a.verse - b.verse);
        this.memoryCache.set(cacheKey, verses);
        return verses;
      }
    }

    // A sample must never replace or be cached as a complete chapter.
    // 3. Return empty array while async loadBookData is fetching real scripture
    return [];
  }

  // -------------------------------------------------------------
  // 4. VERSE COMPARISON (All Translations)
  // -------------------------------------------------------------
  static getVerseComparison(
    bookId: string,
    chapter: number,
    verse: number
  ): {
    translation: BibleTranslationCode;
    name: string;
    text: string;
    copyright: string;
  }[] {
    const key = `${bookId.toUpperCase()}:${chapter}:${verse}`;
    const curated = CURATED_VERSES[key];

    return BIBLE_TRANSLATIONS.map(tr => {
      let text = '';

      // Check loaded book cache first
      const bookData = this.bookCache.get(`${tr.code.toUpperCase()}:${bookId.toUpperCase()}`);
      if (bookData && bookData[chapter] && bookData[chapter][verse]) {
        text = bookData[chapter][verse];
      } else if (curated && curated[tr.code]) {
        text = curated[tr.code];
      } else {
        text = 'This verse is unavailable in '+tr.code+'.';
      }

      return {
        translation: tr.code,
        name: tr.name,
        text,
        copyright: tr.copyright
      };
    });
  }

  // -------------------------------------------------------------
  // 5. ENHANCED SEARCH (Reference Jump & Keyword Search)
  // -------------------------------------------------------------
  static searchVerses(
    query: string,
    translation: BibleTranslationCode = 'NKJV'
  ): BibleVerse[] {
    if (!query || query.trim().length === 0) return [];
    const q = query.toLowerCase().trim();
    const results: BibleVerse[] = [];

    // 1. Try Reference Parsing (e.g. "John 3:16", "Gen 1:1", "Psalm 23:1", "Heb 12:2", "Rev 22:21")
    const refMatch = q.match(/^([1-3]?\s*[a-zA-Z]+)\s*(\d+)[:.]?(\d+)?$/);
    if (refMatch) {
      const rawBook = refMatch[1].trim().replace(/\s+/g, ' ');
      const chap = parseInt(refMatch[2], 10);
      const vNum = refMatch[3] ? parseInt(refMatch[3], 10) : undefined;

      // Match book by full name, ID, or prefix
      const matchedBook = BIBLE_BOOKS.find(b => 
        b.name.toLowerCase() === rawBook ||
        b.id.toLowerCase() === rawBook ||
        (rawBook === 'psalm' && b.id === 'PSA') ||
        (rawBook === 'jn' && b.id === 'JHN') ||
        b.name.toLowerCase().startsWith(rawBook)
      );

      if (matchedBook && chap >= 1 && chap <= matchedBook.chaptersCount) {
        // Check if book is already in bookCache
        const bookData = this.bookCache.get(translation.toUpperCase()+':'+matchedBook.id);

        if (bookData && bookData[chap]) {
          if (vNum && bookData[chap][vNum]) {
            results.push({
              book: matchedBook.name,
              chapter: chap,
              verse: vNum,
              text: bookData[chap][vNum],
              translation
            });
            return results;
          } else if (!vNum) {
            // Return first few verses of the chapter
            const versesObj = bookData[chap];
            Object.entries(versesObj).slice(0, 5).forEach(([vStr, text]) => {
              results.push({
                book: matchedBook.name,
                chapter: chap,
                verse: parseInt(vStr, 10),
                text,
                translation
              });
            });
            return results;
          }
        }
      }
    }

    // 2. Search Curated Verses
    for (const [key, transMap] of Object.entries(CURATED_VERSES)) {
      const parts = key.split(':');
      const bId = parts[0];
      const chap = parseInt(parts[1], 10);
      const vNum = parseInt(parts[2], 10);
      const book = BIBLE_BOOKS.find(b => b.id.toUpperCase() === bId.toUpperCase());
      const bName = book ? book.name : bId;
      const refStr = `${bName} ${chap}:${vNum}`.toLowerCase();
      if (!transMap[translation]) continue;
      const verseText = transMap[translation].toLowerCase();

      if (refStr.includes(q) || verseText.includes(q) || bName.toLowerCase().includes(q)) {
        results.push({
          book: bName,
          chapter: chap,
          verse: vNum,
          text: transMap[translation],
          translation
        });
      }
    }

    // 3. Search already loaded books in bookCache for keyword matches
    for (const [cacheKey, chapters] of this.bookCache.entries()) {
      if (results.length >= 25) break; // limit results for speed
      const [trans, bId] = cacheKey.split(':');
      if (trans !== translation.toUpperCase()) continue;

      const book = BIBLE_BOOKS.find(b => b.id.toUpperCase() === bId.toUpperCase());
      const bName = book ? book.name : bId;

      for (const [chStr, versesObj] of Object.entries(chapters)) {
        if (results.length >= 25) break;
        const chap = parseInt(chStr, 10);

        for (const [vStr, text] of Object.entries(versesObj)) {
          if (results.length >= 25) break;
          const vNum = parseInt(vStr, 10);

          if (text.toLowerCase().includes(q)) {
            // Avoid duplicate if already found in curated
            if (!results.some(r => r.book === bName && r.chapter === chap && r.verse === vNum)) {
              results.push({
                book: bName,
                chapter: chap,
                verse: vNum,
                text,
                translation
              });
            }
          }
        }
      }
    }

    return results;
  }

  // -------------------------------------------------------------
  // 6. ANNOTATIONS & STUDY TOOLS
  // -------------------------------------------------------------
  private static getCurrentUserId(userId?: string): string {
    if (userId) return userId;
    const user = ChurchDataStore.getCurrentUser();
    return user ? user.id : ChurchDataStore.getRequiredCurrentUser().id;
  }

  // --- HIGHLIGHTS ---
  static getHighlights(userId?: string): BibleHighlight[] {
    try {
      const raw = localStorage.getItem(STORAGE_HIGHLIGHTS);
      const list: BibleHighlight[] = raw ? JSON.parse(raw) : [];
      const uid = this.getCurrentUserId(userId);
      return list.filter(h => h.userId === uid);
    } catch {
      return [];
    }
  }

  static toggleHighlight(book: string, chapter: number, verse: number, color: BibleHighlight['color']): BibleHighlight[] {
    const raw = localStorage.getItem(STORAGE_HIGHLIGHTS);
    const allList: BibleHighlight[] = raw ? JSON.parse(raw) : [];
    const uid = this.getCurrentUserId();
    
    const existingIndex = allList.findIndex(h => (h.userId === uid) && h.book === book && h.chapter === chapter && h.verse === verse);
    
    let updated: BibleHighlight[];
    if (existingIndex >= 0) {
      if (allList[existingIndex].color === color) {
        // Remove highlight
        updated = allList.filter((_, idx) => idx !== existingIndex);
      } else {
        // Change color
        updated = [...allList];
        updated[existingIndex].color = color;
      }
    } else {
      updated = [
        ...allList,
        {
          id: `hl-${Date.now()}`,
          userId: uid,
          book,
          chapter,
          verse,
          color,
          createdAt: new Date().toISOString()
        }
      ];
    }
    localStorage.setItem(STORAGE_HIGHLIGHTS, JSON.stringify(updated));
    return updated.filter(h => h.userId === uid);
  }

  // --- BOOKMARKS ---
  static getBookmarks(userId?: string): BibleBookmark[] {
    try {
      const raw = localStorage.getItem(STORAGE_BOOKMARKS);
      const list: BibleBookmark[] = raw ? JSON.parse(raw) : [];
      const uid = this.getCurrentUserId(userId);
      return list.filter(b => b.userId === uid);
    } catch {
      return [];
    }
  }

  static toggleBookmark(book: string, chapter: number, verse: number, label?: string): BibleBookmark[] {
    const raw = localStorage.getItem(STORAGE_BOOKMARKS);
    const allList: BibleBookmark[] = raw ? JSON.parse(raw) : [];
    const uid = this.getCurrentUserId();

    const existing = allList.find(b => (b.userId === uid) && b.book === book && b.chapter === chapter && b.verse === verse);
    let updated: BibleBookmark[];
    if (existing) {
      updated = allList.filter(b => b.userId !== uid || b.id !== existing.id);
    } else {
      updated = [
        ...allList,
        {
          id: `bm-${Date.now()}`,
          userId: uid,
          book,
          chapter,
          verse,
          label: label || `${book} ${chapter}:${verse}`,
          createdAt: new Date().toISOString()
        }
      ];
    }
    localStorage.setItem(STORAGE_BOOKMARKS, JSON.stringify(updated));
    return updated.filter(b => b.userId === uid);
  }

  // --- PRIVATE NOTES ---
  static getNotes(userId?: string): BibleNote[] {
    try {
      const raw = localStorage.getItem(STORAGE_NOTES);
      const list: BibleNote[] = raw ? JSON.parse(raw) : [];
      const uid = this.getCurrentUserId(userId);
      return list.filter(n => n.userId === uid);
    } catch {
      return [];
    }
  }

  static saveNote(note: Omit<BibleNote, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }): BibleNote[] {
    const raw = localStorage.getItem(STORAGE_NOTES);
    const list: BibleNote[] = raw ? JSON.parse(raw) : [];
    const uid = this.getCurrentUserId();
    const now = new Date().toISOString();

    let updated: BibleNote[];
    if (note.id) {
      updated = list.map(n => n.userId === uid && n.id === note.id ? { ...n, ...note, userId: uid, updatedAt: now } : n);
    } else {
      const newNote: BibleNote = {
        ...note,
        id: `note-${Date.now()}`,
        userId: uid,
        createdAt: now,
        updatedAt: now
      };
      updated = [newNote, ...list];
    }
    localStorage.setItem(STORAGE_NOTES, JSON.stringify(updated));
    return updated.filter(n => n.userId === uid);
  }

  static deleteNote(noteId: string): BibleNote[] {
    const raw = localStorage.getItem(STORAGE_NOTES);
    const list: BibleNote[] = raw ? JSON.parse(raw) : [];
    const uid = this.getCurrentUserId();
    const updated = list.filter(n => n.userId !== uid || n.id !== noteId);
    localStorage.setItem(STORAGE_NOTES, JSON.stringify(updated));
    return updated.filter(n => n.userId === uid);
  }

  // --- READING HISTORY ---
  static recordReading(book: string, chapter: number) {
    try {
      const raw = localStorage.getItem(STORAGE_HISTORY + this.getCurrentUserId());
      const list: { book: string; chapter: number; timestamp: string }[] = raw ? JSON.parse(raw) : [];
      const filtered = list.filter(item => !(item.book === book && item.chapter === chapter));
      const updated = [{ book, chapter, timestamp: new Date().toISOString() }, ...filtered].slice(0, 20);
      localStorage.setItem(STORAGE_HISTORY + this.getCurrentUserId(), JSON.stringify(updated));
    } catch {
      // ignore storage errors
    }
  }

  static getReadingHistory(): { book: string; chapter: number; timestamp: string }[] {
    try {
      const raw = localStorage.getItem(STORAGE_HISTORY + this.getCurrentUserId());
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  }
}
