// Transport and validation for src/api.py. Units are millimetres per day and degrees Celsius.
export function number(value) {
  if (typeof value === 'string') value = value.trim().replace(',', '.');
  if ((typeof value !== 'number' && typeof value !== 'string') || value === '') return null;
  return Number.isFinite(Number(value)) ? Number(value) : null;
}
export const coefficient = (ndvi) =>
  Number(Math.max(0.15, Math.min(1.2, 1.25 * ndvi + 0.1)).toFixed(12));
const limits = (n) => (n != null && Math.abs(n) <= 1 ? n : null);
export const coordinate = (lat, lon) =>
  lat != null && lon != null && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;
export async function request(url, options = {}, timeout = 25000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  const abort = () => controller.abort();
  options.signal?.addEventListener('abort', abort, { once: true });
  try {
    if (options.signal?.aborted) abort();
    const response = await fetch(url, { cache: 'no-store', ...options, signal: controller.signal });
    const raw = await response.text();
    let result;
    try {
      result = raw ? JSON.parse(raw) : null;
    } catch {
      result = undefined;
    }
    if (!response.ok) {
      const detail =
        response.status >= 500
          ? 'Veri servisi yanıt vermedi. Yenile ile tekrar dene.'
          : response.status === 422
            ? 'Gönderilen alanlar geçersiz.'
            : 'İstek tamamlanamadı.';
      throw new Error(detail + ' (HTTP ' + response.status + ')');
    }
    if (result === undefined) throw new Error('API geçerli JSON döndürmedi.');
    if (result?.error) throw new Error(String(result.error).slice(0, 160));
    return result;
  } catch (e) {
    if (e.name === 'AbortError') throw new Error('Yanıt süresi aşıldı. Yeniden dene.');
    if (e instanceof TypeError) throw new Error('Sunucuya ulaşılamadı. Bağlantıyı kontrol et.');
    throw e;
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener('abort', abort);
  }
}
function validDate(date) {
  return (
    /^\d{4}-\d\d-\d\d$/.test(date) &&
    Number.isFinite(Date.parse(date)) &&
    new Date(date).toISOString().slice(0, 10) === date
  );
}
export function parcels(data) {
  if (!Array.isArray(data)) throw new Error('Parsel listesi okunamadı.');
  return data.map(({ id, ad, lat, lon }) => {
    if (!Number.isInteger(id) || !coordinate(lat, lon)) throw new Error('Kayıtlı parsel bilgisi eksik.');
    return { id: String(id), name: ad?.trim() || 'Parsel ' + id, lat, lon };
  });
}
export function createParcel({ name, lat, lon }) {
  return request('/api/parcels', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ad: name.trim(), lat, lon }),
  });
}

export function forecast(data) {
  const { dates, precip, et0, etc, net, temp_max } = data;
  if (
    !Array.isArray(dates) ||
    dates.length !== 7 ||
    [precip, et0, etc, net, temp_max].some(
      (column) => !Array.isArray(column) || column.length !== dates.length,
    )
  )
    throw new Error('Yedi günlük tahmin eksik. Eksik günler sıfır sayılmadı.');
  const days = dates.map((date, i) => {
    if (!validDate(date) || (i > 0 && Date.parse(date) - Date.parse(dates[i - 1]) !== 86400000))
      throw new Error('Tahmin tarihleri eksik veya tekrarlı.');
    if (
      [precip[i], et0[i], etc[i]].some((n) => !Number.isFinite(n) || n < 0) ||
      !Number.isFinite(net[i])
    )
      throw new Error('Günlük su dengesi verisi eksik.');
    return { date, rain: precip[i], et0: et0[i], etc: etc[i], net: net[i], max: number(temp_max[i]) };
  });
  const totals = { net: data.total_deficit, rain: data.total_precip, etc: data.total_etc };
  for (const key of Object.keys(totals)) {
    const sum = days.reduce((n, d) => n + d[key], 0);
    if (!Number.isFinite(totals[key]) || Math.abs(totals[key] - sum) > 0.050001)
      throw new Error('Haftalık toplamlar günlük verilerle uyuşmuyor.');
  }
  return { days, totals };
}

export function satellite(data) {
  const { dates, values } = data;
  if (!Array.isArray(dates) || !Array.isArray(values) || dates.length !== values.length)
    throw new Error('Uydu tarihleri ve ölçümleri eşleşmiyor.');
  const series = dates
    .map((date, i) => ({ date, ndvi: limits(number(values[i])) }))
    .filter(
      (p) => p.ndvi !== null && validDate(p.date) && p.date >= '2025-04-01' && p.date <= '2025-09-30',
    )
    .sort((a, b) => a.date.localeCompare(b.date));
  if (!series.length)
    throw new Error(
      '2025 sezonu için okunabilir gözlem alınamadı. Görüntü erişimi veya bulut filtresi etkili olabilir.',
    );
  const last = series.at(-1).ndvi,
    peak = Math.max(...series.map((p) => p.ndvi));
  return { series, last, peak, kc: coefficient(last), recommended: number(data.recommended_kc) };
}
