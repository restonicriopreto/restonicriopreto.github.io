// ===== Restonic Rio Preto – Sistema da Loja (Fase 1: catálogo, orçamentos, oportunidades) =====
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];

// ===== campos de data: digita só os números (081226 → 08/12/2026; 0812 → ano atual); o calendário fica no 📅 =====
// todo <input type="date"> vira texto com máscara, mas continua devolvendo a data no formato do sistema (aaaa-mm-dd)
const VAL = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
function lerDataBR(txt, final) {
  const d = String(txt || '').replace(/\D/g, ''); const ano = new Date().getFullYear();
  let dd, mm, aa;
  if (d.length === 8) { dd = d.slice(0, 2); mm = d.slice(2, 4); aa = d.slice(4); }
  else if (final && d.length === 6) { dd = d.slice(0, 2); mm = d.slice(2, 4); aa = '20' + d.slice(4); }
  else if (final && d.length === 4) { dd = d.slice(0, 2); mm = d.slice(2, 4); aa = String(ano); }
  else return null;
  const iso = `${aa}-${mm}-${dd}`, dt = new Date(iso + 'T12:00:00');
  if (isNaN(dt) || dt.toISOString().slice(0, 10) !== iso || Number(aa) < 2000 || Number(aa) > 2100) return null;
  return iso;
}
function campoData(inp) {
  if (inp.dataset.dbr) return; inp.dataset.dbr = '1';
  let iso = VAL.get.call(inp) || '';
  inp.type = 'text'; inp.inputMode = 'numeric'; inp.placeholder = 'dd/mm/aaaa'; inp.autocomplete = 'off'; inp.maxLength = 10;
  const mostra = v => VAL.set.call(inp, v ? v.split('-').reverse().join('/') : '');
  Object.defineProperty(inp, 'value', { get: () => iso, set: v => { iso = v || ''; mostra(iso); }, configurable: true });
  mostra(iso);
  inp.addEventListener('input', () => { // máscara enquanto digita
    let d = VAL.get.call(inp).replace(/\D/g, '').slice(0, 8);
    VAL.set.call(inp, d.length > 4 ? `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}` : d.length > 2 ? `${d.slice(0, 2)}/${d.slice(2)}` : d);
    iso = lerDataBR(d, false) || ''; inp.style.borderColor = '';
  }, true);
  inp.addEventListener('change', () => { // ao sair do campo: completa o ano e confere
    const t = VAL.get.call(inp); if (!t.trim()) { iso = ''; return; }
    const r = lerDataBR(t, true); if (r) { iso = r; mostra(r); inp.style.borderColor = ''; } else { iso = ''; inp.style.borderColor = '#c0392b'; toast('Data inválida: digite dia, mês e ano (ex.: 081226)', true); }
  }, true);
  // calendário opcional
  const cal = document.createElement('input'); cal.type = 'date'; cal.dataset.dbr = 'cal'; cal.tabIndex = -1; cal.style.cssText = 'position:absolute;opacity:0;width:0;height:0;border:0;padding:0';
  const bt = document.createElement('button'); bt.type = 'button'; bt.textContent = '📅'; bt.title = 'Abrir calendário'; bt.className = 'btn lnk peq'; bt.style.cssText = 'padding:2px 4px;margin-left:-34px;position:relative;z-index:1';
  bt.onclick = () => { VAL.set.call(cal, iso); try { cal.showPicker(); } catch (e) { cal.focus(); } };
  cal.onchange = () => { iso = VAL.get.call(cal); mostra(iso); inp.dispatchEvent(new Event('input', { bubbles: true })); inp.dispatchEvent(new Event('change', { bubbles: true })); };
  const w = document.createElement('span'); w.style.cssText = `position:relative;align-items:center;display:${inp.style.width === 'auto' ? 'inline-flex' : 'flex'}`;
  inp.replaceWith(w); w.append(inp, bt, cal); inp.style.paddingRight = '34px'; if (inp.style.width !== 'auto') inp.style.width = '100%';
}
new MutationObserver(() => document.querySelectorAll('input[type="date"]:not([data-dbr])').forEach(campoData)).observe(document.documentElement, { childList: true, subtree: true });
// janela de confirmação com data (status rápidos: chegou, entregue, recebi, paguei)
function confirmarData(titulo, texto, dia) {
  return new Promise(ok => {
    const m = document.createElement('div'); m.className = 'modal'; document.body.appendChild(m);
    const sair = v => { m.remove(); ok(v); }; m.__fechar = () => sair(null);
    m.innerHTML = `<div class="painel" style="max-width:420px"><h2 style="margin:0 0 8px">${titulo}</h2>${texto ? `<p class="small">${texto}</p>` : ''}
      <label class="l">Data</label><input type="date" class="in" id="cfDia" value="${dia || hojeISO()}">
      <p class="small muted" style="margin-top:6px">Fica registrado: ${esc(S.perfil?.nome || '')}</p>
      <div class="row" style="margin-top:12px"><button class="btn sec" data-n>Cancelar</button><span class="sp"></span><button class="btn" data-s>✔ Confirmar</button></div></div>`;
    $('[data-n]', m).onclick = () => sair(null);
    $('[data-s]', m).onclick = () => { const v = $('#cfDia', m).value; if (!v) return toast('Informe a data', true); sair(v); };
  });
}
const raiz = $('#raiz');

const S = { perfil: null, produtos: [], videos: [], config: {}, carregado: false };
const STATUS = ['Pesquisando', 'Concorrência', 'Adiou', 'Sem resposta', 'Venda Efetuada', 'Desistência'];
const FECHADOS = ['Venda Efetuada', 'Desistência'];
const stClasse = s => ({ 'Venda Efetuada': 'v', 'Desistência': 'd', 'Adiou': 'a', 'Concorrência': 'c' }[s] || '');

function toast(msg, erro) {
  const t = document.createElement('div');
  t.className = 'toast' + (erro ? ' erro' : '');
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), erro ? 5000 : 2600);
}
function falhou(e) { console.error(e); toast('Erro: ' + (e?.message || e), true); }

// ================= LOGIN =================
async function iniciar() {
  const hash = location.hash;
  // link de convite / recuperação de senha
  if (/type=(invite|recovery)/.test(hash) || /type=(invite|recovery)/.test(location.search)) {
    await new Promise(r => setTimeout(r, 600));
    return telaCriarSenha();
  }
  const { data } = await sb.auth.getSession();
  if (!data.session) return telaLogin();
  await carregarBase(data.session.user);
  try { await quIniciar(data.session.user); } catch (e) { console.warn(e); }
  window.addEventListener('hashchange', rotear);
  rotear();
}

// mostrar/esconder a senha enquanto digita (olho em traço, preto e branco)
const OLHO_A = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>', OLHO_F = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/><path d="M3 3l18 18"/></svg>';
function olhoSenha(el) {
  $$('input[type=password]', el).forEach(i => { const w = document.createElement('div'); w.style.cssText = 'position:relative'; i.parentNode.insertBefore(w, i); w.appendChild(i); i.style.paddingRight = '44px';
    const b = document.createElement('button'); b.type = 'button'; b.innerHTML = OLHO_A; b.title = 'Mostrar a senha'; b.style.cssText = 'position:absolute;right:6px;top:50%;transform:translateY(-50%);border:0;background:none;cursor:pointer;padding:4px;color:#5d6780;display:flex';
    b.onclick = () => { const v = i.type === 'password'; i.type = v ? 'text' : 'password'; b.innerHTML = v ? OLHO_F : OLHO_A; b.title = v ? 'Esconder a senha' : 'Mostrar a senha'; i.focus(); }; w.appendChild(b); });
}
function telaLogin(msg) {
  raiz.innerHTML = `<div class="login"><form class="card" id="fl" method="post" action="javascript:void(0)">
    <div class="logo">RESTONIC<small>RIO PRETO · SISTEMA DA LOJA</small></div>
    ${msg ? `<p class="small" style="margin-bottom:10px;color:#16803f">${esc(msg)}</p>` : ''}
    <label class="l">E-mail</label><input class="in" type="email" name="email" required autocomplete="username">
    <label class="l" style="margin-top:10px">Senha</label><input class="in" type="password" name="senha" required autocomplete="current-password">
    <button class="btn" style="width:100%;margin-top:16px">Entrar</button>
    <button type="button" class="btn lnk" id="esq" style="width:100%;margin-top:8px">Esqueci a senha</button>
  </form></div>`;
  olhoSenha($('#fl'));
  $('#fl').onsubmit = async e => {
    e.preventDefault();
    const f = e.target;
    const { error } = await sb.auth.signInWithPassword({ email: f.email.value.trim(), password: f.senha.value });
    if (error) return toast('E-mail ou senha incorretos', true);
    location.hash = '#hoje'; location.reload();
  };
  $('#esq').onclick = async () => {
    const email = $('#fl').email.value.trim();
    if (!email) return toast('Digite seu e-mail primeiro', true);
    const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.href.replace(/#.*$/, '') });
    if (error) return falhou(error);
    toast('Enviamos um link para criar nova senha no seu e-mail');
  };
}

function telaCriarSenha() {
  raiz.innerHTML = `<div class="login"><form method="post" action="javascript:void(0)" class="card" id="fs">
    <div class="logo">RESTONIC<small>RIO PRETO · SISTEMA DA LOJA</small></div>
    <p class="small muted" style="margin-bottom:12px">Crie sua senha de acesso (mínimo 8 caracteres).</p>
    <label class="l">Nova senha</label><input class="in" type="password" name="s1" minlength="8" required autocomplete="new-password">
    <label class="l" style="margin-top:10px">Repita a senha</label><input class="in" type="password" name="s2" minlength="8" required autocomplete="new-password">
    <button class="btn" style="width:100%;margin-top:16px">Salvar senha e entrar</button>
  </form></div>`;
  olhoSenha($('#fs'));
  $('#fs').onsubmit = async e => {
    e.preventDefault();
    const f = e.target;
    if (f.s1.value !== f.s2.value) return toast('As senhas não são iguais', true);
    const { error } = await sb.auth.updateUser({ password: f.s1.value });
    if (error) return falhou(error);
    location.href = location.pathname + '#hoje';
    location.reload();
  };
}

async function carregarBase(user) {
  const [pf, pr, vd, cf, aq] = await Promise.all([
    sb.from('perfis').select('*').eq('id', user.id).maybeSingle(),
    sb.from('produtos').select('*, produto_precos(*)').order('ordem'),
    sb.from('videos').select('*').order('id'),
    sb.from('config').select('*'),
    sb.from('arquitetos').select('id, nome').order('nome')
  ]);
  S.perfil = pf.data || { id: user.id, nome: user.email.split('@')[0] };
  S.produtos = (pr.data || []).map(prepProduto);
  S.videos = vd.data || [];
  S.arquitetos = aq.data || [];
  S.config = Object.fromEntries((cf.data || []).map(c => [c.chave, c.valor]));
}
// preços por tecido: precosT[tecido][medida]; tecs = tecidos/faixas do produto (vazio = preço único)
const nomeInt = id => produto(id)?.nome_int || produto(id)?.nome || '';
const rotLista = p => p.tipo === 'base' ? p.nome_int : (p.nome_lista || p.nome);
function prepProduto(p) {
  const precosT = {};
  (p.produto_precos || []).forEach(x => { const t = x.tecido || ''; (precosT[t] = precosT[t] || {})[x.medida] = x; });
  const tecs = [...new Set([...(p.tecidos || []).filter(t => precosT[t]), ...Object.keys(precosT)])].filter(t => t !== '' || Object.keys(precosT).length === 1);
  const precos = {};
  tecs.forEach(t => Object.entries(precosT[t] || {}).forEach(([m, x]) => { if (!precos[m]) precos[m] = x; }));
  // camas e box: nome interno com o fornecedor depois do nome (orçamento do cliente e nota continuam com o nome normal)
  const nome_int = p.tipo === 'base' && p.fornecedor && !semEsp(p.nome).includes(semEsp(p.fornecedor)) ? `${p.nome} · ${p.fornecedor}` : p.nome;
  return { ...p, nome_int, precosT, tecs: tecs.filter(t => t !== ''), precos };
}
const precoDe = (p, m, t) => (p && ((t && p.precosT[t] && p.precosT[t][m]) || (!p.tecs.length && p.precos[m]))) || null;
const tecPadrao = (p, m, t) => (!p || !p.tecs.length) ? '' : (t && p.precosT[t] && (!m || p.precosT[t][m]) ? t : (p.tecs.find(x => !m || p.precosT[x][m]) || p.tecs[0]));
// vídeos do produto: os marcados no cadastro + os que têm o nome da tecnologia na descrição
// nomes só internos (fornecedor Sergio) não vão para o cliente: pedido e nota
const semInterno = t => String(t || '').replace(/\bS[EÉ]RGI[OÓ]?\b\s*(—|-|·)?\s*/gi, '').replace(/\s{2,}/g, ' ').trim();
const semEsp = s => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
// automático: vídeo de tecnologia pelo título na descrição; vídeo Restonic pelas palavras-chave (coluna chaves)
const videosAuto = p => { const tx = semEsp((p.descricao || '') + ' ' + p.nome);
  return S.videos.filter(v => (v.uso === 'tecnologia' && semEsp(v.titulo).length > 3 && tx.includes(semEsp(v.titulo))) || (v.uso === 'restonic' && (v.chaves || '').split(',').some(k => semEsp(k).length > 3 && tx.includes(semEsp(k))))).map(v => v.id); };
const videosDoProduto = p => [...new Set([...(p.video_ids || []), ...videosAuto(p)])];
const produto = id => S.produtos.find(p => p.id === id);
// versão com/sem USB e LED do mesmo produto (mesma foto)
const USB_LED = ' — COM USB E LED';
const gemea = p => { const n = (p?.nome_lista || '').toUpperCase(); if (!n) return null;
  const alvo = n.endsWith(USB_LED) ? n.slice(0, -USB_LED.length) : n + USB_LED;
  return S.produtos.find(x => x.id !== p.id && (x.nome_lista || '').toUpperCase() === alvo) || null; };
// o que falta no cadastro do produto (foto / descrição)
const falta = p => p.simples ? [] : [!(p.fotos || []).length && 'foto', !p.descricao && 'descrição'].filter(Boolean);
const contaFaltando = () => S.produtos.filter(p => p.ativo && p.tipo !== 'acessorio' && falta(p).length).length;

// ================= ESTRUTURA =================
function moldura(ativo, conteudo) {
  const nm = S.perfil?.nome || '';
  raiz.innerHTML = `<div class="app">
    <aside class="side">
      <div class="logo">RESTONIC<small>RIO PRETO</small></div>
      <nav class="nav">
        <a href="#hoje" class="${ativo === 'hoje' ? 'on' : ''}">Hoje <span class="badge hide" id="bHoje"></span></a>
        <a href="#novo" class="${ativo === 'novo' ? 'on' : ''}">+ Novo orçamento</a>
        <a href="#oportunidades" class="${ativo === 'oport' ? 'on' : ''}">Oportunidades</a>
        <a href="#vendas" class="${ativo === 'vendas' ? 'on' : ''}">Vendas</a>
        <a href="#clientes" class="${ativo === 'clientes' ? 'on' : ''}">Clientes</a>
        <a href="#arquitetos" class="${ativo === 'arquitetos' ? 'on' : ''}">Arquitetos</a>
        <a href="#compras" class="${ativo === 'compras' ? 'on' : ''}">Compras <span class="badge hide" id="bCompras"></span></a>
        <a href="#chegadas" class="${ativo === 'chegadas' ? 'on' : ''}">Chegadas <span class="badge hide" id="bCheg"></span></a>
        <a href="#estoque" class="${ativo === 'estoque' ? 'on' : ''}">Estoque</a>
        <a href="#pagar" class="${ativo === 'pagar' ? 'on' : ''}">Contas a pagar</a>
        <a href="#receber" class="${ativo === 'receber' ? 'on' : ''}">Contas a receber</a>
        <a href="#dre" class="${ativo === 'dre' ? 'on' : ''}">DRE</a>
        <a href="#resumo" class="${ativo === 'resumo' ? 'on' : ''}">Resumo do mês</a>
        <a href="#tv" class="${ativo === 'tv' ? 'on' : ''}">📺 TV da loja</a>
        <a href="#relatorios" class="${ativo === 'rel' ? 'on' : ''}">Relatórios</a>
        <a href="#catalogo" class="${ativo === 'cat' ? 'on' : ''}" title="Produtos sem foto ou descrição">Catálogo ${contaFaltando() ? `<span class="badge">⚠️ ${contaFaltando()}</span>` : ''}</a>
        <a href="#ajustes" class="${ativo === 'aj' ? 'on' : ''}">Ajustes</a>
      </nav>
      <div class="user">${typeof QU !== 'undefined' && QU.compart ? `Usando: <b id="quNome">${esc(nm)}</b> · <button id="quTroca">trocar</button>` : `Logado como <b>${esc(nm)}</b>`}<br><button id="minhaConta">senha e PIN</button> · <button id="sair">Sair</button></div>
    </aside>
    <main class="main" id="main">${conteudo || ''}</main>
  </div>`;
  $('#sair').onclick = async () => { await sb.auth.signOut(); location.hash = ''; location.reload(); };
  atualizarBadge();
  if (window.badgeCompras) badgeCompras();
  if (window.notasACaminho) notasACaminho().then(l => { const b = $('#bCheg'); if (b && l.length) { b.textContent = l.length; b.classList.remove('hide'); } }).catch(() => { });
  return $('#main');
}

// ESC = voltar: fecha janela aberta; senão volta pra tela anterior (pergunta se tiver coisa sem salvar)
window.__sujo = false;
document.addEventListener('input', e => { if (e.target.closest('#main')) window.__sujo = true; }, true);
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape' || e.defaultPrevented) return;
  const modais = $$('.modal');
  if (modais.length) { const md = modais[modais.length - 1]; md.__fechar ? md.__fechar() : md.remove(); return; }
  const drop = $('#drop'); if (drop && !drop.classList.contains('hide')) { drop.classList.add('hide'); return; }
  if (window.__escPreco && window.__escPreco()) return;
  if (!location.hash || location.hash === '#hoje') return;
  if (window.__sujo && !confirm('Voltar sem salvar o que você mudou?')) return;
  window.__voltando = true;
  location.hash = (window.__pilha || []).pop() || '#hoje';
});
window.addEventListener('hashchange', e => {
  if (!window.__voltando) { const ant = new URL(e.oldURL).hash || '#hoje'; (window.__pilha = window.__pilha || []).push(ant); }
  window.__voltando = false;
});

