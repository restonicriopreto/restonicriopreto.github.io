// ===== Restonic Rio Preto – funções comuns (sistema e página do cliente) =====
const SUPABASE_URL = 'https://mveavzfakdloidewlxox.supabase.co';
const SUPABASE_ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im12ZWF2emZha2Rsb2lkZXdseG94Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY2ODUwODAsImV4cCI6MjExMjI2MTA4MH0.7Kc_41da1_vNdDMSQmpYe-X99pr8AYQ9sSN2yuC1Ebc';
const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON);

const MEDIDAS = {
  'Solteiro': '88x188', 'Solt. Americano': '96x203', 'Casal': '138x188',
  'Viúva': '128x188', 'Queen': '158x198', 'King': '193x203', 'Único': ''
};
const ORDEM_MEDIDAS = ['Solteiro', 'Solt. Americano', 'Casal', 'Viúva', 'Queen', 'King', 'Único'];
const medidaTxt = m => !m || m === 'Único' ? '' : (MEDIDAS[m] ? `${m} ${MEDIDAS[m]}` : m);

// ---------- regras de preço da loja ----------
// arredonda SEMPRE pra cima, terminando em 9 (8.444,55 -> 8.449 | 8.000,10 -> 8.009)
const r9 = v => { v = Math.round(v * 100) / 100; return Math.ceil((v + 1) / 10) * 10 - 1; };
const comArq = (p, arq) => (p && arq ? r9(p * 1.11) : (p || 0));

// calcula uma linha (colchão/produto + base opcional)
function calcLinha(opcao, linha, arquiteto) {
  const c18 = comArq(Number(opcao.preco_18x), arquiteto);
  const cDe = comArq(Number(opcao.preco_de || opcao.preco_18x), arquiteto);
  const b18 = linha && linha.base_nome ? comArq(Number(linha.preco_base_18x), arquiteto) : 0;
  const bDe = linha && linha.base_nome ? comArq(Number(linha.preco_base_de || linha.preco_base_18x), arquiteto) : 0;
  const total = c18 + b18;
  const de = cDe + bDe;
  const p10 = r9(total * 0.95), pix = r9(total * 0.90), gaveta = r9(total * 0.85);
  return {
    colchao: c18, base: b18, total, de: de > total ? de : null,
    x18: Math.floor(total / 18), p10, x10: Math.floor(p10 / 10), pix, gaveta
  };
}

const brl = v => (v == null || isNaN(v)) ? '' : 'R$ ' + Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: 0 });
const num = v => Number(v).toLocaleString('pt-BR', { maximumFractionDigits: 0 });
const fmtData = d => { if (!d) return ''; const [y, m, dd] = String(d).slice(0, 10).split('-'); return `${dd}/${m}/${y}`; };
const fmtDataCurta = d => fmtData(d).slice(0, 5);
const hojeISO = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10); // horário de Brasília
const somaDias = (iso, n) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const soDigitos = s => String(s || '').replace(/\D/g, '');

function foneWA(tel) {
  let d = soDigitos(tel);
  if (d.length === 10 || d.length === 11) d = '55' + d;
  return d;
}
function linkWA(tel, texto) {
  const fone = foneWA(tel);
  const t = encodeURIComponent(texto || '');
  const celular = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
  return celular ? `https://wa.me/${fone}?text=${t}` : `https://web.whatsapp.com/send?phone=${fone}&text=${t}`;
}
function urlCliente(token) {
  return `${location.origin}/orcamento/?t=${token}`;
}
