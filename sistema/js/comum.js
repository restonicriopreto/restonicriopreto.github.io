// ===== Restonic Rio Preto – funções comuns (sistema e página do cliente) =====
const SUPABASE_URL = 'https://mveavzfakdloidewlxox.supabase.co';
const SUPABASE_ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im12ZWF2emZha2Rsb2lkZXdseG94Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY2ODUwODAsImV4cCI6MjExMjI2MTA4MH0.7Kc_41da1_vNdDMSQmpYe-X99pr8AYQ9sSN2yuC1Ebc';
const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON);

const MEDIDAS = {
  'Solteiro': '88x188', 'Solt. Americano': '96x203', 'Solt. Especial': '98x198', 'Casal': '138x188',
  'Viúva': '128x188', 'Queen': '158x198', 'King': '193x203', 'Único': ''
};
const ORDEM_MEDIDAS = ['Solteiro', 'Solt. Americano', 'Solt. Especial', 'Casal', 'Viúva', 'Queen', 'King', 'Único'];
const medidaTxt = m => !m || m === 'Único' ? '' : (MEDIDAS[m] ? `${m} ${MEDIDAS[m]}` : m);

// ---------- regras de preço da loja ----------
// sempre arredonda pra cima: colchão/acessório termina em 9, base/cama termina em 0 (a soma termina em 9)
const r9 = v => { v = Math.round(v * 100) / 100; return Math.ceil((v + 1) / 10) * 10 - 1; };
const r0 = v => { v = Math.round(v * 100) / 100; return Math.ceil(v / 10) * 10; };
const ajuste = (v, f, arred) => (v ? arred(v * f) : 0);
// faixas de pagamento: 18x cheio; 12x −4%; 10x −5%; 6x −7%; 4x −8%; PIX (e débito/crédito 1x) −10%
const FAIXAS = [{ k: '18x', n: 18, f: 1, rot: '18x' }, { k: '12x', n: 12, f: 0.96, rot: '12x' }, { k: '10x', n: 10, f: 0.95, rot: '10x' },
  { k: '6x', n: 6, f: 0.93, rot: '6x' }, { k: '4x', n: 4, f: 0.92, rot: '4x' }, { k: 'pix', n: 1, f: 0.90, rot: 'PIX' },
  { k: 'pixg', n: 1, f: 0.85, rot: 'PIX 15%' }]; // pixg = PIX com o desconto gaveta (−15%), só vai ao cliente se marcado
const ehPix = x => !!x && (x.k === 'pix' || x.k === 'pixg');
const FX_PADRAO = ['18x', '10x', 'pix'];
// entrada no PIX + resto em 18x: a entrada vale com o desconto do PIX (cobre entrada/0,9 da tabela); o resto fica no preço de tabela
// fator da política pelo nº de parcelas: 18x tabela · 12x −4% · 10x −5% · 6x −7% · 4x −8% · à vista −10%
function fatorParcelas(n) { n = Number(n) || 18; return n <= 1 ? 0.90 : n <= 4 ? 0.92 : n <= 6 ? 0.93 : n <= 10 ? 0.95 : n <= 12 ? 0.96 : 1; }
// lista de condições com entrada do orçamento ([{ v: entrada, n: parcelas }]); aceita o formato antigo (uma entrada só)
function entradasDe(o) {
  if (Array.isArray(o.entradas) && o.entradas.length) return o.entradas.filter(e => Number(e.v) > 0).map(e => ({ v: Number(e.v), n: Number(e.n) || 18 }));
  return Number(o.entrada) > 0 ? [{ v: Number(o.entrada), n: Number(o.entrada_parcelas) || 18 }] : [];
}
function calcEntrada(c, entrada, n) {
  const e = Number(entrada) || 0; n = Number(n) || 18;
  if (!e) return null;
  const resto = Math.round((c.total - e / 0.9) * fatorParcelas(n));
  if (resto <= 0) return { invalida: true, entrada: e };
  return { entrada: e, resto, n, parcela: Math.floor(resto / n), pago: e + resto };
}

