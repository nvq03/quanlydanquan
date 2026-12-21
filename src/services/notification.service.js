/**
- Dịch vụ quản lý thông báo đẩy OneSignal (Web Push v16) cho User & Admin.
- Hỗ trợ gửi ngay, hẹn giờ theo giờ Việt Nam (send_after) và hủy thông báo hẹn giờ cũ.
 */
import { APP_CONFIG } from '../config/app.config.js';

let initialized = false;
let currentOptedIn = false;
let initErrorMessage = '';
const listeners = new Set();

const RESTRICTED_LEAVE_APPROVER_ROLES = new Set([
  'tiểu đội trưởng',
  'chiến sĩ dân quân',
]);

function notifyListeners() {
  listeners.forEach((cb) => {
    try {
      cb(currentOptedIn);
    } catch (_) { }
  });
}

function isIOSBrowserNotStandalone() {
  const ua = window.navigator.userAgent || '';
  const isIOS = /iPad|iPhone|iPod/.test(ua);
  const isStandalone =
    window.navigator.standalone === true ||
    window.matchMedia('(display-mode: standalone)').matches;
  return isIOS && !isStandalone;
}

function extractUserUid(user) {
  return String(user?.uid || user?.id || user?._docId || '').trim();
}

function getAllUnitUids(users = []) {
  return [...new Set((users || []).map(extractUserUid).filter(Boolean))];
}

function getLeaveApproverAdminUids(users = []) {
  return [
    ...new Set(
      (users || [])
        .filter((u) => {
          if (Number(u.admin) !== 1) return false;
          const role = String(u?.profile?.chuc_vu || u?.chuc_vu || '')
            .normalize('NFC')
            .trim()
            .replace(/\s+/g, ' ')
            .toLowerCase();
          return !RESTRICTED_LEAVE_APPROVER_ROLES.has(role);
        })
        .map(extractUserUid)
        .filter(Boolean)
    ),
  ];
}

function formatEventTimeVN(rawTime) {
  const str = String(rawTime || '').trim();
  if (!str) return '';
  const match = str.match(/^(\d{4})-(\d{2})-(\d{2})[T\s](\d{2}:\d{2})/);
  if (match) {
    return `${match[4]} ${match[3]}/${match[2]}/${match[1]}`;
  }
  return str.replace('T', ' ');
}

