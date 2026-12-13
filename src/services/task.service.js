/**
 * Dịch vụ quản lý Công việc & tự động đồng bộ trường `cong_viec` trên bảng `users`.
 */
import { COLLECTIONS, WORK_STATUS } from '../models/schema.js';
import { dbAdapter } from './storage.adapter.js';
import { userService } from './user.service.js';
import { generateId } from '../utils/format.util.js';

export const taskService = {
  async getAll() {
    const list = await dbAdapter.getAll(COLLECTIONS.TASKS);
    return list.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  },

  /**
   * Tính toán lại trường `cong_viec` của 1 user dựa trên toàn bộ công việc của người đó.
   */
  async syncUserWorkSummary(uid) {
    const allTasks = await this.getAll();
    const userTasks = allTasks.filter((t) => t.uid === uid);

    let summary = WORK_STATUS.NONE;
    if (userTasks.length > 0) {
      const hasInProgress = userTasks.some((t) => t.status === WORK_STATUS.IN_PROGRESS);
      const hasDone = userTasks.some((t) => t.status === WORK_STATUS.DONE);
      if (hasInProgress) {
        summary = WORK_STATUS.IN_PROGRESS;
      } else if (hasDone) {
        summary = WORK_STATUS.DONE;
      }
    }
    await userService.updateWorkStatus(uid, summary);
    return summary;
  },

  /**
   * Admin giao công việc mới cho 1 user.
   */
  async createTask({ uid, title, description = '', deadline = '', assigned_by }) {
    if (!uid) throw new Error('Vui lòng chọn nhân sự nhận công việc.');
    if (!title || !title.trim()) throw new Error('Vui lòng nhập tên công việc.');

    const newTask = {
      id: generateId('task'),
      uid,
      title: title.trim(),
      description: String(description).trim(),
      deadline: String(deadline).trim(),
      status: WORK_STATUS.IN_PROGRESS,
      assigned_by,
      created_at: new Date().toISOString(),
    };

    await dbAdapter.setById(COLLECTIONS.TASKS, newTask.id, newTask, 'id');
    await this.syncUserWorkSummary(uid);
    return newTask;
  },

  /**
   * User hoặc Admin cập nhật tiến độ công việc ("đang xử lý" / "hoàn thành" / "không").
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
   * Admin xóa công việc.
   */
  async deleteTask(taskId, uid) {
    await dbAdapter.deleteById(COLLECTIONS.TASKS, taskId, 'id');
    await this.syncUserWorkSummary(uid);
  },
};
