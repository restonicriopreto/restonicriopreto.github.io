// ===== Restonic Rio Preto – celular: barra de baixo, menu, Preço rápido e dica do rolled =====
const BBAR = [['hoje', '#hoje', '🏠', 'Hoje'], ['preco', '#preco', '💲', 'Preço'], ['vendas', '#vendas', '🧾', 'Vendas'], ['estoque', '#estoque', '📦', 'Estoque'], ['tv', '#tv', '📺', 'TV']];
(function () {
  const orig = moldura;
  moldura = function (ativo, conteudo) {
    const r = orig(ativo, conteudo);
    const app = document.querySelector('.app'); if (!app) return r;
    // atalho do Preço rápido também no menu do PC
    const nov = app.querySelector('.nav a[href="#novo"]');
    if (nov && !app.querySelector('.nav a[href="#preco"]')) nov.insertAdjacentHTML('afterend', `<a href="#preco" class="${ativo === 'preco' ? 'on' : ''}">💲 Preço rápido</a>`);
    app.insertAdjacentHTML('beforeend', `<nav class="bbar">${BBAR.map(([k, h, ic, t]) => `<a href="${h}" class="${ativo === k ? 'on' : ''}"><i>${ic}</i>${t}</a>`).join('')}<a href="#" id="bbMais"><i>☰</i>Mais</a></nav>`);
    $('#bbMais').onclick = e => { e.preventDefault(); app.classList.add('menu-aberto'); app.insertAdjacentHTML('beforeend', '<button class="menu-fechar" id="mnF">✕ Fechar</button>'); window.__voltarAbriu && window.__voltarAbriu();
      $('#mnF').onclick = () => { app.classList.remove('menu-aberto'); $('#mnF').remove(); window.__voltarFechou && window.__voltarFechou(); }; };
    app.querySelectorAll('.side .nav a').forEach(a => a.addEventListener('click', () => app.classList.remove('menu-aberto')));
    return r;
  };
  // dica do rolled na venda: qual peça pegar (a que vence primeiro)
  const tv = telaVenda;
  telaVenda = async function (id) { const r = await tv(id); try { await dicaRolled(id); } catch (e) { } return r; };
})();

async function dicaRolled(vendaId) {
  const { data: its } = await sb.from('venda_itens').select('id, produto_id, medida, qtd, descricao').eq('venda_id', vendaId).eq('origem', 'estoque').is('entregue_em', null).is('devolvido_em', null);
  for (const i of (its || []).filter(i => window.ehRolled && ehRolled(i.produto_id, i.descricao))) {
    const { data: us } = await sb.from('unidades').select('serie, abrir_ate').eq('produto_id', i.produto_id).eq('medida', i.medida).eq('local', 'deposito').is('venda_item_id', null).order('abrir_ate', { ascending: true, nullsFirst: false }).limit(i.qtd);
    const b = document.querySelector(`[data-ent="${i.id}"]`); if (!b || !us?.length) continue;
    b.closest('tr').querySelector('td .small')?.insertAdjacentHTML('beforeend', `<div style="color:#b85b16;margin-top:3px">👉 Pegar ${us.map(u => `série <b>${esc(u.serie || 's/ nº')}</b>${u.abrir_ate ? ' (abrir até ' + fmtDataCurta(u.abrir_ate) + ')' : ''}`).join(', ')}: a que vence primeiro</div>`);
  }
}