// se publicaram uma versão nova do sistema, recarrega sozinho (ao trocar de tela, nunca no meio de um orçamento)
let __verChecada = 0;
async function checarVersao() {
  if (Date.now() - __verChecada < 60000) return; __verChecada = Date.now();
  try {
    const atual = (document.querySelector('script[src*="app.js"]')?.src.match(/v=(\d+)/) || [])[1];
    const html = await fetch('./index.html?nc=' + Date.now(), { cache: 'no-store' }).then(r => r.text());
    const nova = (html.match(/app\.js\?v=(\d+)/) || [])[1];
    if (atual && nova && nova !== atual) location.replace(location.pathname + '?v=' + nova + location.hash);
  } catch (e) { }
}
async function rotear() {
  window.__sujo = false; checarVersao();
  const h = location.hash || '#hoje';
  try {
    if (h.startsWith('#orc/')) return telaOrcamento(Number(h.split('/')[1]));
    if (h === '#novo') return telaOrcamento(null);
    if (h === '#vendas') return telaVendas();
    if (h.startsWith('#venda/')) return telaVenda(Number(h.split('/')[1]));
    if (h === '#compras') return telaCompras();
    if (h.startsWith('#compra/')) return telaCompra(Number(h.split('/')[1]));
    if (h === '#estoque') return telaEstoque();
    if (h === '#chegadas') return telaChegadas();
    if (h === '#contagem') return telaContagem();
    if (h === '#preco') return telaPreco();
    if (h === '#receber') return telaReceber();
    if (h.startsWith('#produto/')) return telaProduto(Number(h.split('/')[1]));
    if (h === '#clientes') return telaClientes();
    if (h.startsWith('#cliente/')) return telaCliente(Number(h.split('/')[1]));
    if (h === '#arquitetos') return telaArquitetos();
    if (h.startsWith('#arquiteto/')) return telaArquiteto(Number(h.split('/')[1]));
    if (h.startsWith('#nota/')) return telaNota(Number(h.split('/')[1]));
    if (h === '#pagar') return telaPagar();
    if (h === '#dre') return telaDRE();
    if (h === '#relatorios') return telaRelatorios();
    if (h === '#resumo') return telaResumo();
    if (h === '#tv') return telaTV();
    if (h === '#oportunidades') return telaOportunidades();
    if (h === '#catalogo') return telaCatalogo();
    if (h === '#ajustes') return telaAjustes();
    return telaHoje();
  } catch (e) { falhou(e); }
}

// ================= TOQUES (mesma regra da planilha) =================
function proximoPasso(o) {
  const hoje = hojeISO();
  if (FECHADOS.includes(o.status)) return { tipo: 'fechado', txt: 'Encerrado' };
  if (o.status === 'Concorrência') {
    const quando = somaDias(o.data, 120);
    if (o.reeng_feito) return { tipo: 'fechado', txt: 'Encerrado' };
    return { tipo: 'reeng', toque: 'reeng', quando, txt: 'Reengajar' };
  }
  if (o.status === 'Adiou') {
    if (!o.retomar_em) return { tipo: 'adiou', quando: hoje, txt: '⚠️ Falta data de retomada' };
    return { tipo: 'adiou', toque: 'adiou', quando: o.retomar_em, txt: 'Retomar contato' };
  }
  // 2º toque: 2 dias depois do envio (ou da data do orçamento, o que for mais tarde); domingo passa para segunda (regra do Vitor 21/12)
  const envio = o.enviado_em ? new Date(o.enviado_em).toLocaleDateString('sv-SE') : '';
  const base = envio > (o.data || '') ? envio : o.data;
  const semDom = iso => new Date(iso + 'T12:00:00').getDay() === 0 ? somaDias(iso, 1) : iso;
  const t2 = o.chamar_em || semDom(somaDias(base, 2));
  const t3 = semDom(somaDias(o.toque2_feito || t2, 5));
  const t4 = semDom(somaDias(o.toque3_feito || t3, 10));
  const t5 = semDom(somaDias(o.toque4_feito || t4, 15));
  if (!o.toque2_feito) return { tipo: 'toque', toque: 'toque2', n: 2, quando: t2, txt: '2º toque' };
  if (!o.toque3_feito) return { tipo: 'toque', toque: 'toque3', n: 3, quando: t3, txt: '3º toque' };
  if (!o.toque4_feito) return { tipo: 'toque', toque: 'toque4', n: 4, quando: t4, txt: '4º toque' };
  if (!o.toque5_feito) return { tipo: 'toque', toque: 'toque5', n: 5, quando: t5, txt: '5º toque' };
  return { tipo: 'decidir', quando: o.toque5_feito, txt: '5º toque feito – decidir' };
}
function msgToque(o, toque) {
  const chave = toque === 'adiou' && !S.config.msg_adiou ? 'msg_toque3' : 'msg_' + toque;
  const video = (S.videos.find(v => v.uso === 'toque2') || {}).url || '';
  const nome = o.chamar_de || (o.cliente_nome || '').split(' ')[0];
  return String(S.config[chave] || '').replaceAll('{nome}', nome).replaceAll('{voce}', voce(nome + ' ' + (o.cliente_nome || ''))).replaceAll('{video}', video);
}

async function atualizarBadge() {
  const { data } = await sb.from('orcamentos').select('id,data,status,retomar_em,enviado_em,chamar_em,toque2_feito,toque3_feito,toque4_feito,toque5_feito,reeng_feito').not('status', 'in', '("Venda Efetuada","Desistência")');
  const hoje = hojeISO();
  const n = (data || []).filter(o => { const p = proximoPasso(o); return p.quando && p.quando <= hoje && !['fechado', 'adiou', 'reeng', 'decidir'].includes(p.tipo) && (o.data || '') >= somaDias(hoje, -30); }).length;
  const b = $('#bHoje'); if (b) { b.textContent = n; b.classList.toggle('hide', !n); }
}

// ================= HOJE =================
async function telaHoje() {
  const main = moldura('hoje', '<h1>Hoje <span id="dt"></span></h1><div id="corpo" class="muted">Carregando…</div>');
  $('#dt').textContent = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' });
  const { data, error } = await sb.from('orcamentos').select('*').not('status', 'in', '("Venda Efetuada","Desistência")').order('numero');
  if (error) return falhou(error);
  const hoje = hojeISO(), em3 = somaDias(hoje, 3);
  const itens = data.map(o => ({ o, p: proximoPasso(o) })).filter(x => x.p.tipo !== 'fechado');
  const atras = itens.filter(x => x.p.quando < hoje && x.p.tipo !== 'adiou' && x.p.tipo !== 'reeng');
  const deHoje = itens.filter(x => x.p.quando === hoje || ((x.p.tipo === 'adiou' || x.p.tipo === 'reeng') && x.p.quando <= hoje));
  const prox = itens.filter(x => x.p.quando > hoje && x.p.quando <= em3 && x.p.tipo === 'toque');
  const viram = data.filter(o => o.ultima_visualizacao && (Date.now() - new Date(o.ultima_visualizacao)) < 48 * 3600e3)
    .sort((a, b) => b.ultima_visualizacao.localeCompare(a.ultima_visualizacao));

  const bloco = (tit, lista, tg, tgTxt) => `<h2>${tit} <span class="muted small">(${lista.length})</span></h2>` +
    (lista.length ? lista.map(x => cartaoTarefa(x.o, x.p, tg, tgTxt)).join('') : '<div class="vazio">Nada por aqui 👍</div>');

  $('#corpo').className = '';
  $('#corpo').innerHTML =
    (viram.length ? `<h2>👀 Abriram o orçamento (últimas 48h)</h2>` + viram.map(o => `
      <div class="tarefa"><span class="tg vi">ABRIU ${o.visualizacoes}x</span>
        <div class="info"><b>${esc(o.cliente_nome)} · nº ${o.numero}</b>
        <small>última vez ${new Date(o.ultima_visualizacao).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })} · ${brl(o.valor_favorita)} · bom momento pra chamar</small></div>
        <a class="btn sec peq" href="#orc/${o.id}">Abrir</a></div>`).join('') : '') +
    bloco('🔴 Atrasados', atras, 'atr', 'ATRASADO') +
    bloco('🟡 Para hoje', deHoje, 'hj', 'HOJE') +
    bloco('Próximos 3 dias', prox, 'pr', '');

  if (window.cardsChegadas) cardsChegadas($('#corpo'));
  if (window.cardsRecebidas) cardsRecebidas($('#corpo'));
  if (window.cardsShowroom) cardsShowroom($('#corpo'));
  $$('[data-wa]').forEach(b => b.onclick = () => {
    const o = data.find(x => x.id == b.dataset.wa);
    window.open(linkWA(o.telefone, msgToque(o, b.dataset.toque)), '_blank');
  });
  $$('[data-feito]').forEach(b => b.onclick = async () => {
    const campo = b.dataset.campo;
    const { error } = await sb.from('orcamentos').update({ [campo]: hojeISO() }).eq('id', b.dataset.feito);
    if (error) return falhou(error);
    toast('Marcado como feito ✔'); telaHoje();
  });
  if (window.posVendaHoje) posVendaHoje($('#corpo'));
}
function cartaoTarefa(o, p, tg, tgTxt) {
  const campo = p.tipo === 'reeng' ? 'reeng_feito' : (p.tipo === 'toque' ? p.toque + '_feito' : null);
  const quando = tgTxt || fmtDataCurta(p.quando);
  return `<div class="tarefa">
    <span class="tg ${p.tipo === 'adiou' ? 'ad' : tg}">${quando}</span>
    <div class="info"><b>${esc(p.txt)} · ${esc(o.cliente_nome)}</b>
      <small>nº ${o.numero} · ${esc(o.cidade || '')} · ${brl(o.valor_favorita)} · ${esc(o.status)}${o.comentarios ? '<br>💬 ' + esc(o.comentarios) : ''}</small></div>
    ${p.toque && o.telefone ? `<button class="btn wa peq" data-wa="${o.id}" data-toque="${p.toque}">💬 WhatsApp</button>` : ''}
    ${campo ? `<button class="btn sec peq" data-feito="${o.id}" data-campo="${campo}">✔ Feito</button>` : ''}
    <a class="btn lnk peq" href="#orc/${o.id}">Abrir</a>
  </div>`;
}

// ================= ORÇAMENTO =================
let E = null; // orçamento em edição
let proximoE = null; // usado ao duplicar

function novoOrc() {
  const dias = Number(S.config.validade_dias || 7);
  return {
    id: null, numero: null, token: null, data: hojeISO(), cliente_nome: '', chamar_de: '', telefone: '', cidade: '',
    interesse: null, padrao: null, comentarios: '', arquiteto: false, validade: somaDias(hojeISO(), dias),
    video_ids: S.videos.filter(v => v.uso === 'restonic' && v.titulo === 'Além do Conforto').map(v => v.id), faixas: [...FX_PADRAO], entrada: null, entrada_parcelas: null, entradas: [], chamar_em: null, status: 'Pesquisando', retomar_em: null, pedido: '', opcoes: [], visualizacoes: 0
  };
}

async function telaOrcamento(id) {
  // peças expostas no showroom (para oferecer o preço de showroom no orçamento)
  sb.from('unidades').select('produto_id, medida').eq('local', 'showroom').is('venda_item_id', null).then(({ data }) => {
    S.srDisp = {}; (data || []).forEach(u => { const k = u.produto_id + '|' + (u.medida || 'Único'); S.srDisp[k] = (S.srDisp[k] || 0) + 1; });
    if ($('#opcoes') && E && E.opcoes) desenharOpcoes(); });
  if (id) {
    const { data, error } = await sb.from('orcamentos').select('*, orcamento_opcoes(*, orcamento_linhas(*))').eq('id', id).single();
    if (error) return falhou(error);
    E = { ...data, opcoes: (data.orcamento_opcoes || []).sort((a, b) => a.ordem - b.ordem).map(op => ({ ...op, linhas: (op.orcamento_linhas || []).sort((a, b) => a.ordem - b.ordem) })) };
    delete E.orcamento_opcoes; E.entradas = entradasDe(E);
  } else { E = proximoE || novoOrc(); proximoE = null;
    // mostra já o nº que o orçamento vai ganhar (para o nome do contato)
    sb.rpc('proximo_numero_orcamento').then(r => { if (!r.error && E && !E.id) { E._numPrev = r.data; atualizaContato(); } }); }
  desenharOrc();
}