// calcula uma linha (colchão/produto + base opcional), cada parte com o seu arredondamento
function calcLinha(opcao, linha, arquiteto) {
  const temBase = !!(linha && linha.base_nome);
  const ac = arquiteto ? 1.11 : 1;
  // colchão/acessório terminam em 9; base/cama (preço terminado em 0) arredonda pra 0
  const rc = Number(opcao.preco_18x) % 10 === 0 ? r0 : r9;
  let c18 = arquiteto ? ajuste(Number(opcao.preco_18x), ac, rc) : Number(opcao.preco_18x || 0);
  let cDe = arquiteto ? ajuste(Number(opcao.preco_de || opcao.preco_18x), ac, rc) : Number(opcao.preco_de || opcao.preco_18x || 0);
  let b18 = !temBase ? 0 : (arquiteto ? ajuste(Number(linha.preco_base_18x), ac, r0) : Number(linha.preco_base_18x || 0));
  let bDe = !temBase ? 0 : (arquiteto ? ajuste(Number(linha.preco_base_de || linha.preco_base_18x), ac, r0) : Number(linha.preco_base_de || linha.preco_base_18x || 0));
  // itens extras do conjunto (cabeceira, cama elétrica…): cada um arredonda pelo próprio final (0 ou 9)
  const ex = ((linha && linha.extras) || []).map(x => {
    const v = Number(x.preco_18x || 0), vd = Number(x.preco_de || x.preco_18x || 0), r = v % 10 === 0 ? r0 : r9;
    return { nome: x.nome, r, v18: arquiteto ? ajuste(v, ac, r) : v, vDe: arquiteto ? ajuste(vd, ac, r) : vd };
  });
  // quantidade da opção (ex.: 3 solteiros): multiplica o conjunto todo
  const q = Math.max(1, Number(opcao.qtd) || 1);
  if (q > 1) { c18 *= q; cDe *= q; b18 *= q; bDe *= q; ex.forEach(e => { e.v18 *= q; e.vDe *= q; }); }
  const soma = k => ex.reduce((s, e) => s + e[k], 0);
  const total = c18 + b18 + soma('v18');
  const de = cDe + bDe + soma('vDe');
  const parte = f => ajuste(c18, f, rc) + ajuste(b18, f, r0) + ex.reduce((s, e) => s + ajuste(e.v18, f, e.r), 0);
  const p10 = parte(0.95), pix = parte(0.90), gaveta = parte(0.85);
  return {
    colchao: c18, base: b18, extras: ex.map(e => ({ nome: e.nome, valor: e.v18 })), total, de: de > total ? de : null,
    x18: Math.floor(total / 18), p10, x10: Math.floor(p10 / 10), pix, gaveta,
    faixas: FAIXAS.map(x => { const t = x.f === 1 ? total : parte(x.f); return { ...x, total: t, parcela: Math.floor(t / x.n) }; }),
    // valor de cada peça na forma de pagamento (para o "Separado")
    pecas: f => ({ colchao: ajuste(c18, f, rc), base: ajuste(b18, f, r0), extras: ex.map(e => ({ nome: e.nome, valor: ajuste(e.v18, f, e.r) })) })
  };
}
// peça do showroom: a linha com desconto adicional só nas peças marcadas (o "De" continua o da peça nova)
// l.showroom = { pct, c (colchão/produto), b (base), x: [índices dos extras], qtd (peças disponíveis) }
function linhaShowroom(op, l) {
  const s = l && l.showroom; if (!s || !(s.c || (s.b && l.base_nome) || (s.x || []).length)) return null;
  const f = 1 - (Number(s.pct) || 0) / 100, arr = v => (Number(v) % 10 === 0 ? r0 : r9);
  const q0 = Math.max(1, Number(op.qtd) || 1), q = Math.max(1, Math.min(q0, Number(s.qtd) || 1));
  const op2 = { ...op, qtd: q, preco_de: op.preco_de || op.preco_18x };
  if (s.c) op2.preco_18x = ajuste(Number(op.preco_18x), f, arr(op.preco_18x));
  const l2 = { ...l, preco_base_de: l.preco_base_de || l.preco_base_18x,
    extras: (l.extras || []).map((x, k) => (s.x || []).includes(k) ? { ...x, preco_de: x.preco_de || x.preco_18x, preco_18x: ajuste(Number(x.preco_18x), f, arr(x.preco_18x)) } : { ...x, preco_de: x.preco_de || x.preco_18x }) };
  if (s.b && l.base_nome) l2.preco_base_18x = ajuste(Number(l.preco_base_18x), f, r0);
  return { op: op2, l: l2, qtd: q, menos: q < q0 };
}
// forma principal (a primeira marcada) e o rótulo dela, para mostrar o "Separado"
function formaPrincipal(faixas) { return FAIXAS.find(x => (faixas || FX_PADRAO).includes(x.k)) || FAIXAS[0]; }
function rotForma(x) { return ehPix(x) ? 'no PIX' : 'em ' + x.n + 'x'; }
// "Rio Preto", "RP", "SJRP", "S. J. do Rio Preto" viram o nome oficial
function normCidade(c) {
  const t = String(c || '').trim();
  return /^(s\.?\s*j\.?\s*(do\s*)?r\.?\s*p\.?|s\.?\s*j\.?\s*(do\s*)?rio\s*preto|sjrp|rp|(s(ã|a)o\s*jos(é|e)\s*(do\s*)?)?rio\s*preto)$/i.test(t) ? 'São José do Rio Preto' : t;
}

