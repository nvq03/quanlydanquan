/**
- Dịch vụ Xác thực: Đăng nhập, Đăng ký (chờ Admin duyệt), Đăng xuất và lưu phiên 30 ngày.
 */
import { APP_CONFIG } from '../config/app.config.js';
import { COLLECTIONS, createUserRecord, createProfileRecord } from '../models/schema.js';
import { dbAdapter, getFirebaseClients } from './storage.adapter.js';
import { generateId } from '../utils/format.util.js';

const SESSION_KEY = `${APP_CONFIG.STORAGE_PREFIX}current_uid`;
const SESSION_META_KEY = `${APP_CONFIG.STORAGE_PREFIX}auth_session`;
const ACCOUNTS_KEY = `${APP_CONFIG.STORAGE_PREFIX}auth_accounts`;
const DEFAULT_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 ngày

function getLocalAccounts() {
  try {
    return JSON.parse(localStorage.getItem(ACCOUNTS_KEY) || '[]');
  } catch {
    return [];
  }
}

function saveSessionMeta(uid) {
  const ttl = APP_CONFIG.SESSION_TTL_MS || DEFAULT_TTL_MS;
  localStorage.setItem(SESSION_KEY, uid);
  localStorage.setItem(
    SESSION_META_KEY,
    JSON.stringify({
      uid,
      expiresAt: Date.now() + ttl,
    })
  );
}

function isSessionMetaExpired() {
  const raw = localStorage.getItem(SESSION_META_KEY);
  if (!raw) return false;
  try {
    const parsed = JSON.parse(raw);
    return Boolean(parsed?.expiresAt && Date.now() > parsed.expiresAt);
  } catch {
    return false;
  }
}

function clearSessionMeta() {
  localStorage.removeItem(SESSION_KEY);
  localStorage.removeItem(SESSION_META_KEY);
}

