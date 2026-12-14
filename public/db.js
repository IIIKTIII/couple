/**
 * IndexedDB storage layer for Couple Memory Website.
 * Stores all places, trips, photos (as compressed data URLs), todos, and settings
 * in a single reliable IndexedDB store, supporting tens/hundreds of MB of photos.
 */
(function (global) {
  const DB_NAME = 'CoupleMemoryDB';
  const DB_VERSION = 1;
  const STORE_NAME = 'state';
  const STATE_KEY = 'app_data_v1';

  function openDB() {
    return new Promise((resolve, reject) => {
      if (!global.indexedDB) {
        reject(new Error('IndexedDB not supported'));
        return;
      }
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function loadState() {
    try {
      const db = await openDB();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).get(STATE_KEY);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => reject(req.error);
      });
    } catch (err) {
      console.warn('IndexedDB load failed, trying localStorage:', err);
      const raw = localStorage.getItem(STATE_KEY);
      return raw ? JSON.parse(raw) : null;
    }
  }

  async function saveState(data) {
    try {
      const db = await openDB();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put(data, STATE_KEY);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch (err) {
      console.warn('IndexedDB save failed, trying localStorage:', err);
      try {
        localStorage.setItem(STATE_KEY, JSON.stringify(data));
      } catch (e) {
        console.error('Storage quota exceeded:', e);
      }
    }
  }

  /**
   * Compress an uploaded image File into a crisp JPEG data URL (max 1400px, quality 0.82)
   * so photos stay fast and lightweight in IndexedDB & JSON backups.
   */
  function compressImageFile(file, maxSize = 1400, quality = 0.82) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('無法讀取圖片'));
      reader.onload = (e) => {
        const img = new Image();
        img.onerror = () => reject(new Error('圖片格式不支援'));
        img.onload = () => {
          let { width, height } = img;
          if (width > maxSize || height > maxSize) {
            if (width >= height) {
              height = Math.round((height * maxSize) / width);
              width = maxSize;
            } else {
              width = Math.round((width * maxSize) / height);
              height = maxSize;
            }
          }
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, width, height);
          resolve(canvas.toDataURL('image/jpeg', quality));
        };
        img.src = e.target.result;
      };
      reader.readAsDataURL(file);
    });
  }

  global.CoupleDB = {
    loadState,
    saveState,
    compressImageFile,
  };
})(window);
