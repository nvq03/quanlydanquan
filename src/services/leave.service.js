/**
- Dịch vụ quản lý Nghỉ phép & đồng bộ trường `nghi_phep` (0 hoặc 1) trên bảng `users`.
- Sử dụng chuẩn ngày/giờ Việt Nam (Asia/Ho_Chi_Minh - UTC+7).
 */
import { COLLECTIONS } from '../models/schema.js';
import { dbAdapter } from './storage.adapter.js';
import { userService } from './user.service.js';
import { generateId } from '../utils/format.util.js';

/**
 * Lấy ngày và giờ hiện tại theo múi giờ Việt Nam (Asia/Ho_Chi_Minh)
 */
export function getVietnamNow() {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(new Date());

  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  const date = `${map.year}-${map.month}-${map.day}`; // YYYY-MM-DD
  const hour = map.hour === '24' ? '00' : map.hour;
  const time = `${hour}:${map.minute}`; // HH:mm

  return {
    date,
    time,
    dateTime: `${date} ${time}`,
    displayDate: `${map.day}/${map.month}/${map.year}`, // dd/mm/yyyy
  };
}

export function getTodayLocalYMD() {
  return getVietnamNow().date;
}

/**
 * Chuyển chuỗi ngày Việt Nam dd/mm/yyyy sang YYYY-MM-DD (trả về null nếu ngày không hợp lệ)
 */
export function parseVNDateToISO(vnDateStr) {
  const match = String(vnDateStr || '')
    .trim()
    .match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!match) return null;

  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);

  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1) {
    return null;
  }

  const maxDay = new Date(year, month, 0).getDate();
  if (day > maxDay) return null;

  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * Chuyển chuỗi YYYY-MM-DD sang định dạng ngày Việt Nam dd/mm/yyyy
 */
export function formatISOToVNDate(isoDateStr) {
  const match = String(isoDateStr || '')
    .trim()
    .match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return String(isoDateStr || '');
  return `${match[3]}/${match[2]}/${match[1]}`;
}