function parseVNDateTimeToDate(rawVal) {
  const str = String(rawVal || '').trim();
  if (!str) return null;

  const match = str.match(/^(\d{4})-(\d{2})-(\d{2})[T\s](\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (match) {
    const [, y, m, d, hh, mm, ss = '00'] = match;
    const date = new Date(`${y}-${m}-${d}T${hh}:${mm}:${ss}+07:00`);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  const parsed = new Date(str);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function sanitizePushUrl(rawUrl) {
  const str = String(rawUrl || '').trim();
  if (!str || /\s/.test(str)) return '';

  let candidate = str;
  if (!/^https?:\/\//i.test(candidate)) {
    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(candidate)) return '';
    candidate = `https://${candidate}`;
  }

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    return parsed.href;
  } catch (_) {
    return '';
  }
}

async function sendPush({ recipientUids, title, message, sendAfter, url }) {
  const uniqueUids = [...new Set((recipientUids || []).map(String).filter(Boolean))];
  if (uniqueUids.length === 0) {
    return { ok: false, error: 'Không có người nhận thông báo hợp lệ.' };
  }
  if (!APP_CONFIG.PUSH_API_URL) {
    return { ok: false, error: 'Chưa cấu hình PUSH_API_URL trong app.config.js.' };
  }

  const targetUrl = sanitizePushUrl(url) || window.location.origin;
  const payload = {
    recipientUids: uniqueUids,
    title,
    message,
    url: targetUrl,
  };
  if (sendAfter) {
    payload.sendAfter = sendAfter;
  }

  try {
    const res = await fetch(APP_CONFIG.PUSH_API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    let data = null;
    try {
      data = await res.json();
    } catch (_) { }

    if (!res.ok) {
      const errMsg = data?.error || data?.errors?.[0] || `HTTP ${res.status}`;
      console.warn('Lỗi phản hồi từ API gửi thông báo:', errMsg, data);
      return { ok: false, error: String(errMsg) };
    }

    const notificationId =
      data?.id || data?.notificationId || data?.result?.id || data?.data?.id || '';

    if (sendAfter && !data?.scheduled) {
      return {
        ok: false,
        notificationId,
        error: 'API /api/send-push chưa cập nhật hỗ trợ hẹn giờ (sendAfter).',
      };
    }

    if (!notificationId && Array.isArray(data?.errors) && data.errors.length > 0) {
      return {
        ok: false,
        notificationId: '',
        error: String(data.errors[0]),
        data,
      };
    }

    return { ok: true, notificationId, data };
  } catch (err) {
    console.warn('Không thể gửi thông báo đẩy:', err);
    return { ok: false, error: err?.message || 'Lỗi kết nối máy chủ thông báo.' };
  }
}

export const notificationService = {
  isOptedIn() {
    return currentOptedIn;
  },

  onSubscriptionChange(callback) {
    listeners.add(callback);
    return () => listeners.delete(callback);
  },

  init(uid) {
    if (!APP_CONFIG.ONESIGNAL_APP_ID || APP_CONFIG.ONESIGNAL_APP_ID.includes('DÁN_')) {
      initErrorMessage = 'Chưa cấu hình ONESIGNAL_APP_ID trong src/config/app.config.js.';
      return;
    }

    window.OneSignalDeferred = window.OneSignalDeferred || [];
    window.OneSignalDeferred.push(async function (OneSignal) {
      try {
        if (!initialized) {
          await OneSignal.init({
            appId: APP_CONFIG.ONESIGNAL_APP_ID,
            allowLocalhostAsSecureOrigin: true,
          });
          initialized = true;
          initErrorMessage = '';

          OneSignal.User.PushSubscription.addEventListener('change', (event) => {
            currentOptedIn = Boolean(event?.current?.optedIn);
            notifyListeners();
          });
        }

        if (uid) {
          await OneSignal.login(String(uid));
        }

        currentOptedIn = Boolean(OneSignal.User?.PushSubscription?.optedIn);
        notifyListeners();
      } catch (err) {
        console.warn('Lỗi khởi tạo OneSignal:', err);
        const msg = String(err?.message || err || '');
        if (msg.includes('Can only be used on:')) {
          const allowedUrl = msg.split('Can only be used on:')[1]?.trim() || '';
          initErrorMessage = `OneSignal chỉ hoạt động trên tên miền ${allowedUrl}. Hiện tại bạn đang mở ${window.location.origin}.`;
        } else {
          initErrorMessage = `Không thể khởi tạo OneSignal: ${msg}`;
        }
      }
    });
  },

  async toggleSubscription(uid) {
    if (initErrorMessage) {
      throw new Error(initErrorMessage);
    }

    if (!APP_CONFIG.ONESIGNAL_APP_ID || APP_CONFIG.ONESIGNAL_APP_ID.includes('DÁN_')) {
      throw new Error('Chưa cấu hình ONESIGNAL_APP_ID trong app.config.js.');
    }

    if (isIOSBrowserNotStandalone()) {
      throw new Error(
        'Trên iPhone, hãy bấm nút Chia sẻ → "Thêm vào Màn hình chính", sau đó mở ứng dụng từ màn hình chính để bật thông báo.'
      );
    }

    if (!('Notification' in window)) {
      throw new Error('Trình duyệt trên thiết bị này chưa hỗ trợ thông báo đẩy.');
    }

    if (Notification.permission === 'denied') {
      throw new Error(
        'Trình duyệt đang chặn thông báo. Hãy mở Cài đặt trang web (biểu tượng ổ khóa trên thanh địa chỉ) và cho phép Thông báo.'
      );
    }

    return new Promise((resolve, reject) => {
      window.OneSignalDeferred = window.OneSignalDeferred || [];
      window.OneSignalDeferred.push(async function (OneSignal) {
        try {
          if (!initialized) {
            await OneSignal.init({
              appId: APP_CONFIG.ONESIGNAL_APP_ID,
              allowLocalhostAsSecureOrigin: true,
            });
            initialized = true;
          }

          if (currentOptedIn) {
            await OneSignal.User.PushSubscription.optOut();
            currentOptedIn = false;
          } else {
            await OneSignal.Notifications.requestPermission();
            await OneSignal.User.PushSubscription.optIn();
            if (uid) {
              await OneSignal.login(String(uid));
            }
            currentOptedIn = Boolean(OneSignal.User?.PushSubscription?.optedIn);
          }
          notifyListeners();
          resolve(currentOptedIn);
        } catch (err) {
          reject(new Error(err?.message || 'Không thể bật thông báo trên thiết bị này.'));
        }
      });
    });
  },

  logout() {
    if (!initialized) return;
    window.OneSignalDeferred = window.OneSignalDeferred || [];
    window.OneSignalDeferred.push(async function (OneSignal) {
      try {
        await OneSignal.logout();
      } catch (_) { }
    });
  },

  // 1. Thông báo ngay cho User khi được giao công việc mới
  async notifyJobAssigned({ recipientUids, taskTitle, deadline, assignerName }) {
    const deadlineText = deadline ? ` • Hạn: ${deadline.replace('T', ' ')}` : '';
    return sendPush({
      recipientUids,
      title: 'Công việc mới được giao',
      message: `${assignerName || 'Chỉ huy'} giao việc: "${taskTitle}"${deadlineText}`,
    });
  },

  // 2. Hẹn giờ thông báo đúng thời điểm bắt đầu công việc
  async notifyTaskStartScheduled({ recipientUids, taskTitle, assignerName, startTime }) {
    const startDate = parseVNDateTimeToDate(startTime);
    if (!startDate) {
      return {
        ok: false,
        skipped: true,
        notificationId: '',
        error: 'Thời gian bắt đầu không hợp lệ để hẹn giờ thông báo.',
      };
    }

    const diffMs = startDate.getTime() - Date.now();
    if (diffMs <= 5000) {
      return { ok: true, skipped: true, notificationId: '' };
    }

    const MAX_SCHEDULE_MS = 30 * 24 * 60 * 60 * 1000;
    if (diffMs > MAX_SCHEDULE_MS) {
      return {
        ok: false,
        skipped: true,
        notificationId: '',
        error: 'Thời gian bắt đầu xa hơn 30 ngày nên OneSignal chưa hỗ trợ hẹn giờ tự động.',
      };
    }

    return sendPush({
      recipientUids,
      title: 'Đến giờ bắt đầu công việc',
      message: `Công việc "${taskTitle}" của ${assignerName || 'Chỉ huy'} đã bắt đầu hãy đi làm ngay.`,
      sendAfter: startDate.toISOString(),
    });
  },

  // Hủy thông báo hẹn giờ cũ (khi sửa / xóa / hoàn thành sớm)
  async cancelScheduledNotification(notificationId) {
    const id = String(notificationId || '').trim();
    if (!id || !APP_CONFIG.PUSH_API_URL) {
      return { ok: true, skipped: true };
    }

    try {
      const res = await fetch(APP_CONFIG.PUSH_API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'cancel',
          notificationId: id,
        }),
      });
      if (!res.ok) {
        return { ok: false, error: `HTTP ${res.status}` };
      }
      return { ok: true };
    } catch (err) {
      console.warn('Không thể hủy thông báo hẹn giờ cũ:', err);
      return { ok: false, error: err?.message || 'Lỗi kết nối khi hủy thông báo hẹn giờ.' };
    }
  },

  // 3. Thông báo cho User khi Admin nhấn "Làm lại" công việc
  async notifyTaskRedo({ recipientUids, taskTitle, reviewerName }) {
    return sendPush({
      recipientUids,
      title: 'Yêu cầu làm lại công việc',
      message: `${reviewerName || 'Chỉ huy'} thông báo công việc "${taskTitle}" chưa hoàn thành và cần làm lại.`,
    });
  },

  // 4. Thông báo cho Admin có quyền duyệt khi có đơn nghỉ phép / đăng ký ra ngoài mới
  async notifyLeaveSubmittedToAdmins({
    users,
    senderUser,
    requestType,
    fromDateVN,
    fromTime,
    toDateVN,
    toTime,
    reason,
  }) {
    const adminUids = getLeaveApproverAdminUids(users).filter((uid) => uid !== senderUser.uid);
    const senderName = senderUser.profile?.ho_ten || senderUser.email;
    const strType = String(requestType || '').trim().toLowerCase();
    const isOut = strType === 'ra_ngoai' || strType.includes('ra ngoài');
    const typeLabel = isOut ? 'đăng ký ra ngoài' : 'xin nghỉ phép';
    const actionLabel = isOut ? 'đăng ký ra ngoài' : 'xin nghỉ';

    return sendPush({
      recipientUids: adminUids,
      title: `Đơn ${typeLabel} mới cần duyệt`,
      message: `${senderName} ${actionLabel} từ ${fromTime} ${fromDateVN} đến ${toTime} ${toDateVN}. Lý do: ${reason}`,
    });
  },

  // 5. Thông báo cho User khi đơn nghỉ phép / đăng ký ra ngoài được phê duyệt / từ chối
  async notifyLeaveReviewedToUser({ recipientUid, requestType, approved, reviewerName }) {
    const strType = String(requestType || '').trim().toLowerCase();
    const isOut = strType === 'ra_ngoai' || strType.includes('ra ngoài');
    const typeLabel = isOut ? 'đăng ký ra ngoài' : 'nghỉ phép';

    return sendPush({
      recipientUids: [recipientUid],
      title: approved ? `Đơn ${typeLabel} đã được duyệt` : `Đơn ${typeLabel} không được duyệt`,
      message: approved
        ? `${reviewerName || 'Chỉ huy'} đã phê duyệt yêu cầu ${typeLabel} của bạn.`
        : `${reviewerName || 'Chỉ huy'} đã từ chối yêu cầu ${typeLabel} của bạn.`,
    });
  },

  // 6. Thông báo ngay đến TẤT CẢ người dùng khi có Nhiệm vụ / Sự kiện mới
  async notifyEventCreated({ users, participantUids, eventTitle, eventType, startTime, location, link }) {
    const unitUids = getAllUnitUids(users);
    const extraUids = Array.isArray(participantUids) ? participantUids.map(String).filter(Boolean) : [];
    const recipients = [...new Set([...unitUids, ...extraUids])];

    const formattedTime = formatEventTimeVN(startTime);
    const timeText = formattedTime ? ` (${formattedTime})` : '';
    const locText = location ? ` • Địa điểm: ${location}` : '';
    const safeLink = sanitizePushUrl(link);
    const linkText = safeLink ? ` • Liên kết: ${safeLink}` : '';

    return sendPush({
      recipientUids: recipients,
      title: `${eventType || 'Nhiệm vụ / Sự kiện'} mới`,
      message: `${eventTitle}${timeText}${locText}${linkText}`,
      url: safeLink || undefined,
    });
  },

  // 7. Hẹn giờ thông báo thứ 2 đến TẤT CẢ người dùng khi Nhiệm vụ / Sự kiện bắt đầu
  async notifyEventStartScheduled({ users, participantUids, eventTitle, eventType, startTime, location, link }) {
    const startDate = parseVNDateTimeToDate(startTime);
    if (!startDate) {
      return {
        ok: false,
        skipped: true,
        notificationId: '',
        error: 'Thời gian bắt đầu không hợp lệ để hẹn giờ thông báo.',
      };
    }

    const diffMs = startDate.getTime() - Date.now();
    // Nếu giờ bắt đầu đã qua hoặc đang ở hiện tại thì không hẹn trùng thông báo vừa gửi
    if (diffMs <= 5000) {
      return { ok: true, skipped: true, notificationId: '' };
    }

    // OneSignal thường chỉ chấp nhận hẹn giờ trước tối đa khoảng 30 ngày
    const MAX_SCHEDULE_MS = 30 * 24 * 60 * 60 * 1000;
    if (diffMs > MAX_SCHEDULE_MS) {
      return {
        ok: false,
        skipped: true,
        notificationId: '',
        error: 'Thời gian bắt đầu xa hơn 30 ngày nên OneSignal chưa hỗ trợ hẹn giờ tự động.',
      };
    }

    const unitUids = getAllUnitUids(users);
    const extraUids = Array.isArray(participantUids) ? participantUids.map(String).filter(Boolean) : [];
    const recipients = [...new Set([...unitUids, ...extraUids])];
    const typeLabel = eventType || 'Nhiệm vụ / Sự kiện';
    const locText = location ? ` • Địa điểm: ${location}` : '';
    const safeLink = sanitizePushUrl(link);
    const linkText = safeLink ? ` • Liên kết: ${safeLink}` : '';

    return sendPush({
      recipientUids: recipients,
      title: `${typeLabel} đã bắt đầu`,
      message: `${typeLabel} "${eventTitle}" đã bắt đầu${locText}${linkText}`,
      sendAfter: startDate.toISOString(),
      url: safeLink || undefined,
    });
  },

  // 8. Thông báo ngay đến TẤT CẢ người dùng khi chỉnh sửa Nhiệm vụ / Sự kiện
  async notifyEventUpdated({ users, participantUids, eventTitle, eventType, startTime, location, link }) {
    const unitUids = getAllUnitUids(users);
    const extraUids = Array.isArray(participantUids) ? participantUids.map(String).filter(Boolean) : [];
    const recipients = [...new Set([...unitUids, ...extraUids])];

    const formattedTime = formatEventTimeVN(startTime);
    const timeText = formattedTime ? ` (${formattedTime})` : '';
    const locText = location ? ` • Địa điểm: ${location}` : '';
    const safeLink = sanitizePushUrl(link);
    const linkText = safeLink ? ` • Liên kết: ${safeLink}` : '';

    return sendPush({
      recipientUids: recipients,
      title: `Cập nhật ${eventType || 'Nhiệm vụ / Sự kiện'}`,
      message: `${eventTitle}${timeText}${locText}${linkText}`,
      url: safeLink || undefined,
    });
  },

  // 9. Thông báo cho Admin khi có Lỗi vi phạm mới được ghi nhận
  async notifyViolationToAdmins({ users, violatorName, severity, content, dateVN, recorderUid }) {
    const adminUids = getLeaveApproverAdminUids(users).filter((uid) => uid !== recorderUid);
    return sendPush({
      recipientUids: adminUids,
      title: `Ghi nhận lỗi vi phạm (${severity})`,
      message: `${violatorName} (${dateVN}): ${content}`,
    });
  },
};