export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end();

  try {
    const { recipientUids, title, message, url } = req.body || {};
    const uniqueUids = [...new Set((recipientUids || []).map(String).filter(Boolean))];
    if (uniqueUids.length === 0) return res.status(200).json({ skipped: true });

    const response = await fetch('https://api.onesignal.com/notifications?c=push', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        Authorization: `Key ${process.env.ONESIGNAL_REST_API_KEY}`,
      },
      body: JSON.stringify({
        app_id: process.env.ONESIGNAL_APP_ID,
        target_channel: 'push',
        include_aliases: { external_id: uniqueUids },
        headings: { en: title, vi: title },
        contents: { en: message, vi: message },
        url: url || undefined,
      }),
    });

    const data = await response.json();
    return res.status(response.status).json(data);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}