export const authService = {
  /**
- Kiểm tra phiên đăng nhập hiện tại (kiểm tra hạn 30 ngày & trạng thái Admin đã duyệt).
   */
  async getCurrentSessionUid() {
    if (isSessionMetaExpired()) {
      await this.logout();
      return null;
    }

    let uid = null;
    if (!APP_CONFIG.USE_FIREBASE) {
      uid = localStorage.getItem(SESSION_KEY) || null;
    } else {
      const { auth, authMod } = await getFirebaseClients();
      uid = await new Promise((resolve) => {
        const unsub = authMod.onAuthStateChanged(auth, (user) => {
          unsub();
          resolve(user ? user.uid : null);
        });
      });
    }

    if (!uid) return null;

    // Kiểm tra tài khoản đã được Admin duyệt chưa (chỉ chặn nếu approved === 0)
    const userDoc = await dbAdapter.getById(COLLECTIONS.USERS, uid, 'uid');
    if (userDoc && Number(userDoc.approved) === 0) {
      await this.logout();
      return null;
    }

    if (!localStorage.getItem(SESSION_META_KEY)) {
      saveSessionMeta(uid);
    }

    return uid;
  },

  /**
- Đăng nhập bằng Email + Mật khẩu (chặn nếu tài khoản chưa được Admin duyệt).
   */
  async login(email, password) {
    const cleanEmail = String(email || '').trim().toLowerCase();
    if (!cleanEmail || !password) {
      throw new Error('Vui lòng nhập đầy đủ Email và mật khẩu.');
    }

    if (!APP_CONFIG.USE_FIREBASE) {
      const accounts = getLocalAccounts();
      const found = accounts.find((a) => a.email === cleanEmail && a.password === password);
      if (!found) {
        throw new Error('Email hoặc mật khẩu không chính xác.');
      }

      const userDoc = await dbAdapter.getById(COLLECTIONS.USERS, found.uid, 'uid');
      if (userDoc && Number(userDoc.approved) === 0) {
        throw new Error('Tài khoản của bạn đang chờ Admin duyệt. Vui lòng liên hệ chỉ huy đơn vị.');
      }

      saveSessionMeta(found.uid);
      return found.uid;
    }

    const { auth, authMod } = await getFirebaseClients();
    let cred;
    try {
      cred = await authMod.signInWithEmailAndPassword(auth, cleanEmail, password);
    } catch {
      throw new Error('Đăng nhập thất bại. Vui lòng kiểm tra lại Email và mật khẩu.');
    }

    const uid = cred.user.uid;
    const userDoc = await dbAdapter.getById(COLLECTIONS.USERS, uid, 'uid');
    if (userDoc && Number(userDoc.approved) === 0) {
      await authMod.signOut(auth);
      clearSessionMeta();
      throw new Error('Tài khoản của bạn đang chờ Admin duyệt. Vui lòng liên hệ chỉ huy đơn vị.');
    }

    saveSessionMeta(uid);
    return uid;
  },

  /**
- Đăng ký tài khoản mới ở trạng thái chờ duyệt (approved = 0) và chưa cho đăng nhập ngay.
   */
  async register({ email, password, ho_ten, sdt = '', chuc_vu = 'Chiến sĩ dân quân', adminCode = '' }) {
    const cleanEmail = String(email || '').trim().toLowerCase();
    if (!cleanEmail || !password || !ho_ten) {
      throw new Error('Vui lòng điền đầy đủ Họ tên, Email và Mật khẩu.');
    }
    if (password.length < 6) {
      throw new Error('Mật khẩu phải có ít nhất 6 ký tự.');
    }

    const isAdmin = String(adminCode).trim() === APP_CONFIG.ADMIN_SECRET_CODE ? 1 : 0;
    let uid = '';

    if (!APP_CONFIG.USE_FIREBASE) {
      const accounts = getLocalAccounts();
      if (accounts.some((a) => a.email === cleanEmail)) {
        throw new Error('Email này đã được đăng ký trước đó.');
      }
      uid = generateId('uid');
      accounts.push({ uid, email: cleanEmail, password });
      localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(accounts));
    } else {
      const { auth, authMod } = await getFirebaseClients();
      try {
        const cred = await authMod.createUserWithEmailAndPassword(auth, cleanEmail, password);
        uid = cred.user.uid;
      } catch (err) {
        if (err.code === 'auth/email-already-in-use') {
          throw new Error('Email này đã được sử dụng.');
        }
        throw new Error('Không thể tạo tài khoản: ' + err.message);
      }
    }

    // Khởi tạo bảng users (approved = 0: chờ Admin duyệt) và bảng profiles
    const userRecord = {
      ...createUserRecord({ uid, email: cleanEmail, admin: isAdmin }),
      approved: 0,
    };
    const profileRecord = createProfileRecord({ uid, ho_ten, sdt, chuc_vu });

    await Promise.all([
      dbAdapter.setById(COLLECTIONS.USERS, uid, userRecord, 'uid'),
      dbAdapter.setById(COLLECTIONS.PROFILES, uid, profileRecord, 'uid'),
    ]);

    // Đăng xuất ngay phiên vừa tạo để người dùng phải đợi Admin duyệt mới đăng nhập được
    clearSessionMeta();
    if (APP_CONFIG.USE_FIREBASE) {
      const { auth, authMod } = await getFirebaseClients();
      await authMod.signOut(auth);
    }

    return { uid, pendingApproval: true };
  },

  /**
- Đăng xuất khỏi hệ thống.
   */
  async logout() {
    clearSessionMeta();
    if (!APP_CONFIG.USE_FIREBASE) {
      return;
    }
    const { auth, authMod } = await getFirebaseClients();
    await authMod.signOut(auth);
  },
};

export function saveUserSession(userProfile) {
  if (userProfile?.uid) {
    saveSessionMeta(userProfile.uid);
  }
}

export async function clearUserSession() {
  await authService.logout();
}

export async function restoreSession() {
  const uid = await authService.getCurrentSessionUid();
  if (!uid) return null;
  return dbAdapter.getById(COLLECTIONS.USERS, uid, 'uid');
}