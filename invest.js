// Radar Invest (TESTE): só abre pelo endereço /teste-invest. Nenhum botão do app aponta para cá.
// Atenção: o HTML está num template literal, então o script da página não usa crase, cifrão-chave nem barra invertida.

import { CATALOG } from './catalog.js';
import { tesouro } from './tesouro.js';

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

const TICKER = /^[A-Z][A-Z0-9]{3}[0-9]{1,2}$/;
const BDR = /^[A-Z][A-Z0-9]{3}(3[1-5]|39)$/;

// Em BDR, os indicadores são da ação original, em dólar: o BDR é só uma fração dela, e misturar os dois dá conta errada.
async function company(t) {
  const item = CATALOG.find(c => c[0] === t);
  const us = item && item[4];
  const symbol = us || t + '.SA';
  const [quote, data] = await Promise.all([history(symbol, '2y'), soft(fundamentals(symbol))]);
  let fx = 1;
  if (data && data.currency && data.currency !== quote.currency) fx = (await history(data.currency + quote.currency + '=X', '5d')).price;
  return {
    ...quote, company: data, fx, us,
    bank: !!(item && item[5]),
    factor: (item && item[6]) || 1,
    // sem saber quantas ações cada papel representa, não dá para calcular valor de mercado
    noCap: (!us && BDR.test(t)) || us === 'BRK-B' || (!item && /11$/.test(t))
  };
}

async function search(q) {
  q = q.trim().slice(0, 40);
  if (q.length < 3) return [];
  const data = await soft(get(YAHOO + '/v1/finance/search?quotesCount=20&newsCount=0&q=' + encodeURIComponent(q)));
  return ((data && data.quotes) || [])
    .filter(x => /\.SA$/.test(x.symbol || '') && TICKER.test(x.symbol.slice(0, -3)))
    .map(x => [x.symbol.slice(0, -3), x.longname || x.shortname || ''])
    .slice(0, 8);
}

