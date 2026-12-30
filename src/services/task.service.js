/**
- Dịch vụ quản lý Công việc & tự động đồng bộ trường `cong_viec` trên bảng `users`.
- Dùng chung các hàm kiểm tra thời gian bắt đầu (giờ Việt Nam +07:00) cho Dashboard và trang Công việc.
 */
import { COLLECTIONS, WORK_STATUS } from '../models/schema.js';
import { dbAdapter } from './storage.adapter.js';
import { userService } from './user.service.js';
import { generateId } from '../utils/format.util.js';

export function getTaskAssigneeUids(task) {
  if (Array.isArray(task?.uids) && task.uids.length > 0) {
    return [...new Set(task.uids.filter(Boolean))];
  }
  return task?.uid ? [task.uid] : [];
}

/**
- Chuyển chuỗi thời gian bắt đầu công việc sang timestamp (ms) theo giờ Việt Nam (+07:00).
- Trả về `null` nếu công việc không có mốc thời gian bắt đầu hợp lệ.
 */
export function parseTaskStartTimestamp(rawVal) {
  const str = String(rawVal || '').trim();
  if (!str) return null;

  // YYYY-MM-DDTHH:mm(:ss) hoặc YYYY-MM-DD HH:mm(:ss) không kèm múi giờ -> hiểu là giờ Việt Nam
  const dtMatch = str.match(/^(\d{4})-(\d{2})-(\d{2})[T\s](\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (dtMatch) {
    const [, y, m, d, hh, mm, ss = '00'] = dtMatch;
    const ms = Date.parse(`${y}-${m}-${d}T${hh}:${mm}:${ss}+07:00`);
    return Number.isNaN(ms) ? null : ms;
  }

  // YYYY-MM-DD (chỉ có ngày) -> bắt đầu từ 00:00 giờ Việt Nam
  const dateMatch = str.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (dateMatch) {
    const [, y, m, d] = dateMatch;
    const ms = Date.parse(`${y}-${m}-${d}T00:00:00+07:00`);
    return Number.isNaN(ms) ? null : ms;
  }

  // HH:mm dd/mm/yyyy
  const vnDtMatch = str.match(/^(\d{2}):(\d{2})\s+(\d{2})\/(\d{2})\/(\d{4})$/);
  if (vnDtMatch) {
    const [, hh, mm, d, m, y] = vnDtMatch;
    const ms = Date.parse(`${y}-${m}-${d}T${hh}:${mm}:00+07:00`);
    return Number.isNaN(ms) ? null : ms;
  }

  // dd/mm/yyyy
  const vnDateMatch = str.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (vnDateMatch) {
    const [, d, m, y] = vnDateMatch;
    const ms = Date.parse(`${y}-${m}-${d}T00:00:00+07:00`);
    return Number.isNaN(ms) ? null : ms;
  }

  // Chuỗi ISO đầy đủ có Z hoặc offset múi giờ
  const ms = Date.parse(str);
  return Number.isNaN(ms) ? null : ms;
}

/**
- Công việc đang thực hiện thực sự: chưa hoàn thành VÀ đã đến giờ bắt đầu.
- (Công việc cũ không lưu `assigned_date` được coi là đã bắt đầu để tương thích ngược.)
 */
export function hasTaskStarted(task, nowMs = Date.now()) {
  if (!task || task.status === WORK_STATUS.DONE) return false;
  const startMs = parseTaskStartTimestamp(task.assigned_date);
  if (startMs === null) return true;
  return nowMs >= startMs;
}

/**
- Công việc chưa hoàn thành nhưng chưa đến giờ bắt đầu (ví dụ hẹn tối nay hoặc ngày mai).
 */
export function isTaskUpcoming(task, nowMs = Date.now()) {
  if (!task || task.status === WORK_STATUS.DONE) return false;
  const startMs = parseTaskStartTimestamp(task.assigned_date);
  if (startMs === null) return false;
  return nowMs < startMs;
}

export const taskService = {
  async getAll() {
    const list = await dbAdapter.getAll(COLLECTIONS.TASKS);
    return list.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  },

  /**
- Tính toán lại trường `cong_viec` của 1 user dựa trên toàn bộ công việc của người đó.
- Chỉ tính `IN_PROGRESS` khi có ít nhất 1 công việc đã đến giờ bắt đầu.
   */
  async syncUserWorkSummary(uid) {
    if (!uid) return WORK_STATUS.NONE;
    const allTasks = await this.getAll();
    const userTasks = allTasks.filter((t) => getTaskAssigneeUids(t).includes(uid));
    const nowMs = Date.now();

    let summary = WORK_STATUS.NONE;
    if (userTasks.length > 0) {
      const hasActiveStarted = userTasks.some((t) => hasTaskStarted(t, nowMs));
      const hasDone = userTasks.some((t) => t.status === WORK_STATUS.DONE);
      if (hasActiveStarted) {
        summary = WORK_STATUS.IN_PROGRESS;
      } else if (hasDone) {
        summary = WORK_STATUS.DONE;
      }
    }
    await userService.updateWorkStatus(uid, summary);
    return summary;
  },

  /**
- Admin giao công việc mới cho 1 hoặc nhiều user (lưu đủ `uids`, `images`, `assigned_date` ngay trong 1 lần ghi).
   */
  async createTask({
    uid,
    uids,
    title,
    description = '',
    images = [],
    assigned_date = '',
    deadline = '',
    assigned_by,
    assigned_by_name = '',
    start_notification_id = '',
  }) {
    const normalizedUids = [
      ...new Set(
        (Array.isArray(uids) && uids.length > 0 ? uids : uid ? [uid] : []).filter(Boolean)
      ),
    ];
    if (normalizedUids.length === 0) throw new Error('Vui lòng chọn nhân sự nhận công việc.');
    if (!title || !title.trim()) throw new Error('Vui lòng nhập tên công việc.');

    const newTask = {
      id: generateId('task'),
      uid: normalizedUids[0],
      uids: normalizedUids,
      title: title.trim(),
      description: String(description).trim(),
      images: Array.isArray(images) ? images : [],
      assigned_date: String(assigned_date || '').trim(),
      deadline: String(deadline).trim(),
      status: WORK_STATUS.IN_PROGRESS,
      assigned_by,
      assigned_by_name: String(assigned_by_name || '').trim(),
      start_notification_id: String(start_notification_id || '').trim(),
      created_at: new Date().toISOString(),
    };

    await dbAdapter.setById(COLLECTIONS.TASKS, newTask.id, newTask, 'id');
    await Promise.all(normalizedUids.map((u) => this.syncUserWorkSummary(u).catch(() => { })));
    return newTask;
  },

  /**
- User hoặc Admin cập nhật tiến độ công việc ("đang xử lý" / "hoàn thành" / "không").
   */
  async updateTaskStatus(taskId, uid, newStatus) {
    await dbAdapter.updateById(
      COLLECTIONS.TASKS,
      taskId,
      {
        status: newStatus,
        completed_at: newStatus === WORK_STATUS.DONE ? new Date().toISOString() : null,
      },
      'id'
    );
    await this.syncUserWorkSummary(uid);
  },

  /**
- Admin xóa công việc.
   */
  async deleteTask(taskId, uid) {
    await dbAdapter.deleteById(COLLECTIONS.TASKS, taskId, 'id');
    if (uid) {
      await this.syncUserWorkSummary(uid);
    }
  },
};