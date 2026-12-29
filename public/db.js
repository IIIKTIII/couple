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

  function dataUrlToBlob(dataUrl) {
    const commaIdx = dataUrl.indexOf(',');
    if (commaIdx === -1) throw new Error('Invalid data URL');
    const meta = dataUrl.slice(5, commaIdx);
    const dataPart = dataUrl.slice(commaIdx + 1);
    const isBase64 = /;base64$/i.test(meta);
    const contentType = meta.replace(/;base64$/i, '').trim() || 'image/jpeg';
    if (isBase64) {
      const bin = atob(dataPart);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) {
        bytes[i] = bin.charCodeAt(i);
      }
      return new Blob([bytes], { type: contentType });
    }
    return new Blob([decodeURIComponent(dataPart)], { type: contentType });
  }

  function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('無法讀取圖片'));
      reader.onload = () => resolve(String(reader.result || ''));
      reader.readAsDataURL(blob);
    });
  }

  /**
   * Compress an uploaded image File into a crisp JPEG Blob (max 1400px, quality 0.82)
   * for direct binary upload to Cloudflare KV /api/photo/:id.
   */
  function compressImageToBlob(file, maxSize = 1400, quality = 0.82) {
    return new Promise((resolve, reject) => {
      const renderImage = (img, cleanup) => {
        try {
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
          if (typeof canvas.toBlob === 'function') {
            canvas.toBlob(
              (blob) => {
                if (cleanup) cleanup();
                if (blob) {
                  resolve({ blob, contentType: 'image/jpeg' });
                } else {
                  try {
                    resolve({
                      blob: dataUrlToBlob(canvas.toDataURL('image/jpeg', quality)),
                      contentType: 'image/jpeg',
                    });
                  } catch (err) {
                    reject(err);
                  }
                }
              },
              'image/jpeg',
              quality
            );
          } else {
            if (cleanup) cleanup();
            resolve({
              blob: dataUrlToBlob(canvas.toDataURL('image/jpeg', quality)),
              contentType: 'image/jpeg',
            });
          }
        } catch (err) {
          if (cleanup) cleanup();
          reject(err);
        }
      };

      const loadViaReader = () => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error('無法讀取圖片'));
        reader.onload = (e) => {
          const img = new Image();
          img.onerror = () => reject(new Error('圖片格式不支援'));
          img.onload = () => renderImage(img);
          img.src = e.target.result;
        };
        reader.readAsDataURL(file);
      };

      if (global.URL && typeof global.URL.createObjectURL === 'function') {
        const objectUrl = global.URL.createObjectURL(file);
        const cleanup = () => {
          try {
            global.URL.revokeObjectURL(objectUrl);
          } catch {}
        };
        const img = new Image();
        img.onerror = () => {
          cleanup();
          loadViaReader();
        };
        img.onload = () => renderImage(img, cleanup);
        img.src = objectUrl;
      } else {
        loadViaReader();
      }
    });
  }

  global.CoupleDB = {
    loadState,
    saveState,
    compressImageFile,
    compressImageToBlob,
    dataUrlToBlob,
    blobToDataUrl,
  };
})(window);
