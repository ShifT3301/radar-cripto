// Radar Cripto v1: preço em tempo real, gráfico e notícias (sem IA)
const FEEDS = [
  ['cripto', 'CoinDesk', 'https://www.coindesk.com/arc/outboundfeeds/rss/'],
  ['cripto', 'Cointelegraph', 'https://cointelegraph.com/rss'],
  ['cripto', 'The Block', 'https://www.theblock.co/rss.xml'],
  ['economia', 'Federal Reserve', 'https://www.federalreserve.gov/feeds/press_all.xml'],
  ['economia', 'Banco Central', 'https://www.bcb.gov.br/api/feed/sitebcb/sitefeeds/noticias'],
  ['economia', 'InfoMoney', 'https://www.infomoney.com.br/feed/'],
  ['seguranca', 'BleepingComputer', 'https://www.bleepingcomputer.com/feed/'],
  ['seguranca', 'The Hacker News', 'https://feeds.feedburner.com/TheHackersNews'],
  ['seguranca', 'CISA', 'https://www.cisa.gov/cybersecurity-advisories/all.xml'],
];

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
function clean(s = '') {
  const decode = t => t.replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e) => {
    if (e[0] !== '#') return ENT[e.toLowerCase()] ?? m;
    const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    return n <= 0x10ffff ? String.fromCodePoint(n) : m;
  });
  return decode(s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')).replace(/<[^>]+>/g, '').trim();
}

function parse(xml, cat, source) {
  const blocks = xml.match(/<(item|entry)[\s>][\s\S]*?<\/\1>/g) || [];
  return blocks.slice(0, 15).map(b => {
    const tag = n => (b.match(new RegExp(`<${n}(?:\\s[^>]*)?>([\\s\\S]*?)</${n}>`)) || [])[1];
    const link = clean(tag('link')) ||
      clean((b.match(/<link[^>]*rel=["']alternate["'][^>]*href=["']([^"']+)/) ||
             b.match(/<link[^>]*href=["']([^"']+)/) || [])[1]);
    const date = Date.parse(clean(tag('pubDate') || tag('published') || tag('updated') || tag('dc:date'))) || 0;
    return { cat, source, title: clean(tag('title')), link, date };
  }).filter(i => i.title && /^https?:\/\//.test(i.link));
}

async function news() {
  const failed = [];
  const lists = await Promise.all(FEEDS.map(async ([cat, source, url]) => {
    try {
      const r = await fetch(url, {
        headers: { 'user-agent': 'RadarCripto/1.0 (uso pessoal)' },
        cf: { cacheTtl: 1800, cacheEverything: true },
        signal: AbortSignal.timeout(10000),
      });
      if (!r.ok) throw new Error(r.status);
      const items = parse(await r.text(), cat, source);
      if (!items.length) throw new Error('vazio');
      return items;
    } catch (e) {
      failed.push(`${source} (${e.message})`);
      return [];
    }
  }));
  return { items: lists.flat().sort((a, b) => b.date - a.date), failed, at: Date.now() };
}

const HTML = `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Radar Cripto</title>
<style>
body{margin:0 auto;max-width:900px;padding:16px;background:#0e1117;color:#e6e8eb;font:15px system-ui,sans-serif}
h1{font-size:18px;margin:0 0 12px}
.prices{display:flex;gap:10px;flex-wrap:wrap}
.card{flex:1;min-width:150px;background:#171b23;border-radius:10px;padding:12px}
.card b{display:block;font-size:24px;margin:4px 0}
.up{color:#3fcf8e}.down{color:#ff6b6b}
#chart{height:420px;margin:14px 0}
button{background:#171b23;color:inherit;border:0;border-radius:20px;padding:8px 14px;margin:0 4px 8px 0;cursor:pointer}
button.on{background:#f7931a;color:#111}
.n{display:block;background:#171b23;border-radius:10px;padding:12px;margin-bottom:8px;color:inherit;text-decoration:none}
small{color:#8b93a1}
</style></head><body>
<h1>Radar Cripto</h1>
<div class="prices">
<div class="card">BTC/USD (USDT)<b id="BTCUSDT">...</b><span id="cBTCUSDT"></span></div>
<div class="card">BTC/BRL<b id="BTCBRL">...</b><span id="cBTCBRL"></span></div>
</div>
<div id="chart" class="tradingview-widget-container"><div class="tradingview-widget-container__widget" style="height:100%"></div>
<script src="https://s3.tradingview.com/external-embedding/embed-widget-advanced-chart.js" async>
{"autosize":true,"symbol":"BINANCE:BTCUSDT","interval":"60","theme":"dark","locale":"br","timezone":"America/Sao_Paulo"}
</script></div>
<div id="tabs"></div>
<p><small id="status">Carregando notícias...</small></p>
<div id="list"></div>
<script>
const $ = id => document.getElementById(id);
function connect(){
  const ws = new WebSocket('wss://data-stream.binance.vision/stream?streams=btcusdt@ticker/btcbrl@ticker');
  ws.onmessage = e => {
    const d = JSON.parse(e.data).data, pct = Number(d.P);
    $(d.s).textContent = Number(d.c).toLocaleString('pt-BR',{style:'currency',currency:d.s==='BTCBRL'?'BRL':'USD'});
    $('c'+d.s).textContent = (pct>=0?'+':'') + pct.toFixed(2) + '% em 24h';
    $('c'+d.s).className = pct>=0?'up':'down';
  };
  ws.onclose = () => setTimeout(connect, 3000);
}
connect();

const TABS = {todas:'Todas',cripto:'Cripto',economia:'Economia',seguranca:'Segurança'};
let tab = 'todas', items = [];
function render(){
  $('tabs').replaceChildren(...Object.entries(TABS).map(([k,v])=>{
    const b = document.createElement('button');
    b.textContent = v; b.className = k===tab?'on':''; b.onclick = ()=>{tab=k;render()};
    return b;
  }));
  $('list').replaceChildren(...items.filter(i=>tab==='todas'||i.cat===tab).slice(0,60).map(i=>{
    const a = document.createElement('a'), s = document.createElement('small'), t = document.createElement('div');
    a.className='n'; a.href=i.link; a.target='_blank'; a.rel='noopener';
    s.textContent = i.source + (i.date ? ' · ' + new Date(i.date).toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'}) : '');
    t.textContent = i.title;
    a.append(s,t); return a;
  }));
}
async function load(){
  try{
    const d = await (await fetch('/api/news')).json();
    items = d.items; render();
    $('status').textContent = 'Atualizado às ' + new Date(d.at).toLocaleTimeString('pt-BR') +
      (d.failed.length ? ' · Fontes com falha: ' + d.failed.join(', ') : '');
  }catch(e){ $('status').textContent = 'Não consegui carregar as notícias.'; }
}
render(); load(); setInterval(load, 30*60*1000);
</script></body></html>`;

export default {
  async fetch(req) {
    if (new URL(req.url).pathname === '/api/news') return Response.json(await news());
    return new Response(HTML, { headers: { 'content-type': 'text/html;charset=utf-8' } });
  },
};
