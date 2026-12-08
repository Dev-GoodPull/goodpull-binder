// Envía notificaciones push a través de la función de Supabase "send-push"
// (allí viven las credenciales de Firebase; el actualizador solo le pasa a quién y qué).
export async function sendPush({ supabaseUrl, serviceKey, messages }) {
  if (!messages.length) return { sent: 0, skipped: true };
  const res = await fetch(`${supabaseUrl.replace(/\/$/, '')}/functions/v1/send-push`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${serviceKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ messages }),
  });
  if (res.status === 404) return { sent: 0, skipped: true, reason: 'función send-push no publicada' };
  if (!res.ok) throw new Error(`send-push respondió ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return res.json();
}

/** Agrupa las alertas por usuario: 1 notificación por persona aunque tenga varias cartas */
export function alertMessages(alerts) {
  const byUser = new Map();
  for (const a of alerts) {
    if (!byUser.has(a.user_id)) byUser.set(a.user_id, []);
    byUser.get(a.user_id).push(a);
  }
  return [...byUser.entries()].map(([user_id, list]) => list.length === 1
    ? { user_id, kind: 'price_alert', title: list[0].title, body: list[0].body, data: { screen: 'novedades', product_id: String(list[0].product_id) } }
    : { user_id, kind: 'price_alert', title: `${list.length} cartas llegaron a tu precio`, body: list.slice(0, 3).map(a => a.title.replace(/ llegó a tu precio$/, '')).join(', ') + (list.length > 3 ? '…' : ''), data: { screen: 'novedades' } });
}