export async function invest(req, route) {
  const t = (new URL(req.url).searchParams.get('t') || '').toUpperCase().trim();
  const json = (body, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } });
  if (route === '/api/teste-invest/base') {
    const ibov = await soft(history('^BVSP'));
    return json({ ibov: ibov && ibov.prices });
  }
  if (route === '/api/teste-invest/tesouro') return json(await tesouro());
  if (route === '/api/teste-invest/busca') return json({ results: await search(new URL(req.url).searchParams.get('q') || '') });
  if (!TICKER.test(t)) return json({ error: 'Não achei esse ativo. Escolha um da lista ou use o código da B3, como PETR4.' }, 400);
  try {
    if (route === '/api/teste-invest/ativo') return json(await history(t + '.SA'));
    if (route === '/api/teste-invest/empresa') return json(await company(t));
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
header{display:flex;justify-content:space-between;align-items:center;gap:8px}
.back{flex:none;display:flex;align-items:center;min-height:44px;padding:8px 12px;background:#171b23;border:1px solid #2a3040;border-radius:10px;color:inherit;text-decoration:none;font-size:14px}
h2{font-size:14px;margin:18px 0 8px;text-transform:uppercase;color:#8b93a1;letter-spacing:.04em}
small,.muted{color:#8b93a1;font-size:13px}
button,input,select{background:#171b23;color:inherit;border:1px solid #2a3040;border-radius:10px;min-height:44px;padding:8px 12px;font:inherit;font-size:16px;min-width:0}
button{cursor:pointer}
button.on,button.go{background:#f7931a;color:#111;border-color:#f7931a;font-weight:600}
.tabs{display:flex;gap:8px;margin:12px 0}
.tabs{overflow-x:auto}
.tabs button{flex:1 0 auto;white-space:nowrap}
.find{position:relative}
.wide{grid-column:1/-1}
.drop{position:absolute;left:0;top:100%;z-index:5;width:min(330px,92vw);max-height:300px;overflow-y:auto;background:#1e2430;border:1px solid #2a3040;border-radius:10px}
.drop button{display:block;width:100%;text-align:left;border:0;border-radius:0;background:none;color:#e6e8eb;border-bottom:1px solid #2a3040}
.drop small{display:block}
.row{display:flex;gap:8px;align-items:center;padding:8px 0;border-bottom:1px solid #2a3040}
.row div{flex:1;min-width:0}
.row button{min-height:40px;padding:6px 10px;font-size:14px}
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
<header><h1>Radar Invest <small>versão de teste</small></h1><a class="back" href="/">Voltar ao cripto</a></header>
<div class="tabs"><button id="tsim" class="on">Simulador</button><button id="tind">Indicadores</button><button id="ttes">Tesouro</button><button id="trf">Renda fixa</button><button id="tmeta">Metas</button><button id="tcat">Catálogo</button></div>

<section id="sim">
<form id="fsim" class="form">
<label class="find">Ativo (nome ou código)<input id="st" value="PETR4" maxlength="40" autocomplete="off"></label>
<label class="find">Comparar com (opcional)<input id="sc" maxlength="40" autocomplete="off" placeholder="ex.: Nvidia"></label>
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
<label class="find">Ativo (nome ou código)<input id="it" value="PETR4" maxlength="40" autocomplete="off"></label>
<button class="go">Analisar</button>
</form>
<div id="rind"></div>
</section>

<section id="tes" hidden>
<form id="ftes" class="form">
<label class="wide">Título<select id="tb"></select></label>
<label>Prazo (anos)<input id="ty" inputmode="numeric" value="5"></label>
<label>Valor inicial (R$)<input id="ti" inputmode="decimal" value="1000"></label>
<label>Aporte mensal (R$)<input id="tm" inputmode="decimal" value="300"></label>
<label>Selic média (% ao ano)<input id="tsel" inputmode="decimal" value="13,75"></label>
<label>IPCA médio (% ao ano)<input id="tip" inputmode="decimal" value="4,5"></label>
<button class="go">Calcular</button>
</form>
<div id="rtes"></div>
</section>

<section id="rf" hidden>
<form id="frf" class="form">
<label>Valor (R$)<input id="rv" inputmode="decimal" value="10000"></label>
<label>Prazo (meses)<input id="rn" inputmode="numeric" value="24"></label>
<label>Selic média (% ao ano)<input id="rs" inputmode="decimal" value="13,75"></label>
<label>CDB (% do CDI)<input id="rc" inputmode="decimal" value="100"></label>
<label>LCI/LCA (% do CDI)<input id="rl" inputmode="decimal" value="90"></label>
<label>IR da LCI/LCA (%)<input id="rt" inputmode="decimal" value="0"></label>
<button class="go">Comparar</button>
</form>
<div id="rrf"></div>
</section>

<section id="meta" hidden>
<form id="fmeta" class="form">
<label>Já tenho (R$)<input id="mi" inputmode="decimal" value="1000"></label>
<label>Guardo por mês (R$)<input id="mm" inputmode="decimal" value="300"></label>
<label>Rendimento (% ao ano)<input id="mr" inputmode="decimal" value="10"></label>
<label>Prazo (anos)<input id="my" inputmode="numeric" value="10"></label>
<label>Minha meta (R$)<input id="mg" inputmode="decimal" value="100.000"></label>
<label>IPCA médio (% ao ano)<input id="mp" inputmode="decimal" value="4,5"></label>
<button class="go">Calcular</button>
</form>
<div id="rmeta"></div>
</section>

<section id="cat" hidden>
<div class="form"><label>Procurar<input id="cq" maxlength="40" autocomplete="off" placeholder="nome, código ou assunto"></label>
<label>Tipo<select id="ct"><option value="">Todos</option><option value="A">Ações</option><option value="F">Fundos imobiliários</option><option value="E">ETFs</option><option value="B">BDRs (empresas de fora)</option></select></label></div>
<div id="rcat"></div>
</section>

<p class="muted">Teste para estudo, não é recomendação de investimento. Fontes: Yahoo Finance (preços e balanços, fonte não oficial), Banco Central (CDI e IPCA) e Tesouro Direto (taxas). Os dados podem ter atraso ou erro.</p>

<script>
var id = function (x) { return document.getElementById(x); };
var COLORS = ['#f7931a', '#3987e5', '#1baf7a', '#c98500', '#8b93a1'];
var base = null;
var CATALOG = ${JSON.stringify(CATALOG)};
var TYPES = { A: 'Ação', F: 'Fundo imobiliário', E: 'ETF', B: 'BDR' };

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
function money(v, cur) { return ok(v) ? (cur === 'USD' ? 'US$ ' : 'R$ ') + nf(v, 2) : '—'; }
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
  else if (/^[0-9]{1,3}([.][0-9]{3})+$/.test(s)) s = s.split('.').join('');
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
  items = items.filter(Boolean);
  if (!items.length) return;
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

// retorno anual equivalente, considerando quando cada aporte entrou
function yearly(initial, monthly, n, end) {
  var lo = -0.2, hi = 0.3;
  for (var k = 0; k < 80; k++) {
    var r = (lo + hi) / 2, v = initial;
    for (var i = 0; i < n; i++) v = v * (1 + r) + monthly;
    if (v > end) hi = r; else lo = r;
  }
  return Math.pow(1 + lo, 12) - 1;
}
function fall(prices) {
  var top = 0, worst = 0;
  prices.forEach(function (p) { top = Math.max(top, p); worst = Math.min(worst, p / top - 1); });
  return worst;
}

function runSim() {
  var out = id('rsim'), t = resolve(id('st')), other = id('sc').value.trim() ? resolve(id('sc')) : '';
  var initial = number(id('si').value), monthly = number(id('sm').value);
  if (!ok(initial) || !ok(monthly) || initial + monthly === 0) { out.textContent = 'Informe os valores em reais.'; return; }
  out.textContent = 'Buscando dados…';
  var wait = base && base.cdi && base.ipca ? Promise.resolve(base) : loadBase();
  var second = other && other !== t ? load('/api/teste-invest/ativo?t=' + encodeURIComponent(other)) : Promise.resolve(null);
  Promise.all([load('/api/teste-invest/ativo?t=' + encodeURIComponent(t)), wait, second]).then(function (r) {
    var data = r[0];
    base = r[1];
    var want = Number(id('sp').value);
    var rival = r[2];
    var months = Object.keys(data.prices).sort().filter(function (m) { return !rival || rival.prices[m]; }).slice(-(want + 1));
    if (months.length < 2) throw new Error('Esse ativo não tem histórico suficiente.');
    var sim = simulate(data, months, initial, monthly, id('sd').value === '1');
    var end = sim.total[sim.total.length - 1];
    var series = [{ name: t, color: COLORS[0], values: sim.total }];
    if (rival) series.push({ name: other, color: '#d55181', values: simulate(rival, months, initial, monthly, id('sd').value === '1').total });
    if (base.cdi) series.push({ name: 'CDI', color: COLORS[1], values: compare(months, initial, monthly, function (m) { return base.cdi[m] || 0; }) });
    if (base.ibov && base.ibov[months[0]]) series.push({ name: 'Ibovespa', color: COLORS[2], values: compare(months, initial, monthly, function (m, a) { return base.ibov[m] && base.ibov[a] ? base.ibov[m] / base.ibov[a] - 1 : 0; }) });
    if (base.ipca) series.push({ name: 'IPCA', color: COLORS[3], values: compare(months, initial, monthly, function (m) { return base.ipca[m] || 0; }) });
    series.push({ name: 'Investido', color: COLORS[4], values: sim.put });
    out.textContent = '';
    out.appendChild(el('p', data.name + ' · ' + label(months[0]) + ' a ' + label(months[months.length - 1]), 'muted'));
    if (/3[1-5]$|39$/.test(t)) out.appendChild(el('p', 'BDR: o preço em reais já embute a variação do dólar.', 'muted'));
    if (months.length < want + 1) out.appendChild(el('p', 'O ativo só tem ' + (months.length - 1) + ' meses de histórico, então usei todos.', 'muted'));
    group(out, 'Resultado', [
      ['Você teria', money(end), 'Cotas vezes o último preço, mais o caixa.', end >= sim.invested ? 'good' : 'bad'],
      ['Você colocou', money(sim.invested), 'Valor inicial mais os aportes mensais.'],
      ['Ganho', pct(end / sim.invested - 1), 'Quanto o final passou do total colocado. Não é rentabilidade anual.'],
      ['Retorno ao ano', pct(yearly(initial, monthly, months.length - 1, end)), 'Taxa anual que daria o mesmo final com os mesmos aportes, nas mesmas datas.'],
      ['Maior queda no caminho', pct(fall(months.map(function (m) { return data.prices[m]; }))), 'Pior descida da cotação desde um pico, medida no fechamento dos meses. Mostra o susto que daria para aguentar.'],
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
  var out = id('rind'), t = resolve(id('it'));
  out.textContent = 'Buscando dados…';
  load('/api/teste-invest/empresa?t=' + encodeURIComponent(t)).then(function (d) {
    out.textContent = '';
    out.appendChild(el('p', d.name + ' · cotação ' + money(d.price, d.currency), 'muted'));
    if (d.us) out.appendChild(el('p', t + ' é um BDR: os indicadores abaixo são da ação original (' + d.us + '), em dólar.', 'muted'));
    if (d.noCap && d.company) out.appendChild(el('p', 'Para este papel não sei quantas ações cada unidade representa, então deixei de fora os indicadores de preço (P/L, P/VP, valor de mercado).', 'muted'));
    if (d.bank) out.appendChild(el('p', 'Banco ou holding financeira: dívida, EBITDA e liquidez não fazem sentido aqui e foram retirados.', 'muted'));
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
    var shares = d.noCap ? NaN : last.OrdinarySharesNumber / d.factor;
    var cap = d.price * shares;
    var debt = last.NetDebt, q = d.currency;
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
      !d.bank && ['Dívida líquida / EBITDA', times(lev), 'Verde quando é até 3. Não vale para bancos.', ok(lev) ? (lev <= 3 ? 'good' : 'bad') : '']
    ]);
    group(out, 'Valuation', [
      ['P/L', times(div(cap, profit * fx)), 'Preço sobre lucro: quantos anos de lucro atual pagam o valor da empresa.'],
      ['P/VP', times(div(cap, equity * fx)), 'Preço sobre valor patrimonial.'],
      ['LPA', money(div(profit * fx, shares), q), 'Lucro por ação.'],
      ['VPA', money(div(equity * fx, shares), q), 'Patrimônio líquido por ação.'],
      !d.bank && ['EV/EBITDA', times(div(ev, ebitda * fx)), 'Valor da empresa com a dívida, sobre a geração operacional de caixa aproximada.'],
      !d.bank && ['EV/EBIT', times(div(ev, last.EBIT * fx)), 'Valor da empresa sobre o lucro antes de juros e impostos.'],
      ['P/Receita', times(div(cap, lastRev * fx)), 'Preço sobre a receita anual.'],
      ['Dividend yield 12m', pct(div(paid, d.price)), 'Proventos dos últimos 12 meses divididos pela cotação.'],
      ['Valor de mercado', big(cap, q), 'Cotação vezes o total de ações. Aproximado quando há classes de ações com preços diferentes.'],
      !d.bank && ['Valor da empresa (EV)', big(ev, q), 'Valor de mercado mais dívida líquida.']
    ]);
    group(out, 'Endividamento', [
      !d.bank && ['Dív. líq./PL', times(div(debt, equity)), 'Dívida líquida sobre o patrimônio.'],
      !d.bank && ['Dívida líquida', big(debt * fx, q), 'Dívidas menos o caixa.'],
      !d.bank && ['Liquidez corrente', times(div(last.CurrentAssets, last.CurrentLiabilities)), 'Acima de 1, os bens de curto prazo cobrem as contas de curto prazo.'],
      ['PL/Ativos', times(div(equity, last.TotalAssets)), 'Quanto do ativo é capital próprio.']
    ]);
    group(out, 'Eficiência e rentabilidade', [
      !d.bank && ['Margem bruta', pct(div(last.GrossProfit, lastRev)), 'Lucro bruto sobre a receita.'],
      !d.bank && ['Margem EBITDA', pct(div(ebitda, lastRev)), 'EBITDA sobre a receita.'],
      !d.bank && ['Margem EBIT', pct(div(last.EBIT, lastRev)), 'EBIT sobre a receita.'],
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
    [['Receita', rev], ['Lucro bruto', 'GrossProfit'], ['EBIT', 'EBIT'], ['Lucro líquido', 'NetIncome'], ['Patrimônio', 'StockholdersEquity'], ['Dívida líquida', 'NetDebt']].filter(function (row) { return !d.bank || ['EBIT', 'Lucro bruto', 'Dívida líquida'].indexOf(row[0]) < 0; }).forEach(function (row) {
      var tr = el('tr');
      tr.appendChild(el('td', row[0]));
      years.forEach(function (y) { tr.appendChild(el('td', big(typeof row[1] === 'function' ? row[1](y) : c.years[y][row[1]], cur).replace('R$ ', '').replace('US$ ', ''))); });
      table.appendChild(tr);
    });
    wrap.appendChild(table);
    out.appendChild(wrap);
    if (cur !== q) out.appendChild(el('p', 'A fonte traz o balanço desta empresa em ' + cur + '. Converti para ' + q + ' pelo câmbio de hoje nos indicadores, por isso podem diferir de outros sites.', 'muted'));
  }).catch(function (e) { out.textContent = e.message; });
}

// busca por nome, código ou assunto, sem diferenciar acentos
function plain(s) {
  return s.normalize('NFD').split('').filter(function (c) { var k = c.charCodeAt(0); return k < 768 || k > 879; }).join('').toLowerCase().trim();
}
function matches(q, type) {
  q = plain(q);
  var found = CATALOG.filter(function (c) {
    return (!type || c[2] === type) && plain(c[0] + ' ' + c[1] + ' ' + c[3] + ' ' + c[4]).indexOf(q) >= 0;
  });
  var score = function (c) { return plain(c[0]) === q ? 0 : plain(c[1]).indexOf(q) === 0 || plain(c[0]).indexOf(q) === 0 ? 1 : 2; };
  return found.sort(function (a, b) { return score(a) - score(b); });
}
// o que foi digitado vira um código: código exato, depois o primeiro da base
function resolve(input) {
  var raw = input.value.trim(), up = raw.toUpperCase();
  var exact = CATALOG.some(function (c) { return c[0] === up; });
  if (!exact && !(up.length >= 5 && up.length <= 7 && up.indexOf(' ') < 0 && '0123456789'.indexOf(up.slice(-1)) >= 0)) {
    var found = raw ? matches(raw) : [];
    if (found.length) up = found[0][0];
  }
  input.value = up;
  return up;
}
function suggest(input, run) {
  var drop = el('div', undefined, 'drop');
  drop.hidden = true;
  input.parentNode.appendChild(drop);
  var timer;
  var option = function (code, name, extra) {
    var b = el('button', code + ' · ' + name);
    b.type = 'button';
    if (extra) b.appendChild(el('small', extra));
    b.addEventListener('pointerdown', function (e) { e.preventDefault(); });
    b.onclick = function (e) { e.preventDefault(); input.value = code; drop.hidden = true; input.blur(); if (run) run(); };
    drop.appendChild(b);
  };
  var show = function () {
    var q = input.value.trim();
    drop.textContent = '';
    clearTimeout(timer);
    var found = q ? matches(q).slice(0, 8) : [];
    found.forEach(function (c) { option(c[0], c[1], TYPES[c[2]]); });
    drop.hidden = !found.length;
    if (!found.length && q.length >= 3) timer = setTimeout(function () {
      load('/api/teste-invest/busca?q=' + encodeURIComponent(q)).then(function (r) {
        if (input.value.trim() !== q || document.activeElement !== input) return;
        r.results.forEach(function (x) { option(x[0], x[1], 'fora da base'); });
        if (!r.results.length) drop.appendChild(el('p', 'Nada encontrado.', 'muted'));
        drop.hidden = false;
      }).catch(function () {});
    }, 500);
  };
  input.addEventListener('input', show);
  input.addEventListener('focus', function () { input.select(); });
  input.addEventListener('blur', function () { drop.hidden = true; });
}

function catalog() {
  var out = id('rcat'), found = matches(id('cq').value, id('ct').value);
  out.textContent = '';
  out.appendChild(el('p', found.length + ' ativos na base. O que não estiver aqui ainda pode ser digitado pelo código.', 'muted'));
  found.forEach(function (c) {
    var row = el('div', undefined, 'row'), text = el('div'), sim = el('button', 'Simular'), ind = el('button', 'Indicadores');
    text.appendChild(el('strong', c[0]));
    text.appendChild(el('br'));
    text.appendChild(el('small', c[1] + ' · ' + TYPES[c[2]]));
    sim.onclick = function () { id('st').value = c[0]; tab('sim'); runSim(); window.scrollTo(0, 0); };
    ind.onclick = function () { id('it').value = c[0]; tab('ind'); runInd(); window.scrollTo(0, 0); };
    row.appendChild(text);
    row.appendChild(sim);
    row.appendChild(ind);
    out.appendChild(row);
  });
}

function monthly(yearRate) { return Math.pow(1 + yearRate, 1 / 12) - 1; }
// tabela regressiva do imposto de renda em renda fixa
function irRate(months) { var days = months * 30.4; return days <= 180 ? 0.225 : days <= 360 ? 0.2 : days <= 720 ? 0.175 : 0.15; }
function monthList(n) {
  var out = [], d = new Date();
  for (var i = 0; i <= n; i++) out.push(new Date(Date.UTC(d.getFullYear(), d.getMonth() + i, 1)).toISOString().slice(0, 7));
  return out;
}

var bonds = null;
function loadBonds() {
  var out = id('rtes');
  out.textContent = 'Buscando as taxas…';
  Promise.all([load('/api/teste-invest/tesouro'), bcb(433)]).then(function (r) {
    bonds = r[0];
    var select = id('tb');
    select.textContent = '';
    bonds.bonds.forEach(function (b, i) {
      var o = el('option', b[0].replace('Aposentadoria Extra ', '') + ' (' + b[1] + ')');
      o.value = i;
      select.appendChild(o);
    });
    if (r[1]) {
      var last = Object.keys(r[1]).sort().slice(-12), year = last.reduce(function (s, m) { return s * (1 + r[1][m]); }, 1) - 1;
      id('tip').value = nf(year * 100, 2);
    }
    runTes();
  }).catch(function (e) { out.textContent = e.message; });
}
function runTes() {
  if (!bonds) return loadBonds();
  var out = id('rtes'), b = bonds.bonds[Number(id('tb').value)];
  var initial = number(id('ti').value), add = number(id('tm').value), years = number(id('ty').value);
  var selic = number(id('tsel').value) / 100, ipca = number(id('tip').value) / 100;
  if (!(ok(initial) && ok(add) && years > 0 && ok(selic) && ok(ipca)) || initial + add === 0) { out.textContent = 'Confira os valores.'; return; }
  var rate = b[1], fixed = number(rate.split('+').pop().replace('%', '').replace('SELIC', '0')) / 100;
  var isSelic = rate.indexOf('SELIC') === 0, isIpca = rate.indexOf('IPCA') === 0;
  var annual = isSelic ? selic + fixed : isIpca ? (1 + ipca) * (1 + fixed) - 1 : fixed;
  var now = new Date(), due = new Date(b[3] + 'T12:00:00Z');
  var left = (due.getUTCFullYear() - now.getFullYear()) * 12 + due.getUTCMonth() - now.getMonth();
  var n = Math.min(Math.round(years * 12), left);
  if (n < 1) { out.textContent = 'Esse título vence em menos de um mês.'; return; }
  var m = monthly(annual), own = b[4] === 'M', exempt = isSelic ? 10000 : 0;
  var lots = [], custody = 0, total = [], put = [], invested = 0;
  for (var i = 0; i <= n; i++) {
    lots.forEach(function (l) { l.v *= 1 + m; });
    var dep = i === 0 ? initial : i < n ? add : 0;
    if (dep > 0) { lots.push({ at: i, c: dep, v: dep }); invested += dep; }
    var sum = lots.reduce(function (s, l) { return s + l.v; }, 0);
    if (i > 0 && !own) custody += Math.max(sum - exempt, 0) * 0.002 / 12;
    total.push(sum);
    put.push(invested);
  }
  var gross = total[n];
  var ir = lots.reduce(function (s, l) { return s + Math.max(l.v - l.c, 0) * irRate(n - l.at); }, 0);
  var net = gross - ir - custody;
  out.textContent = '';
  out.appendChild(el('p', b[0] + ' · ' + rate + ' ao ano · vence em ' + b[3].split('-').reverse().join('/') + ' · a partir de ' + money(b[2]), 'muted'));
  out.appendChild(el('p', bonds.live ? 'Taxas oficiais do Tesouro Direto de ' + bonds.date.split('-').reverse().join('/') + '.' : 'O site do Tesouro não respondeu ao servidor: usando a cópia das taxas de ' + bonds.date.split('-').reverse().join('/') + '. Confira a taxa do dia antes de decidir.', 'muted'));
  if (n < Math.round(years * 12)) out.appendChild(el('p', 'O título vence antes do prazo pedido, então calculei até o vencimento (' + n + ' meses).', 'muted'));
  if ((initial > 0 && initial < b[2]) || (add > 0 && add < b[2])) out.appendChild(el('p', 'Atenção: há valor abaixo do mínimo deste título.', 'muted'));
  group(out, 'Resultado em ' + n + ' meses', [
    ['Você receberia (líquido)', money(net), 'Valor bruto menos imposto de renda e taxa de custódia.', 'good'],
    ['Você colocou', money(invested), 'Valor inicial mais os aportes.'],
    ['Bruto', money(gross), 'Antes de imposto e taxa.'],
    ['Imposto de renda', money(ir), 'Tabela regressiva: 22,5% até 180 dias, 20% até 1 ano, 17,5% até 2 anos, 15% depois. Só sobre o ganho, aporte por aporte.'],
    ['Custódia B3', own ? 'regra própria' : money(custody), own ? 'Renda+ e Educa+ têm cobrança diferenciada, que este teste não calcula.' : '0,20% ao ano. No Tesouro Selic, só sobre o que passar de R$ 10.000.'],
    ['Em dinheiro de hoje', money(net / Math.pow(1 + ipca, n / 12)), 'O líquido descontada a inflação que você informou: quanto isso compraria hoje.']
  ]);
  out.appendChild(el('h2', 'Evolução (bruto)'));
  lines(out, monthList(n), [{ name: 'Título', color: COLORS[0], values: total }, { name: 'Investido', color: COLORS[4], values: put }]);
  var notes = ['Simulação com a taxa de hoje também nos aportes futuros, e Selic e IPCA constantes.'];
  if (!isSelic) notes.push('Se vender antes do vencimento, o Tesouro recompra pelo preço do dia: este título pode dar mais ou menos que o calculado, inclusive prejuízo.');
  if (b[4] === 'S') notes.push('Este paga juros a cada seis meses. O teste considera tudo reinvestido na mesma taxa, o que na prática não é automático.');
  if (own) notes.push('Este devolve em parcelas mensais depois da data de conversão. O teste mostra só o valor acumulado, como se fosse resgatado de uma vez.');
  notes.forEach(function (t) { out.appendChild(el('p', t, 'muted')); });
}

function runRf() {
  var out = id('rrf');
  var v = number(id('rv').value), n = Math.round(number(id('rn').value)), selic = number(id('rs').value) / 100;
  var cdb = number(id('rc').value) / 100, lci = number(id('rl').value) / 100, tax = number(id('rt').value) / 100;
  if (!(v > 0 && n > 0 && n <= 600 && ok(selic) && ok(cdb) && ok(lci) && tax < 1)) { out.textContent = 'Confira os valores.'; return; }
  var cdi = Math.max(selic - 0.001, 0), day = monthly(cdi), ir = irRate(n);
  var grow = function (m) { return v * Math.pow(1 + m, n) - v; };
  var custody = 0, sum = v, ts = monthly(selic + 0.001);
  for (var i = 0; i < n; i++) { sum *= 1 + ts; custody += Math.max(sum - 10000, 0) * 0.002 / 12; }
  var saving = selic > 0.085 ? 0.005 : monthly(selic * 0.7);
  var rows = [
    ['CDB ' + nf(cdb * 100, 0) + '% do CDI', grow(day * cdb) * (1 - ir)],
    ['LCI/LCA ' + nf(lci * 100, 0) + '% do CDI', grow(day * lci) * (1 - tax)],
    ['Tesouro Selic', (sum - v) * (1 - ir) - custody],
    ['Poupança', grow(saving)]
  ].sort(function (a, b) { return b[1] - a[1]; });
  out.textContent = '';
  group(out, 'Quanto sobra, já sem imposto', rows.map(function (r, i) {
    return [r[0], money(v + r[1]), 'Ganho líquido de ' + money(r[1]) + ' (' + pct(r[1] / v) + ').', i === 0 ? 'good' : ''];
  }));
  if (tax === 0) out.appendChild(el('p', 'Com isenção, a LCI/LCA de ' + nf(lci * 100, 0) + '% do CDI equivale a um CDB de cerca de ' + nf(lci / (1 - ir) * 100, 1) + '% do CDI neste prazo.', 'muted'));
  out.appendChild(el('p', 'CDI considerado 0,1 ponto abaixo da Selic. Poupança sem a TR, o que a deixa um pouco menor que a real. LCI e LCA têm carência, e há proposta em discussão no Congresso para tributá-las: confira a regra atual antes de aplicar. Tesouro e CDB de curto prazo (menos de 30 dias) também pagam IOF, não calculado aqui.', 'muted'));
}

function runMeta() {
  var out = id('rmeta');
  var v0 = number(id('mi').value), add = number(id('mm').value), r = number(id('mr').value) / 100;
  var n = Math.round(number(id('my').value) * 12), goal = number(id('mg').value), ipca = number(id('mp').value) / 100;
  if (!(ok(v0) && ok(add) && ok(r) && n > 0 && n <= 720 && ok(goal) && ok(ipca))) { out.textContent = 'Confira os valores.'; return; }
  var m = monthly(r), v = v0, total = [v0], put = [v0], reached = v0 >= goal ? 0 : -1;
  for (var i = 1; i <= 720; i++) {
    v = v * (1 + m) + add;
    if (i <= n) { total.push(v); put.push(v0 + add * i); }
    if (reached < 0 && v >= goal) reached = i;
  }
  var end = total[n], growth = Math.pow(1 + m, n);
  var needed = Math.max((goal - v0 * growth) / (m > 0 ? (growth - 1) / m : n), 0);
  out.textContent = '';
  group(out, 'Resultado', [
    ['Você teria', money(end), 'Juros compostos sobre o que você já tem e sobre cada depósito. Sem descontar imposto.', end >= goal ? 'good' : 'bad'],
    ['Você colocou', money(put[n])],
    ['Só de juros', money(end - put[n])],
    ['Em dinheiro de hoje', money(end / Math.pow(1 + ipca, n / 12)), 'Descontada a inflação informada.'],
    ['Para a meta no prazo', money(needed) + '/mês', 'Quanto precisaria guardar por mês para chegar na meta nesse prazo.'],
    ['Meta guardando o atual', reached < 0 ? 'mais de 60 anos' : reached === 0 ? 'já tem' : Math.floor(reached / 12) + 'a ' + (reached % 12) + 'm', 'Tempo até a meta mantendo o valor mensal informado.']
  ]);
  out.appendChild(el('h2', 'Evolução'));
  lines(out, monthList(n), [{ name: 'Patrimônio', color: COLORS[0], values: total }, { name: 'Investido', color: COLORS[4], values: put }]);
}

var TABS = ['sim', 'ind', 'tes', 'rf', 'meta', 'cat'];
function tab(name) {
  TABS.forEach(function (t) {
    id(t).hidden = t !== name;
    id('t' + t).className = t === name ? 'on' : '';
  });
}
TABS.forEach(function (t) {
  id('t' + t).onclick = function () {
    tab(t);
    if (t === 'ind' && !id('rind').childNodes.length) runInd();
    if (t === 'tes' && !bonds) loadBonds();
    if (t === 'rf' && !id('rrf').childNodes.length) runRf();
    if (t === 'meta' && !id('rmeta').childNodes.length) runMeta();
    if (t === 'cat' && !id('rcat').childNodes.length) catalog();
  };
});
suggest(id('st'), runSim);
suggest(id('sc'), runSim);
suggest(id('it'), runInd);
id('fsim').onsubmit = function (e) { e.preventDefault(); document.activeElement.blur(); runSim(); };
id('find').onsubmit = function (e) { e.preventDefault(); document.activeElement.blur(); runInd(); };
id('ftes').onsubmit = function (e) { e.preventDefault(); runTes(); };
id('tb').onchange = runTes;
id('frf').onsubmit = function (e) { e.preventDefault(); runRf(); };
id('fmeta').onsubmit = function (e) { e.preventDefault(); runMeta(); };
id('cq').oninput = catalog;
id('ct').onchange = catalog;
runSim();
</script>
</body></html>`;
