/**
- Lớp trừu tượng lưu trữ dữ liệu (Storage Adapter).
- Tự động chuyển đổi giữa:
- 1) LocalStorage (khi USE_FIREBASE = false) - giúp test ngay trong VS Code.
- 2) Firebase Firestore + Auth (khi USE_FIREBASE = true) - dùng cho môi trường chạy thật.
 */
import { APP_CONFIG } from '../config/app.config.js';
import { FIREBASE_CONFIG } from '../config/firebase.config.js';

let fbCache = null;
let fbPromise = null;

export async function getFirebaseClients() {
  if (!APP_CONFIG.USE_FIREBASE) return null;
  if (fbCache) return fbCache;

  if (!fbPromise) {
    fbPromise = Promise.all([
      import('https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js'),
      import('https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js'),
      import('https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js'),
    ]).then(async ([appMod, authMod, fsMod]) => {
      const app = appMod.getApps().length
        ? appMod.getApp()
        : appMod.initializeApp(FIREBASE_CONFIG);
      const auth = authMod.getAuth(app);

      let db;
      try {
        db = fsMod.initializeFirestore(app, {
          experimentalForceLongPolling: true,
          localCache: fsMod.persistentLocalCache({
            tabManager: fsMod.persistentMultipleTabManager(),
          }),
        });
      } catch {
        try {
          db = fsMod.initializeFirestore(app, {
            experimentalForceLongPolling: true,
          });
        } catch {
          db = fsMod.getFirestore(app);
        }
      }

      try {
        await authMod.setPersistence(auth, authMod.browserLocalPersistence);
      } catch (err) {
        console.warn('Không thể bật lưu phiên cục bộ:', err);
      }

      fbCache = { app, auth, db, authMod, fsMod };
      return fbCache;
    });
  }

  return fbPromise;
}

function localKey(collectionName) {
  return `${APP_CONFIG.STORAGE_PREFIX}${collectionName}`;
}

function readLocalCollection(collectionName) {
  try {
    const raw = localStorage.getItem(localKey(collectionName));
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function writeLocalCollection(collectionName, list) {
  localStorage.setItem(localKey(collectionName), JSON.stringify(list));
}

export const dbAdapter = {
  /**
- Lấy toàn bộ bản ghi trong 1 bảng (collection).
   */
  async getAll(collectionName) {
    if (!APP_CONFIG.USE_FIREBASE) {
      return readLocalCollection(collectionName);
    }
    const { db, fsMod } = await getFirebaseClients();
    const snap = await fsMod.getDocs(fsMod.collection(db, collectionName));
    return snap.docs.map((d) => ({ ...d.data(), _docId: d.id }));
  },

  /**
- Lấy 1 bản ghi theo khóa chính (id hoặc uid).
   */
  async getById(collectionName, docId, keyField = 'id') {
    if (!APP_CONFIG.USE_FIREBASE) {
      const list = readLocalCollection(collectionName);
      return list.find((item) => item[keyField] === docId) || null;
    }
    const { db, fsMod } = await getFirebaseClients();
    const snap = await fsMod.getDoc(fsMod.doc(db, collectionName, docId));
    return snap.exists() ? { ...snap.data(), _docId: snap.id } : null;
  },

  /**
- Tạo mới hoặc ghi đè 1 bản ghi theo khóa chính.
   */
  async setById(collectionName, docId, data, keyField = 'id') {
    if (!APP_CONFIG.USE_FIREBASE) {
      const list = readLocalCollection(collectionName);
      const idx = list.findIndex((item) => item[keyField] === docId);
      if (idx >= 0) {
        list[idx] = { ...list[idx], ...data };
      } else {
        list.unshift(data);
      }
      writeLocalCollection(collectionName, list);
      return data;
    }
    const { db, fsMod } = await getFirebaseClients();
    await fsMod.setDoc(fsMod.doc(db, collectionName, docId), data, { merge: true });
    return data;
  },

  /**
- Cập nhật một phần trường của bản ghi.
   */
  async updateById(collectionName, docId, partialData, keyField = 'id') {
    if (!APP_CONFIG.USE_FIREBASE) {
      const list = readLocalCollection(collectionName);
      const idx = list.findIndex((item) => item[keyField] === docId);
      if (idx === -1) throw new Error('Không tìm thấy bản ghi cần cập nhật.');
      list[idx] = { ...list[idx], ...partialData };
      writeLocalCollection(collectionName, list);
      return list[idx];
    }
    const { db, fsMod } = await getFirebaseClients();
    await fsMod.updateDoc(fsMod.doc(db, collectionName, docId), partialData);
    return partialData;
  },

  /**
- Xóa bản ghi theo khóa chính.
   */
  async deleteById(collectionName, docId, keyField = 'id') {
    if (!APP_CONFIG.USE_FIREBASE) {
      const list = readLocalCollection(collectionName);
      const next = list.filter((item) => item[keyField] !== docId);
      writeLocalCollection(collectionName, next);
      return true;
    }
    const { db, fsMod } = await getFirebaseClients();
    await fsMod.deleteDoc(fsMod.doc(db, collectionName, docId));
    return true;
  },
};