// Radar Invest (TESTE): só abre pelo endereço /teste-invest. Nenhum botão do app aponta para cá.
// Atenção: o HTML está num template literal, então o script da página não usa crase, cifrão-chave nem barra invertida.

const UA = { 'user-agent': 'Mozilla/5.0 (compatible; RadarInvest/0.1)' };
const YAHOO = 'https://query1.finance.yahoo.com';
const FIELDS = 'OperatingRevenue,TotalRevenue,GrossProfit,NormalizedEBITDA,EBITDA,EBIT,NetIncome,TotalAssets,StockholdersEquity,NetDebt,TotalDebt,OrdinarySharesNumber,CurrentAssets,CurrentLiabilities';

async function get(url) {
  const r = await fetch(url, { headers: UA, cf: { cacheTtl: 3600, cacheEverything: true } });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}

// data no fuso de Brasília, no formato AAAA-MM
const month = s => new Date((s - 10800) * 1000).toISOString().slice(0, 7);

async function history(symbol, range = '10y') {
  const data = await get(YAHOO + '/v8/finance/chart/' + encodeURIComponent(symbol) + '?range=' + range + '&interval=1mo&events=div%2Csplit');
  const r = data.chart.result[0];
  const close = r.indicators.quote[0].close;
  const prices = {}, dividends = {};
  r.timestamp.forEach((t, i) => { if (close[i]) prices[month(t)] = close[i]; });
  for (const d of Object.values((r.events && r.events.dividends) || {})) {
    if (d.date * 1000 <= Date.now()) dividends[month(d.date)] = (dividends[month(d.date)] || 0) + d.amount;
  }
  return { name: r.meta.longName || r.meta.shortName || symbol, price: r.meta.regularMarketPrice, currency: r.meta.currency, prices, dividends };
}

async function fundamentals(symbol) {
  const types = FIELDS.split(',').map(f => 'annual' + f).concat('trailingNetIncome').join(',');
  const now = Math.floor(Date.now() / 1000);
  const data = await get(YAHOO + '/ws/fundamentals-timeseries/v1/finance/timeseries/' + encodeURIComponent(symbol) +
    '?type=' + types + '&period1=' + (now - 6 * 31536000) + '&period2=' + now);
  const years = {};
  let trailing = null, currency = null;
  for (const item of data.timeseries.result) {
    const type = item.meta.type[0];
    for (const v of item[type] || []) {
      if (!v || !v.reportedValue) continue;
      currency = v.currencyCode || currency;
      if (type === 'trailingNetIncome') trailing = v.reportedValue.raw;
      else (years[v.asOfDate.slice(0, 4)] ||= {})[type.slice(6)] = v.reportedValue.raw;
    }
  }
  return { years, trailing, currency };
}

const soft = p => p.catch(() => null);

export async function invest(req, route) {
  const t = (new URL(req.url).searchParams.get('t') || '').toUpperCase().trim();
  const json = (body, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } });
  if (route === '/api/teste-invest/base') {
    const ibov = await soft(history('^BVSP'));
    return json({ ibov: ibov && ibov.prices });
  }
  if (!/^[A-Z][A-Z0-9]{3}[0-9]{1,2}$/.test(t)) return json({ error: 'Use um código da B3, como PETR4, VALE3 ou HGLG11.' }, 400);
  try {
    if (route === '/api/teste-invest/ativo') return json(await history(t + '.SA'));
    if (route === '/api/teste-invest/empresa') {
      const [quote, company] = await Promise.all([history(t + '.SA', '2y'), soft(fundamentals(t + '.SA'))]);
      let fx = 1;
      if (company && company.currency && company.currency !== 'BRL') fx = (await history(company.currency + 'BRL=X', '5d')).price;
      return json({ ...quote, company, fx });
    }
  } catch {
    return json({ error: 'Não consegui os dados desse ativo agora. Confira o código ou tente daqui a pouco.' }, 502);
  }
  return json({ error: 'Não encontrado.' }, 404);
}

