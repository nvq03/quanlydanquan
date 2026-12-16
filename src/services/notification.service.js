/**
 * Dịch vụ quản lý thông báo đẩy OneSignal (Web Push v16) cho User & Admin.
 */
import { APP_CONFIG } from '../config/app.config.js';

let initialized = false;
let currentOptedIn = false;
let initErrorMessage = '';
const listeners = new Set();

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

function getAdminUids(users = []) {
  return users.filter((u) => Number(u.admin) === 1).map((u) => u.uid);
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

async function sendPush({ recipientUids, title, message }) {
  const uniqueUids = [...new Set((recipientUids || []).map(String).filter(Boolean))];
  if (uniqueUids.length === 0 || !APP_CONFIG.PUSH_API_URL) return;

  try {
    await fetch(APP_CONFIG.PUSH_API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        recipientUids: uniqueUids,
        title,
        message,
        url: window.location.origin,
      }),
    });
  } catch (err) {
    console.warn('Không thể gửi thông báo đẩy:', err);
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

  // 1. Thông báo cho User khi được giao công việc (Job) mới
  async notifyJobAssigned({ recipientUids, taskTitle, deadline, assignerName }) {
    const deadlineText = deadline ? ` • Hạn: ${deadline.replace('T', ' ')}` : '';
    await sendPush({
      recipientUids,
      title: 'Công việc mới được giao',
      message: `${assignerName || 'Chỉ huy'} giao việc: "${taskTitle}"${deadlineText}`,
    });
  },

  // 2. Thông báo cho User khi Admin nhấn "Làm lại" công việc
  async notifyTaskRedo({ recipientUids, taskTitle, reviewerName }) {
    await sendPush({
      recipientUids,
      title: 'Yêu cầu làm lại công việc',
      message: `${reviewerName || 'Chỉ huy'} thông báo công việc "${taskTitle}" chưa hoàn thành và cần làm lại.`,
    });
  },

  // 3. Thông báo cho Admin khi có đơn xin nghỉ phép mới cần duyệt
  async notifyLeaveSubmittedToAdmins({ users, senderUser, fromDateVN, fromTime, toDateVN, toTime, reason }) {
    const adminUids = getAdminUids(users).filter((uid) => uid !== senderUser.uid);
    const senderName = senderUser.profile?.ho_ten || senderUser.email;
    await sendPush({
      recipientUids: adminUids,
      title: 'Đơn xin nghỉ phép mới cần duyệt',
      message: `${senderName} xin nghỉ từ ${fromTime} ${fromDateVN} đến ${toTime} ${toDateVN}. Lý do: ${reason}`,
    });
  },

  // 4. Thông báo cho User khi đơn nghỉ phép được phê duyệt / từ chối
  async notifyLeaveReviewedToUser({ recipientUid, approved, reviewerName }) {
    await sendPush({
      recipientUid,
      recipientUids: [recipientUid],
      title: approved ? 'Đơn nghỉ phép đã được duyệt' : 'Đơn nghỉ phép không được duyệt',
      message: approved
        ? `${reviewerName || 'Chỉ huy'} đã phê duyệt yêu cầu xin nghỉ phép của bạn.`
        : `${reviewerName || 'Chỉ huy'} đã từ chối yêu cầu xin nghỉ phép của bạn.`,
    });
  },

  // 5. Thông báo đến TẤT CẢ người dùng khi có Nhiệm vụ / Sự kiện mới
  async notifyEventCreated({ users, eventTitle, eventType, startTime, location, creatorUid }) {
    const allUserUids = (users || []).map((u) => u.uid).filter(Boolean);
    const recipients = [...new Set(allUserUids)].filter(
      (uid) => uid !== creatorUid
    );

    const formattedTime = formatEventTimeVN(startTime);
    const timeText = formattedTime ? ` (${formattedTime})` : '';
    const locText = location ? ` • Địa điểm: ${location}` : '';

    await sendPush({
      recipientUids: recipients,
      title: `${eventType || 'Nhiệm vụ / Sự kiện'} mới`,
      message: `${eventTitle}${timeText}${locText}`,
    });
  },

  // 6. Thông báo cho Admin khi có Lỗi vi phạm mới được ghi nhận
  async notifyViolationToAdmins({ users, violatorName, severity, content, dateVN, recorderUid }) {
    const adminUids = getAdminUids(users).filter((uid) => uid !== recorderUid);
    await sendPush({
      recipientUids: adminUids,
      title: `Ghi nhận lỗi vi phạm (${severity})`,
      message: `${violatorName} (${dateVN}): ${content}`,
    });
  },
};