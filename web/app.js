import {
  request,
  number,
  coordinate,
  coefficient,
  parcels,
  forecast,
  satellite,
  createParcel,
} from './api.js';
import { icon } from './icons.js';

const $ = (id) => document.getElementById(id);
const el = (tag, text) => {
  const e = document.createElement(tag);
  e.textContent = text;
  return e;
};
const fmt = (x, n = 1) =>
  x == null ? '—' : x.toLocaleString('tr-TR', { minimumFractionDigits: n, maximumFractionDigits: n });
const date = (d, month = 'short') =>
  new Date(d + 'T12:00:00Z').toLocaleDateString('tr-TR', { day: 'numeric', month, timeZone: 'UTC' });
const total = (key) => days.reduce((n, d) => n + d[key], 0);
const row = (id, values) => {
  const tr = document.createElement('tr');
  tr.append(...values.map((x) => el('td', x)));
  $(id).append(tr);
};
const setMessage = (id, msg, error = false) => {
  $(id).textContent = msg;
  $(id).classList.toggle('bad', error);
};
const maps = {},
  charts = {},
  coefficients = new Map();
let list = [],
  current = null,
  days = [],
  observations = null,
  loadId = 0,
  controller,
  weatherController,
  saving = false;
const activeK = () => coefficients.get(current.id) ?? 0.7;

document.querySelectorAll('[data-icon]').forEach((node) => node.prepend(icon(node.dataset.icon)));
document
  .querySelectorAll('[data-close]')
  .forEach((b) => (b.onclick = () => b.closest('dialog').close()));
$('method').onclick = () => $('model').showModal();

