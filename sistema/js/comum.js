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
// sempre arredonda pra cima: colchão/acessório termina em 9, base/cama termina em 0 (a soma termina em 9)
const r9 = v => { v = Math.round(v * 100) / 100; return Math.ceil((v + 1) / 10) * 10 - 1; };
const r0 = v => { v = Math.round(v * 100) / 100; return Math.ceil(v / 10) * 10; };
const ajuste = (v, f, arred) => (v ? arred(v * f) : 0);

// calcula uma linha (colchão/produto + base opcional), cada parte com o seu arredondamento
function calcLinha(opcao, linha, arquiteto) {
  const temBase = !!(linha && linha.base_nome);
  const ac = arquiteto ? 1.11 : 1;
  // colchão/acessório terminam em 9; base/cama (preço terminado em 0) arredonda pra 0
  const rc = Number(opcao.preco_18x) % 10 === 0 ? r0 : r9;
  const c18 = arquiteto ? ajuste(Number(opcao.preco_18x), ac, rc) : Number(opcao.preco_18x || 0);
  const cDe = arquiteto ? ajuste(Number(opcao.preco_de || opcao.preco_18x), ac, rc) : Number(opcao.preco_de || opcao.preco_18x || 0);
  const b18 = !temBase ? 0 : (arquiteto ? ajuste(Number(linha.preco_base_18x), ac, r0) : Number(linha.preco_base_18x || 0));
  const bDe = !temBase ? 0 : (arquiteto ? ajuste(Number(linha.preco_base_de || linha.preco_base_18x), ac, r0) : Number(linha.preco_base_de || linha.preco_base_18x || 0));
  // itens extras do conjunto (cabeceira, cama elétrica…): cada um arredonda pelo próprio final (0 ou 9)
  const ex = ((linha && linha.extras) || []).map(x => {
    const v = Number(x.preco_18x || 0), vd = Number(x.preco_de || x.preco_18x || 0), r = v % 10 === 0 ? r0 : r9;
    return { nome: x.nome, r, v18: arquiteto ? ajuste(v, ac, r) : v, vDe: arquiteto ? ajuste(vd, ac, r) : vd };
  });
  const soma = k => ex.reduce((s, e) => s + e[k], 0);
  const total = c18 + b18 + soma('v18');
  const de = cDe + bDe + soma('vDe');
  const parte = f => ajuste(c18, f, rc) + ajuste(b18, f, r0) + ex.reduce((s, e) => s + ajuste(e.v18, f, e.r), 0);
  const p10 = parte(0.95), pix = parte(0.90), gaveta = parte(0.85);
  return {
    colchao: c18, base: b18, extras: ex.map(e => ({ nome: e.nome, valor: e.v18 })), total, de: de > total ? de : null,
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
