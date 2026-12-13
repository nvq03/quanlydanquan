/**
- Dịch vụ quản lý bảng `users` và `profiles` (liên kết khóa chính `uid`).
 */
import { APP_CONFIG } from '../config/app.config.js';
import { COLLECTIONS, createProfileRecord } from '../models/schema.js';
import { dbAdapter } from './storage.adapter.js';

export const userService = {
  /**
- Lấy thông tin gộp (users + profiles) của 1 người dùng theo uid.
   */
  async getFullUser(uid) {
    const [user, profile] = await Promise.all([
      dbAdapter.getById(COLLECTIONS.USERS, uid, 'uid'),
      dbAdapter.getById(COLLECTIONS.PROFILES, uid, 'uid'),
    ]);
    if (!user) return null;
    return {
      ...user,
      profile: profile || createProfileRecord({ uid }),
    };
  },

  /**
- Lấy danh sách toàn bộ nhân sự (gộp users + profiles).
   */
  async getAllUsersWithProfiles() {
    const [users, profiles] = await Promise.all([
      dbAdapter.getAll(COLLECTIONS.USERS),
      dbAdapter.getAll(COLLECTIONS.PROFILES),
    ]);

    const profileMap = new Map(profiles.map((p) => [p.uid, p]));
    return users
      .map((u) => ({
        ...u,
        profile: profileMap.get(u.uid) || createProfileRecord({ uid: u.uid }),
      }))
      .sort((a, b) => (a.profile.ho_ten || a.email).localeCompare(b.profile.ho_ten || b.email, 'vi'));
  },

  /**
- Cập nhật thông tin cá nhân trong bảng `profiles`.
   */
  async updateProfile(uid, profileFields) {
    const payload = {
      uid,
      ho_ten: String(profileFields.ho_ten || '').trim(),
      dia_chi: String(profileFields.dia_chi || '').trim(),
      ngay_nhap_ngu: String(profileFields.ngay_nhap_ngu || '').trim(),
      sdt: String(profileFields.sdt || '').trim(),
      ngay_sinh: String(profileFields.ngay_sinh || '').trim(),
      trinh_do: String(profileFields.trinh_do || '').trim(),
      chuc_vu: String(profileFields.chuc_vu || '').trim(),
      updated_at: new Date().toISOString(),
    };
    return dbAdapter.setById(COLLECTIONS.PROFILES, uid, payload, 'uid');
  },

  /**
- Admin duyệt (1) hoặc khóa/chờ duyệt (0) tài khoản người dùng.
   */
  async setApprovalStatus(uid, isApproved) {
    const approved = Number(isApproved) === 1 ? 1 : 0;
    return dbAdapter.updateById(
      COLLECTIONS.USERS,
      uid,
      {
        approved,
        approved_at: approved === 1 ? new Date().toISOString() : null,
      },
      'uid'
    );
  },

  /**
- Admin cập nhật trạng thái nghỉ phép (0 hoặc 1) và lưu uid người thao tác trên bảng `users`.
   */
  async setLeaveFlag(uid, flag, adminUid = null) {
    const nghi_phep = Number(flag) === 1 ? 1 : 0;
    return dbAdapter.updateById(
      COLLECTIONS.USERS,
      uid,
      {
        nghi_phep,
        nghi_phep_by: nghi_phep === 1 ? adminUid : null,
        nghi_phep_at: new Date().toISOString(),
      },
      'uid'
    );
  },

  /**
- Admin cấp hoặc thu hồi quyền quản trị (admin: 1 hoặc 0).
   */
  async setAdminRole(uid, isAdmin) {
    const admin = Number(isAdmin) === 1 ? 1 : 0;
    return dbAdapter.updateById(COLLECTIONS.USERS, uid, { admin }, 'uid');
  },

  /**
- Đồng bộ trường `cong_viec` ("hoàn thành" | "đang xử lý" | "không") trên bảng `users`.
   */
  async updateWorkStatus(uid, status) {
    return dbAdapter.updateById(COLLECTIONS.USERS, uid, { cong_viec: status }, 'uid');
  },

  /**
- Admin xóa tài khoản người dùng khỏi hệ thống (users, profiles và dữ liệu liên quan).
   */
  async deleteUser(uid) {
    if (!uid) throw new Error('Thiếu UID tài khoản cần xóa.');

    await Promise.all([
      dbAdapter.deleteById(COLLECTIONS.USERS, uid, 'uid'),
      dbAdapter.deleteById(COLLECTIONS.PROFILES, uid, 'uid'),
    ]);

    const [tasks, leaves, violations] = await Promise.all([
      dbAdapter.getAll(COLLECTIONS.TASKS),
      dbAdapter.getAll(COLLECTIONS.LEAVE_REQUESTS),
      dbAdapter.getAll(COLLECTIONS.VIOLATIONS),
    ]);

    await Promise.all([
      ...tasks
        .filter((t) => t.uid === uid)
        .map((t) => dbAdapter.deleteById(COLLECTIONS.TASKS, t.id, 'id')),
      ...leaves
        .filter((l) => l.uid === uid)
        .map((l) => dbAdapter.deleteById(COLLECTIONS.LEAVE_REQUESTS, l.id, 'id')),
      ...violations
        .filter((v) => v.uid === uid)
        .map((v) => dbAdapter.deleteById(COLLECTIONS.VIOLATIONS, v.id, 'id')),
    ]);

    if (!APP_CONFIG.USE_FIREBASE) {
      const accountsKey = `${APP_CONFIG.STORAGE_PREFIX}auth_accounts`;
      try {
        const accounts = JSON.parse(localStorage.getItem(accountsKey) || '[]');
        const nextAccounts = accounts.filter((a) => a.uid !== uid);
        localStorage.setItem(accountsKey, JSON.stringify(nextAccounts));
      } catch {
        // Bỏ qua nếu dữ liệu localStorage không hợp lệ
      }
    }
  },
};