function place(id, lat, lon) {
  if (!window.L) {
    $(id).textContent = 'Harita kitaplığı yüklenemedi.';
    return;
  }
  if (!maps[id]) {
    const map = L.map(id, { scrollWheelZoom: false, attributionControl: true, zoomControl: false });
    L.control.zoom({ position: 'bottomright' }).addTo(map);
    const layer = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      maxZoom: 19,
    }).addTo(map);
    const dot = L.circleMarker([lat, lon], {
      weight: 3,
      color: '#fff',
      fillColor: '#176149',
      fillOpacity: 1,
      radius: 9,
    }).addTo(map);
    if (id === 'picker') {
      map.on('click', ({ latlng: p }) => {
        dot.setLatLng(p);
        $('parcelForm').elements.lat.value = p.lat.toFixed(6);
        $('parcelForm').elements.lon.value = p.wrap().lng.toFixed(6);
      });
    } else {
      let tileTimer;
      layer.on('loading', () => {
        $('mapNote').textContent = 'Harita altlığı yükleniyor…';
        clearTimeout(tileTimer);
        tileTimer = setTimeout(
          () => ($('mapNote').textContent = 'Harita altlığı gecikiyor. Kayıtlı koordinatlar yukarıda.'),
          6000,
        );
      });
      layer.on('load', () => clearTimeout(tileTimer));
      layer.on(
        'tileerror',
        () => ($('mapNote').textContent = 'Harita altlığına erişilemiyor. Koordinatlar geçerli.'),
      );
      layer.on(
        'tileload',
        () =>
          ($('mapNote').textContent = 'İşaretçi kayıtlı noktayı gösterir. Parsel sınırı bilinmiyor.'),
      );
    }
    maps[id] = { map, dot };
  }
  const { map, dot } = maps[id];
  map.invalidateSize();
  map.setView([lat, lon], id === 'picker' ? 13 : 14, { animate: false });
  dot.setLatLng([lat, lon]);
  requestAnimationFrame(() => map.invalidateSize());
}
function plot(id, labels, datasets, x = {}, y = {}, tooltip = {}) {
  charts[id]?.destroy();
  if (!window.Chart) {
    $(id).parentNode.hidden = true;
    return;
  }
  const axes = {
    border: { display: false },
    ticks: { font: { family: 'Inter', size: 11 }, color: '#66756f' },
  };
  charts[id] = new Chart($(id), {
    type: 'bar',
    data: { labels, datasets },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      locale: 'tr-TR',
      interaction: { mode: 'index', intersect: false },
      plugins: { legend: { display: false }, tooltip: { ...tooltip } },
      scales: {
        x: { ...axes, grid: { display: false }, ...x },
        y: { ...axes, grid: { color: (ctx) => (ctx.tick.value === 0 ? '#acbab3' : '#e9eeeb') }, ...y },
      },
    },
  });
}
function renderWeather(data) {
  days = data.days;
  $('period').textContent =
    days.length + ' günlük tahmin · ' + date(days[0].date) + ' – ' + date(days.at(-1).date);
  for (const key of ['net', 'rain', 'etc', 'et0']) {
    const v = data.totals[key] ?? total(key);
    $(key).textContent = fmt(v);
    $(key).append(el('small', 'mm'));
    if (key === 'net') $(key).className = v < 0 ? 'rust' : v > 0 ? 'blue' : '';
  }
  $('weatherRows').replaceChildren();
  for (const d of days) {
    row('weatherRows', [
      date(d.date),
      fmt(d.max),
      ...['rain', 'et0', 'etc', 'net'].map((k) => fmt(d[k])),
    ]);
  }
  $('weatherDetail').hidden = false;
  $('weatherWrap').hidden = false;
  const bars = (key, label, color) => ({
    label,
    backgroundColor: color,
    data: days.map((d) => d[key]),
    borderRadius: 3,
    maxBarThickness: 21,
  });
  plot(
    'weatherPlot',
    days.map((d) => date(d.date)),
    [
      {
        type: 'line',
        label: 'Net denge',
        data: days.map((d) => +d.net.toFixed(3)),
        borderColor: '#ac522e',
        backgroundColor: '#ac522e',
        borderWidth: 2,
        pointRadius: 3,
      },
      bars('rain', 'Yağış', '#669dc9'),
      bars('etc', 'ETc', '#388269'),
    ],
    {},
    { beginAtZero: true },
  );
  setMessage('weatherState', window.Chart ? '' : 'Grafik kullanılamıyor. Değerler tabloda.');
  $('compare').disabled = !observations || observations.last === null || observations.peak === null;
}
function renderSatellite(data) {
  observations = data;
  const { series, last, peak, kc, recommended } = data;
  $('last').textContent = fmt(last, 3);
  $('peak').textContent = fmt(peak, 3);
  $('suggestion').textContent = fmt(kc, 4);
  $('satBody').hidden = false;
  $('lastDate').textContent = ' · ' + date(series.at(-1).date);
  $('ndviRows').replaceChildren();
  for (const p of series) row('ndviRows', [p.date, fmt(p.ndvi, 3), fmt(coefficient(p.ndvi), 3)]);
  setMessage('satState', '');
  if (kc !== null && recommended !== null && Math.abs(kc - recommended) > 0.00501) {
    setMessage(
      'satState',
      'API Kc değeri (' +
        fmt(recommended, 4) +
        ') formül sonucundan farklı. Karşılaştırma formülü kullanıyor.',
      true,
    );
  }
  {
    const pts = series.map((p) => ({ x: Date.parse(p.date), y: p.ndvi }));
    plot(
      'ndviPlot',
      [],
      [
        {
          type: 'line',
          label: 'NDVI',
          data: pts,
          pointRadius: series.length > 35 ? 1 : 2.8,
          borderWidth: 2,
          borderColor: '#237458',
          backgroundColor: '#237458',
          pointHoverRadius: 5,
        },
      ],
      {
        type: 'linear',
        min: pts[0].x - 86400000,
        max: pts.at(-1).x + 86400000,
        ticks: {
          maxTicksLimit: 6,
          color: '#66756f',
          font: { family: 'Inter', size: 11 },
          callback: (v) => date(new Date(v).toISOString().slice(0, 10)),
        },
      },
      { suggestedMin: 0, suggestedMax: 0.8 },
      { callbacks: { title: (items) => series[items[0].dataIndex].date } },
    );
  }
  $('compare').disabled = !days.length || last === null || peak === null;
}
function refresh(onlyWeather = false) {
  if (!current) return;
  const { lat, lon } = current,
    k = activeK();

  if (!onlyWeather) {
    controller?.abort();
    controller = new AbortController();
  }
  weatherController?.abort();
  weatherController = new AbortController();
  days = [];
  $('compare').disabled = true;
  $('kc').textContent = fmt(k, 4);
  $('period').textContent = '7 günlük tahmin';
  for (const key of ['net', 'rain', 'etc', 'et0']) $(key).textContent = '—';
  $('weatherDetail').hidden = true;
  $('weatherWrap').hidden = true;
  setMessage('weatherState', 'Hava tahmini alınıyor…');
  async function fetchPanel(path, params, parse, render, state, ms, signal) {
    try {
      const raw = await request('/api/' + path + '?' + new URLSearchParams(params), { signal }, ms);
      if (!signal.aborted) render(parse(raw));
    } catch (e) {
      if (!signal.aborted) {
        if (path === 'ndvi' && observations)
          setMessage(
            state,
            'Uydu arşivinden yeni yanıt alınamadı. Kayıtlı 2025 pilot serisi gösteriliyor.',
          );
        else setMessage(state, e.message, true);
      }
    }
  }
  fetchPanel(
    'weather',
    { lat, lon, kc: k },
    forecast,
    renderWeather,
    'weatherState',
    30000,
    weatherController.signal,
  );
  if (!onlyWeather) {
    observations = null;
    $('satBody').hidden = true;
    setMessage('satState', '2025 uydu gözlemleri işleniyor. Bu işlem biraz sürebilir.');
    const signal = controller.signal;
    // Show the reproducible pilot snapshot immediately while the live query runs.
    if (lat === 37.534 && lon === 32.742 && $('demo').hidden) {
      request('/static/cumra-2025.json', { signal })
        .then((saved) => {
          if (signal.aborted || observations || saved.lat !== lat || saved.lon !== lon) return;
          const failed = $('satState').classList.contains('bad');
          renderSatellite(satellite(saved));
          setMessage(
            'satState',
            failed
              ? 'Uydu servisine ulaşılamadı. Kayıtlı 2025 pilot serisi gösteriliyor.'
              : 'Kayıtlı 2025 pilot serisi gösteriliyor. Uydu arşivi sorgulanıyor…',
          );
        })
        .catch(() => {
          /* The independent API request below still reports its own status. */
        });
    }
    fetchPanel('ndvi', { lat, lon }, satellite, renderSatellite, 'satState', 180000, signal);
  }
}
function renderList() {
  const q = $('search').value.trim().toLocaleLowerCase('tr-TR');
  $('parcels').replaceChildren();
  $('count').textContent = list.length;
  for (const p of list.filter((p) => p.name.toLocaleLowerCase('tr-TR').includes(q))) {
    const b = el('button', ''),
      name = el('span', p.name);
    b.title = p.name;
    name.append(el('small', p.lat.toFixed(4) + '  ·  ' + p.lon.toFixed(4)));
    b.append(icon('field'), name);
    if (p === current) b.setAttribute('aria-current', 'true');
    b.onclick = () => {
      if (p !== current) select(p);
    };
    $('parcels').append(b);
  }
  setMessage('listState', list.length && !$('parcels').children.length ? 'Eşleşen parsel yok.' : '');
}
function select(p) {
  current = p;
  renderList();
  $('welcome').hidden = !!p;
  $('analysis').hidden = !p;
  if (!p) {
    controller?.abort();
    weatherController?.abort();
    $('start').hidden = false;
    $('emptyText').textContent =
      'Henüz kayıtlı parsel yok. Çumra pilotunu incele veya kendi parselini ekle.';
    return;
  }
  $('parcelTitle').textContent = p.name;
  $('coords').replaceChildren(
    icon('pin'),
    document.createTextNode(p.lat.toFixed(5) + '°, ' + p.lon.toFixed(5) + '°'),
  );
  place('map', p.lat, p.lon);
  refresh();
}
async function reload(preferred, match) {
  const index = ++loadId;
  $('retryList').hidden = true;
  setMessage('listState', 'Parseller yükleniyor…');
  try {
    const data = parcels(await request('/api/parcels'));
    if (index !== loadId) return;
    list = data;
    $('search').value = '';
    select(
      list.find((p) => p.id === preferred) ??
        list.find((p) => match && p.name === match.name && p.lat === match.lat && p.lon === match.lon) ??
        list.find((p) => p.name === 'Cumra_3') ??
        list[0],
    );
  } catch (e) {
    if (index !== loadId) return;
    controller?.abort();
    weatherController?.abort();
    current = null;
    $('analysis').hidden = true;
    $('welcome').hidden = false;
    $('parcels').replaceChildren();
    list = [];
    $('count').textContent = '—';
    $('start').hidden = true;
    $('emptyText').textContent = 'Parseller alınamadı. Lütfen yeniden dene.';
    setMessage('listState', e.message, true);
    $('retryList').hidden = false;
  }
}
$('search').oninput = renderList;
$('retryList').onclick = () => reload();
$('refresh').onclick = () => refresh();
$('locate').onclick = () => place('map', current.lat, current.lon);
$('kcEdit').onclick = () => {
  $('kcForm').elements.value.value = String(activeK());
  $('kcError').textContent = '';
  $('settings').showModal();
};
function apply(k) {
  coefficients.set(current.id, k);
  refresh(true);
}
$('kcForm').onsubmit = (e) => {
  e.preventDefault();
  const v = number(e.target.elements.value.value);
  if (v === null || v < 0.15 || v > 1.2) {
    $('kcError').textContent = '0,15–1,20 aralığında bir sayı gir.';
    return;
  }
  $('settings').close();
  apply(v);
};
$('compare').onclick = () => {
  const { last, peak } = observations,
    ref = total('et0'),
    rain = total('rain');
  $('scenarioNote').textContent =
    'Aynı ' +
    days.length +
    ' günlük tahmin için ET₀ toplamı ' +
    fmt(ref) +
    ' mm ve yağış ' +
    fmt(rain) +
    ' mm.';
  $('scenarioRows').replaceChildren();
  for (const [name, v] of [
    ['Son', last],
    ['Zirve', peak],
  ]) {
    const k = coefficient(v);
    row('scenarioRows', [name, fmt(k, 4), fmt(ref * k, 2), fmt(rain - ref * k, 2)]);
  }
  $('impact').textContent =
    'İki senaryo arasındaki ETc farkı ' +
    fmt(Math.abs(coefficient(peak) - coefficient(last)) * ref, 2) +
    ' mm.';
  $('scenario').showModal();
};
$('apply').onclick = () => {
  $('scenario').close();
  apply(observations.kc);
};
const form = $('parcelForm');
function openEditor(pilot = false) {
  if (saving) return;
  form.reset();
  $('addError').textContent = '';
  if (pilot) {
    form.elements.name.value = 'Cumra_3';
    form.elements.lat.value = '37.5340';
    form.elements.lon.value = '32.7420';
  }
  $('editor').showModal();
  place('picker', current?.lat ?? 37.534, current?.lon ?? 32.742);
}
$('add').onclick = () => openEditor();
$('newField').onclick = () => openEditor();
$('pilot').onclick = () => openEditor(true);
for (const key of ['lat', 'lon'])
  form.elements[key].onchange = () => {
    const x = number(form.elements.lat.value),
      y = number(form.elements.lon.value);
    if (coordinate(x, y)) place('picker', x, y);
  };
