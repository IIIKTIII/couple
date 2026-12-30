/**
 * Couple Memories — Automatic Google Drive Backup Receiver (Google Apps Script)
 *
 * Setup (takes ~2 minutes):
 * 1. Go to https://script.google.com/ and click "New project".
 * 2. Replace the default Code.gs content with this file.
 * 3. Change SECRET_TOKEN below to your own random secret (at least 6 characters).
 *    (Optional: or add a Script Property named BACKUP_SECRET in Project Settings.)
 * 4. Click "Deploy" -> "New deployment" -> Type: "Web app".
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 5. Authorize Google Drive access and copy the generated /exec Web App URL.
 * 6. Open your website -> Settings -> "Google Drive Auto-Backup", paste the URL and secret,
 *    click "Save & Test Connection", then click "Back Up All Now" to archive existing photos.
 */

const ROOT_FOLDER_NAME = 'Couple Memories Backup';
const SECRET_TOKEN = 'CHANGE_ME_TO_YOUR_SECRET';

function getExpectedSecret() {
  const prop = PropertiesService.getScriptProperties().getProperty('BACKUP_SECRET');
  return (prop || SECRET_TOKEN || '').trim();
}

function jsonOut(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}

function getOrCreateFolder(parent, name) {
  const iter = parent.getFoldersByName(name);
  if (iter.hasNext()) return iter.next();
  return parent.createFolder(name);
}

function upsertTextFile(folder, fileName, content, mimeType) {
  const iter = folder.getFilesByName(fileName);
  if (iter.hasNext()) {
    const file = iter.next();
    file.setContent(content);
    return file;
  }
  return folder.createFile(fileName, content, mimeType || 'application/json');
}

function extFromContentType(contentType) {
  const ct = String(contentType || '').toLowerCase();
  if (ct.includes('png')) return 'png';
  if (ct.includes('webp')) return 'webp';
  if (ct.includes('gif')) return 'gif';
  return 'jpg';
}

function sanitizeFileId(raw) {
  const clean = String(raw || '').replace(/[^a-zA-Z0-9_-]/g, '');
  if (clean.length < 3 || clean.length > 80) {
    throw new Error('Invalid photo ID');
  }
  return clean;
}

function doPost(e) {
  let lock = null;
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return jsonOut({ ok: false, error: 'Missing request body' });
    }

    const expected = getExpectedSecret();
    if (!expected || expected === 'CHANGE_ME_TO_YOUR_SECRET') {
      return jsonOut({
        ok: false,
        error: 'Please change SECRET_TOKEN in your Apps Script before using',
      });
    }

    const data = JSON.parse(e.postData.contents);
    if (!data || data.token !== expected) {
      return jsonOut({ ok: false, error: 'Unauthorized' });
    }

    lock = LockService.getScriptLock();
    lock.waitLock(25000);

    const rootFolder = getOrCreateFolder(DriveApp.getRootFolder(), ROOT_FOLDER_NAME);
    const historyFolder = getOrCreateFolder(rootFolder, 'history');
    const photosFolder = getOrCreateFolder(rootFolder, 'photos');

    if (data.type === 'ping') {
      return jsonOut({ ok: true, folderName: ROOT_FOLDER_NAME });
    }

    if (data.type === 'state') {
      if (!data.state || typeof data.state !== 'object') {
        return jsonOut({ ok: false, error: 'Missing state object' });
      }
      const content = JSON.stringify(data.state, null, 2);
      upsertTextFile(rootFolder, 'state-latest.json', content, 'application/json');

      const dayStr = Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd');
      const dailyFileName = `state-${dayStr}.json`;
      upsertTextFile(historyFolder, dailyFileName, content, 'application/json');

      return jsonOut({
        ok: true,
        fileName: 'state-latest.json',
        dailyFileName,
      });
    }

    if (data.type === 'photo') {
      const id = sanitizeFileId(data.id);
      const contentType = String(data.contentType || 'image/jpeg').toLowerCase();
      const ext = extFromContentType(contentType);
      const fileName = `${id}.${ext}`;

      const existing = photosFolder.getFilesByName(fileName);
      if (existing.hasNext()) {
        return jsonOut({ ok: true, skipped: true, fileName });
      }

      if (!data.base64 || typeof data.base64 !== 'string') {
        return jsonOut({ ok: false, error: 'Missing photo base64 payload' });
      }

      const bytes = Utilities.base64Decode(data.base64);
      const blob = Utilities.newBlob(bytes, contentType, fileName);
      photosFolder.createFile(blob);

      return jsonOut({ ok: true, skipped: false, fileName });
    }

    return jsonOut({ ok: false, error: `Unknown backup type: ${data.type}` });
  } catch (err) {
    return jsonOut({ ok: false, error: String(err && err.message ? err.message : err) });
  } finally {
    if (lock) {
      try {
        lock.releaseLock();
      } catch (_) {}
    }
  }
}
