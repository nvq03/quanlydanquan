export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end();

  const appId = process.env.ONESIGNAL_APP_ID;
  const restApiKey = process.env.ONESIGNAL_REST_API_KEY;
  if (!appId || !restApiKey) {
    return res.status(500).json({
      ok: false,
      error: 'Thiếu ONESIGNAL_APP_ID hoặc ONESIGNAL_REST_API_KEY trong biến môi trường.',
    });
  }

  try {
    const { action, notificationId, recipientUids, title, message, url, sendAfter } = req.body || {};

    // Hủy thông báo hẹn giờ cũ khi sửa / xóa / hoàn thành công việc sớm
    if (action === 'cancel') {
      if (!notificationId) {
        return res.status(200).json({ ok: true, skipped: true });
      }
      const cancelRes = await fetch(
        `https://api.onesignal.com/notifications/${encodeURIComponent(notificationId)}?app_id=${encodeURIComponent(appId)}`,
        {
          method: 'DELETE',
          headers: {
            Authorization: `Key ${restApiKey}`,
          },
        }
      );
      const cancelData = await cancelRes.json().catch(() => ({}));
      return res.status(200).json({ ok: cancelRes.ok, canceled: cancelRes.ok, data: cancelData });
    }

    const uniqueUids = [...new Set((recipientUids || []).map(String).filter(Boolean))];
    if (uniqueUids.length === 0) return res.status(200).json({ skipped: true });

    const oneSignalBody = {
      app_id: appId,
      target_channel: 'push',
      include_aliases: { external_id: uniqueUids },
      headings: { en: title, vi: title },
      contents: { en: message, vi: message },
      url: url || undefined,
    };

    if (sendAfter) {
      const parsedDate = new Date(sendAfter);
      if (Number.isNaN(parsedDate.getTime())) {
        return res.status(400).json({ ok: false, error: 'Thời gian hẹn giờ không hợp lệ.' });
      }
      oneSignalBody.send_after = parsedDate.toISOString();
    }

    const response = await fetch('https://api.onesignal.com/notifications?c=push', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        Authorization: `Key ${restApiKey}`,
      },
      body: JSON.stringify(oneSignalBody),
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      return res.status(response.status).json(data);
    }

    return res.status(response.status).json({
      ...data,
      id: data?.id || '',
      scheduled: Boolean(sendAfter),
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}