async function mutate(button, dialog, error, fn) {
  if (saving) return;
  saving = true;
  button.disabled = true;
  $(error).textContent = '';
  try {
    const [id, match] = await fn();
    $(dialog).close();
    await reload(id, match);
  } catch (e) {
    $(error).textContent = e.message;
  } finally {
    button.disabled = false;
    saving = false;
  }
}
form.onsubmit = (e) => {
  e.preventDefault();
  const data = Object.fromEntries(new FormData(form));
  data.name = data.name.trim();
  data.lat = number(data.lat);
  data.lon = number(data.lon);
  if (!data.name || !coordinate(data.lat, data.lon)) {
    $('addError').textContent = 'Ad, enlem (−90…90) ve boylam (−180…180) gerekli.';
    return;
  }
  mutate(form.querySelector('[type=submit]'), 'editor', 'addError', async () => {
    const created = await createParcel(data);
    return [String(created.id), data];
  });
};
$('remove').onclick = () => {
  $('deleteNote').textContent = '“' + current.name + '” kaydı silinecek. Bu işlem geri alınamaz.';
  $('deleteError').textContent = '';
  $('confirm').showModal();
};
$('deleteNow').onclick = () =>
  mutate($('deleteNow'), 'confirm', 'deleteError', async () => {
    const id = current.id;
    await request('/api/parcels/' + encodeURIComponent(id), { method: 'DELETE' });
    coefficients.delete(id);
    return [];
  });
$('demo').hidden = !document.querySelector('meta[name="agro-preview"]');
reload();