const brl = v => (v == null || isNaN(v)) ? '' : 'R$ ' + Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: 0 });
const num = v => Number(v).toLocaleString('pt-BR', { maximumFractionDigits: 0 });
const fmtData = d => { if (!d) return ''; const [y, m, dd] = String(d).slice(0, 10).split('-'); return `${dd}/${m}/${y}`; };
const fmtDataCurta = d => fmtData(d).slice(0, 5);
const hojeISO = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10); // horário de Brasília
const somaDias = (iso, n) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const soDigitos = s => String(s || '').replace(/\D/g, '');
// CPF/CNPJ: confere os dígitos verificadores
function cpfValido(s) { const d = soDigitos(s); if (d.length !== 11 || /^(\d)\1+$/.test(d)) return false;
  const dv = n => { let t = 0; for (let i = 0; i < n; i++) t += Number(d[i]) * (n + 1 - i); const r = (t * 10) % 11; return r === 10 ? 0 : r; };
  return dv(9) === Number(d[9]) && dv(10) === Number(d[10]); }
function cnpjValido(s) { const d = soDigitos(s); if (d.length !== 14 || /^(\d)\1+$/.test(d)) return false;
  const dv = n => { const p = n === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]; let t = 0; for (let i = 0; i < n; i++) t += Number(d[i]) * p[i]; const r = t % 11; return r < 2 ? 0 : 11 - r; };
  return dv(12) === Number(d[12]) && dv(13) === Number(d[13]); }
