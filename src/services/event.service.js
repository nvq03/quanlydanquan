/**
 * Dịch vụ quản lý Nhiệm vụ & Sự kiện.
 */
import { COLLECTIONS } from '../models/schema.js';
import { dbAdapter } from './storage.adapter.js';
import { generateId } from '../utils/format.util.js';

export const eventService = {
  async getAll() {
    const list = await dbAdapter.getAll(COLLECTIONS.EVENTS);
    return list.sort((a, b) => new Date(a.start_time || 0) - new Date(b.start_time || 0));
  },

  async createEvent({ title, type = 'Nhiệm vụ', start_time, end_time = '', location = '', description = '', created_by }) {
    if (!title || !title.trim()) throw new Error('Vui lòng nhập tiêu đề nhiệm vụ / sự kiện.');
    if (!start_time) throw new Error('Vui lòng chọn thời gian bắt đầu.');

    const record = {
      id: generateId('evt'),
      title: title.trim(),
      type,
      start_time,
      end_time,
      location: String(location).trim(),
      description: String(description).trim(),
      created_by,
      created_at: new Date().toISOString(),
    };
    await dbAdapter.setById(COLLECTIONS.EVENTS, record.id, record, 'id');
    return record;
  },

  async deleteEvent(eventId) {
    await dbAdapter.deleteById(COLLECTIONS.EVENTS, eventId, 'id');
  },
};