function desenharOrc() {
  const o = E;
  const main = moldura(o.id ? 'oport' : 'novo', `
  <h1>${o.id ? 'Orçamento' : 'Novo orçamento'} <span>${o.numero ? 'nº ' + o.numero + ' · ' : ''}${fmtData(o.data)}${o.atendente_nome ? ' · ' + esc(o.atendente_nome) : ''}${o.visualizacoes ? ` · 👀 cliente abriu ${o.visualizacoes}x` : ''}</span></h1>
  ${!o.id ? `<div class="row" style="margin:-4px 0 10px;gap:8px;flex-wrap:wrap"><button class="btn sec" id="bFicha">📷 Ler ficha</button><span class="small muted">Tire a foto do orçamento feito à mão: o sistema preenche e você confere antes de salvar.</span><input type="file" accept="image/*" capture="environment" id="fFicha" hidden></div>` : ''}
  ${o._avisos && o._avisos.length ? `<div class="card" style="background:#fff7d6;border:1px solid #e9c46a"><div class="row"><h3 class="sp" style="margin:0">📷 Lido da ficha${o.numero_ficha ? ' nº ' + esc(o.numero_ficha) : ''}: confira</h3><button class="x" id="bAvX" title="Fechar avisos">×</button></div><ul style="margin:6px 0 0 18px;padding:0">${o._avisos.map(a => `<li class="small">${esc(a)}</li>`).join('')}</ul></div>` : ''}
  <div class="cols">
    <div class="colL">
      <div class="card">
        <h3>Cliente</h3>
        <div class="grid g5">
          <div><label class="l">Nome</label><input class="in" id="cNome" value="${esc(o.cliente_nome)}" placeholder="Pedro e Vitória"></div>
          <div><label class="l">WhatsApp</label><input class="in" id="cTel" value="${esc(o.telefone)}" placeholder="(17) 99999-9999"></div>
          <div><label class="l">Cidade</label><input class="in" id="cCid" value="${esc(o.cidade)}" placeholder="São José do Rio Preto"></div>
          <div><label class="l">Chamar de (na mensagem)</label><input class="in" id="cCham" value="${esc(o.chamar_de)}" placeholder="Pedro, ou Pedro e Ana"></div>
          <div><label class="l">Interesse</label><div class="chips" id="cInt">${['Leve', 'Médio', 'Alto'].map(v => `<span class="chip ${o.interesse === v ? 'on' : ''}" data-v="${v}">${v}</span>`).join('')}</div></div>
          <div><label class="l">Padrão</label><div class="chips" id="cPad">${['A', 'B', 'C'].map(v => `<span class="chip ${o.padrao === v ? 'on' : ''}" data-v="${v}">${v}</span>`).join('')}</div></div>
        </div>
        <div class="row" style="margin-top:10px;align-items:flex-end">
          <div class="sp"><label class="l">🔒 Comentários internos <span class="muted">(o cliente NÃO vê)</span></label><textarea class="in" id="cCom" rows="2" placeholder="Aqui o cliente não vê. Escreva o que achar necessário.">${esc(o.comentarios)}</textarea></div>
          <div style="width:170px"><label class="l" title="Se o cliente pediu para chamar em X dias, o 2º toque fica para essa data">Sugestão de chamada</label><div class="row" style="gap:6px"><input class="in" id="cDias" inputmode="numeric" placeholder="em X dias" value="${o.chamar_em ? Math.max(1, Math.round((new Date(o.chamar_em) - new Date(o.data)) / 864e5)) : ''}" style="width:90px"><span class="small muted" id="cDiasD">${o.chamar_em ? fmtData(o.chamar_em).slice(0, 5) : ''}</span></div></div>
          <div class="tog ${o.arquiteto ? 'on' : ''}" id="tArq" style="padding-bottom:10px"><div class="sw"></div> Indicação de arquiteto (+11%)</div>
        </div>
        ${o.arquiteto ? `<div class="row" style="margin-top:6px;justify-content:flex-end"><span class="small muted">Arquiteto:</span><select class="in" id="cArqId" style="width:auto"><option value="">— escolha —</option>${(S.arquitetos || []).map(a => `<option value="${a.id}" ${o.arquiteto_id === a.id ? 'selected' : ''}>${esc(a.nome)}</option>`).join('')}<option value="novo">+ Cadastrar arquiteto…</option></select></div>` : ''}
      </div>
      <div class="card">
        <div class="row" style="flex-wrap:wrap"><h3 class="sp" style="margin:0">Opções para o cliente</h3><span class="small muted">Formas que vão para o cliente:</span><div class="chips" id="cFx">${FAIXAS.map(x => `<span class="chip ${(o.faixas || FX_PADRAO).includes(x.k) ? 'on' : ''}" data-k="${x.k}">${x.rot}</span>`).join('')}</div></div>
        <div class="row" style="margin-top:8px;flex-wrap:wrap;gap:6px"><span class="small muted">Entrada no PIX (opcional):</span><input class="in" id="cEnt" inputmode="decimal" placeholder="R$" value="" style="width:110px"><span class="small muted">+ restante em</span><select class="in" id="cEntN" style="width:auto">${[18, 12, 10, 6, 4].map(n => `<option ${n === 18 ? 'selected' : ''}>${n}</option>`).join('')}</select><span class="small muted">x</span><button class="btn sec peq" id="cEntG">${(o.entradas || []).length ? '+ Outra condição' : 'Gerar condição'}</button>
          ${(o.entradas || []).map((e, k) => `<span class="chip on" style="cursor:default">✔ Entrada ${brl(e.v)} + ${e.n}x <button class="x" data-entx="${k}" title="Tirar esta condição" style="margin-left:4px">×</button></span>`).join('')}</div>
        <div id="opcoes"></div>
        <div class="busca" style="margin-top:12px"><input class="in" id="busca" placeholder="+ Adicionar colchão ou outro produto (digite: sharon, michigan, travesseiro…)" autocomplete="off"><div class="drop hide" id="drop"></div></div>
        <div style="margin-top:14px"><label class="l" style="color:#c0392b">⚠️ Comentário AO CLIENTE <span style="font-weight:400">(o cliente lê: vai na mensagem do WhatsApp e no link do orçamento)</span></label><textarea class="in" id="cObsCli" rows="2" style="border-color:#e3a5a0" placeholder="Este campo vai no orçamento para o cliente ler. Atenção ao que escrever.">${esc(o.obs_cliente || '')}</textarea></div>
      </div>
    </div>
    <div class="colR">
      ${o.id ? `<div class="card"><h3>Andamento</h3>
        <div class="stbox">
          <div style="grid-column:1/-1"><label class="l">Status</label><select class="in" id="sSt">${STATUS.map(s => `<option ${o.status === s ? 'selected' : ''}>${s}</option>`).join('')}</select></div>
          <div class="${o.status === 'Adiou' ? '' : 'hide'}" id="boxRet" style="grid-column:1/-1"><label class="l">Retomar em</label><input type="date" class="in" id="sRet" value="${o.retomar_em || ''}"></div>
          <div class="${o.status === 'Venda Efetuada' ? '' : 'hide'}" id="boxPed" style="grid-column:1/-1"><label class="l">Nº do pedido</label><div class="row" style="gap:8px;align-items:center;flex-wrap:wrap"><input class="in" id="sPed" value="${esc(o.pedido || '')}" style="flex:1"><a class="btn sec peq hide" id="sPedVd">Abrir venda →</a></div></div>
          ${['toque2', 'toque3', 'toque4', 'toque5'].map((t, i) => `<div><label class="l">${i + 2}º toque feito em</label><input type="date" class="in" data-tq="${t}_feito" value="${o[t + '_feito'] || ''}"></div>`).join('')}
        </div></div>` : ''}
      <div class="card"><h3>Vídeos que vão no link</h3>
        ${S.videos.filter(v => v.uso === 'tecnologia').map(v => `<label class="vid"><input type="checkbox" data-vid="${v.id}" ${o.video_ids.includes(v.id) ? 'checked' : ''}> ${esc(v.titulo)}</label>`).join('') || '<p class="small muted">Cadastre vídeos em Ajustes.</p>'}
        ${(() => { const rv = S.videos.filter(v => v.uso === 'restonic').sort((a, b) => (a.ordem || 0) - (b.ordem || 0)), gs = [...new Set(rv.map(v => v.grupo || ''))], n = rv.filter(v => o.video_ids.includes(v.id)).length;
          return rv.length ? `<details style="margin-top:8px"><summary style="cursor:pointer;font-weight:700;padding:6px 0">Por que Restonic <span class="small muted">(${n} marcado${n === 1 ? '' : 's'})</span></summary>${gs.map(g => `<div class="small" style="font-weight:700;margin-top:8px;color:var(--cinza)">${esc(g)}</div>` + rv.filter(v => (v.grupo || '') === g).map(v => `<label class="vid"><input type="checkbox" data-vid="${v.id}" ${o.video_ids.includes(v.id) ? 'checked' : ''}> ${esc(v.titulo)}</label>`).join('')).join('')}</details>` : ''; })()}
        <p class="small muted" style="margin-top:6px">O Rolled vai sozinho na mensagem do 2º toque.</p>
      </div>
      <div class="card">
        <label class="l">Validade do orçamento</label><input type="date" class="in" id="cVal" value="${o.validade || ''}">
        <label class="l" style="margin-top:10px">Nome do contato no WhatsApp</label>
        <div class="row"><input class="in" id="nContato" readonly><button class="btn sec peq" id="bCop" title="Se ainda não salvou, salva antes para garantir o número">Copiar</button></div>
      </div>
      ${o.id && o.status !== 'Venda Efetuada' ? '<button class="btn" id="bVenda" style="width:100%;margin-bottom:8px;font-size:15px">✔ Virou venda</button>' : ''}
      <button class="btn wa" id="bEnviar" style="width:100%;font-size:15.5px">💬 Salvar e enviar no WhatsApp</button>
      <div class="row" style="margin-top:8px">
        <button class="btn sec sp" id="bImp">🖨️ Imprimir / PDF</button>
        <button class="btn sec sp" id="bSalvar">Só salvar</button>
      </div>
      <div class="row" style="margin-top:8px">
        ${o.token ? `<a class="btn lnk sp" href="${urlCliente(o.token)}&nv=1" target="_blank">Ver página do cliente ↗</a>` : ''}
      </div>
      <p class="small muted" style="margin-top:8px">Ao salvar, o orçamento vira <b>oportunidade</b> com o valor da opção <b>favorita</b> e os toques agendados.</p>
    </div>
  </div>`);

  // eventos do cliente
  const liga = (sel, campo) => $(sel).oninput = e => { o[campo] = e.target.value; atualizaContato(); };
  liga('#cNome', 'cliente_nome'); liga('#cTel', 'telefone'); liga('#cCid', 'cidade'); liga('#cCham', 'chamar_de'); liga('#cCom', 'comentarios'); liga('#cObsCli', 'obs_cliente'); liga('#cVal', 'validade');
  $('#cNome').onblur = () => { if (!o.chamar_de && o.cliente_nome) { o.chamar_de = o.cliente_nome.trim().split(' ')[0]; $('#cCham').value = o.chamar_de; } };
  $('#cTel').onblur = () => { o.telefone = fmtTel(o.telefone); $('#cTel').value = o.telefone; buscarCliente(); };
  $('#cCid').onblur = () => { o.cidade = normCidade(o.cidade); $('#cCid').value = o.cidade; atualizaContato(); };
  $$('#cInt .chip').forEach(c => c.onclick = () => { o.interesse = c.dataset.v; $$('#cInt .chip').forEach(x => x.classList.toggle('on', x === c)); });
  $$('#cPad .chip').forEach(c => c.onclick = () => { o.padrao = c.dataset.v; $$('#cPad .chip').forEach(x => x.classList.toggle('on', x === c)); });
  $('#tArq').onclick = () => { o.arquiteto = !o.arquiteto; if (!o.arquiteto) o.arquiteto_id = null; window.__sujo = true; desenharOrc(); };
  const ca = $('#cArqId'); if (ca) ca.onchange = async () => { if (ca.value === 'novo') { const a = await novoArquiteto(); if (a) { S.arquitetos.push(a); S.arquitetos.sort((x, y) => x.nome.localeCompare(y.nome)); o.arquiteto_id = a.id; } desenharOrc(); return; }
    o.arquiteto_id = ca.value ? Number(ca.value) : null; window.__sujo = true; };
  $$('#cFx .chip').forEach(c => c.onclick = () => { const k = c.dataset.k; let f = o.faixas || [...FX_PADRAO]; f = f.includes(k) ? f.filter(x => x !== k) : [...f, k];
    if (f.includes(k) && (k === 'pix' || k === 'pixg')) f = f.filter(x => x !== (k === 'pix' ? 'pixg' : 'pix')); // PIX 10% ou PIX 15%, um só
    if (!f.length) return toast('Deixe pelo menos uma forma de pagamento', true);
    o.faixas = FAIXAS.map(x => x.k).filter(x => f.includes(x)); window.__sujo = true; $$('#cFx .chip').forEach(z => z.classList.toggle('on', o.faixas.includes(z.dataset.k))); desenharOpcoes(); });
  $('#cDias').oninput = e => { const n = parseInt(String(e.target.value).replace(/\D/g, '')); o.chamar_em = n >= 1 ? somaDias(o.data, n) : null; $('#cDiasD').textContent = o.chamar_em ? fmtData(o.chamar_em).slice(0, 5) : ''; window.__sujo = true; };
  $('#cEntG').onclick = () => { const v = numBR($('#cEnt').value); if (!(v > 0)) return toast('Digite o valor da entrada', true);
    const n = Number($('#cEntN').value) || 18; o.entradas = o.entradas || [];
    if (o.entradas.some(e => e.v === v && e.n === n)) return toast('Essa condição já está no orçamento', true);
    o.entradas.push({ v, n }); window.__sujo = true; desenharOrc(); };
  $$('[data-entx]').forEach(b => b.onclick = () => { o.entradas.splice(Number(b.dataset.entx), 1); window.__sujo = true; desenharOrc(); });
  $$('[data-vid]').forEach(c => c.onchange = () => { const v = Number(c.dataset.vid); o.video_ids = c.checked ? [...new Set([...o.video_ids, v])] : o.video_ids.filter(x => x !== v); });
  if (o.id) {
    $('#sSt').onchange = e => { o.status = e.target.value; $('#boxRet').classList.toggle('hide', o.status !== 'Adiou'); $('#boxPed').classList.toggle('hide', o.status !== 'Venda Efetuada'); };
    $('#sRet').oninput = e => o.retomar_em = e.target.value || null;
    $('#sPed').oninput = e => o.pedido = e.target.value;
    // orçamento que virou venda: atalho para a venda
    // e para a compra feita para essa venda (pedido ao fornecedor), se houver
    if (o.id) sb.from('vendas').select('id, numero, venda_itens(compra_itens(compras(id, ref_loja)))').eq('orcamento_id', o.id).order('id', { ascending: false }).limit(1).then(({ data }) => { const vd = data?.[0], a = $('#sPedVd'); if (!vd || !a) return;
      a.href = '#venda/' + vd.id; a.textContent = `Abrir venda ${vd.numero} →`; a.classList.remove('hide');
      const cs = new Map(); (vd.venda_itens || []).forEach(i => (i.compra_itens || []).forEach(ci => { if (ci.compras) cs.set(ci.compras.id, ci.compras); }));
      [...cs.values()].reverse().forEach(c => a.insertAdjacentHTML('afterend', `<a class="btn sec peq" href="#compra/${c.id}">Abrir compra${c.ref_loja ? ' ' + esc(c.ref_loja) : ''} →</a>`)); });
    $$('[data-tq]').forEach(i => i.oninput = () => o[i.dataset.tq] = i.value || null);
  }
  // o nº do orçamento só é garantido depois de salvar: "Copiar" salva antes se precisar
  $('#bCop').onclick = async () => {
    if (!o.id) { await salvarOrc('salvar'); if (!E.id) return; }
    try { await navigator.clipboard.writeText($('#nContato').value); toast('Nome copiado: ' + $('#nContato').value); } catch (e) { toast('Salvo. Toque em Copiar de novo', true); }
  };
  const bF = $('#bFicha'); if (bF) { bF.onclick = () => $('#fFicha').click(); $('#fFicha').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) lerFicha(f); }; }
  const bAvX = $('#bAvX'); if (bAvX) bAvX.onclick = () => { o._avisos = []; desenharOrc(); };
  $('#bSalvar').onclick = () => salvarOrc('salvar');
  $('#bEnviar').onclick = () => salvarOrc('enviar');
  const bVenda = $('#bVenda'); if (bVenda) bVenda.onclick = () => { if (window.__sujo) return toast('Você mudou o orçamento: toque em "Só salvar" antes de virar venda', true); fecharVenda(E); };
  $('#bImp').onclick = () => salvarOrc('imprimir');
  ligarBusca();
  desenharOpcoes();
  atualizaContato();
}