export const leaveService = {
  async getAll() {
    const list = await dbAdapter.getAll(COLLECTIONS.LEAVE_REQUESTS);
    return list.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  },

  /**
- User gửi đơn xin nghỉ phép kèm thời gian bắt đầu & thời gian kết thúc (giờ Việt Nam).
   */
  async createRequest({ uid, type = 'Nghỉ phép', from_date, from_time, to_date, to_time, reason }) {
    if (!from_date || !to_date) {
      throw new Error('Vui lòng nhập đầy đủ ngày bắt đầu và ngày kết thúc (dd/mm/yyyy).');
    }
    if (!from_time || !to_time) {
      throw new Error('Vui lòng chọn đầy đủ giờ bắt đầu và giờ kết thúc.');
    }

    const startDateTime = `${from_date} ${from_time}`;
    const endDateTime = `${to_date} ${to_time}`;

    if (endDateTime === startDateTime) {
      throw new Error('Thời gian kết thúc không được trùng với thời gian bắt đầu.');
    }
    if (endDateTime < startDateTime) {
      throw new Error('Thời gian kết thúc không được trước thời gian bắt đầu.');
    }
    if (!reason || !reason.trim()) {
      throw new Error('Vui lòng nhập lý do xin nghỉ phép.');
    }

    // Kiểm tra trùng khoảng thời gian với các đơn đang chờ duyệt hoặc đã duyệt của cùng nhân sự
    const allLeaves = await this.getAll();
    const userActiveOrPending = allLeaves.filter(
      (l) => l.uid === uid && (l.status === 'pending' || l.status === 'approved')
    );

    const conflictLeave = userActiveOrPending.find((l) => {
      const existStart = `${l.from_date} ${l.from_time || '00:00'}`;
      const existEnd = `${l.to_date} ${l.to_time || '23:59'}`;
      return startDateTime < existEnd && endDateTime > existStart;
    });

    if (conflictLeave) {
      const existFromLabel = `${conflictLeave.from_time ? conflictLeave.from_time + ' - ' : ''}${formatISOToVNDate(conflictLeave.from_date)}`;
      const existToLabel = `${conflictLeave.to_time ? conflictLeave.to_time + ' - ' : ''}${formatISOToVNDate(conflictLeave.to_date)}`;
      throw new Error(
        `Thời gian nghỉ bị trùng với đơn đã có (từ ${existFromLabel} đến ${existToLabel}).`
      );
    }

    const record = {
      id: generateId('leave'),
      uid,
      type,
      from_date,
      from_time,
      to_date,
      to_time,
      reason: reason.trim(),
      status: 'pending',
      reviewed_by: null,
      expired_synced: false,
      created_at: new Date().toISOString(),
    };
    await dbAdapter.setById(COLLECTIONS.LEAVE_REQUESTS, record.id, record, 'id');
    return record;
  },

  /**
- Admin duyệt ('approved') hoặc từ chối ('rejected') đơn nghỉ phép.
   */
  async reviewRequest(leaveId, targetUid, decision, adminUid) {
    await dbAdapter.updateById(
      COLLECTIONS.LEAVE_REQUESTS,
      leaveId,
      {
        status: decision,
        reviewed_by: adminUid,
        reviewed_at: new Date().toISOString(),
        expired_synced: false,
      },
      'id'
    );
    await userService.setLeaveFlag(targetUid, decision === 'approved' ? 1 : 0, adminUid);
  },

  /**
- Tự động chuyển nghi_phep về 0 (Đang công tác) 1 lần duy nhất khi đơn đã duyệt quá thời gian kết thúc (giờ Việt Nam).
   */
  async syncExpiredLeaves(users, leaves, currentUser) {
    const nowVN = getVietnamNow();
    const isAdmin = currentUser?.admin === 1;

    const getEndDateTime = (l) => `${l.to_date} ${l.to_time || '23:59'}`;

    // Tập hợp uid vẫn còn ít nhất 1 đơn đã duyệt chưa hết hạn theo giờ Việt Nam
    const activeLeaveUids = new Set(
      leaves
        .filter((l) => l.status === 'approved' && getEndDateTime(l) >= nowVN.dateTime)
        .map((l) => l.uid)
    );

    // Các đơn đã duyệt, đã qua thời gian kết thúc và chưa đồng bộ hết hạn
    const newlyExpiredLeaves = leaves.filter(
      (l) =>
        l.status === 'approved' &&
        getEndDateTime(l) < nowVN.dateTime &&
        !l.expired_synced &&
        (isAdmin || l.uid === currentUser?.uid)
    );

    if (newlyExpiredLeaves.length === 0) return;

    const uidsToReset = new Set();
    for (const l of newlyExpiredLeaves) {
      if (!activeLeaveUids.has(l.uid)) {
        uidsToReset.add(l.uid);
      }
    }

    await Promise.all(
      newlyExpiredLeaves.map((l) =>
        dbAdapter
          .updateById(COLLECTIONS.LEAVE_REQUESTS, l.id, { expired_synced: true }, 'id')
          .then(() => {
            l.expired_synced = true;
          })
          .catch((err) => console.warn(`Không thể cập nhật cờ expired_synced cho đơn ${l.id}:`, err))
      )
    );

    await Promise.all(
      [...uidsToReset].map(async (uid) => {
        const targetUser = users.find((u) => u.uid === uid);
        if (!targetUser || targetUser.nghi_phep !== 1) return;
        try {
          await userService.setLeaveFlag(uid, 0, null);
          targetUser.nghi_phep = 0;
          targetUser.nghi_phep_by = null;
          if (currentUser && currentUser.uid === uid) {
            currentUser.nghi_phep = 0;
            currentUser.nghi_phep_by = null;
          }
        } catch (err) {
          console.warn(`Không thể tự động cập nhật trạng thái nghỉ phép cho ${uid}:`, err);
        }
      })
    );
  },

  async deleteRequest(leaveId) {
    await dbAdapter.deleteById(COLLECTIONS.LEAVE_REQUESTS, leaveId, 'id');
  },
};