// ---------- Preço rápido (para falar com o cliente na loja; não mostra custo) ----------
const PR = { q: '', id: null, med: null, tec: '', base: null };
function telaPreco() {
  moldura('preco', `<h1>Preço rápido</h1><input class="pr-busca" id="prQ" placeholder="Digite o produto… (ex.: harway, meshcore)" value="${esc(PR.q)}" autocomplete="off"><div id="prC"></div>`);
  const busca = $('#prQ');
  const ordenar = ms => ms.sort((a, b) => ORDEM_MEDIDAS.indexOf(a) - ORDEM_MEDIDAS.indexOf(b));
  const fotoDe = p => (p.fotos || [])[0] || '';
  const lista = () => {
    const q = semEsp(PR.q);
    const l = S.produtos.filter(p => p.ativo && Object.keys(p.precos).length && (!q || semEsp(p.nome + ' ' + (p.nome_lista || '')).includes(q)))
      .sort((a, b) => ({ colchao: 0, base: 1, acessorio: 2 }[a.tipo] ?? 3) - ({ colchao: 0, base: 1, acessorio: 2 }[b.tipo] ?? 3) || a.nome.localeCompare(b.nome)).slice(0, q ? 12 : 30);
    $('#prC').innerHTML = `<div class="pr-lista">${l.map(p => `<div class="pr-item" data-p="${p.id}">${fotoDe(p) ? `<img src="${esc(fotoDe(p))}" loading="lazy">` : '<img>'}<div><b>${esc(p.nome)}</b><div class="small muted">${esc(TIPO_TXT[p.tipo] || '')}</div></div></div>`).join('') || '<p class="muted">Nada encontrado.</p>'}</div>`;
    $$('[data-p]').forEach(d => d.onclick = () => { PR.id = Number(d.dataset.p); const p = produto(PR.id); const ms = ordenar(Object.keys(p.precos));
      PR.med = ms.includes('Queen') ? 'Queen' : ms[0]; PR.tec = tecPadrao(p, PR.med, ''); PR.base = null; mostrar(); });
  };
  const voltaLista = () => { PR.id = null; PR.base = null; lista(); busca.focus(); };
  // Esc com um produto aberto volta para a lista (não sai da tela)
  window.__escPreco = () => { if (location.hash !== '#preco' || !PR.id || !$('#prVolta')) return false; voltaLista(); return true; };
  const mostrar = () => {
    const p = produto(PR.id); if (!p) return lista();
    const ms = ordenar(Object.keys(p.precos)); if (!ms.includes(PR.med)) PR.med = ms[0];
    PR.tec = tecPadrao(p, PR.med, PR.tec);
    const pc = precoDe(p, PR.med, PR.tec) || p.precos[PR.med] || {};
    const nomeB = b => `${b.nome}${b.fornecedor ? ' · ' + b.fornecedor : ''}`;
    // ordem das bases: Sergio (box, depois baú) · Restonic (box tradicional, cama designer/invertido, sistema de descanso) · Bonan · Noa · resto em ordem alfabética
    const ordemBase = b => { const f = semEsp(b.fornecedor || ''), n = semEsp(b.nome);
      if (f.includes('sergio')) return n.startsWith('box') ? 0 : 1;
      if (f.includes('restonic') || f.includes('orbhes')) return n.startsWith('boxtradicional') ? 10 : /invertido|designer/.test(n) ? 11 : n.startsWith('sistemadedescanso') ? 12 : 13;
      if (f.includes('bonan')) return 20;
      if (f.includes('noa')) return 30;
      return 40; };
    // tecido da base no preço rápido: Sergio linho, Bonan faixa A, Noa faixa 300 (se não tiver, o padrão do cadastro)
    const tecBase = b => { const f = semEsp(b.fornecedor || ''), q = f.includes('sergio') ? 'Linho' : f.includes('bonan') ? 'A' : f.includes('noa') ? '300' : '';
      return tecPadrao(b, PR.med, q); };
    const bases = p.tipo === 'colchao' ? S.produtos.filter(b => b.ativo && b.tipo === 'base' && precoDe(b, PR.med, tecBase(b))).sort((a, b) => ordemBase(a) - ordemBase(b) || a.nome.localeCompare(b.nome)) : [];
    const bp = PR.base ? produto(PR.base) : null, bpc = bp ? precoDe(bp, PR.med, tecBase(bp)) : null;
    const c = calcLinha({ preco_18x: pc.preco_18x, preco_de: pc.preco_de, qtd: 1 }, bp && bpc ? { base_nome: bp.nome, preco_base_18x: bpc.preco_18x, preco_base_de: bpc.preco_de } : null, false);
    const ac = (Number(p.max_parcelas) || 99) <= 6, f18 = c.faixas.find(x => x.k === (ac ? '6x' : '18x')); // produto de até 6x (produtos.max_parcelas): travesseiro, pillow top, lençol...
    $('#prC').innerHTML = `<div class="pr-card">
      <button class="btn sec peq" id="prVolta" style="margin-bottom:10px">← Trocar produto <span class="small muted">(Esc)</span></button>
      <div class="row"><b style="font-size:18px" class="sp">${esc(p.nome)}${bp ? ' + ' + esc(nomeB(bp)) + (tecBase(bp) ? ` <span class="small muted">(${esc(/^\d+$|^[A-Z]\+?$/.test(tecBase(bp)) ? 'faixa ' + tecBase(bp) : tecBase(bp))})</span>` : '') : ''}</b></div>
      ${ms.length > 1 ? `<div class="pr-chips">${ms.map(m => `<span class="${m === PR.med ? 'on' : ''}" data-m="${esc(m)}">${esc(m)}${MEDIDAS[m] ? ' <small>' + MEDIDAS[m] + '</small>' : ''}</span>`).join('')}</div>` : ''}
      ${p.tecs.length > 1 ? `<div class="pr-chips">${p.tecs.filter(t => p.precosT[t]?.[PR.med]).map(t => `<span class="${t === PR.tec ? 'on' : ''}" data-t="${esc(t)}">${esc(t)}</span>`).join('')}</div>` : ''}
      ${c.de ? `<div class="pr-de">De ${brl(c.de)}</div>` : ''}
      <div class="pr-18">${f18.n}x de ${brl(f18.parcela)}</div><div class="pr-tot">total ${brl(f18.total)}</div>
      <div class="pr-fx">${c.faixas.filter(x => x.k !== 'pixg' && (ac ? ['4x', 'pix'].includes(x.k) : x.k !== '18x')).map(x => `<span class="n ${x.k === 'pix' ? 'pr-pix' : ''}">${x.k === 'pix' ? 'PIX / débito' : x.rot}</span><span class="small muted">${x.k === 'pix' ? 'à vista' : x.n + 'x de ' + brl(x.parcela)}</span><span class="v ${x.k === 'pix' ? 'pr-pix' : ''}">${brl(x.total)}</span>`).join('')}</div>
      ${bases.length ? `<div style="margin-top:14px"><b>${bp ? 'Base' : '+ base'}</b><div class="pr-chips"><span class="${!bp ? 'on' : ''}" data-b="">sem base</span>${bases.map(b => `<span class="${b.id === PR.base ? 'on' : ''}" data-b="${b.id}">${esc(nomeB(b))}</span>`).join('')}</div></div>` : ''}
    </div>`;
    $('#prVolta').onclick = voltaLista;
    $$('[data-m]').forEach(s => s.onclick = () => { PR.med = s.dataset.m; mostrar(); });
    $$('[data-t]').forEach(s => s.onclick = () => { PR.tec = s.dataset.t; mostrar(); });
    $$('[data-b]').forEach(s => s.onclick = () => { PR.base = s.dataset.b ? Number(s.dataset.b) : null; mostrar(); });
  };
  busca.oninput = () => { PR.q = busca.value; PR.id = null; lista(); };
  PR.id ? mostrar() : lista();
}