// ===== 📷 Ler ficha: foto do orçamento feito à mão → preenche a tela (nada é salvo sozinho) =====
async function fotoBase64(file, max = 1800) {
  const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = URL.createObjectURL(file); });
  const k = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement('canvas');
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  URL.revokeObjectURL(img.src); return c.toDataURL('image/jpeg', 0.82).split(',')[1];
}
async function lerFicha(file) {
  const m = document.createElement('div'); m.className = 'modal'; document.body.appendChild(m);
  m.innerHTML = '<div class="painel" style="max-width:360px;text-align:center"><p style="font-size:28px;margin:0">📷</p><p><b>Lendo a ficha…</b></p><p class="small muted">Leva uns 20 a 40 segundos.</p></div>';
  try {
    const imagem = await fotoBase64(file);
    const r = await sb.functions.invoke('ler-ficha', { body: { imagem, mime: 'image/jpeg' } });
    if (r.error) throw r.error;
    if (r.data?.erro) throw new Error(r.data.erro);
    aplicarFicha(r.data);
  } catch (e) { falhou(e); } finally { m.remove(); }
}
// a ficha vem transcrita (texto e números); aqui o sistema acha os produtos pelo nome e, principalmente, pelos PREÇOS escritos
const MED_CM = { 78: 'Solteiro', 80: 'Solteiro', 88: 'Solteiro', 96: 'Solt. Americano', 97: 'Solt. Americano', 98: 'Solt. Especial', 128: 'Viúva', 138: 'Casal', 158: 'Queen', 193: 'King' };
function medDaFicha(t) {
  let n = parseInt(String(t || '').replace(/\D/g, '')); if (!n) return null; if (n < 10) return null;
  let best = null, d = 99; for (const k in MED_CM) { const dd = Math.abs(k - n); if (dd < d) { d = dd; best = MED_CM[k]; } } return d <= 6 ? best : null;
}
const nrmF = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
function notaNome(txt, p) {
  const tk = nrmF(txt).split(/[^a-z0-9]+/).filter(t => t.length >= 3);
  if (!tk.length) return 0;
  const pt = nrmF(p.nome + ' ' + (p.nome_lista || '') + ' ' + (p.grupo || '')).split(/[^a-z0-9]+/).filter(t => t.length >= 2);
  return tk.filter(t => pt.some(q => q.startsWith(t) || (q.length >= 3 && t.startsWith(q)))).length / tk.length;
}
// todos os preços (18x e "de") do produto numa medida, por tecido
function precosNa(p, m) {
  const out = []; if (!p) return out;
  if (p.tecs.length) p.tecs.forEach(t => { const r = p.precosT[t] && p.precosT[t][m]; if (r) out.push({ t, v: Number(r.preco_18x), de: r.preco_de ? Number(r.preco_de) : null }); });
  else { const r = p.precos[m]; if (r) out.push({ t: '', v: Number(r.preco_18x), de: r.preco_de ? Number(r.preco_de) : null }); }
  return out;
}
function acharProduto(txt, med, vals, soTipo) {
  let melhor = null, nota = 0;
  for (const p of S.produtos) {
    if (!p.ativo || (soTipo && p.tipo !== soTipo)) continue;
    const meds = med ? [med] : ORDEM_MEDIDAS.filter(m => p.precos[m]);
    const nn = notaNome(txt, p); if (!nn) continue;
    for (const m of meds) {
      const pr = precosNa(p, m); if (!pr.length) continue;
      const hits = vals.filter(v => pr.some(x => x.v === v || x.de === v)).length;
      const sc = nn * 2 + hits * 3 + (p.tipo === 'colchao' ? 0.1 : 0);
      if (sc > nota) { nota = sc; melhor = { p, m, hits, nn }; }
    }
  }
  return melhor && (melhor.hits || melhor.nn >= 0.5) ? melhor : null;
}
function aplicarFicha(r) {
  const o = E, av = [], ch = x => Math.round(Number(String(x ?? '').replace(/[^\d.,]/g, '').replace(/\.(?=\d{3}\b)/g, '').replace(',', '.')) || 0);
  const dif = (rot, ficha, sis) => { if (ficha > 0 && sis > 0 && Math.abs(ficha - sis) / sis > 0.1) av.push(`${rot}: na ficha ${brl(ficha)}, no sistema ${brl(sis)} (ficou o da ficha)`); };
  if (r.nome) o.cliente_nome = String(r.nome).trim();
  if (r.telefone) { let d = soDigitos(r.telefone); if (d.length === 8 || d.length === 9) d = '17' + d; o.telefone = fmtTel(d); }
  if (r.cidade) o.cidade = normCidade(r.cidade);
  if (o.cliente_nome && !o.chamar_de) o.chamar_de = o.cliente_nome.split(' ')[0];
  if (/^\d{4}-\d{2}-\d{2}$/.test(r.data || '') && r.data <= hojeISO()) o.data = r.data;
  if (r.numero && Number(soDigitos(r.numero)) > 0) { o.numero_ficha = String(Number(soDigitos(r.numero))); o._numPrev = Number(o.numero_ficha); }
  const rod = (r.rodape || []).map(t => String(t || '').trim()).filter(Boolean);
  const com = [r.referencia, ...rod].filter(Boolean);
  if (com.length) o.comentarios = [o.comentarios, ...com].filter(Boolean).join('\n');
  const novas = []; let ultTxt = '';
  const novaOp = (p, m, qtd) => { const op = { produto_id: p.id, produto_nome: p.nome, medida: null, tecido: tecPadrao(p, m, ''), preco_18x: 0, preco_de: null, qtd: Math.max(1, qtd || 1), linhas: [novaLinha()] }; definirMedida(op, m); o.opcoes.push(op); novas.push(op); o.video_ids = [...new Set([...o.video_ids, ...videosDoProduto(p)])]; return op; };
  // põe a base (com o tecido do preço escrito) na opção do colchão
  const porBase = (op, b, valor, obs) => {
    const mb = medidaBase(b, op.medida), pr = precosNa(b, mb);
    let t = valor ? (pr.find(x => x.v === valor) || [...pr].sort((x, y) => Math.abs(x.v - valor) - Math.abs(y.v - valor))[0] || {}).t : undefined;
    if (t === undefined) t = /veludo|suede|corino/i.test(obs || '') ? (pr.find(x => /suede|veludo|corino/i.test(x.t)) || pr[0] || {}).t : (pr[0] || {}).t;
    let l = op.linhas.find(z => !z.base_id); if (!l) { l = novaLinha(); op.linhas.push(l); }
    l.tecido = b.tecs.length ? tecPadrao(b, mb, t || '') : '';
    const bp = precoDe(b, mb, l.tecido) || b.precos[mb]; if (!bp) { av.push(`${b.nome} não tem a medida ${op.medida}`); return null; }
    Object.assign(l, { base_id: b.id, base_nome: b.nome, preco_base_18x: Number(bp.preco_18x), preco_base_de: bp.preco_de ? Number(bp.preco_de) : null });
    if (valor) { dif(b.nome + (l.tecido ? ' ' + l.tecido : ''), valor, l.preco_base_18x); l.preco_base_18x = valor; }
    o.video_ids = [...new Set([...o.video_ids, ...videosDoProduto(b)])]; return l;
  };
  for (const L of r.linhas || []) {
    const vals = (L.valores || []).map(v => ({ m: nrmF(v.marca), v: ch(v.valor) })).filter(v => v.v > 0);
    const deV = (vals.find(v => v.m === 'de') || {}).v, porV = (vals.find(v => v.m === 'por') || {}).v, soltos = vals.filter(v => !v.m).map(v => v.v);
    const nums = vals.map(v => v.v);
    let txt = String(L.produto || '').trim(); if (!txt) txt = ultTxt; else ultTxt = txt;
    if (!txt) continue;
    const med = medDaFicha(L.medida), qtd = ch(L.qtd) || 1;
    // "Master + box 4399": um preço para o conjunto → acha o par colchão + base que soma esse valor
    if (txt.includes('+')) {
      const [tc, tb] = txt.split('+'); const total = porV || soltos[0] || 0; let achou = null;
      for (const p of S.produtos) { if (!p.ativo || p.tipo !== 'colchao' || !notaNome(tc, p)) continue;
        for (const m of (med ? [med] : ORDEM_MEDIDAS)) { const pc = precosNa(p, m)[0]; if (!pc) continue;
          for (const b of S.produtos) { if (!b.ativo || b.tipo !== 'base' || !notaNome(tb, b)) continue;
            for (const x of precosNa(b, medidaBase(b, m))) if (!total || pc.v + x.v === total) { if (!achou || (total && !achou.exato)) achou = { p, m, b, bv: x.v, exato: !!total }; } } } }
      if (!achou) { av.push(`Não entendi "${txt}"${total ? ' ' + brl(total) : ''}: monte pela busca.`); continue; }
      const op = novaOp(achou.p, achou.m, qtd); const l = porBase(op, achou.b, achou.bv, L.obs);
      if (total && l) { op.preco_18x = total - l.preco_base_18x; if (!(op.preco_de > op.preco_18x)) op.preco_de = null; } // o "De" do catálogo continua (padrão da loja)
      if (!med) av.push(`"${txt}": a ficha não tem medida; pelo valor ${brl(total)} entendi ${achou.p.nome} ${achou.m} + ${achou.b.nome}. Confira.`);
      continue;
    }
    const a = acharProduto(txt, med, nums);
    if (!a) { av.push(`Não achei no catálogo: "${txt}"${L.medida ? ' ' + L.medida : ''}${nums.length ? ' (' + nums.join(' / ') + ')' : ''}. Adicione pela busca.`); continue; }
    if (!med && L.medida) av.push(`Medida "${L.medida}" de ${a.p.nome}: confira (usei ${a.m}).`);
    if (a.p.tipo === 'base') {
      const alvo = [...novas].reverse().find(op => produto(op.produto_id)?.tipo === 'colchao' && op.medida === a.m);
      if (alvo) { const vs = soltos.length ? soltos : [porV || 0]; vs.forEach((v, k) => { if (k > 0) { const l2 = novaLinha(); alvo.linhas.push(l2); } porBase(alvo, a.p, v, L.obs); }); continue; }
    }
    const op = novaOp(a.p, a.m, qtd);
    const sis = op.preco_18x;
    let pv = porV, dv = deV;
    if (!pv && soltos.length === 1) pv = soltos[0];
    if (!pv && soltos.length >= 2) { const [x, y] = soltos; if (x > y) { dv = x; pv = y; } else pv = x; }
    if (pv) { dif(a.p.nome + ' ' + a.m, pv, sis); op.preco_18x = pv; }
    if (dv) op.preco_de = dv; else if (pv && op.preco_de && op.preco_de <= pv) op.preco_de = null;
  }
  // conjuntos fechados no pé da ficha ("Cj 2 camas 7.458"): acha a combinação que dá esse valor e marca como favorita
  for (const t of rod) {
    const ns = (t.match(/\d[\d.]*/g) || []).map(x => ch(x)).filter(v => v >= 500); if (!ns.length) continue;
    const tot = ns[0]; let ok = false;
    for (const op of novas) for (const l of op.linhas) { const v = (op.preco_18x || 0) + (l.preco_base_18x || 0) + (l.extras || []).reduce((s, e) => s + (e.preco_18x || 0), 0);
      for (let q = 1; q <= 4 && !ok; q++) if (Math.abs(v * q - tot) <= 2) { o.opcoes.forEach(x => x.linhas.forEach(z => z.favorita = false)); l.favorita = true; op.qtd = Math.max(op.qtd || 1, q); ok = true; } }
    if (!ok) av.push(`Conjunto anotado "${t}" não bateu com nenhuma combinação: está nos comentários.`);
  }
  if (!novas.length) av.push('Nenhum produto da ficha foi reconhecido: adicione pela busca.');
  av.push('Marque o interesse e o padrão do cliente antes de salvar.');
  let favJa = false; o.opcoes.forEach(x => { x._ab = false; x.linhas.forEach(l => { if (l.favorita) { if (favJa) l.favorita = false; favJa = true; } }); }); garantirFavorita();
  o._avisos = av; window.__sujo = true;
  desenharOrc(); window.scrollTo(0, 0);
  toast('Ficha lida ✔ Confira antes de salvar');
}

function atualizaContato() {
  const o = E;
  const el = $('#nContato'); if (!el) return;
  const cid = o.cidade && !/rio preto/i.test(o.cidade) ? ` (${o.cidade.trim()})` : '';
  el.value = `${(o.cliente_nome || '').trim()}${cid} - Orçamento ${o.numero || o._numPrev || '(ao salvar)'}`;
}

async function buscarCliente() {
  const d = soDigitos(E.telefone);
  if (d.length < 10 || E.cliente_nome) return;
  const { data } = await sb.from('clientes').select('*').ilike('telefone', '%' + d.slice(-8) + '%').limit(1);
  if (data && data[0]) {
    E.cliente_nome = data[0].nome; E.cidade = E.cidade || data[0].cidade || '';
    $('#cNome').value = E.cliente_nome; $('#cCid').value = E.cidade;
    toast('Cliente já cadastrado: ' + data[0].nome);
  }
}

function ligarBusca() {
  const inp = $('#busca'), drop = $('#drop');
  let lista = [], hl = 0, tBlur = null; const selMed = {};
  const norm = s => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const render = () => {
    clearTimeout(tBlur);
    const q = norm(inp.value).trim();
    if (!q) { drop.classList.add('hide'); return; }
    const termos = q.split(/\s+/);
    lista = S.produtos.filter(p => p.ativo && termos.every(t => norm(p.nome + ' ' + p.nome_lista + ' ' + p.grupo + ' ' + (p.fornecedor || '')).includes(t))).slice(0, 15);
    hl = 0;
    drop.innerHTML = lista.length ? lista.map((p, i) => `<div class="dopt ${i === hl ? 'hl' : ''}" data-i="${i}">
      ${p.fotos[0] ? `<img class="thumb" src="${esc(p.fotos[0])}">` : '<div class="thumb"></div>'}
      <div class="sp"><b>${esc(p.nome)}</b><small>${esc(p.fornecedor && p.fornecedor !== 'Restonic' ? p.fornecedor + ' · ' : '')}${esc(p.grupo || '')} · ${{ colchao: 'colchão', base: 'base / cama', acessorio: 'acessório' }[p.tipo]}</small></div>
      <div class="chips">${ORDEM_MEDIDAS.filter(m => p.precos[m]).map(m => `<span class="chip ${selMed[p.id] === m ? 'on' : ''}" data-m="${m}" title="Clique para escolher; clique de novo para adicionar">${m === 'Solt. Americano' ? 'S.Amer.' : m}</span>`).join('')}</div></div>`).join('')
      : '<div class="dopt muted">Nada encontrado</div>';
    drop.classList.remove('hide');
    $$('.dopt[data-i]', drop).forEach(d => d.onmousedown = e => { e.preventDefault();
      const p = lista[d.dataset.i], ch = e.target.closest('[data-m]');
      if (ch) { // medida: 1º clique escolhe, 2º clique (na mesma) adiciona
        if (selMed[p.id] === ch.dataset.m) return escolher(p, ch.dataset.m);
        selMed[p.id] = ch.dataset.m; $$('[data-m]', d).forEach(c => c.classList.toggle('on', c === ch)); toast(`Clique de novo em ${ch.dataset.m} para adicionar`); return;
      }
      escolher(p, selMed[p.id]); });
  };
  const escolher = (p, med) => {
    if (!p) return;
    const meds = ORDEM_MEDIDAS.filter(m => p.precos[m]);
    const op = { produto_id: p.id, produto_nome: p.nome, medida: null, tecido: tecPadrao(p), preco_18x: 0, preco_de: null, linhas: [{ base_id: null, base_nome: null, tecido: '', preco_base_18x: 0, preco_base_de: null, separado: false, favorita: !E.opcoes.length, extras: [] }] };
    // a medida só vem se foi escolhida (2 cliques) ou se o produto só tem uma; senão a pessoa escolhe no cartão
    if (med && p.precos[med]) definirMedida(op, med);
    else if (meds.length === 1) definirMedida(op, meds[0]);
    E.opcoes.forEach(x => x._ab = false); op._ab = true;
    E.opcoes.push(op);
    E.video_ids = [...new Set([...E.video_ids, ...videosDoProduto(p)])];
    $$('[data-vid]').forEach(c => c.checked = E.video_ids.includes(Number(c.dataset.vid)));
    inp.value = ''; drop.classList.add('hide');
    desenharOpcoes();
  };
  inp.oninput = render;
  inp.onblur = () => { tBlur = setTimeout(() => drop.classList.add('hide'), 150); };
  inp.onkeydown = e => {
    if (drop.classList.contains('hide')) return;
    if (e.key === 'ArrowDown') { hl = Math.min(hl + 1, lista.length - 1); }
    else if (e.key === 'ArrowUp') { hl = Math.max(hl - 1, 0); }
    else if (e.key === 'Enter') { e.preventDefault(); return escolher(lista[hl]); }
    else return;
    e.preventDefault();
    $$('.dopt', drop).forEach((d, i) => d.classList.toggle('hl', i === hl));
  };
}