export const INVEST_HTML = `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="robots" content="noindex,nofollow">
<meta name="theme-color" content="#0e1117">
<title>Radar Invest (teste)</title>
<style>
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0 auto;max-width:900px;padding:max(12px,env(safe-area-inset-top)) 12px calc(32px + env(safe-area-inset-bottom));background:#0e1117;color:#e6e8eb;font:15px/1.45 system-ui,sans-serif}
h1{font-size:19px;margin:0}
h2{font-size:14px;margin:18px 0 8px;text-transform:uppercase;color:#8b93a1;letter-spacing:.04em}
small,.muted{color:#8b93a1;font-size:13px}
button,input,select{background:#171b23;color:inherit;border:1px solid #2a3040;border-radius:10px;min-height:44px;padding:8px 12px;font:inherit;font-size:16px;min-width:0}
button{cursor:pointer}
button.on,button.go{background:#f7931a;color:#111;border-color:#f7931a;font-weight:600}
.tabs{display:flex;gap:8px;margin:12px 0}
.tabs button{flex:1}
.form{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px}
label{display:flex;flex-direction:column;gap:4px;color:#8b93a1;font-size:13px}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(148px,1fr));gap:8px}
.box{background:#171b23;border-radius:12px;padding:12px;min-width:0}
.box b{display:block;font-size:19px;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
.box span{color:#8b93a1;font-size:13px}
details summary{list-style:none;cursor:pointer}
details p{margin:6px 0 0;font-size:13px;color:#b7bec9}
.good{border-left:4px solid #3fcf8e}.bad{border-left:4px solid #ff6b6b}
svg{display:block;width:100%;height:auto;background:#171b23;border-radius:12px}
.legend{display:flex;flex-wrap:wrap;gap:6px 14px;margin:8px 0;font-size:13px}
.legend i{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:5px}
table{width:100%;border-collapse:collapse;font-size:13px;font-variant-numeric:tabular-nums}
td,th{padding:7px 4px;text-align:right;border-bottom:1px solid #2a3040}
td:first-child,th:first-child{text-align:left}
.scroll{overflow-x:auto}
[hidden]{display:none!important}
</style></head><body>
<h1>Radar Invest <small>versão de teste</small></h1>
<div class="tabs"><button id="tsim" class="on">Simulador</button><button id="tind">Indicadores</button></div>

<section id="sim">
<form id="fsim" class="form">
<label>Ativo da B3<input id="st" value="PETR4" maxlength="7" autocapitalize="characters" autocomplete="off"></label>
<label>Período<select id="sp"><option value="12">1 ano</option><option value="36">3 anos</option><option value="60" selected>5 anos</option><option value="120">10 anos</option></select></label>
<label>Valor inicial (R$)<input id="si" inputmode="decimal" value="1000"></label>
<label>Aporte mensal (R$)<input id="sm" inputmode="decimal" value="100"></label>
<label>Dividendos<select id="sd"><option value="1">Reinvestir</option><option value="0">Deixar em caixa</option></select></label>
<button class="go">Simular</button>
</form>
<div id="rsim"></div>
</section>

<section id="ind" hidden>
<form id="find" class="form">
<label>Ativo da B3<input id="it" value="PETR4" maxlength="7" autocapitalize="characters" autocomplete="off"></label>
<button class="go">Analisar</button>
</form>
<div id="rind"></div>
</section>

<p class="muted">Teste para estudo, não é recomendação de investimento. Fontes: Yahoo Finance (preços e balanços, fonte não oficial) e Banco Central (CDI e IPCA). Os dados podem ter atraso ou erro.</p>

<script>
var id = function (x) { return document.getElementById(x); };
var COLORS = ['#f7931a', '#3987e5', '#1baf7a', '#c98500', '#8b93a1'];
var base = null;

function el(tag, text, cls) {
  var e = document.createElement(tag);
  if (text !== undefined) e.textContent = text;
  if (cls) e.className = cls;
  return e;
}
function svg(tag, attrs, text) {
  var e = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (var k in attrs) e.setAttribute(k, attrs[k]);
  if (text !== undefined) e.textContent = text;
  return e;
}
function nf(v, d) { return v.toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d }); }
function ok(v) { return typeof v === 'number' && isFinite(v); }
function money(v) { return ok(v) ? 'R$ ' + nf(v, 2) : '—'; }
function big(v, cur) {
  if (!ok(v)) return '—';
  var a = Math.abs(v), unit = a >= 1e9 ? [1e9, ' bi'] : a >= 1e6 ? [1e6, ' mi'] : [1, ''];
  return (cur === 'USD' ? 'US$ ' : 'R$ ') + nf(v / unit[0], 1) + unit[1];
}
function pct(v) { return ok(v) ? nf(v * 100, 2) + '%' : '—'; }
function times(v) { return ok(v) ? nf(v, 2) : '—'; }
function div(a, b) { return ok(a) && ok(b) && b !== 0 ? a / b : NaN; }
function label(m) { return m.slice(5) + '/' + m.slice(2, 4); }
function number(s) {
  s = s.trim();
  if (s.indexOf(',') >= 0) s = s.split('.').join('').replace(',', '.');
  var v = Number(s);
  return isFinite(v) && v >= 0 ? v : NaN;
}
function load(url) {
  return fetch(url).then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || 'Falha ao buscar.'); return j; }); });
}
function box(name, value, help, cls) {
  var d = el('details', undefined, 'box' + (cls ? ' ' + cls : ''));
  var s = el('summary');
  s.appendChild(el('span', name + (help ? ' ⓘ' : '')));
  s.appendChild(el('b', value));
  d.appendChild(s);
  if (help) d.appendChild(el('p', help));
  return d;
}
function group(parent, title, items) {
  parent.appendChild(el('h2', title));
  var g = el('div', undefined, 'grid');
  items.forEach(function (i) { g.appendChild(box(i[0], i[1], i[2], i[3])); });
  parent.appendChild(g);
}
function legend(parent, series) {
  var l = el('div', undefined, 'legend');
  series.forEach(function (s) {
    var item = el('span'), dot = el('i');
    dot.style.background = s.color;
    item.appendChild(dot);
    item.appendChild(document.createTextNode(s.name));
    l.appendChild(item);
  });
  parent.appendChild(l);
}
function axis(s, min, max, y) {
  for (var k = 0; k <= 3; k++) {
    var v = min + (max - min) * k / 3;
    s.appendChild(svg('line', { x1: 46, x2: 392, y1: y(v), y2: y(v), stroke: '#2a3040' }));
    var short = Math.abs(v) >= 1e9 ? nf(v / 1e9, 0) + ' bi' : Math.abs(v) >= 1e6 ? nf(v / 1e6, 0) + ' mi' : Math.abs(v) >= 1000 ? nf(v / 1000, 0) + ' mil' : nf(v, 0);
    s.appendChild(svg('text', { x: 42, y: y(v) + 3, fill: '#8b93a1', 'font-size': 9, 'text-anchor': 'end' }, short));
  }
}

function lines(parent, months, series) {
  var all = [];
  series.forEach(function (x) { all = all.concat(x.values); });
  var max = Math.max.apply(null, all) * 1.05, n = months.length;
  var x = function (i) { return 46 + 346 * i / Math.max(n - 1, 1); };
  var y = function (v) { return 210 - 200 * v / max; };
  var s = svg('svg', { viewBox: '0 0 400 230' });
  axis(s, 0, max, y);
  series.slice().reverse().forEach(function (serie) {
    var points = serie.values.map(function (v, i) { return x(i).toFixed(1) + ',' + y(v).toFixed(1); }).join(' ');
    s.appendChild(svg('polyline', { points: points, fill: 'none', stroke: serie.color, 'stroke-width': 2 }));
  });
  [0, Math.floor((n - 1) / 2), n - 1].forEach(function (i, k) {
    s.appendChild(svg('text', { x: x(i), y: 224, fill: '#8b93a1', 'font-size': 9, 'text-anchor': ['start', 'middle', 'end'][k] }, label(months[i])));
  });
  legend(parent, series);
  parent.appendChild(s);
  var info = el('p', 'Toque no gráfico para ver os valores de cada mês.', 'muted');
  var mark = svg('line', { y1: 10, y2: 210, stroke: '#8b93a1', 'stroke-dasharray': '3 3', x1: -9, x2: -9 });
  s.appendChild(mark);
  s.addEventListener('pointerdown', function (e) {
    var r = s.getBoundingClientRect();
    var i = Math.round(((e.clientX - r.left) / r.width * 400 - 46) / 346 * (n - 1));
    i = Math.max(0, Math.min(n - 1, i));
    mark.setAttribute('x1', x(i));
    mark.setAttribute('x2', x(i));
    info.textContent = label(months[i]) + ': ' + series.map(function (q) { return q.name + ' ' + money(q.values[i]); }).join(' · ');
  });
  parent.appendChild(info);
}

function bars(parent, years, series, cur) {
  var all = [0];
  series.forEach(function (x) { x.values.forEach(function (v) { if (ok(v)) all.push(v); }); });
  var min = Math.min.apply(null, all), max = Math.max.apply(null, all);
  if (max === min) return;
  var y = function (v) { return 190 - 180 * (v - min) / (max - min); };
  var s = svg('svg', { viewBox: '0 0 400 210' });
  axis(s, min, max, y);
  var w = 346 / years.length, bw = Math.min(28, w / (series.length + 1));
  years.forEach(function (year, i) {
    series.forEach(function (q, k) {
      var v = q.values[i];
      if (!ok(v)) return;
      var rect = svg('rect', { x: 46 + w * i + (w - bw * series.length) / 2 + bw * k, y: Math.min(y(v), y(0)), width: bw - 2, height: Math.abs(y(v) - y(0)), fill: q.color, rx: 2 });
      rect.appendChild(svg('title', {}, q.name + ' ' + year + ': ' + big(v, cur)));
      s.appendChild(rect);
    });
    s.appendChild(svg('text', { x: 46 + w * i + w / 2, y: 205, fill: '#8b93a1', 'font-size': 9, 'text-anchor': 'middle' }, year));
  });
  legend(parent, series);
  parent.appendChild(s);
}

function simulate(data, months, initial, monthly, reinvest) {
  var shares = 0, cash = 0, invested = 0, received = 0, out = { total: [], put: [] };
  months.forEach(function (m, i) {
    var p = data.prices[m];
    if (i === 0) { shares = initial / p; invested = initial; }
    else {
      var income = shares * (data.dividends[m] || 0);
      received += income;
      if (reinvest) shares += income / p; else cash += income;
      shares += monthly / p;
      invested += monthly;
    }
    out.total.push(shares * p + cash);
    out.put.push(invested);
  });
  out.invested = invested;
  out.received = received;
  out.shares = shares;
  return out;
}
// mesmos aportes, rendendo uma taxa mensal
function compare(months, initial, monthly, rate) {
  var v = initial;
  return months.map(function (m, i) {
    if (i > 0) v = v * (1 + rate(m, months[i - 1])) + monthly;
    return v;
  });
}

// CDI (4391) e IPCA (433) mensais. O Banco Central recusa o servidor, então o próprio aparelho busca.
function bcb(code) {
  var year = new Date().getFullYear();
  return fetch('https://api.bcb.gov.br/dados/serie/bcdata.sgs.' + code + '/dados?formato=json&dataInicial=01/01/' + (year - 10) + '&dataFinal=31/12/' + year)
    .then(function (r) { if (!r.ok) throw new Error(); return r.json(); })
    .then(function (rows) {
      var out = {};
      rows.forEach(function (x) { out[x.data.slice(6) + '-' + x.data.slice(3, 5)] = Number(x.valor) / 100; });
      return out;
    }).catch(function () { return null; });
}
function loadBase() {
  return Promise.all([load('/api/teste-invest/base'), bcb(4391), bcb(433)]).then(function (r) { return { ibov: r[0].ibov, cdi: r[1], ipca: r[2] }; });
}

function runSim() {
  var out = id('rsim'), t = id('st').value.trim().toUpperCase();
  var initial = number(id('si').value), monthly = number(id('sm').value);
  if (!ok(initial) || !ok(monthly) || initial + monthly === 0) { out.textContent = 'Informe os valores em reais.'; return; }
  out.textContent = 'Buscando dados…';
  var wait = base && base.cdi && base.ipca ? Promise.resolve(base) : loadBase();
  Promise.all([load('/api/teste-invest/ativo?t=' + encodeURIComponent(t)), wait]).then(function (r) {
    var data = r[0];
    base = r[1];
    var want = Number(id('sp').value);
    var months = Object.keys(data.prices).sort().slice(-(want + 1));
    if (months.length < 2) throw new Error('Esse ativo não tem histórico suficiente.');
    var sim = simulate(data, months, initial, monthly, id('sd').value === '1');
    var end = sim.total[sim.total.length - 1];
    var series = [{ name: t, color: COLORS[0], values: sim.total }];
    if (base.cdi) series.push({ name: 'CDI', color: COLORS[1], values: compare(months, initial, monthly, function (m) { return base.cdi[m] || 0; }) });
    if (base.ibov && base.ibov[months[0]]) series.push({ name: 'Ibovespa', color: COLORS[2], values: compare(months, initial, monthly, function (m, a) { return base.ibov[m] && base.ibov[a] ? base.ibov[m] / base.ibov[a] - 1 : 0; }) });
    if (base.ipca) series.push({ name: 'IPCA', color: COLORS[3], values: compare(months, initial, monthly, function (m) { return base.ipca[m] || 0; }) });
    series.push({ name: 'Investido', color: COLORS[4], values: sim.put });
    out.textContent = '';
    out.appendChild(el('p', data.name + ' · ' + label(months[0]) + ' a ' + label(months[months.length - 1]), 'muted'));
    if (months.length < want + 1) out.appendChild(el('p', 'O ativo só tem ' + (months.length - 1) + ' meses de histórico, então usei todos.', 'muted'));
    group(out, 'Resultado', [
      ['Você teria', money(end), 'Cotas vezes o último preço, mais o caixa.', end >= sim.invested ? 'good' : 'bad'],
      ['Você colocou', money(sim.invested), 'Valor inicial mais os aportes mensais.'],
      ['Ganho', pct(end / sim.invested - 1), 'Quanto o final passou do total colocado. Não é rentabilidade anual.'],
      ['Dividendos', money(sim.received), 'Proventos recebidos no período, sem descontar imposto.'],
      ['Preço do ativo', pct(data.prices[months[months.length - 1]] / data.prices[months[0]] - 1), 'Só a variação da cotação, sem dividendos e sem aportes.']
    ]);
    out.appendChild(el('h2', 'Evolução do patrimônio'));
    lines(out, months, series);
    group(out, 'Com os mesmos aportes, teria virado', series.slice(1, -1).map(function (s) { return [s.name, money(s.values[s.values.length - 1])]; }));
    if (!base.cdi || !base.ipca) out.appendChild(el('p', 'O Banco Central não respondeu agora, então CDI ou IPCA ficou de fora. Toque em Simular de novo.', 'muted'));
    out.appendChild(el('p', 'Simplificações do teste: compras no fechamento de cada mês, cotas fracionadas, dividendo contado no mês da data ex, sem taxas nem impostos. Desdobramentos já vêm ajustados nos preços.', 'muted'));
  }).catch(function (e) { out.textContent = e.message; });
}

function runInd() {
  var out = id('rind'), t = id('it').value.trim().toUpperCase();
  out.textContent = 'Buscando dados…';
  load('/api/teste-invest/empresa?t=' + encodeURIComponent(t)).then(function (d) {
    out.textContent = '';
    out.appendChild(el('p', d.name + ' · cotação ' + money(d.price), 'muted'));
    var months = Object.keys(d.prices).sort().slice(-12);
    var paid = months.reduce(function (s, m) { return s + (d.dividends[m] || 0); }, 0);
    var c = d.company, years = c ? Object.keys(c.years).sort().slice(-5) : [];
    if (!years.length) {
      group(out, 'Proventos', [['Dividend yield 12m', pct(div(paid, d.price)), 'Proventos dos últimos 12 meses divididos pela cotação.']]);
      out.appendChild(el('p', 'A fonte não tem balanço para este ativo (comum em FIIs e ETFs).', 'muted'));
      return;
    }
    var last = c.years[years[years.length - 1]], fx = d.fx, cur = c.currency;
    var rev = function (y) { return ok(c.years[y].OperatingRevenue) ? c.years[y].OperatingRevenue : c.years[y].TotalRevenue; };
    var lastRev = rev(years[years.length - 1]);
    var ebitda = ok(last.NormalizedEBITDA) ? last.NormalizedEBITDA : last.EBITDA;
    var profit = ok(c.trailing) ? c.trailing : last.NetIncome;
    var shares = last.OrdinarySharesNumber;
    var cap = d.price * shares;
    var debt = last.NetDebt;
    var ev = cap + debt * fx;
    var equity = last.StockholdersEquity;
    var cagr = function (get) {
      var a = get(years[0]), b = get(years[years.length - 1]), n = years.length - 1;
      return n > 0 && a > 0 && b > 0 ? Math.pow(b / a, 1 / n) - 1 : NaN;
    };
    var profits = years.map(function (y) { return c.years[y].NetIncome; });
    var allProfit = profits.every(function (v) { return v > 0; });
    var lev = div(debt, ebitda);
    group(out, 'Sinais de atenção (critério deste teste)', [
      ['Lucro nos últimos ' + years.length + ' anos', profits.every(ok) ? (allProfit ? 'Todos positivos' : 'Teve prejuízo') : '—', 'Olha o lucro líquido de cada ano disponível.', profits.every(ok) ? (allProfit ? 'good' : 'bad') : ''],
      ['Dívida líquida / EBITDA', times(lev), 'Verde quando é até 3. Não vale para bancos.', ok(lev) ? (lev <= 3 ? 'good' : 'bad') : '']
    ]);
    group(out, 'Valuation', [
      ['P/L', times(div(cap, profit * fx)), 'Preço sobre lucro: quantos anos de lucro atual pagam o valor da empresa.'],
      ['P/VP', times(div(cap, equity * fx)), 'Preço sobre valor patrimonial.'],
      ['LPA', money(div(profit * fx, shares)), 'Lucro por ação.'],
      ['VPA', money(div(equity * fx, shares)), 'Patrimônio líquido por ação.'],
      ['EV/EBITDA', times(div(ev, ebitda * fx)), 'Valor da empresa com a dívida, sobre a geração operacional de caixa aproximada.'],
      ['EV/EBIT', times(div(ev, last.EBIT * fx)), 'Valor da empresa sobre o lucro antes de juros e impostos.'],
      ['P/Receita', times(div(cap, lastRev * fx)), 'Preço sobre a receita anual.'],
      ['Dividend yield 12m', pct(div(paid, d.price)), 'Proventos dos últimos 12 meses divididos pela cotação.'],
      ['Valor de mercado', big(cap, 'BRL'), 'Cotação vezes o total de ações. Aproximado quando há classes de ações com preços diferentes.'],
      ['Valor da empresa (EV)', big(ev, 'BRL'), 'Valor de mercado mais dívida líquida.']
    ]);
    group(out, 'Endividamento', [
      ['Dív. líq./PL', times(div(debt, equity)), 'Dívida líquida sobre o patrimônio.'],
      ['Dívida líquida', big(debt * fx, 'BRL'), 'Dívidas menos o caixa.'],
      ['Liquidez corrente', times(div(last.CurrentAssets, last.CurrentLiabilities)), 'Acima de 1, os bens de curto prazo cobrem as contas de curto prazo.'],
      ['PL/Ativos', times(div(equity, last.TotalAssets)), 'Quanto do ativo é capital próprio.']
    ]);
    group(out, 'Eficiência e rentabilidade', [
      ['Margem bruta', pct(div(last.GrossProfit, lastRev)), 'Lucro bruto sobre a receita.'],
      ['Margem EBITDA', pct(div(ebitda, lastRev)), 'EBITDA sobre a receita.'],
      ['Margem EBIT', pct(div(last.EBIT, lastRev)), 'EBIT sobre a receita.'],
      ['Margem líquida', pct(div(last.NetIncome, lastRev)), 'Quanto de cada real vendido vira lucro.'],
      ['ROE', pct(equity > 0 ? div(last.NetIncome, equity) : NaN), 'Lucro sobre o patrimônio.'],
      ['ROA', pct(div(last.NetIncome, last.TotalAssets)), 'Lucro sobre o ativo total.'],
      ['Crescimento da receita', pct(cagr(rev)), 'Média ao ano entre o primeiro e o último balanço disponível.'],
      ['Crescimento do lucro', pct(cagr(function (y) { return c.years[y].NetIncome; })), 'Média ao ano. Fica vazio se houve prejuízo na ponta.']
    ]);
    out.appendChild(el('h2', 'Receita e lucro por ano (' + cur + ')'));
    bars(out, years, [{ name: 'Receita', color: COLORS[1], values: years.map(rev) }, { name: 'Lucro líquido', color: COLORS[2], values: profits }], cur);
    var wrap = el('div', undefined, 'scroll'), table = el('table'), head = el('tr');
    head.appendChild(el('th', ''));
    years.forEach(function (y) { head.appendChild(el('th', y)); });
    table.appendChild(head);
    [['Receita', rev], ['Lucro bruto', 'GrossProfit'], ['EBIT', 'EBIT'], ['Lucro líquido', 'NetIncome'], ['Patrimônio', 'StockholdersEquity'], ['Dívida líquida', 'NetDebt']].forEach(function (row) {
      var tr = el('tr');
      tr.appendChild(el('td', row[0]));
      years.forEach(function (y) { tr.appendChild(el('td', big(typeof row[1] === 'function' ? row[1](y) : c.years[y][row[1]], cur).replace('R$ ', '').replace('US$ ', ''))); });
      table.appendChild(tr);
    });
    wrap.appendChild(table);
    out.appendChild(wrap);
    if (cur !== 'BRL') out.appendChild(el('p', 'A fonte traz o balanço desta empresa em ' + cur + '. Converti para real pelo câmbio de hoje nos indicadores, por isso podem diferir de outros sites.', 'muted'));
  }).catch(function (e) { out.textContent = e.message; });
}

function tab(sim) {
  id('sim').hidden = !sim;
  id('ind').hidden = sim;
  id('tsim').className = sim ? 'on' : '';
  id('tind').className = sim ? '' : 'on';
}
id('tsim').onclick = function () { tab(true); };
id('tind').onclick = function () { tab(false); if (!id('rind').childNodes.length) runInd(); };
id('fsim').onsubmit = function (e) { e.preventDefault(); runSim(); };
id('find').onsubmit = function (e) { e.preventDefault(); runInd(); };
runSim();
</script>
</body></html>`;