// ---------- botão voltar do celular: fecha janela/menu, volta de tela; na tela Hoje, toque duas vezes para sair ----------
(function () {
  if (!/Android|iPhone|iPad|Mobile/i.test(navigator.userAgent)) return;
  let extra = 0, ignorar = 0, saida = 0, fechandoPorVoltar = false;
  const marcar = () => history.pushState({ app: 1 }, '', location.href);
  const abriu = () => { marcar(); extra++; };
  const fechouSozinho = () => { if (extra > 0) { extra--; ignorar++; history.back(); } };
  window.__voltarAbriu = abriu; window.__voltarFechou = fechouSozinho;
  history.replaceState({ raiz: 1 }, '', location.href); marcar();
  // janelas (modais) abertas e fechadas: cada uma vira um passo do voltar
  new MutationObserver(ms => ms.forEach(m => {
    m.addedNodes.forEach(n => { if (n.classList && n.classList.contains('modal')) abriu(); });
    m.removedNodes.forEach(n => { if (n.classList && n.classList.contains('modal')) { if (fechandoPorVoltar) fechandoPorVoltar = false; else fechouSozinho(); } });
  })).observe(document.body, { childList: true });
  // telas novas: marca o passo para o voltar saber onde está
  window.addEventListener('hashchange', () => { if (!(history.state && history.state.raiz)) history.replaceState({ app: 1 }, '', location.href); });
  window.addEventListener('popstate', e => {
    if (ignorar) { ignorar--; return; }
    const app = document.querySelector('.app');
    if (extra > 0) { extra--;
      const modais = $$('.modal');
      if (modais.length) { const md = modais[modais.length - 1]; fechandoPorVoltar = true; md.__fechar ? md.__fechar() : md.remove(); return; }
      if (app && app.classList.contains('menu-aberto')) { app.classList.remove('menu-aberto'); $('#mnF')?.remove(); }
      return; }
    if (!(e.state && e.state.raiz)) return; // voltou para a tela anterior: o próprio sistema troca a tela
    // chegou no começo: vai para Hoje; já em Hoje, avisa e sai no segundo toque
    if (location.hash && location.hash !== '#hoje') { history.pushState({ app: 1 }, '', '#hoje'); window.dispatchEvent(new HashChangeEvent('hashchange', { oldURL: location.href, newURL: location.href })); return; }
    if (Date.now() - saida < 2500) { history.back(); return; }
    saida = Date.now(); toast('Toque em voltar de novo para sair'); marcar();
  });
})();