function definirMedida(op, m) {
  const p = produto(op.produto_id);
  op.tecido = tecPadrao(p, m, op.tecido);
  const pr = precoDe(p, m, op.tecido) || p?.precos[m];
  op.medida = m;
  op.preco_18x = pr ? Number(pr.preco_18x) : 0;
  op.preco_de = pr && pr.preco_de ? Number(pr.preco_de) : null;
  // atualiza preço das bases para a nova medida
  op.linhas.forEach(l => {
    if (!l.base_id) return;
    const b = produto(l.base_id), mb = medidaBase(b, m);
    if (b && b.tecs.length) l.tecido = tecPadrao(b, mb, l.tecido);
    const bp = precoDe(b, mb, l.tecido);
    if (bp) { l.preco_base_18x = Number(bp.preco_18x); l.preco_base_de = bp.preco_de ? Number(bp.preco_de) : null; }
    else { l.base_id = null; l.base_nome = null; l.preco_base_18x = 0; l.preco_base_de = null; }
  });
  op.linhas.forEach(l => { l.extras = (l.extras || []).filter(x => precoExtra(op, x)); });
}
// medida da base para a medida do colchão: a mesma; viúva usa casal se não tiver viúva; peça de preço único serve pra todas
// preço de um item extra na medida da opção (some se o item não tem essa medida)
function precoExtra(op, x) {
  const p = produto(x.produto_id); if (!p) return false;
  const mb = medidaBase(p, op.medida); x.medida = mb;
  if (p.tecs.length) x.tecido = tecPadrao(p, mb, x.tecido);
  const pr = precoDe(p, mb, x.tecido); if (!pr) return false;
  x.preco_18x = Number(pr.preco_18x); x.preco_de = pr.preco_de ? Number(pr.preco_de) : null; return true;
}
const medidaBase = (b, m) => (!b ? m : b.precos[m] ? m : (m === 'Viúva' && b.precos['Casal']) ? 'Casal' : b.precos['Único'] ? 'Único' : m);
const selTecido = (p, m, atual, attr) => `<select class="in" ${attr} style="width:auto" title="Tecido / faixa de preço">${p.tecs.filter(t => p.precosT[t][m]).map(t => `<option ${t === atual ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>`;

function desenharOpcoes() {
  const box = $('#opcoes'); if (!box) return;
  const arq = E.arquiteto;
  // orçamento só com produtos de até 6x (produtos.max_parcelas: travesseiro, pillow top, protetor, lençol, duvet...): some 18x/12x/10x
  { const ac = id => (Number(produto(id)?.max_parcelas) || 99) <= 6, LONG = ['18x', '12x', '10x'];
    const soAc = E.opcoes.length > 0 && E.opcoes.every(op => ac(op.produto_id) && op.linhas.every(l => !l.base_id && (l.extras || []).every(x => ac(x.produto_id))));
    if (soAc && (E.faixas || FX_PADRAO).some(k => LONG.includes(k))) E.faixas = ['6x', '4x', 'pix', ...((E.faixas || []).includes('pixg') ? ['pixg'] : [])];
    if (!soAc && (E.faixas || []).length && !(E.faixas || []).some(k => LONG.includes(k)) && E.faixas.join() === '6x,4x,pix') E.faixas = [...FX_PADRAO];
    $$('#cFx .chip').forEach(z => { z.style.display = soAc && LONG.includes(z.dataset.k) ? 'none' : ''; z.classList.toggle('on', (E.faixas || FX_PADRAO).includes(z.dataset.k)); }); }
  if (!E.opcoes.length) { box.innerHTML = '<p class="muted small" style="margin-top:12px">Nenhuma opção ainda. Busque um produto acima.</p>'; return; }
  box.innerHTML = E.opcoes.map((op, i) => {
    const p = produto(op.produto_id);
    const meds = p ? ORDEM_MEDIDAS.filter(m => p.precos[m]) : [];
    const ehColchao = p?.tipo === 'colchao';
    if (op.medida && !op._ab && E.opcoes.length > 1) { // pronta: linha cinza resumida
      const resumo = op.linhas.map(l => { const c = calcLinha(op, l, arq); const pc = [l.base_nome, ...(l.extras || []).map(x => x.nome)].filter(Boolean);
        const fp = formaPrincipal(E.faixas), fv = (c.faixas.find(x => x.k === fp.k) || { total: c.total }).total; // valor na condição escolhida lá em cima (regra 30/12)
        return `${l.favorita ? '★ ' : ''}${pc.length ? '+ ' + esc(pc.join(' + ')) : (ehColchao ? 'só o colchão' : '')} <b>${brl(fv)}</b> <span class="small muted">${rotForma(fp)}</span>`; }).join(' · ');
      return `<div class="opt pronta" data-op="${i}" ${ehSolo(op) && !ehColchao ? 'draggable="true" title="Arraste para cima do colchão para formar o conjunto"' : ''} style="background:#f4f5f8;opacity:.9"><div class="oh"><span class="on1">OPÇÃO ${i + 1}</span><span class="oname">${op.qtd > 1 ? op.qtd + '× ' : ''}${esc(op.produto_nome)}${op.medida !== 'Único' ? ' · ' + esc(op.medida) : ''}</span><span class="small muted" style="margin-left:6px">${resumo}</span><span class="sp"></span>
        ${i > 0 ? `<button class="btn lnk peq" data-sobe="${i}" title="Subir">↑</button>` : ''}${ehSolo(op) && !ehColchao ? `<select class="in peq" data-junta style="width:auto"><option value="">Juntar com…</option>${E.opcoes.map((o2, k) => k === i ? '' : `<option value="${k}">${k + 1}) ${esc(o2.produto_nome)}</option>`).join('')}</select>` : ''}<button class="btn sec peq" data-ed="${i}">✏️ Mexer</button><button class="x" data-rmop="${i}" title="Remover opção">×</button></div></div>`;
    }
    const solo = ehSolo(op) && !ehColchao && E.opcoes.length > 1;
    return `<div class="opt" data-op="${i}" ${solo ? 'draggable="true" title="Arraste para cima do colchão para formar o conjunto"' : ''}>
      <div class="oh">${solo ? '<span title="Arraste" style="cursor:grab;margin-right:6px">⠿</span>' : ''}<span class="on1">OPÇÃO ${i + 1}</span><span class="oname">${esc(op.produto_nome)}</span>${p && falta(p).length ? `<span class="falta" title="O cliente vai ver este item sem ${falta(p).join(' e ')}. Complete no Catálogo.">⚠️ sem ${falta(p).join(' e ')}</span>` : ''}<span class="sp"></span>
        ${solo ? `<select class="in peq" data-junta style="width:auto"><option value="">Juntar com…</option>${E.opcoes.map((o2, k) => k === i ? '' : `<option value="${k}">${k + 1}) ${esc(o2.produto_nome)}</option>`).join('')}</select>` : ''}
        ${i > 0 ? `<button class="btn lnk peq" data-sobe="${i}" title="Subir">↑</button>` : ''}
        <button class="x" data-rmop="${i}" title="Remover opção">×</button></div>
      ${p && p.tecs.length && op.medida ? `<div class="row" style="margin-top:8px"><span class="small muted">Tecido / faixa:</span>${selTecido(p, op.medida, op.tecido, 'data-optec')}</div>` : ''}
      <div class="row" style="margin-top:8px;flex-wrap:wrap">${meds.length > 1 ? `<div class="chips">${meds.map(m => `<span class="chip ${op.medida === m ? 'on' : ''}" data-med="${m}">${m}${MEDIDAS[m] ? ' <small style="opacity:.7">' + MEDIDAS[m] + '</small>' : ''}</span>`).join('')}</div>` : ''}<span class="sp"></span><span class="small muted">Quantidade</span><input class="in" data-oqtd value="${op.qtd || 1}" inputmode="numeric" style="width:56px;text-align:center"></div>
      ${!op.medida ? '<p class="small" style="color:#a2621c;margin-top:8px">Escolha a medida ☝️</p>' : op.linhas.map((l, j) => {
        const c = calcLinha(op, l, arq);
        const bSel = produto(l.base_id);
        const ext = l.extras || [];
        return `<div class="linha ${l.favorita ? 'fav' : ''}" data-l="${j}">
          <div class="row" style="flex-wrap:wrap">
            <button class="star ${l.favorita ? 'on' : ''}" data-fav>${l.favorita ? '★' : '☆'} Favorita</button>
            ${op.linhas.length > 1 ? `<b class="small">Combinação ${'ABCDEFGH'[j] || j + 1}</b>` : ''}
            <span class="sp"></span>
            ${l.base_id || ext.length ? `<div class="seg" data-segm><span class="${!l.separado ? 'on' : ''}" data-s="0">Junto</span><span class="${l.separado ? 'on' : ''}" data-s="1">Separado</span></div>` : ''}
            ${op.linhas.length > 1 ? `<button class="x" data-rml title="Remover">×</button>` : ''}
          </div>
          ${l.base_id || ext.length ? `<div class="xtras">${l.base_id ? `<span class="xtra">+ ${esc(l.base_nome)}${bSel && bSel.tecs.length ? ' ' + selTecido(bSel, medidaBase(bSel, op.medida), l.tecido, 'data-btec') : ''} <b>${brl(l.preco_base_18x)}</b><button class="x" data-brm title="Soltar do conjunto">×</button></span>` : ''}${ext.map((x, k) => { const xp = produto(x.produto_id); return `<span class="xtra">+ ${esc(x.nome)}${xp && xp.tecs.length ? ' ' + selTecido(xp, x.medida, x.tecido, `data-xtec="${k}"`) : ''} <b>${brl(x.preco_18x)}</b><button class="x" data-xrm="${k}" title="Soltar do conjunto">×</button></span>`; }).join('')}</div>` : ''}
          ${(l.base_id || ext.length) && l.separado ? (() => { const fp = formaPrincipal(E.faixas), pp = c.pecas(fp.f); return `<div class="sep">${ehColchao ? 'Colchão' : esc(op.produto_nome)}: <b>${brl(pp.colchao)}</b>${l.base_id ? ` · ${esc(l.base_nome)}: <b>${brl(pp.base)}</b>` : ''}${pp.extras.map(e => ` · ${esc(e.nome)}: <b>${brl(e.valor)}</b>`).join('')} <span class="small muted">(${rotForma(fp)})</span></div>`; })() : ''}
          <div class="prices">
            ${c.de ? `<div class="p de"><small>"De"</small><b>${brl(c.de)}</b></div>` : ''}
            ${c.faixas.filter(x => (E.faixas || FX_PADRAO).includes(x.k)).map(x => { const off = '';
              if (x.k === '18x') return `<div class="p main${off}"><small>18x</small><b>${brl(x.total)}</b><i>18x de ${num(x.parcela)}</i></div>`;
              if (x.k === 'pixg') return `<div class="p${off}"><small>PIX (−15%)</small><b>${brl(x.total)}</b></div>`;
              if (x.k === 'pix') return `<div class="p${off}" data-pix data-v="${brl(x.total)}" data-g="${brl(c.gaveta)}" style="user-select:none;cursor:default"><small>PIX (−10%)</small><b>${brl(x.total)}</b></div>`;
              return `<div class="p${off}"><small>${x.rot} (−${Math.round((1 - x.f) * 100)}%)</small><b>${brl(x.total)}</b><i>${x.n}x de ${num(x.parcela)}</i></div>`; }).join('')}
            ${entradasDe(E).map(e => { const en = calcEntrada(c, e.v, e.n); return en.invalida ? `<div class="p"><small>Entrada ${brl(e.v)}</small><b style="color:#c0392b">maior que o PIX</b></div>` : `<div class="p"><small>Entrada + ${en.n}x</small><b>${brl(en.entrada)}</b><i>+ ${en.n}x de ${num(en.parcela)}</i></div>`; }).join('')}
          </div>${srBox(op, l, arq)}</div>`;
      }).join('')}
      ${op.medida && ehColchao && ehSolo(op) ? '<p class="small muted" style="margin-top:8px">Para montar o conjunto, adicione a base (ou cabeceira) pela busca abaixo e arraste para cima deste colchão.</p>' : ''}
      ${op.medida && E.opcoes.length > 1 ? `<button class="btn sec peq" data-pronta="${i}" style="margin-top:8px">✔ Pronto</button>` : ''}
    </div>`;
  }).join('');

  $$('.opt', box).forEach(el => {
    const i = Number(el.dataset.op), op = E.opcoes[i];
    el.ondragstart = e => { e.dataTransfer.setData('text/plain', String(i)); e.dataTransfer.effectAllowed = 'move'; };
    el.ondragover = e => { e.preventDefault(); el.style.outline = '3px dashed #e0a100'; };
    el.ondragleave = () => { el.style.outline = ''; };
    el.ondrop = e => { e.preventDefault(); el.style.outline = ''; const d = e.dataTransfer.getData('text/plain'); if (d === '') return; const j = Number(d); const ln = e.target.closest && e.target.closest('.linha'); if (!isNaN(j) && j !== i) juntarOpcao(j, i, ln ? Number(ln.dataset.l) : null); };
    const jt = $('[data-junta]', el); if (jt) jt.onchange = () => { if (jt.value !== '') juntarOpcao(i, Number(jt.value), null); };
    const oq = $('[data-oqtd]', el); if (oq) oq.onchange = () => { op.qtd = Math.max(1, parseInt(String(oq.value).replace(/\D/g, '')) || 1); window.__sujo = true; desenharOpcoes(); };
    const ed = $('[data-ed]', el); if (ed) ed.onclick = () => { E.opcoes.forEach(x => x._ab = false); op._ab = true; desenharOpcoes(); };
    const pr = $('[data-pronta]', el); if (pr) pr.onclick = () => { op._ab = false; desenharOpcoes(); };
    $$('[data-med]', el).forEach(c => c.onclick = () => { definirMedida(op, c.dataset.med); desenharOpcoes(); });
    const otec = $('[data-optec]', el); if (otec) otec.onchange = () => { op.tecido = otec.value; definirMedida(op, op.medida); desenharOpcoes(); };
    const rm = $('[data-rmop]', el); if (rm) rm.onclick = () => { if (confirm('Remover esta opção?')) { E.opcoes.splice(i, 1); garantirFavorita(); desenharOpcoes(); } };
    const sobe = $('[data-sobe]', el); if (sobe) sobe.onclick = () => { E.opcoes.splice(i - 1, 0, E.opcoes.splice(i, 1)[0]); desenharOpcoes(); };
    const add = $('[data-addl]', el); if (add) add.onclick = () => { op.linhas.push({ base_id: null, base_nome: null, tecido: '', preco_base_18x: 0, preco_base_de: null, separado: false, favorita: false, extras: [] }); desenharOpcoes(); };
    $$('.linha', el).forEach(le => {
      const l = op.linhas[Number(le.dataset.l)];
      $('[data-fav]', le).onclick = () => { E.opcoes.forEach(o2 => o2.linhas.forEach(x => x.favorita = false)); l.favorita = true; desenharOpcoes(); };
      const sel = $('[data-base]', le);
      if (sel) sel.onchange = () => {
        const b = produto(Number(sel.value));
        if (!b) { Object.assign(l, { base_id: null, base_nome: null, preco_base_18x: 0, preco_base_de: null }); }
        else { const mb = medidaBase(b, op.medida); if (b.tecs.length) l.tecido = tecPadrao(b, mb, ''); const bp = precoDe(b, mb, l.tecido); Object.assign(l, { base_id: b.id, base_nome: b.nome, preco_base_18x: Number(bp.preco_18x), preco_base_de: bp.preco_de ? Number(bp.preco_de) : null }); }
        desenharOpcoes();
      };
      const tec = $('[data-tec]', le); if (tec) tec.oninput = () => l.tecido = tec.value;
      const btec = $('[data-btec]', le); if (btec) btec.onchange = () => { l.tecido = btec.value; const b = produto(l.base_id), bp = precoDe(b, medidaBase(b, op.medida), l.tecido); if (bp) { l.preco_base_18x = Number(bp.preco_18x); l.preco_base_de = bp.preco_de ? Number(bp.preco_de) : null; } desenharOpcoes(); };
      const xadd = $('[data-xadd]', le);
      if (xadd) xadd.onchange = () => {
        const p2 = produto(Number(xadd.value)); if (!p2) return;
        const x = { produto_id: p2.id, nome: p2.nome, medida: null, tecido: '', preco_18x: 0, preco_de: null };
        if (precoExtra(op, x)) { (l.extras = l.extras || []).push(x); E.video_ids = [...new Set([...E.video_ids, ...videosDoProduto(p2)])]; }
        desenharOpcoes();
      };
      $$('[data-xrm]', le).forEach(b => b.onclick = () => soltarPeca(i, Number(le.dataset.l), Number(b.dataset.xrm)));
      const brm = $('[data-brm]', le); if (brm) brm.onclick = () => soltarPeca(i, Number(le.dataset.l), 'base');
      $$('[data-xtec]', le).forEach(s => s.onchange = () => { const x = l.extras[Number(s.dataset.xtec)]; x.tecido = s.value; precoExtra(op, x); desenharOpcoes(); });
      // gaveta escondida: segure o clique no PIX para ver (solta, some)
      const pix = $('[data-pix]', le);
      if (pix) {
        const mostra = on => { pix.classList.toggle('gav', on); $('small', pix).textContent = on ? '−15%' : 'PIX (−10%)'; $('b', pix).textContent = on ? pix.dataset.g : pix.dataset.v; };
        pix.onpointerdown = e => { e.preventDefault(); mostra(true); };
        pix.onpointerup = pix.onpointerleave = pix.onpointercancel = () => mostra(false);
        pix.oncontextmenu = e => e.preventDefault();
      }
      $$('[data-segm] span', le).forEach(s => s.onclick = () => { l.separado = s.dataset.s === '1'; desenharOpcoes(); });
      // peça do showroom: marca as peças e o desconto adicional (padrão 15%)
      $$('[data-srk]', le).forEach(cb => cb.onchange = () => {
        const k = cb.dataset.srk, s = l.showroom || { pct: 15, c: false, b: false, x: [] };
        if (k === 'c') s.c = cb.checked; else if (k === 'b') s.b = cb.checked; else { const n = Number(k.slice(1)); s.x = (s.x || []).filter(z => z !== n); if (cb.checked) s.x.push(n); }
        const pc = srPecas(op, l, s).filter(x => x.k === 'c' ? s.c : x.k === 'b' ? s.b : s.x.includes(Number(x.k.slice(1))));
        s.qtd = pc.length ? Math.min(...pc.map(x => x.n)) : 0;
        l.showroom = pc.length ? s : null; window.__sujo = true; desenharOpcoes(); });
      const srp = $('[data-srpct]', le); if (srp) srp.onchange = () => { l.showroom.pct = Math.max(0, Math.min(90, Number(String(srp.value).replace(',', '.')) || 0)); window.__sujo = true; desenharOpcoes(); };
      const rml = $('[data-rml]', le); if (rml) rml.onclick = () => { op.linhas.splice(Number(le.dataset.l), 1); garantirFavorita(); desenharOpcoes(); };
    });
  });
}
// ---------- peça do showroom no orçamento ----------
const srQtd = (pid, med) => (S.srDisp || {})[pid + '|' + (med || 'Único')] || 0;
// peças desta linha que estão no showroom (e as já marcadas, mesmo que tenham saído)
function srPecas(op, l, s) {
  s = s || l.showroom || {}; const r = [], p = produto(op.produto_id);
  const n0 = srQtd(op.produto_id, op.medida); if (n0 || s.c) r.push({ k: 'c', nome: p?.tipo === 'colchao' ? 'colchão' : op.produto_nome, n: n0 });
  if (l.base_id) { const b = produto(l.base_id), n1 = srQtd(l.base_id, medidaBase(b, op.medida)); if (n1 || s.b) r.push({ k: 'b', nome: l.base_nome, n: n1 }); }
  (l.extras || []).forEach((x, i) => { const n2 = srQtd(x.produto_id, x.medida); if (n2 || (s.x || []).includes(i)) r.push({ k: 'x' + i, nome: x.nome, n: n2 }); });
  return r;
}
function srBox(op, l, arq) {
  const s = l.showroom, pc = srPecas(op, l);
  if (!pc.length) return '';
  const marc = k => !!s && (k === 'c' ? s.c : k === 'b' ? s.b : (s.x || []).includes(Number(k.slice(1))));
  const sr = linhaShowroom(op, l), cs = sr && calcLinha(sr.op, sr.l, arq);
  const fx = cs ? cs.faixas.filter(x => (E.faixas || FX_PADRAO).includes(x.k)) : [];
  return `<div style="margin-top:8px;padding:8px 10px;border:1px dashed #b9c3d6;border-radius:8px;background:#f8fafc">
    <div class="row" style="flex-wrap:wrap;gap:10px"><b class="small">🏬 Tem no showroom:</b>${pc.map(x => `<label class="small" style="display:inline-flex;gap:4px;align-items:center;cursor:pointer"><input type="checkbox" data-srk="${x.k}" ${marc(x.k) ? 'checked' : ''}> ${esc(x.nome)} <span class="muted">(${x.n || 'saiu'})</span></label>`).join('')}
    ${s ? `<span class="sp"></span><span class="small muted">Desconto adicional</span><input class="in" data-srpct value="${s.pct}" inputmode="decimal" style="width:56px;text-align:center"><span class="small">%</span>` : '<span class="small muted">marque para mandar também o preço da peça do showroom</span>'}</div>
    ${cs ? `<div class="small" style="margin-top:6px">Peça do showroom${sr.menos ? ` (${sr.qtd} un.)` : ''}: ${cs.de ? `<s class="muted">De ${brl(cs.de)}</s> ` : ''}${fx.map(x => `<b>${brl(x.total)}</b> ${ehPix(x) ? 'no PIX' : 'em ' + x.n + 'x'}`).join(' · ')}</div>` : ''}
  </div>`;
}
const ehSolo = op => op.linhas.length === 1 && !op.linhas[0].base_id && !(op.linhas[0].extras || []).length;
const novaLinha = () => ({ base_id: null, base_nome: null, tecido: '', preco_base_18x: 0, preco_base_de: null, separado: false, favorita: false, extras: [] });
// arrastar o cartão j para cima do cartão i: forma o conjunto. Base em colchão que já tem base = nova combinação
function juntarOpcao(j, i, li) {
  const X = E.opcoes[j], A = E.opcoes[i]; if (!X || !A || i === j) return;
  const px = produto(X.produto_id), pa = produto(A.produto_id);
  if (!ehSolo(X)) return toast('Esse cartão já é um conjunto: solte as peças dele antes', true);
  if (px?.tipo === 'colchao') return toast('Cada colchão é uma opção: não dá para juntar dois colchões', true);
  if (!A.medida) return toast('Escolha a medida de ' + A.produto_nome + ' primeiro', true);
  const mb = medidaBase(px, A.medida);
  if (!px.precos[mb]) return toast(`${X.produto_nome} não tem a medida ${A.medida}`, true);
  const fav = X.linhas[0].favorita;
  let l;
  if (pa?.tipo === 'colchao' && px.tipo === 'base') {
    l = (li != null && A.linhas[li] && !A.linhas[li].base_id) ? A.linhas[li] : A.linhas.find(z => !z.base_id);
    if (!l) { const ref = A.linhas[li != null ? li : 0]; l = { ...novaLinha(), separado: ref.separado, extras: JSON.parse(JSON.stringify(ref.extras || [])) }; A.linhas.push(l); }
    l.tecido = px.tecs.length ? tecPadrao(px, mb, X.tecido || '') : '';
    const bp = precoDe(px, mb, l.tecido) || px.precos[mb];
    Object.assign(l, { base_id: px.id, base_nome: px.nome, preco_base_18x: Number(bp.preco_18x), preco_base_de: bp.preco_de ? Number(bp.preco_de) : null });
  } else {
    l = A.linhas[li != null ? li : Math.max(0, A.linhas.findIndex(z => z.favorita))];
    const x = { produto_id: px.id, nome: px.nome, medida: null, tecido: X.tecido || '', preco_18x: 0, preco_de: null };
    if (!precoExtra(A, x)) return toast(`${X.produto_nome} não tem preço na medida ${A.medida}`, true);
    (l.extras = l.extras || []).push(x);
  }
  if (fav) { E.opcoes.forEach(o2 => o2.linhas.forEach(z => z.favorita = false)); l.favorita = true; }
  E.opcoes.splice(j, 1); E.opcoes.forEach(o2 => o2._ab = false); A._ab = true;
  garantirFavorita(); window.__sujo = true; desenharOpcoes();
}
// tirar uma peça do conjunto: ela volta a ser um cartão sozinho logo abaixo
function soltarPeca(i, li, k) {
  const A = E.opcoes[i], l = A.linhas[li]; let pid, tec;
  if (k === 'base') { pid = l.base_id; tec = l.tecido; Object.assign(l, { base_id: null, base_nome: null, preco_base_18x: 0, preco_base_de: null, tecido: '' }); }
  else { const x = l.extras.splice(k, 1)[0]; pid = x.produto_id; tec = x.tecido; }
  if (A.linhas.length > 1 && !l.base_id && !(l.extras || []).length) { const eraFav = l.favorita; A.linhas.splice(li, 1); if (eraFav) A.linhas[0].favorita = true; }
  const p = produto(pid);
  if (p) {
    const op = { produto_id: p.id, produto_nome: p.nome, medida: null, tecido: tecPadrao(p), preco_18x: 0, preco_de: null, linhas: [novaLinha()] };
    const mb = medidaBase(p, A.medida); if (p.precos[mb]) { if (tec && p.tecs.length) op.tecido = tec; definirMedida(op, mb); }
    E.opcoes.splice(i + 1, 0, op);
  }
  garantirFavorita(); window.__sujo = true; desenharOpcoes();
}
function garantirFavorita() {
  const todas = E.opcoes.flatMap(o => o.linhas);
  if (todas.length && !todas.some(l => l.favorita)) todas[0].favorita = true;
}

function textoOpcoes(o) {
  // curto de propósito: o WhatsApp corta mensagem longa com "Ler mais"
  // peças sempre em minúsculo ("box tradicional"), menos siglas e números — igual à página do cliente
  const minus = s => String(s || '').split(' ').map(w => /\d/.test(w) || (w.length > 1 && w === w.toUpperCase()) ? w : w.toLowerCase()).join(' ');
  return o.opcoes.filter(op => op.medida).map((op, i) => {
    const p = produto(op.produto_id);
    const med = op.medida === 'Único' ? '' : op.medida;
    const linhas = op.linhas.map(l => {
      const c = calcLinha(op, l, o.arquiteto);
      const txtPreco = c => {
        const sel = c.faixas.filter(x => (o.faixas || FX_PADRAO).includes(x.k));
        // a mais cara marcada vai primeiro (com o "por"); a entrada no meio; o PIX sempre por último
        const t0 = sel[0] || c.faixas[0], outros = sel.slice(1).filter(x => !ehPix(x)), px = sel.slice(1).find(ehPix);
        const ens = entradasDe(o).map(e => calcEntrada(c, e.v, e.n)).filter(en => en && !en.invalida);
        const partes = [ehPix(t0) ? `*${num(t0.total)}* no PIX` : `*${num(t0.total)}* em ${t0.n}x de ${num(t0.parcela)}`, ...outros.map(x => `${x.n}x de ${num(x.parcela)}`),
          ...ens.map(en => `entrada de ${num(en.entrada)} + ${en.n}x de ${num(en.parcela)}`), px ? `*PIX ${num(px.total)}*` : ''].filter(Boolean);
        return `${c.de ? `De ${num(c.de)} por ` : ''}${partes.join(' · ')}`; };
      // peça do showroom: segundo preço logo abaixo do da peça nova
      const sr = linhaShowroom(op, l);
      const preco = txtPreco(c) + (sr ? `\n🏬 Peça do showroom${sr.menos ? ` (${sr.qtd} un.)` : ''}: ${txtPreco(calcLinha(sr.op, sr.l, o.arquiteto))}` : '');
      const pecas = [l.base_nome, ...(l.extras || []).map(x => x.nome)].filter(Boolean);
      const fp = formaPrincipal(o.faixas), pp = c.pecas(fp.f);
      const sep = pecas.length && l.separado ? `\n(${[`${p?.tipo === 'colchao' ? 'colchão' : minus(op.produto_nome)} ${num(pp.colchao)}`, l.base_nome ? `${minus(l.base_nome)} ${num(pp.base)}` : '', ...pp.extras.map(e => `${minus(e.nome)} ${num(e.valor)}`)].filter(Boolean).join(' + ')} ${rotForma(fp)})` : '';
      const base = pecas.length ? '+ ' + pecas.map(minus).join(' + ') : (p?.tipo === 'colchao' ? 'só o colchão' : '');
      return { base, preco, sep };
    });
    if (linhas.length === 1) {
      const l = linhas[0];
      const tit = [(op.qtd > 1 ? op.qtd + 'x ' : '') + op.produto_nome + (med ? ' – ' + med : ''), l.base.startsWith('+') ? l.base.replace(/^\+ /, 'com ') : (l.base ? `(${l.base})` : '')].filter(Boolean).join(' ');
      return `*${i + 1}) ${tit}*\n${l.preco}${l.sep}\n`;
    }
    return `*${i + 1}) ${op.qtd > 1 ? op.qtd + 'x ' : ''}${op.produto_nome}${med ? ' – ' + med : ''}*\n` + linhas.map(l => `• ${l.base.replace(/^\+ /, 'com ')}: ${l.preco}${l.sep}`).join('\n') + '\n';
  }).join('\n');
}

// "Pedro e Ana" (ou "Pedro & Ana") no Chamar de ou no Nome vira "vocês"; um nome só, "você"
const voce = nome => /\s(e|&)\s/i.test(String(nome || '').trim()) ? 'vocês' : 'você';
function montarMensagem(o) {
  const nome = o.chamar_de || (o.cliente_nome || '').split(' ')[0];
  return String(S.config.msg_orcamento || '')
    .replaceAll('{nome}', nome)
    .replaceAll('{voce}', voce(nome + ' ' + (o.cliente_nome || '')))
    .replaceAll('{numero}', o.numero)
    .replaceAll('{opcoes}', textoOpcoes(o) + (String(o.obs_cliente || '').trim() ? '\n\n📝 ' + String(o.obs_cliente).trim() + '\n' : ''))
    .replaceAll('{link}', urlCliente(o.token))
    .replaceAll('{validade}', fmtData(o.validade).slice(0, 5))
    .replaceAll('{atendente}', o.atendente_nome || S.perfil.nome);
}

// quando o navegador bloqueia a aba nova: mostra um botão para abrir
function abrirLink(url, rot) {
  const m = document.createElement('div'); m.className = 'modal'; document.body.appendChild(m); m.__fechar = () => m.remove();
  m.innerHTML = `<div class="painel" style="max-width:420px;text-align:center"><p>Orçamento salvo ✔</p><a class="btn wa" href="${esc(url)}" ${url.startsWith('whatsapp:') ? '' : 'target="_blank" rel="noopener"'} style="display:block;margin:12px 0">${rot}</a><button class="btn lnk" data-x>Fechar</button></div>`;
  $('a', m).onclick = () => setTimeout(() => m.remove(), 300); $('[data-x]', m).onclick = m.__fechar;
}
async function salvarOrc(acao) {
  if (!(await pinOk('salvar o orçamento'))) return;
  const o = E;
  // travas contra erros bobos
  if (!o.cliente_nome.trim()) return toast('Falta o nome do cliente', true);
  if (!o.interesse || !o.padrao) return toast('Marque o interesse e o padrão do cliente', true);
  if (!String(o.comentarios || '').trim()) return toast('Escreva um comentário sobre o atendimento', true);
  if (acao === 'enviar' && soDigitos(o.telefone).length < 10) return toast('WhatsApp do cliente incompleto (com DDD)', true);
  if (!o.opcoes.length) return toast('Adicione pelo menos uma opção', true);
  if (o.opcoes.some(op => !op.medida)) return toast('Escolha a medida de todas as opções', true);
  garantirFavorita();
  if (window.__salvandoOrc) return; // evita gravar duas vezes com clique duplo
  window.__salvandoOrc = true; $$('#bEnviar,#bSalvar,#bImp').forEach(b => b.disabled = true);
  o.cidade = normCidade(o.cidade);
  const janela = acao !== 'salvar' && !(acao === 'enviar' && waApp()) ? window.open('', '_blank') : null; // abre já (evita bloqueio de pop-up); aplicativo do WhatsApp não precisa
  try {
    // cliente
    let cliente_id = o.cliente_id || null;
    if (!cliente_id) {
      const d = soDigitos(o.telefone);
      if (d.length >= 10) {
        const { data } = await sb.from('clientes').select('id').ilike('telefone', '%' + d.slice(-8) + '%').limit(1);
        cliente_id = data?.[0]?.id || null;
      }
      if (!cliente_id) {
        const { data, error } = await sb.from('clientes').insert({ nome: o.cliente_nome.trim(), telefone: o.telefone, cidade: o.cidade }).select('id').single();
        if (error) throw error;
        cliente_id = data.id;
      }
    }
    const fav = o.opcoes.flatMap(op => op.linhas.map(l => ({ op, l }))).find(x => x.l.favorita);
    const registro = {
      cliente_id, cliente_nome: o.cliente_nome.trim(), chamar_de: o.chamar_de, telefone: o.telefone, cidade: o.cidade,
      interesse: o.interesse, padrao: o.padrao, comentarios: o.comentarios, obs_cliente: String(o.obs_cliente || '').trim() || null, arquiteto: o.arquiteto, arquiteto_id: o.arquiteto ? (o.arquiteto_id || null) : null, faixas: o.faixas || FX_PADRAO, validade: o.validade || null, entradas: (o.entradas || []).length ? o.entradas : null, entrada: (o.entradas || [])[0]?.v || null, entrada_parcelas: (o.entradas || [])[0]?.n || null, chamar_em: o.chamar_em || null,
      video_ids: o.video_ids, status: o.status, retomar_em: o.retomar_em || null, pedido: o.pedido || null,
      toque2_feito: o.toque2_feito || null, toque3_feito: o.toque3_feito || null, toque4_feito: o.toque4_feito || null, toque5_feito: o.toque5_feito || null,
      valor_favorita: fav ? calcLinha(fav.op, fav.l, o.arquiteto).total : null,
      video_rotulos: (() => { const rot = {}; o.opcoes.forEach(op => [op.produto_id, ...op.linhas.flatMap(l => [l.base_id, ...(l.extras || []).map(x => x.produto_id)])].filter(Boolean).forEach(pid => { const pr = produto(pid); if (pr) videosDoProduto(pr).forEach(v => (rot[v] = rot[v] || new Set()).add(pr.nome)); }));
        return Object.fromEntries(Object.entries(rot).map(([k, s]) => [k, [...s].join(', ')])); })()
    };
    if (!o.id) { registro.atendente_id = S.perfil.id; registro.atendente_nome = S.perfil.nome; registro.data = o.data; }
    // orçamento lido da ficha de papel: usa o nº impresso no talão, se estiver livre
    if (!o.id && o.numero_ficha) { const nf = Number(o.numero_ficha); const { data: ja } = await sb.from('orcamentos').select('id').eq('numero', nf).limit(1);
      if (ja && ja.length) toast('O nº ' + nf + ' da ficha já existe no sistema: o orçamento vai ganhar outro número', true); else registro.numero = nf; }
    if (acao === 'enviar') registro.enviado_em = new Date().toISOString();
    const q = o.id ? sb.from('orcamentos').update(registro).eq('id', o.id) : sb.from('orcamentos').insert(registro);
    const { data: salvo, error } = await q.select('*').single();
    if (error) throw error;
    if (registro.numero) await sb.rpc('ajustar_seq_orcamento');
    // opções e linhas (regrava tudo)
    await sb.from('orcamento_opcoes').delete().eq('orcamento_id', salvo.id);
    for (const [i, op] of o.opcoes.entries()) {
      const { data: no, error: e1 } = await sb.from('orcamento_opcoes').insert({ orcamento_id: salvo.id, ordem: i + 1, qtd: op.qtd || 1, produto_id: op.produto_id, produto_nome: op.produto_nome, medida: op.medida, tecido: op.tecido || '', preco_18x: op.preco_18x, preco_de: op.preco_de }).select('id').single();
      if (e1) throw e1;
      const linhas = op.linhas.map((l, j) => ({ opcao_id: no.id, ordem: j + 1, base_id: l.base_id, base_nome: l.base_nome, tecido: l.tecido, preco_base_18x: l.preco_base_18x || 0, preco_base_de: l.preco_base_de, separado: !!l.separado, favorita: !!l.favorita, extras: l.extras || [], showroom: l.showroom || null }));
      const { error: e2 } = await sb.from('orcamento_linhas').insert(linhas);
      if (e2) throw e2;
    }
    Object.assign(o, salvo);
    const destino = acao === 'enviar' ? linkWA(o.telefone, montarMensagem(o)) : acao === 'imprimir' ? urlCliente(o.token) + '&nv=1&print=1' : null;
    if (destino && janela) janela.location = destino;
    else if (destino && destino.startsWith('whatsapp:') && (!navigator.userActivation || navigator.userActivation.isActive)) location.href = destino;
    else if (destino) abrirLink(destino, acao === 'enviar' ? '💬 Abrir o WhatsApp' : '🖨️ Abrir para imprimir');
    toast(`Orçamento nº ${o.numero} salvo ✔`); window.__sujo = false;
    if (location.hash !== '#orc/' + o.id) history.replaceState(null, '', '#orc/' + o.id);
    telaOrcamento(o.id);
  } catch (e) { if (janela) janela.close(); falhou(e); }
  finally { window.__salvandoOrc = false; $$('#bEnviar,#bSalvar,#bImp').forEach(b => b.disabled = false); }
}

// ================= OPORTUNIDADES =================
let F = { st: 'abertas', q: '' };
// orçamentos feitos no sistema (a partir da virada) têm controle de envio; os importados das planilhas não
const VIRADA = '2026-12-18';
async function telaOportunidades() {
  moldura('oport', `<h1>Oportunidades</h1>
    <div class="filtros">
      <input class="in" id="fq" placeholder="Buscar cliente, nº, cidade, produto…" style="min-width:280px" value="${esc(F.q)}">
      <select class="in" id="fst"><option value="abertas">Em aberto</option><option value="todas">Todas</option>${STATUS.map(s => `<option>${s}</option>`).join('')}</select>
      <span class="sp"></span><a class="btn peq" href="#novo">+ Novo orçamento</a>
    </div><div id="lista" class="muted">Carregando…</div>`);
  $('#fst').value = F.st;
  const { data, error } = await sb.from('orcamentos').select('*, orcamento_opcoes(produto_nome, medida)').order('numero', { ascending: false }).limit(1000);
  if (error) return falhou(error);
  const norm = s => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const render = () => {
    const q = norm(F.q);
    const lst = data.filter(o => (F.st === 'todas' || (F.st === 'abertas' ? !FECHADOS.includes(o.status) && !(o.status === 'Concorrência' && (o.reeng_feito || somaDias(o.data, 120) > hojeISO())) : o.status === F.st)) &&
      (!q || norm([o.numero, o.cliente_nome, o.cidade, o.telefone, o.comentarios, ...(o.orcamento_opcoes || []).map(x => x.produto_nome)].join(' ')).includes(q)));
    const tot = lst.reduce((s, o) => s + Number(o.valor_favorita || 0), 0);
    $('#lista').className = '';
    $('#lista').innerHTML = `<p class="small muted" style="margin-bottom:8px">${lst.length} oportunidade(s) · ${brl(tot)} em favoritas</p>
      <table class="t"><tr><th>Nº</th><th>Data</th><th>Cliente</th><th>Cidade</th><th>Opções</th><th>Favorita</th><th>Status</th><th>Próximo passo</th><th>👀</th></tr>
      ${lst.map(o => { const p = proximoPasso(o); const atras = p.quando && p.quando < hojeISO() && p.tipo !== 'fechado';
        return `<tr class="cl" data-id="${o.id}"><td><b>${o.numero}</b></td><td>${fmtDataCurta(o.data)}</td><td>${esc(o.cliente_nome)}<br><small class="muted">${esc(o.atendente_nome || '')}</small></td><td>${esc(o.cidade || '')}</td>
        <td class="small">${(o.orcamento_opcoes || []).map(x => esc(x.produto_nome)).join(', ')}</td><td><b>${brl(o.valor_favorita)}</b></td>
        <td><span class="st ${stClasse(o.status)}">${esc(o.status)}</span>${o.enviado_em ? `<br><small class="muted" style="white-space:nowrap">📤 ${new Date(o.enviado_em).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })} ${new Date(o.enviado_em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</small><br><small style="white-space:nowrap;${o.visualizacoes ? 'color:#2e7d4f;font-weight:700' : 'color:#8a93a6'}">${o.visualizacoes ? '👀 abriu o link' : 'não abriu ainda'}</small>` : (o.data >= VIRADA && !['Venda Efetuada', 'Desistência'].includes(o.status) ? '<br><small style="color:#d64545;font-weight:700">⚠ não enviado</small>' : '')}</td>
        <td class="small" style="${atras ? 'color:#d64545;font-weight:700' : ''}">${p.tipo === 'fechado' ? '—' : esc(p.txt) + (p.quando ? ' · ' + fmtDataCurta(p.quando) : '')}</td>
        <td class="small">${o.visualizacoes || ''}</td></tr>`; }).join('')}</table>`;
    $$('tr.cl').forEach(tr => tr.onclick = () => location.hash = '#orc/' + tr.dataset.id);
  };
  $('#fq').oninput = e => { F.q = e.target.value; render(); };
  $('#fst').onchange = e => { F.st = e.target.value; render(); };
  render();
}

// ================= CATÁLOGO =================
let FC = { tipo: 'colchao', q: '', falta: false };
async function telaCatalogo() {
  await recarregarProdutos();
  moldura('cat', `<h1>Catálogo <span>${S.produtos.filter(p => p.ativo).length} produtos</span></h1>
    <div class="filtros">
      <div class="chips" id="ftp">${[['colchao', 'Colchões'], ['base', 'Bases e camas'], ['acessorio', 'Acessórios'], ['inativo', `Inativos (${S.produtos.filter(p => !p.ativo).length})`]].map(([v, t]) => `<span class="chip ${FC.tipo === v ? 'on' : ''}" data-v="${v}">${t}</span>`).join('')}</div>
      <span class="chip ${FC.falta ? 'on' : ''}" id="fFalta" style="cursor:pointer">⚠️ Só os que faltam foto/descrição</span>
      <input class="in" id="fcq" placeholder="Buscar…" value="${esc(FC.q)}">
      <span class="sp"></span>
      <label class="btn sec peq" style="cursor:pointer">📷 Importar fotos da pasta<input type="file" accept="image/*" multiple hidden id="bImpFotos"></label>
      <button class="btn peq" id="bNovoP">+ Produto</button>
    </div><div id="cat"></div>`);
  const render = () => {
    const q = FC.q.toLowerCase();
    const lst = S.produtos.filter(p => (FC.tipo === 'inativo' ? !p.ativo : p.ativo && p.tipo === FC.tipo) && (!FC.falta || (p.ativo && falta(p).length)) && (!q || (p.nome + ' ' + p.grupo).toLowerCase().includes(q)));
    const chaveG = p => (p.fornecedor || 'Sem fornecedor') + ' · ' + (p.grupo || 'Outros');
    const grupos = [...new Set(lst.map(chaveG))];
    $('#cat').innerHTML = grupos.map(g => `<h2>${esc(g)}</h2><div class="catgrid">${lst.filter(p => chaveG(p) === g).map(p => `
      <div class="prod" data-id="${p.id}"><div class="ft">${p.fotos[0] ? `<img src="${esc(p.fotos[0])}">` : 'sem foto'}</div>
      <div class="pb"><b>${esc(p.nome)}</b><small>${ORDEM_MEDIDAS.filter(m => p.precos[m]).map(m => m === 'Único' ? brl(p.precos[m].preco_18x) : m.replace('Solt. Americano', 'S.Amer.')).join(' · ')}</small>
      ${!p.ativo ? '<div class="falta">INATIVO</div>' : (falta(p).length ? `<div class="falta">⚠️ Falta ${falta(p).join(' e ')}</div>` : '')}</div></div>`).join('')}</div>`).join('') || '<div class="vazio">Nada encontrado</div>';
    $$('.prod').forEach(el => el.onclick = () => editarProduto(produto(Number(el.dataset.id))));
  };
  $$('#ftp .chip').forEach(c => c.onclick = () => { FC.tipo = c.dataset.v; $$('#ftp .chip').forEach(x => x.classList.toggle('on', x === c)); render(); });
  $('#fcq').oninput = e => { FC.q = e.target.value; render(); };
  $('#fFalta').onclick = () => { FC.falta = !FC.falta; $('#fFalta').classList.toggle('on', FC.falta); render(); };
  $('#bImpFotos').onchange = e => importarFotos([...e.target.files]);
  $('#bNovoP').onclick = () => editarProduto({ id: null, tipo: FC.tipo === 'inativo' ? 'colchao' : FC.tipo, nome: '', grupo: '', fornecedor: '', fotos: [], video_ids: [], ativo: true, precos: {}, precosT: {}, tecs: [] });
  render();
}
async function recarregarProdutos() {
  const { data } = await sb.from('produtos').select('*, produto_precos(*)').order('ordem');
  S.produtos = (data || []).map(prepProduto);
}

function editarProduto(p0) {
  const p = JSON.parse(JSON.stringify(p0));
  const meds = p.tipo === 'colchao' ? ORDEM_MEDIDAS : ORDEM_MEDIDAS.filter(m => m !== 'Viúva');
  const m = document.createElement('div');
  m.className = 'modal';
  m.innerHTML = `<div class="painel">
    <div class="row"><h1 style="margin:0">${p.id ? 'Editar produto' : 'Novo produto'}</h1><span class="sp"></span><button class="x" id="fechar">×</button></div>
    <div class="grid" style="grid-template-columns:2fr 1fr 1fr;margin-top:12px">
      <div><label class="l">Nome que aparece pro cliente</label><input class="in" id="pNome" value="${esc(p.nome)}"></div>
      <div><label class="l">Fornecedor *</label><input class="in" id="pForn" list="lForn" value="${esc(p.fornecedor || '')}" placeholder="Restonic, Sergio…">
        <datalist id="lForn">${[...new Set(S.produtos.map(x => x.fornecedor).filter(Boolean))].map(f => `<option value="${esc(f)}">`).join('')}</datalist></div>
      <div><label class="l">Grupo</label><input class="in" id="pGrupo" value="${esc(p.grupo || '')}"></div>
    </div>
    ${p.nome_lista ? `<p class="small muted" style="margin-top:4px">Na Lista de Preços: ${esc(p.nome_lista)}</p>` : ''}
    ${p.tipo !== 'acessorio' ? `<div class="grid" style="grid-template-columns:1fr 1fr 1fr;margin-top:10px">
      <div><label class="l">Nível de conforto</label><input class="in" id="pConf" value="${esc(p.conforto || '')}" placeholder="Intermediário macio"></div>
      <div><label class="l">Suporte de peso</label><input class="in" id="pSup" value="${esc(p.suporte_peso || '')}" placeholder="180 kg"></div>
      <div><label class="l">Altura</label><input class="in" id="pAlt" value="${esc(p.altura || '')}" placeholder="35 cm"></div></div>` : ''}
    <label class="l" style="margin-top:10px">Descrição (igual vocês mandam no WhatsApp)</label>
    <textarea class="in" id="pDesc" rows="9">${esc(p.descricao || '')}</textarea>
    <label class="l" style="margin-top:12px">Fotos (a primeira é a capa)</label>
    <div class="fotos" id="pFotos"></div>
    ${p.tipo !== 'base' ? `<label class="l" style="margin-top:12px">Vídeos de tecnologia deste produto (marcados sozinhos no orçamento)</label>
    ${S.videos.filter(v => v.uso === 'tecnologia').map(v => videosAuto(p).includes(v.id) ? `<label class="vid"><input type="checkbox" checked disabled> ${esc(v.titulo)} <small class="muted">(automático: está na descrição)</small></label>` : `<label class="vid"><input type="checkbox" data-pv="${v.id}" ${p.video_ids.includes(v.id) ? 'checked' : ''}> ${esc(v.titulo)}</label>`).join('')}` : ''}
    <label class="l" style="margin-top:12px">Tecidos / faixas de preço (separe por vírgula; deixe vazio se o preço não muda com o tecido)</label>
    <input class="in" id="pTecs" value="${esc(p.tecs.join(', '))}" placeholder="Ex.: Linho, Suede">
    <label class="l" style="margin-top:12px">Preços 18x${p.tipo === 'colchao' ? ' e "De"' : ''} por medida</label>
    <div id="pPrecos" style="overflow-x:auto"></div>
    <p class="small muted" style="margin-top:4px">Deixe em branco a medida que não existe.</p>
    <div class="row" style="margin-top:12px"><div class="tog ${p.ativo ? 'on' : ''}" id="pAtivo"><div class="sw"></div> Ativo (aparece na busca do orçamento)</div><div class="tog ${p.simples ? 'on' : ''}" id="pSimples" style="margin-left:18px"><div class="sw"></div> Item simples (não precisa de foto nem descrição)</div></div>
    <div class="row" style="margin-top:18px"><button class="btn sp" id="pSalvar">Salvar produto</button><button class="btn sec" id="pCanc">Cancelar</button></div>
  </div>`;
  document.body.appendChild(m);
  listaBusca($('#pForn', m), () => S.produtos.map(x => x.fornecedor));
  // só sai sem salvar depois de confirmar (clicar fora da janela não fecha mais)
  let mexeu = false;
  m.addEventListener('input', () => mexeu = true); m.addEventListener('change', () => mexeu = true);
  m.addEventListener('click', e => { if (e.target.closest('button, .tog, [data-rm], [data-cap]') && !e.target.closest('#fechar, #pCanc, #pSalvar')) mexeu = true; });
  const fechar = () => { if (mexeu && !confirm('Sair sem salvar? O que você mudou neste produto vai se perder.')) return; m.remove(); };
  m.__fechar = fechar;
  $('#fechar', m).onclick = fechar; $('#pCanc', m).onclick = fechar;
  $('#pAtivo', m).onclick = () => { p.ativo = !p.ativo; $('#pAtivo', m).classList.toggle('on', p.ativo); };
  $('#pSimples', m).onclick = () => { p.simples = !p.simples; $('#pSimples', m).classList.toggle('on', p.simples); };
  // tabela de preços (medida × tecido)
  const lerNum = v => { v = String(v ?? '').trim(); if (!v) return null; return Number(v.replace(/R\$|\s|\./g, '').replace(',', '.')); };
  let tecsEd = p.tecs.length ? [...p.tecs] : [''];
  const valsEd = {}; // 'tec|med' -> {a: 18x, d: De}
  tecsEd.forEach(t => meds.forEach(md => { const x = (p.precosT || {})[t]?.[md]; if (x) valsEd[t + '|' + md] = { a: x.preco_18x, d: x.preco_de }; }));
  const lerTabela = () => $$('[data-pt]', m).forEach(i => { const k = i.dataset.pt; valsEd[k] = valsEd[k] || {}; valsEd[k][i.dataset.c] = i.value; });
  const desenharPrecos = () => {
    const comDe = p.tipo === 'colchao' && tecsEd.length === 1;
    $('#pPrecos', m).innerHTML = `<table class="t" style="box-shadow:none;border:1px solid #eceff5"><tr><th>Medida</th>${tecsEd.map(t => `<th>${t ? esc(t) : '18x'}</th>`).join('')}${comDe ? '<th>"De"</th>' : ''}</tr>
      ${meds.map(md => `<tr><td>${md}</td>${tecsEd.map(t => `<td><input class="in" data-pt="${esc(t + '|' + md)}" data-c="a" value="${valsEd[t + '|' + md]?.a ?? ''}" inputmode="decimal" style="min-width:80px"></td>`).join('')}${comDe ? `<td><input class="in" data-pt="${esc(tecsEd[0] + '|' + md)}" data-c="d" value="${valsEd[tecsEd[0] + '|' + md]?.d ?? ''}" inputmode="decimal"></td>` : ''}</tr>`).join('')}</table>`;
  };
  desenharPrecos();
  $('#pTecs', m).onchange = () => {
    lerTabela();
    const novos = $('#pTecs', m).value.split(',').map(s => s.trim()).filter(Boolean);
    // se antes era sem tecido e agora tem, os preços únicos passam pro primeiro tecido
    if (tecsEd.length === 1 && tecsEd[0] === '' && novos.length) meds.forEach(md => { if (valsEd['|' + md]) valsEd[novos[0] + '|' + md] = valsEd['|' + md]; });
    tecsEd = novos.length ? novos : [''];
    desenharPrecos();
  };
  $$('[data-pv]', m).forEach(c => c.onchange = () => { const v = Number(c.dataset.pv); p.video_ids = c.checked ? [...new Set([...p.video_ids, v])] : p.video_ids.filter(x => x !== v); });

  // foto de uma medida só (ex.: baú solteiro x queen): o cliente vê a foto da medida orçada
  p.fotos_med = p.fotos_med || {};
  const medsFoto = () => { const ks = Object.keys(p.precos || {}); return meds.filter(md => ks.includes(md)); };
  const desenharFotos = () => {
    const mf = medsFoto();
    $('#pFotos', m).innerHTML = p.fotos.map((u, i) => `<div class="f"><img src="${esc(u)}" title="Clique para ver inteira" onclick="window.open(this.src)">${i === 0 ? '<span class="cap">CAPA</span>' : `<button data-cap="${i}" style="right:auto;left:3px">capa</button>`}<button data-rm="${i}">✕</button>${mf.length > 1 ? `<select data-fm="${i}" title="Medida que esta foto mostra" style="position:absolute;left:3px;right:3px;bottom:3px;font-size:11px;padding:1px;border-radius:4px;border:1px solid #ccc;background:#fff"><option value="">Todas as medidas</option>${mf.map(md => `<option ${p.fotos_med[u] === md ? 'selected' : ''}>${esc(md)}</option>`).join('')}</select>` : ''}</div>`).join('') +
      `<label class="up">+ Adicionar<br>fotos<input type="file" accept="image/*" multiple hidden id="pUp"></label>`;
    $$('[data-rm]', m).forEach(b => b.onclick = () => { delete p.fotos_med[p.fotos[Number(b.dataset.rm)]]; p.fotos.splice(Number(b.dataset.rm), 1); desenharFotos(); });
    $$('[data-fm]', m).forEach(sl => sl.onchange = () => { const u = p.fotos[Number(sl.dataset.fm)]; if (sl.value) p.fotos_med[u] = sl.value; else delete p.fotos_med[u]; });
    $$('[data-cap]', m).forEach(b => b.onclick = () => { const i = Number(b.dataset.cap); p.fotos.unshift(p.fotos.splice(i, 1)[0]); desenharFotos(); });
    $('#pUp', m).onchange = async e => {
      for (const f of e.target.files) {
        try {
          const blob = await reduzirImagem(f, 1600);
          const caminho = `produtos/${Date.now()}-${Math.random().toString(36).slice(2, 7)}.jpg`;
          const { error } = await sb.storage.from('fotos').upload(caminho, blob, { contentType: 'image/jpeg' });
          if (error) throw error;
          p.fotos.push(sb.storage.from('fotos').getPublicUrl(caminho).data.publicUrl);
          desenharFotos();
        } catch (er) { falhou(er); }
      }
    };
  };
  desenharFotos();

  $('#pSalvar', m).onclick = async () => {
    const reg = {
      tipo: p.tipo, nome: $('#pNome', m).value.trim(), grupo: $('#pGrupo', m).value.trim(), fornecedor: $('#pForn', m).value.trim(),
      conforto: $('#pConf', m)?.value.trim() || null, suporte_peso: $('#pSup', m)?.value.trim() || null, altura: $('#pAlt', m)?.value.trim() || null,
      descricao: $('#pDesc', m).value.trim() || null, fotos: p.fotos, video_ids: p.video_ids, ativo: p.ativo, simples: !!p.simples,
      fotos_med: Object.fromEntries(Object.entries(p.fotos_med).filter(([u]) => p.fotos.includes(u)))
    };
    if (!reg.nome) return toast('Falta o nome', true);
    if (!reg.fornecedor) return toast('Falta o fornecedor', true);
    lerTabela();
    reg.tecidos = tecsEd[0] === '' ? [] : tecsEd;
    const precos = tecsEd.flatMap(t => meds.map(md => { const v = valsEd[t + '|' + md] || {}; return { medida: md, tecido: t, preco_18x: lerNum(v.a), preco_de: p.tipo === 'colchao' ? lerNum(v.d) : null }; }));
    if (precos.some(x => x.preco_18x != null && isNaN(x.preco_18x))) return toast('Algum preço está inválido', true);
    try {
      let id = p.id;
      if (id) {
        const { error } = await sb.from('produtos').update(reg).eq('id', id); if (error) throw error;
        // camas com e sem USB/LED: a foto vale para as duas (a descrição continua separada)
        const gm = gemea(p0); if (gm) { const { error: eg } = await sb.from('produtos').update({ fotos: reg.fotos, fotos_med: reg.fotos_med }).eq('id', gm.id); if (eg) throw eg; }
      } else { const { data, error } = await sb.from('produtos').insert({ ...reg, ordem: 9999 }).select('id').single(); if (error) throw error; id = data.id; }
      const { error: ed } = await sb.from('produto_precos').delete().eq('produto_id', id); if (ed) throw ed;
      const ins = precos.filter(x => x.preco_18x != null).map(x => ({ ...x, produto_id: id }));
      if (ins.length) { const { error } = await sb.from('produto_precos').insert(ins); if (error) throw error; }
      toast('Produto salvo ✔'); m.remove(); telaCatalogo();
    } catch (e) { falhou(e); }
  };
}

// Importa várias fotos de uma vez: o nome do arquivo diz a qual produto pertence
// (ex.: "SHARON.jpeg" -> Sharon; "MICHIGAN.jpeg" -> todos os Michigan)
const FOTO_LINHA_TODA = ['PILLOW TOP', 'MICHIGAN MALHA', 'MICHIGAN POLIESTER']; // arquivos que valem pra todos os produtos com esse nome
const MAPA_FOTOS = {
  'MICHIGAN MALHA': ['MICHIGAN D45 MALHA', 'MICHIGAN D33 MALHA', 'MICHIGAN D28 MALHA'],
  'MICHIGAN POLIESTER': ['MICHIGAN D45 POLIESTER', 'MICHIGAN D33 POLIESTER', 'MICHIGAN D28 POLIESTER'],
  'HARWAY 25': ['HARWAY FIRME 25'], 'HARWAY LATEX': ['HARWAY LATEX POLIAMIDA 30'],
  'ECOPURE': ['STALLION ECOPURE TALALAY'], 'HIGH RESILIENCE': ['HIGH RES 22'], 'FIRM': ['FIRM 25 SUPERLASTIC'],
  'STRONG': ['STRONG 29 POSTURE'], 'STRONG EURO': ['STRONG EURO FIRME 29 POSTURE'],
  'BOX TRADICIONAL RESTONIC': ['BASE TRADICIONAL PÉ MADEIRA'], 'BICAMA RESTONIC': ['BICAMA BAIXA'], 'CAMA DE EMBUTIR': ['CAMA INVERTIDA EMBUTIR 45° CHUMBO (29CM)'],
  'TRIUMPH VISCO': ['TRIUMPH VISCO 30 HIGHCORE'],
  'PILLOW TOP': ['PILLOW TOP'], 'BABY SLEEP': ['BABYSAFE']
};
async function importarFotos(arquivos) {
  if (!arquivos.length) return;
  const norm = s => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().trim();
  const achados = [], semDono = [], ambiguas = [];
  for (const f of arquivos) {
    const chave = norm(f.name.replace(/\.[^.]+$/, ''));
    const alvos = MAPA_FOTOS[chave] || [chave];
    let prods = S.produtos.filter(p => alvos.some(a => norm(p.nome_lista || p.nome).startsWith(norm(a))));
    // uma foto só vai pra vários produtos quando é a mesma foto pra linha toda (ex.: Michigan)
    if (prods.length > 1 && !FOTO_LINHA_TODA.includes(chave)) {
      const exato = prods.filter(p => alvos.some(a => norm(p.nome_lista || p.nome) === norm(a)));
      if (exato.length === 1) prods = exato; else { ambiguas.push(`${f.name} (${prods.map(p => p.nome).join(' / ')})`); continue; }
    }
    // camas com e sem USB/LED usam a mesma foto: leva a "gêmea" junto
    prods = [...new Set([...prods, ...prods.map(gemea).filter(Boolean)])];
    if (prods.length) achados.push({ f, prods }); else semDono.push(f.name);
  }
  if (!achados.length) return toast('Nenhuma foto bateu com o nome de um produto', true);
  const lista = achados.map(a => `• ${a.f.name} → ${a.prods.length > 1 ? a.prods.length + ' produtos (' + a.prods[0].nome + '…)' : a.prods[0].nome}`).join('\n');
  if (!confirm(`Vou colocar estas fotos:\n\n${lista}${semDono.length ? `\n\nSem produto no catálogo (ignoradas):\n${semDono.join(', ')}` : ''}${ambiguas.length ? `\n\nServem pra mais de um produto, coloque pelo Catálogo no produto certo:\n${ambiguas.join('\n')}` : ''}\n\nA foto da pasta vira a capa do produto (se subir de novo, ela troca a capa, não duplica).\n\nContinuar?`)) return;
  toast('Enviando fotos… aguarde');
  let n = 0;
  try {
    for (const a of achados) {
      const blob = await reduzirImagem(a.f, 1600);
      const chave = semEsp(a.f.name.replace(/\.[^.]+$/, ''));
      const caminho = `produtos/pasta-${chave}.jpg`;
      const { error } = await sb.storage.from('fotos').upload(caminho, blob, { contentType: 'image/jpeg', upsert: true });
      if (error) throw error;
      const url = sb.storage.from('fotos').getPublicUrl(caminho).data.publicUrl + '?v=' + Date.now();
      const nosso = u => u.includes('/storage/v1/object/public/fotos/produtos/');
      for (const p of a.prods) {
        // tira a versão anterior desta mesma foto e troca a capa se ela era nossa (não duplica ao subir de novo)
        let fotos = (p.fotos || []).filter(u => !u.includes(`/produtos/pasta-${chave}.jpg`));
        if (fotos.length && nosso(fotos[0]) && !fotos[0].includes('/produtos/pasta-')) fotos = fotos.slice(1);
        fotos = [url, ...fotos];
        const { error: e2 } = await sb.from('produtos').update({ fotos }).eq('id', p.id);
        if (e2) throw e2;
        p.fotos = fotos; n++;
      }
    }
    toast(`Pronto: fotos colocadas em ${n} produtos ✔`);
  } catch (e) { falhou(e); }
  telaCatalogo();
}

function reduzirImagem(file, max) {
  return new Promise((ok, erro) => {
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      c.toBlob(b => b ? ok(b) : erro('Falha ao processar imagem'), 'image/jpeg', 0.85);
    };
    img.onerror = () => erro('Arquivo de imagem inválido');
    img.src = URL.createObjectURL(file);
  });
}

// ================= AJUSTES =================
async function telaAjustes() {
  const c = S.config;
  const campos = [
    ['msg_orcamento', 'Mensagem do orçamento', 'Use {nome}, {voce} (vira "vocês" quando o Nome ou o Chamar de tem dois nomes, ex.: Pedro e Ana), {numero}, {opcoes}, {link}, {validade}, {atendente}'],
    ['msg_toque2', 'Mensagem do 2º toque', 'Use {nome} e {video} (vídeo Rolled)'],
    ['msg_toque3', 'Mensagem do 3º toque', '{nome}'], ['msg_toque4', 'Mensagem do 4º toque', '{nome}'],
    ['msg_toque5', 'Mensagem do 5º toque', '{nome}'], ['msg_reeng', 'Mensagem de reengajamento (concorrência, 120 dias)', '{nome}'],
    ['msg_adiou', 'Mensagem de quem adiou (vai na data do Retomar em)', '{nome}'],
    ['msg_parabens', 'Mensagem de parabéns (pós-venda)', 'Use {nome}, {numero} (pedido) e {atendente} (quem vendeu)'],
    ['msg_avaliacao', 'Mensagem de avaliação (até 5 dias depois da entrega)', 'Use {link} (link de avaliação do Google)']
  ];
  moldura('aj', `<h1>Ajustes</h1>
    <div class="card"><h3>Vídeos</h3><div id="vids"></div>
      <div class="row" style="margin-top:10px"><input class="in" id="vT" placeholder="Título (ex.: Látex natural)"><input class="in" id="vU" placeholder="Link do vídeo"><select class="in" id="vUso" style="width:auto"><option value="tecnologia">Tecnologia (vai no link)</option><option value="toque2">2º toque (Rolled)</option></select><button class="btn peq" id="vAdd">Adicionar</button></div>
      <div class="row" style="margin-top:10px"><label class="btn sec peq">📹 Enviar vídeos do computador<input type="file" id="vArq" accept="video/*" multiple hidden></label>
      <span class="small muted">O nome do arquivo vira o nome da tecnologia (ex.: VIDEO COOPER COOLING.mp4 → Cooper Cooling). O vídeo vai sozinho no orçamento de todo colchão que tem esse nome na descrição.</span></div></div>
    <div class="card"><h3>WhatsApp neste computador</h3><div class="row">
      <label class="vid"><input type="radio" name="waM" value="app" ${waApp() ? 'checked' : ''}> Aplicativo do WhatsApp (instalado no Windows): abre na hora, sem carregar</label>
      <label class="vid"><input type="radio" name="waM" value="web" ${waApp() ? '' : 'checked'}> WhatsApp Web (navegador)</label></div>
      <p class="small muted" style="margin-top:4px">Vale só para este computador e já fica salvo ao clicar. No celular continua abrindo o WhatsApp normal.</p></div>
    <div class="card"><h3>Geral</h3><div class="grid" style="grid-template-columns:1fr 1fr">
      <div><label class="l">WhatsApp da loja (botão da página do cliente)</label><input class="in" id="aWa" value="${esc(c.whatsapp_loja || '')}"></div>
      <div><label class="l">Validade padrão do orçamento (dias)</label><input class="in" id="aVal" value="${esc(c.validade_dias || 7)}"></div></div></div>
    ${campos.map(([k, t, h]) => `<div class="card"><h3>${t}</h3><textarea class="in" data-k="${k}" rows="${k === 'msg_orcamento' ? 10 : 6}">${esc(c[k] || '')}</textarea><p class="small muted" style="margin-top:4px">${h}</p></div>`).join('')}
    <button class="btn" id="aSalvar">Salvar ajustes</button>`);
  const desenharVids = () => {
    $('#vids').innerHTML = S.videos.map(v => `<div class="row" style="padding:5px 0;border-bottom:1px solid #f1f3f8"><b style="min-width:200px">${esc(v.titulo)}</b><a class="small sp" href="${esc(v.url)}" target="_blank">${esc(v.url)}</a><span class="st">${v.uso === 'toque2' ? '2º toque' : v.uso === 'restonic' ? 'Restonic · ' + esc(v.grupo || '') : 'tecnologia'}</span><button class="x" data-rv="${v.id}">×</button></div>`).join('') || '<p class="muted small">Nenhum vídeo.</p>';
    $$('[data-rv]').forEach(b => b.onclick = async () => { if (!confirm('Remover este vídeo?')) return; await sb.from('videos').delete().eq('id', b.dataset.rv); S.videos = S.videos.filter(v => v.id != b.dataset.rv); desenharVids(); });
  };
  $$('[name=waM]').forEach(r => r.onchange = () => { waModo(r.value); toast(r.value === 'app' ? 'Este computador vai abrir o aplicativo do WhatsApp ✔' : 'Este computador vai abrir o WhatsApp Web ✔'); });
  desenharVids();
  $('#vAdd').onclick = async () => {
    const titulo = $('#vT').value.trim(), url = $('#vU').value.trim(), uso = $('#vUso').value;
    if (!titulo || !url) return toast('Preencha título e link', true);
    const { data, error } = await sb.from('videos').insert({ titulo, url, uso }).select('*').single();
    if (error) return falhou(error);
    S.videos.push(data); $('#vT').value = ''; $('#vU').value = ''; desenharVids();
  };
  $('#vArq').onchange = async e => {
    const arqs = [...e.target.files]; e.target.value = '';
    for (const f of arqs) {
      const titulo = f.name.replace(/\.[^.]+$/, '').replace(/^v[ií]deo\s*/i, '').trim().toLowerCase().replace(/(^|\s)\S/g, s => s.toUpperCase());
      const ja = S.videos.find(v => semEsp(v.titulo) === semEsp(titulo));
      if (ja) { toast(`${titulo}: já cadastrado`); continue; }
      if (f.size > 50e6) { toast(`${titulo}: maior que 50 MB, não dá pra subir`, true); continue; }
      toast(`Enviando ${titulo}…`);
      const caminho = 'videos/' + semEsp(titulo) + '-' + Date.now() + '.' + (f.name.split('.').pop() || 'mp4').toLowerCase();
      const { error } = await sb.storage.from('fotos').upload(caminho, f, { contentType: f.type || 'video/mp4' });
      if (error) { falhou(error); continue; }
      const url = sb.storage.from('fotos').getPublicUrl(caminho).data.publicUrl;
      const { data, error: e2 } = await sb.from('videos').insert({ titulo, url, uso: 'tecnologia' }).select('*').single();
      if (e2) { falhou(e2); continue; }
      S.videos.push(data); desenharVids(); toast(`${titulo} ✔`);
    }
  };
  $('#aSalvar').onclick = async () => {
    const linhas = [{ chave: 'whatsapp_loja', valor: soDigitos($('#aWa').value) }, { chave: 'validade_dias', valor: Number($('#aVal').value) || 7 },
      ...$$('[data-k]').map(t => ({ chave: t.dataset.k, valor: t.value }))];
    const { error } = await sb.from('config').upsert(linhas);
    if (error) return falhou(error);
    linhas.forEach(l => S.config[l.chave] = l.valor);
    toast('Ajustes salvos ✔');
  };
}

iniciar();