const docValido = s => cpfValido(s) || cnpjValido(s);
// máscaras: aceita só números e formata ao sair do campo
const fmtTel = s => { let d = soDigitos(s); if (d.length > 11 && d.startsWith('55')) d = d.slice(2); return d.length === 11 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}` : d.length === 10 ? `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}` : String(s || '').trim(); };
const fmtCep = s => { const d = soDigitos(s); return d.length === 8 ? `${d.slice(0, 5)}-${d.slice(5)}` : String(s || '').trim(); };
const fmtCpf = s => { const d = soDigitos(s); return d.length === 11 ? `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}` : d.length === 14 ? `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}` : String(s || '').trim(); };

function foneWA(tel) {
  let d = soDigitos(tel);
  if (d.length === 10 || d.length === 11) d = '55' + d;
  return d;
}
function linkWA(tel, texto) {
  const fone = foneWA(tel);
  const t = encodeURIComponent(texto || '');
  const celular = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
  if (!celular && waApp()) return `whatsapp://send?phone=${fone}&text=${t}`; // aplicativo do WhatsApp instalado neste PC
  return celular ? `https://wa.me/${fone}?text=${t}` : `https://web.whatsapp.com/send?phone=${fone}&text=${t}`;
}
// WhatsApp neste computador: 'app' (aplicativo do Windows) ou WhatsApp Web (padrão). Fica guardado só neste PC.
function waApp() { try { return localStorage.getItem('wa_modo') === 'app'; } catch (e) { return false; } }
function waModo(m) { try { localStorage.setItem('wa_modo', m); } catch (e) {} }
// link do aplicativo abre direto no WhatsApp, sem aba em branco
(function () { const wo = window.open; window.open = function (u, ...r) { if (typeof u === 'string' && u.startsWith('whatsapp:')) { location.href = u; return window; } return wo.call(window, u, ...r); }; })();
function urlCliente(token) {
  // link curto: 12 primeiros caracteres do código (impossível de adivinhar)
  return `${location.origin}/orcamento/?t=${String(token).replace(/-/g, '').slice(0, 12)}`;
}
// lista de escolha que filtra enquanto digita (no lugar do datalist do navegador, que é ruim)
function listaBusca(inp, itens, onPick) {
  if (!inp) return;
  if (!document.getElementById('lbxCss')) document.head.insertAdjacentHTML('beforeend', `<style id="lbxCss">.lbx{position:absolute;left:0;right:0;top:100%;z-index:60;background:#fff;border:1px solid #d5dbe6;border-radius:8px;box-shadow:0 8px 22px rgba(20,30,60,.16);max-height:260px;overflow:auto;margin-top:3px}.lbi{padding:9px 12px;cursor:pointer;font-size:14px;color:#1c2333;line-height:1.3}.lbi.on,.lbi:hover{background:#eef2fa}.lbi.novo{color:#16295a;border-top:1px solid #edf0f5}.lbi mark{background:none;color:#16295a;font-weight:700}</style>`);
  const norm = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  inp.removeAttribute('list'); inp.setAttribute('autocomplete', 'off');
  const box = document.createElement('div'); box.className = 'lbx'; box.style.display = 'none';
  inp.parentNode.style.position = 'relative'; inp.insertAdjacentElement('afterend', box);
  let sel = 0, vis = [];
  const fechar = () => { box.style.display = 'none'; };
  const marcar = (t, q) => { const i = norm(t).indexOf(q); return !q || i < 0 ? esc(t) : esc(t.slice(0, i)) + '<mark>' + esc(t.slice(i, i + q.length)) + '</mark>' + esc(t.slice(i + q.length)); };
  const abrir = () => {
    const q = norm(inp.value).trim(), todos = [...new Set((typeof itens === 'function' ? itens() : itens).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
    vis = (q ? todos.filter(t => norm(t).includes(q)).sort((a, b) => norm(a).indexOf(q) - norm(b).indexOf(q)) : todos).slice(0, 40);
    const exato = todos.some(t => norm(t) === q);
    if (sel >= vis.length) sel = Math.max(0, vis.length - 1);
    const html = vis.map((t, k) => `<div class="lbi${k === sel ? ' on' : ''}" data-k="${k}">${marcar(t, q)}</div>`).join('') + (q && !exato ? `<div class="lbi novo" data-novo="1">+ Novo: <b>${esc(inp.value.trim())}</b></div>` : '');
    if (!html) return fechar();
    box.innerHTML = html; box.style.display = 'block';
    box.querySelectorAll('.lbi').forEach(d => d.onmousedown = e => { e.preventDefault(); escolher(d.dataset.novo ? inp.value.trim() : vis[Number(d.dataset.k)]); });
    const on = box.querySelector('.lbi.on'); if (on) on.scrollIntoView({ block: 'nearest' });
  };
  const escolher = t => { inp.value = t; fechar(); inp.dispatchEvent(new Event('input', { bubbles: true })); inp.dispatchEvent(new Event('change', { bubbles: true })); if (onPick) onPick(t); };
  inp.addEventListener('input', e => { if (e.isTrusted) { sel = 0; abrir(); } });
  inp.addEventListener('focus', () => { sel = 0; abrir(); });
  inp.addEventListener('click', () => { if (box.style.display === 'none') abrir(); });
  inp.addEventListener('blur', () => setTimeout(fechar, 150));
  inp.addEventListener('keydown', e => {
    if (box.style.display === 'none') return;
    if (e.key === 'ArrowDown') { sel = Math.min(sel + 1, vis.length - 1); abrir(); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { sel = Math.max(sel - 1, 0); abrir(); e.preventDefault(); }
    else if (e.key === 'Enter') { if (vis[sel]) { escolher(vis[sel]); e.preventDefault(); } }
    else if (e.key === 'Escape') { fechar(); e.stopPropagation(); }
  });
}
