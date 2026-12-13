/**
 * Dịch vụ quản lý Lỗi vi phạm.
 */
import { COLLECTIONS } from '../models/schema.js';
import { dbAdapter } from './storage.adapter.js';
import { generateId } from '../utils/format.util.js';

export const violationService = {
  async getAll() {
    const list = await dbAdapter.getAll(COLLECTIONS.VIOLATIONS);
    return list.sort((a, b) => new Date(b.date || b.created_at) - new Date(a.date || a.created_at));
  },

  async createViolation({ uid, date, severity = 'Nhắc nhở', content, action = '', recorded_by }) {
    if (!uid) throw new Error('Vui lòng chọn nhân sự vi phạm.');
    if (!date) throw new Error('Vui lòng chọn ngày vi phạm.');
    if (!content || !content.trim()) throw new Error('Vui lòng nhập nội dung lỗi vi phạm.');

    const record = {
      id: generateId('vio'),
      uid,
      date,
      severity,
      content: content.trim(),
      action: String(action).trim(),
      recorded_by,
      created_at: new Date().toISOString(),
    };
    await dbAdapter.setById(COLLECTIONS.VIOLATIONS, record.id, record, 'id');
    return record;
  },

  async deleteViolation(violationId) {
    await dbAdapter.deleteById(COLLECTIONS.VIOLATIONS, violationId, 'id');
  },
};
