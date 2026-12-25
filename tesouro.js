// Taxas do Tesouro Direto: tenta o JSON oficial; se o site recusar o servidor, usa a cópia abaixo, com a data dela.
const URL_OFICIAL = 'https://www.tesourodireto.com.br/o/rentabilidade/investir';
// [nome, taxa de compra, investimento mínimo, vencimento, U pagamento único / S juros semestrais / M renda mensal]
const COPIA = { date: '2026-12-23', live: false, bonds: [
  ["Tesouro Selic 2031", "SELIC + 0,1073%", 205.03, "2031-03-01", "U"],
  ["Tesouro Reserva 2036", "SELIC", 1.0, "2036-01-01", "U"],
  ["Tesouro Prefixado 2029", "13,39%", 7.78, "2029-01-01", "U"],
  ["Tesouro Prefixado 2032", "13,75%", 5.26, "2032-01-01", "U"],
  ["Tesouro Prefixado com Juros Semestrais 2037", "13,86%", 8.53, "2037-01-01", "S"],
  ["Tesouro IPCA+ 2032", "IPCA + 7,37%", 32.26, "2032-08-15", "U"],
  ["Tesouro IPCA+ com Juros Semestrais 2037", "IPCA + 7,30%", 44.16, "2037-05-15", "S"],
  ["Tesouro IPCA+ 2040", "IPCA + 7,19%", 18.74, "2040-08-15", "U"],
  ["Tesouro IPCA+ com Juros Semestrais 2045", "IPCA + 7,18%", 42.97, "2045-05-15", "S"],
  ["Tesouro IPCA+ 2050", "IPCA + 7,15%", 9.49, "2050-08-15", "U"],
  ["Tesouro IPCA+ com Juros Semestrais 2060", "IPCA + 7,17%", 42.34, "2060-08-15", "S"],
  ["Tesouro Renda+ Aposentadoria Extra 2030", "IPCA + 7,23%", 21.09, "2049-12-15", "M"],
  ["Tesouro Renda+ Aposentadoria Extra 2035", "IPCA + 7,19%", 14.99, "2054-12-15", "M"],
  ["Tesouro Renda+ Aposentadoria Extra 2040", "IPCA + 7,14%", 10.72, "2059-12-15", "M"],
  ["Tesouro Renda+ Aposentadoria Extra 2045", "IPCA + 7,13%", 7.63, "2064-12-15", "M"],
  ["Tesouro Renda+ Aposentadoria Extra 2050", "IPCA + 7,13%", 5.41, "2069-12-15", "M"],
  ["Tesouro Renda+ Aposentadoria Extra 2055", "IPCA + 7,14%", 3.83, "2074-12-15", "M"],
  ["Tesouro Renda+ Aposentadoria Extra 2060", "IPCA + 7,16%", 2.7, "2079-12-15", "M"],
  ["Tesouro Renda+ Aposentadoria Extra 2065", "IPCA + 7,16%", 1.91, "2084-12-15", "M"],
  ["Tesouro Educa+ 2027", "IPCA + 6,92%", 40.87, "2031-12-15", "M"],
  ["Tesouro Educa+ 2028", "IPCA + 7,12%", 38, "2032-12-15", "M"],
  ["Tesouro Educa+ 2029", "IPCA + 7,23%", 35.33, "2033-12-15", "M"],
  ["Tesouro Educa+ 2030", "IPCA + 7,30%", 32.84, "2034-12-15", "M"],
  ["Tesouro Educa+ 2031", "IPCA + 7,34%", 30.54, "2035-12-15", "M"],
  ["Tesouro Educa+ 2032", "IPCA + 7,36%", 28.43, "2036-12-15", "M"],
  ["Tesouro Educa+ 2033", "IPCA + 7,35%", 26.51, "2037-12-15", "M"],
  ["Tesouro Educa+ 2034", "IPCA + 7,33%", 24.75, "2038-12-15", "M"],
  ["Tesouro Educa+ 2035", "IPCA + 7,30%", 23.14, "2039-12-15", "M"],
  ["Tesouro Educa+ 2036", "IPCA + 7,27%", 21.64, "2040-12-15", "M"],
  ["Tesouro Educa+ 2037", "IPCA + 7,24%", 20.25, "2041-12-15", "M"],
  ["Tesouro Educa+ 2038", "IPCA + 7,21%", 18.96, "2042-12-15", "M"],
  ["Tesouro Educa+ 2039", "IPCA + 7,19%", 17.74, "2043-12-15", "M"],
  ["Tesouro Educa+ 2040", "IPCA + 7,18%", 16.57, "2044-12-15", "M"],
  ["Tesouro Educa+ 2041", "IPCA + 7,17%", 15.49, "2045-12-15", "M"],
  ["Tesouro Educa+ 2042", "IPCA + 7,16%", 14.49, "2046-12-15", "M"],
  ["Tesouro Educa+ 2043", "IPCA + 7,16%", 13.53, "2047-12-15", "M"],
  ["Tesouro Educa+ 2044", "IPCA + 7,15%", 12.65, "2048-12-15", "M"],
] };

export async function tesouro() {
  try {
    const r = await fetch(URL_OFICIAL, { headers: { 'user-agent': 'Mozilla/5.0', accept: 'application/json' }, cf: { cacheTtl: 3600, cacheEverything: true } });
    if (!r.ok) throw new Error();
    const data = await r.json();
    const all = [...data.TesouroLegado, ...(data.Tesouro24x7 || [])];
    const bonds = all.filter(b => b.investmentProfitabilityIndexerName && b.investmentBondMinimumValue > 0)
      .map(b => [b.treasuryBondName, b.investmentProfitabilityIndexerName, b.investmentBondMinimumValue, b.maturityDate.slice(0, 10), b.typeReceiptInterest]);
    if (!bonds.length) throw new Error();
    return { date: data.TesouroLegado[0].lastMarketPricingDate.slice(0, 10), live: true, bonds };
  } catch {
    return COPIA;
  }
}
