// ===== Restonic Rio Preto – Compras (pedido à fábrica) e Contas a pagar =====
const PAGTO_COMPRA = { antecipado: 'Antecipado (PIX)', prazo: 'A prazo (vencimentos vêm da nota)', retirada: 'Paga na retirada (sem nota)' };
const pagtoPadrao = f => FABRICA.includes(f) ? 'antecipado' : /sergio/i.test(f) ? 'retirada' : 'prazo';
const FABRICA = ['Orbhes', 'Ultraflex'];
const numBR = s => { const v = Number(String(s ?? '').replace(/\s|R\$/g, '').replace(/\./g, '').replace(',', '.')); return isNaN(v) ? 0 : v; };
const brl2 = v => (v == null || isNaN(v)) ? '' : 'R$ ' + Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// custos da tabela (aba CUSTOS): produto_id|medida -> { custo_tabela (custo cheio), faturador, espelho_lr }
async function carregarCustos(forcar) {
  if (S.custos && !forcar) return S.custos;
  // o Supabase devolve no máximo 1.000 linhas por consulta: busca em páginas até vir tudo
  const data = [];
  for (let de = 0; ; de += 1000) {
    const r = await sb.from('produto_custos').select('*').order('produto_id').order('medida').order('tecido').range(de, de + 999);
    if (r.error) throw r.error;
    data.push(...(r.data || []));
    if (!r.data || r.data.length < 1000) break;
  }
  S.custos = {}; (data || []).forEach(c => S.custos[c.produto_id + '|' + c.medida + (c.tecido ? '|' + c.tecido : '')] = c);
  return S.custos;
}
// custo por medida e, quando o fornecedor cobra por tecido/faixa (Sergio, Bonan, Noa), por tecido
const custoDe = (pid, med, tec) => (tec && (S.custos || {})[pid + '|' + med + '|' + tec]) || (S.custos || {})[pid + '|' + med] || null;
// tecido do item vendido: o campo tecido ou, nas vendas antigas, o tecido escrito na observação (ex.: "Suede Caramelo 48")
const tecidoItem = i => { const p = produto(i.produto_id), tx = semEsp((i.tecido || '') + ' ' + (i.obs || '')).replace(/suede/g, 'veludocorino'); // Suede do Sergio virou "Veludo/Corino" (18/12)
  return (p?.tecs || []).find(t => t && semEsp(t) === semEsp(i.tecido || '')) || (p?.tecs || []).filter(t => t && t.length > 2).find(t => tx.includes(semEsp(t))) || i.tecido || ''; };
// caixas de compra (travesseiros, pillow tops): a fábrica vende por caixa; qtd = peças na caixa
const caixasDe = (pid, med) => (produto(pid)?.caixas || []).filter(c => !c.medida || c.medida === med).sort((a, b) => a.qtd - b.qtd);
const txtCaixa = i => i.caixa ? `${i.qtd / i.caixa.qtd} cx de ${i.caixa.qtd}` : '';
const fornecedorDe = (pid, med) => custoDe(pid, med)?.faturador || produto(pid)?.fornecedor || 'Sem fornecedor';
// custo da tabela = custo cheio; com LR, a nota da fábrica é 75% e a LR Móveis 25%
const notaDe = x => x.espelho_lr ? Math.round(x.custo * 0.75 * 100) / 100 : x.custo;
// itens vendidos para pedir: quantos ainda não foram comprados (alerta no menu e na lista)
async function itensNaoComprados() {
  const { data } = await sb.from('venda_itens').select('*, vendas(id, numero, cliente_nome, data), compra_itens(id)').eq('origem', 'pedido').is('chegou_em', null).order('id');
  return (data || []).filter(i => !(i.compra_itens || []).length);
}
async function badgeCompras() {
  const b = $('#bCompras'); if (!b) return;
  const l = await itensNaoComprados(), atras = l.filter(i => (i.data_pedido || i.vendas?.data || '') <= hojeISO()).length;
  b.textContent = atras ? '⚠️ ' + atras : l.length; b.classList.toggle('hide', !l.length);
  b.title = l.length + ' item(ns) vendido(s) ainda não comprado(s)';
}

// Orbhes/Ultraflex: pedido até sexta 13h entra na produção (1 a 2 semanas); faturou até segunda 11h, chega na quarta
function previsaoFabrica(iso) {
  const d = new Date(iso + 'T12:00:00'), dow = d.getDay();
  const sexta = somaDias(iso, (5 - dow + 7) % 7);
  return { de: somaDias(sexta, 12), ate: somaDias(sexta, 19) };
}

// ================= COMPRAS =================
const FCP = { aba: 'comprar', f: 'chegar' };
async function telaCompras() {
  const main = moldura('compras', `<h1>Compras</h1>
    <div class="filtros"><div class="chips" id="cAba"><span class="chip ${FCP.aba === 'comprar' ? 'on' : ''}" data-a="comprar">Não comprado</span><span class="chip ${FCP.aba === 'pedidos' ? 'on' : ''}" data-a="pedidos">Pedidos feitos</span></div>
    <span class="sp"></span><button class="btn" id="cNota">📄 Entrada de nota</button><button class="btn sec" id="cNovo">+ Pedido para estoque</button></div><div id="cCorpo"><p class="muted">Carregando…</p></div>`);
  $$('#cAba .chip').forEach(c => c.onclick = () => { FCP.aba = c.dataset.a; telaCompras(); });
  $('#cNovo').onclick = () => novaCompra(null, []);
  $('#cNota').onclick = () => entradaNota();
  try { await carregarCustos(); } catch (e) { return falhou(e); }
  if (FCP.aba === 'comprar') return abaComprar();
  return abaPedidos();
}

async function abaComprar() {
  const its = await itensNaoComprados(), hoje = hojeISO();
  if (!its.length) { $('#cCorpo').innerHTML = '<div class="vazio">Nada para comprar. Os itens marcados "Pedir ao fornecedor" nas vendas aparecem aqui.</div>'; return; }
  const grupos = {};
  its.forEach(i => (grupos[fornecedorDe(i.produto_id, i.medida)] = grupos[fornecedorDe(i.produto_id, i.medida)] || []).push(i));
  FCP.ocultos = FCP.ocultos || new Set();
  const nomes = Object.keys(grupos).sort();
  const pedir = i => { const d = i.data_pedido || i.vendas?.data || hoje, dias = Math.round((new Date(hoje) - new Date(d)) / 864e5);
    return d > hoje ? `<span class="small">Pedir em ${fmtDataCurta(d)}</span>` : `<span class="vtag a" title="Vendido em ${fmtData(i.vendas?.data)}">⚠️ Não pedido${dias > 0 ? ' · ' + dias + (dias > 1 ? ' dias' : ' dia') : ' · hoje'}</span>`; };
  const render = () => {
    $('#cCorpo').innerHTML = `<div class="chips" id="cFor" style="margin-bottom:10px">${nomes.map(f => `<span class="chip ${FCP.ocultos.has(f) ? '' : 'on'}" data-f="${esc(f)}" title="Mostrar ou esconder">${esc(f)} (${grupos[f].length})</span>`).join('')}</div>` +
      nomes.map(f => { const l = grupos[f], oc = FCP.ocultos.has(f); return `<div class="card" data-forn="${esc(f)}" style="padding:10px 14px">
      <div class="row"><h3 style="margin:0;cursor:pointer" class="sp" data-tg="${esc(f)}">${oc ? '▸' : '▾'} ${esc(f)} <span class="muted small">· ${l.length} ${l.length > 1 ? 'itens' : 'item'}${l.some(i => (i.data_pedido || i.vendas?.data || hoje) <= hoje) ? ' · ⚠️' : ''}</span></h3>${oc ? '' : '<button class="btn peq" data-fazer>Fazer pedido com os marcados</button>'}</div>
      ${oc ? '' : `<table class="t compacto" style="box-shadow:none;margin-top:6px">
      ${l.map(i => { const c = custoDe(i.produto_id, i.medida, tecidoItem(i)); return `<tr><td style="width:24px"><input type="checkbox" data-it="${i.id}" checked></td>
        <td><b>${esc(i.descricao)}</b>${i.qtd > 1 ? ' × ' + i.qtd : ''} <span class="small muted">${esc(medidaTxt(i.medida) || '')}${i.tecido ? ' · ' + esc(i.tecido) : ''}${i.obs ? ' · ' + esc(i.obs) : ''}</span></td>
        <td class="small"><a href="#venda/${i.vendas?.id}">nº ${i.vendas?.numero}</a> · ${esc(i.vendas?.cliente_nome || '')}</td><td>${pedir(i)} <input type="date" class="in" data-dped="${i.id}" value="${i.data_pedido || i.vendas?.data || hoje}" title="Mudar a data para pedir" style="width:auto;padding:2px 6px;font-size:12px"></td>
        <td style="text-align:right">${c ? brl2(c.custo_tabela * i.qtd) : '<span class="vtag a">sem custo</span>'}</td></tr>`; }).join('')}</table>`}</div>`; }).join('');
    $$('[data-dped]').forEach(inp => inp.onblur = async () => { const it0 = its.find(x => x.id === Number(inp.dataset.dped)); if (!inp.value || !it0 || inp.value === (it0.data_pedido || it0.vendas?.data)) return; const { error } = await sb.from('venda_itens').update({ data_pedido: inp.value }).eq('id', inp.dataset.dped); if (error) return falhou(error);
      const it = its.find(x => x.id === Number(inp.dataset.dped)); if (it) it.data_pedido = inp.value; toast('Data para pedir: ' + fmtData(inp.value)); render(); });
    $$('#cFor .chip, [data-tg]').forEach(el => el.onclick = () => { const f = el.dataset.f || el.dataset.tg; FCP.ocultos.has(f) ? FCP.ocultos.delete(f) : FCP.ocultos.add(f); render(); });
    $$('[data-forn]').forEach(card => { const b = $('[data-fazer]', card); if (b) b.onclick = () => {
      const ids = $$('[data-it]:checked', card).map(x => Number(x.dataset.it));
      if (!ids.length) return toast('Marque pelo menos um item', true);
      novaCompra(card.dataset.forn, its.filter(i => ids.includes(i.id)));
    }; });
  };
  render();
}

function situacaoCompra(c) {
  if (c.status === 'cancelado') return 'cancelado';
  const l = (c.compra_itens || []).filter(i => !i.cancelado_em); // item cancelado não conta
  if (l.length && l.every(i => i.chegou_em)) return 'recebido';
  if (l.some(i => i.chegou_em)) return 'parcial';
  if (c.data > hojeISO()) return 'pedir';
  if (c.status === 'enviado') return 'espelho';
  return 'chegar';
}
// para onde vai o que foi comprado: venda (nº e cliente) ou estoque da loja
const destinoCompra = c => { const ds = new Map(); (c.compra_itens || []).forEach(i => { const vi = i.venda_itens; const k = vi ? 'v' + vi.venda_id : 'est';
  if (!ds.has(k)) ds.set(k, vi ? `<a href="#venda/${vi.venda_id}" class="lnkx">Venda ${vi.vendas?.numero || ''}</a> · ${esc((vi.vendas?.cliente_nome || '').split(' ')[0])}${vi.triangulada ? ' 🚚' : ''}` : 'Estoque'); });
  return [...ds.values()].join('<br>'); };
async function abaPedidos() {
  const { data, error } = await sb.from('compras').select('*, compra_itens(descricao, qtd, custo_nota, chegou_em, cancelado_em, venda_itens(venda_id, triangulada, vendas(numero, cliente_nome)))').order('data', { ascending: false }).order('id', { ascending: false }).limit(1000);
  if (error) return falhou(error);
  const tag = { chegar: '<span class="vtag a">A chegar</span>', parcial: '<span class="vtag c">Chegou parte</span>', recebido: '<span class="vtag v">Recebido</span>', pedir: '<span class="vtag a">A pedir</span>', espelho: '<span class="vtag a">⏳ Aguardando espelho</span>', cancelado: '<span class="vtag c">❌ Cancelado</span>' };
  const render = () => {
    const l = (data || []).filter(c => FCP.f === 'todos' || (FCP.f === 'chegar' ? !['recebido', 'cancelado'].includes(situacaoCompra(c)) : situacaoCompra(c) === 'recebido'));
    $('#cLista').innerHTML = l.length ? `<table class="t"><tr><th>Data</th><th>Fornecedor</th><th>Nº pedido</th><th>Itens</th><th>Destino</th><th style="text-align:right">Total da nota</th><th>Previsão</th><th>Situação</th></tr>
      ${l.map(c => `<tr class="lnk" data-id="${c.id}"><td>${fmtData(c.data)}</td><td><b>${esc(c.fornecedor)}</b></td><td>${c.numero_pedido ? esc(c.numero_pedido) + (c.verificador ? ` <span class="small muted">· ${esc(c.verificador)}</span>` : '') : (FABRICA.includes(c.fornecedor) ? '<span class="vtag a">⚠️ falta nº</span>' : '—')}</td>
        <td class="small">${esc((c.compra_itens || []).map(i => i.descricao + (i.qtd > 1 ? ' ×' + i.qtd : '')).join(' + '))}</td>
        <td class="small">${destinoCompra(c)}</td>
        <td style="text-align:right">${brl2((c.compra_itens || []).reduce((s, i) => s + Number(i.custo_nota || 0) * i.qtd, 0))}</td>
        <td>${c.previsao_chegada ? fmtDataCurta(c.previsao_chegada) + (c.previsao_ate ? ' a ' + fmtDataCurta(c.previsao_ate) : '') : ''}</td><td>${tag[situacaoCompra(c)]}</td></tr>`).join('')}</table>` : '<div class="vazio">Nenhum pedido aqui.</div>';
    $$('#cLista .lnkx').forEach(a => a.onclick = e => e.stopPropagation());
    $$('#cLista tr[data-id]').forEach(tr => tr.onclick = () => location.hash = '#compra/' + tr.dataset.id);
  };
  $('#cCorpo').innerHTML = `<div class="chips" id="cF" style="margin-bottom:10px">${[['chegar', 'A chegar'], ['recebido', 'Recebidos'], ['todos', 'Todos']].map(([k, t]) => `<span class="chip ${FCP.f === k ? 'on' : ''}" data-v="${k}">${t}</span>`).join('')}</div><div id="cLista"></div>`;
  $$('#cF .chip').forEach(c => c.onclick = () => { FCP.f = c.dataset.v; $$('#cF .chip').forEach(x => x.classList.toggle('on', x === c)); render(); });
  render();
}

// ---------- novo pedido à fábrica ----------
async function novaCompra(forn, vendaItens) {
  await carregarCustos();
  const fornecedores = [...new Set([...FABRICA, ...Object.values(S.custos).map(c => c.faturador)])].sort();
  const C = { fornecedor: forn || 'Orbhes', numero_pedido: '', verificador: '', lr_split: true, data: hojeISO(), pagamento: pagtoPadrao(forn || 'Orbhes'), obs: '' };
  const its = vendaItens.map(i => { const c = custoDe(i.produto_id, i.medida, tecidoItem(i)); return { venda_item_id: i.id, venda: i.vendas, produto_id: i.produto_id, descricao: i.descricao, medida: i.medida, tecido: i.tecido || '', qtd: i.qtd, caixa: null, custo: c ? Number(c.custo_tabela) : 0, espelho_lr: !!c?.espelho_lr }; });
  let parc = [];
  const prev = () => FABRICA.includes(C.fornecedor) ? previsaoFabrica(C.data) : { de: '', ate: '' };
  let P = prev();
  const montarParc = () => {
    if (C.pagamento === 'antecipado' && !FABRICA.includes(C.fornecedor)) parc = [{ vencimento: C.data, pct: 100 }];
    else parc = [];
  };
  montarParc();
  const m = document.createElement('div'); m.className = 'modal'; document.body.appendChild(m);
  let mexeu = false;
  m.__fechar = () => { if (mexeu && !confirm('Sair sem salvar o pedido?')) return; m.remove(); };
  const lrDe = x => x.espelho_lr && C.lr_split;
  const notaX = x => lrDe(x) ? Math.round(x.custo * 0.75 * 100) / 100 : x.custo;
  const totNota = () => its.reduce((s, x) => s + notaX(x) * x.qtd, 0);
  const totLR = () => its.filter(lrDe).reduce((s, x) => s + (x.custo - notaX(x)) * x.qtd, 0);
  const prodOpts = S.produtos.filter(p => p.ativo).map(p => `<option value="${esc(rotLista(p))}">`).join('');

  const desenhar = () => {
    const ae = document.activeElement; if (ae && m.contains(ae)) ae.blur();
    const tn = totNota(), tl = totLR();
    m.innerHTML = `<div class="painel" style="max-width:1000px;width:100%">
      <div class="row"><h1 style="margin:0">Pedido ao fornecedor</h1><span class="sp"></span><button class="x" data-x>×</button></div>
      <div class="vcols"><div>
       <div class="card"><h3>Itens</h3>
        ${its.length ? its.map((x, n) => `<div class="vit" data-n="${n}"><div class="row">
          <div class="sp"><b>${esc(x.descricao)}</b>${x.caixa ? ` <span class="small muted">cód. ${esc(fmtCod(x.caixa.codigo))}</span>` : ''} ${x.espelho_lr ? '<span class="vtag c" title="Nota = 75%; 25% vai para a LR Móveis">+ LR 25%</span>' : ''}<div class="small muted">${esc(medidaTxt(x.medida) || 'tamanho único')}${x.tecido ? ' · ' + esc(x.tecido) : ''}${x.venda ? ` · venda nº ${x.venda.numero} (${esc(x.venda.cliente_nome)})` : ' · para estoque'}</div></div>
          ${caixasDe(x.produto_id, x.medida).length ? `<div><div class="small muted">Compra</div><select class="in" data-cx style="width:auto"><option value="">Avulso</option>${caixasDe(x.produto_id, x.medida).map(c => `<option value="${c.qtd}" ${x.caixa?.qtd === c.qtd ? 'selected' : ''}>Caixa com ${c.qtd}</option>`).join('')}</select></div>` : ''}
          <div><div class="small muted" style="text-align:center">${x.caixa ? 'Caixas' : 'Qtd'}</div><input class="in" data-qtd value="${x.caixa ? x.qtd / x.caixa.qtd : x.qtd}" inputmode="numeric" style="width:52px;text-align:center" title="${x.caixa ? 'Quantas caixas' : 'Quantidade'}">${x.caixa ? `<div class="small muted" style="text-align:center">${x.qtd} un.</div>` : ''}</div>
          <div><div class="small muted" style="text-align:right">Custo unitário</div><input class="in" data-cn value="${x.custo.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}" inputmode="decimal" style="width:110px;text-align:right" title="Custo cheio (tabela) de 1 unidade. Com LR: nota = 75%, LR = 25%">${x.qtd > 1 ? `<div class="small muted" style="text-align:right">total ${brl2(x.custo * x.qtd)}</div>` : ''}</div>
          ${x.venda ? '' : '<button class="x" data-del title="Tirar">×</button>'}</div></div>`).join('') : '<p class="muted small">Nenhum item ainda.</p>'}
        <div class="row" style="margin-top:8px;flex-wrap:wrap"><input class="in" id="cpProd" list="cpLista" placeholder="Adicionar produto para estoque…" style="flex:1;min-width:220px"><datalist id="cpLista">${prodOpts}</datalist>
         <select class="in" id="cpMed" style="width:auto;display:none" title="Medida"></select><select class="in" id="cpTec" style="width:auto;display:none" title="Tecido"></select><button class="btn sec peq" id="cpAdd">+ Adicionar</button></div>
        <p class="small muted" style="margin-top:6px">O custo é o da tabela (custo cheio). Com LR, a nota vem com 75% e a LR Móveis recebe 25%.</p>
       </div></div><div>
       <div class="card"><h3>Pedido</h3><div class="grid" style="grid-template-columns:1fr 1fr">
        <div><label class="l">Fornecedor</label><select class="in" id="cpForn">${fornecedores.map(f => `<option ${f === C.fornecedor ? 'selected' : ''}>${esc(f)}</option>`).join('')}</select></div>
        <div><label class="l">${FABRICA.includes(C.fornecedor) ? 'Data do pedido' : 'Pedido em (ou quando vai pedir)'}</label><input type="date" class="in" data-c="data" value="${C.data}"></div>
        <div style="grid-column:1/-1"><label class="l">Nº do pedido na fábrica</label><div class="row"><input class="in" data-c="numero_pedido" value="${esc(C.numero_pedido)}" placeholder="pode ser depois"><input class="in" data-c="verificador" value="${esc(C.verificador)}" placeholder="Cód. verificador" style="width:120px" title="Código verificador do espelho do pedido"></div></div>
        <div style="grid-column:1/-1"><label class="l">Chegada prevista</label><div class="row"><input type="date" class="in" id="cpPde" value="${P.de}"><span class="small muted">a</span><input type="date" class="in" id="cpPate" value="${P.ate}"></div></div>
        <div style="grid-column:1/-1"><label class="l">Obs.</label><input class="in" data-c="obs" value="${esc(C.obs)}"></div></div>
        ${FABRICA.includes(C.fornecedor) ? '<p class="small muted" style="margin-top:6px">Previsão: pago até sexta 13h entra na produção (1 a 2 semanas); faturado até segunda 11h, chega na quarta.</p>' : ''}
       </div>
       <div class="card"><h3>Pagamento</h3>
        <div class="chips" id="cpPg">${Object.entries(PAGTO_COMPRA).filter(([k]) => FABRICA.includes(C.fornecedor) ? k !== 'retirada' : k !== 'antecipado').map(([k, t]) => `<span class="chip ${C.pagamento === k ? 'on' : ''}" data-p="${k}">${t}</span>`).join('')}</div>
        ${its.some(x => x.espelho_lr) ? `<label class="tog" style="margin-top:8px"><input type="checkbox" id="cpLr" ${C.lr_split ? 'checked' : ''}> Pedido 75/25 (com LR Móveis)</label>` : ''}
        ${FABRICA.includes(C.fornecedor) && C.pagamento === 'antecipado' ? '<p class="small muted" style="margin-top:8px">As contas são criadas quando você conferir o espelho da fábrica (vencendo no mesmo dia), com o valor que veio no espelho.</p>' : ''}
        ${C.pagamento === 'prazo' ? `<p class="small muted" style="margin-top:8px">As contas${tl > 0 ? ' (fornecedor e LR Móveis)' : ''} são criadas na entrada da nota, com os vencimentos que vierem nela.</p>` : ''}
        ${C.pagamento === 'retirada' ? '<p class="small muted" style="margin-top:8px">Sem nota: a conta é criada quando você confirmar a chegada (pagamento na retirada).</p>' : ''}
        ${parc.length ? `<table class="t" style="box-shadow:none;margin-top:8px"><tr><th>Vencimento</th><th style="text-align:right">${esc(C.fornecedor)}</th>${tl > 0 ? '<th style="text-align:right">LR Móveis</th>' : ''}</tr>
        ${parc.map((p, k) => `<tr><td><input type="date" class="in" data-venc="${k}" value="${p.vencimento}"></td><td style="text-align:right">${brl2(tn * p.pct / 100)}</td>${tl > 0 ? `<td style="text-align:right">${brl2(tl * p.pct / 100)}</td>` : ''}</tr>`).join('')}</table>` : ''}
       </div>
       <div class="card"><h3>Resumo</h3>
        <div class="row"><span class="sp">Nota ${esc(C.fornecedor)}</span><b>${brl2(tn)}</b></div>
        ${tl > 0 ? `<div class="row"><span class="sp">LR Móveis (25%)</span><b>${brl2(tl)}</b></div>` : ''}
        <div class="row" style="border-top:1px solid #eceff5;margin-top:8px;padding-top:8px"><b class="sp">Custo real total</b><b>${brl2(tn + tl)}</b></div>
        <button class="btn" id="cpOk" style="width:100%;margin-top:12px">✔ Registrar pedido</button>
        <p class="small muted" style="margin-top:8px">Ao registrar: as contas entram em Contas a pagar${tl > 0 ? ' (fornecedor e LR Móveis no mesmo vencimento)' : ''} e o custo real vai para o CMV das vendas.</p>
       </div></div></div></div>`;
    $('[data-x]', m).onclick = m.__fechar;
    $$('.vit', m).forEach(el => { const x = its[Number(el.dataset.n)];
      $('[data-qtd]', el).onchange = e => { x.qtd = Math.max(1, parseInt(e.target.value) || 1) * (x.caixa ? x.caixa.qtd : 1); mexeu = true; desenhar(); };
      const sc = $('[data-cx]', el); if (sc) sc.onchange = () => { const n = x.caixa ? x.qtd / x.caixa.qtd : x.qtd; x.caixa = caixasDe(x.produto_id, x.medida).find(c => c.qtd === Number(sc.value)) || null; x.qtd = x.caixa ? Math.max(1, Math.round(n)) * x.caixa.qtd : 1;
        // custo da peça = preço cheio da caixa na tabela, com a linha de desconto, dividido pelas peças
        x.custo = Number(x.caixa?.custo || custoDe(x.produto_id, x.medida)?.custo_tabela || x.custo); mexeu = true; desenhar(); };
      $('[data-cn]', el).onchange = e => { x.custo = numBR(e.target.value); mexeu = true; desenhar(); };
      const d = $('[data-del]', el); if (d) d.onclick = () => { its.splice(Number(el.dataset.n), 1); desenhar(); }; });
    const selProd = () => S.produtos.find(p => rotLista(p) === $('#cpProd', m).value);
    // tecidos com custo próprio (Sergio, Bonan, Noa, Estilo Capitone…): escolhe o tecido para achar o custo
    const tecsDe = p => p ? [...new Set(Object.values(S.custos || {}).filter(c => c.produto_id === p.id && c.tecido).map(c => c.tecido))] : [];
    $('#cpProd', m).oninput = () => { const p = selProd(), tecs = tecsDe(p); const meds = p ? ORDEM_MEDIDAS.filter(md => custoDe(p.id, md) || tecs.some(t => custoDe(p.id, md, t))) : [];
      $('#cpTec', m).innerHTML = tecs.map(t => `<option value="${esc(t)}">${esc(t)}</option>`).join(''); $('#cpTec', m).style.display = tecs.length ? '' : 'none';
      $('#cpMed', m).innerHTML = meds.map(md => `<option value="${md}">${md}</option>`).join('') || '<option value="Único">Único</option>';
      // produto de tamanho único (travesseiro, almofada...): não precisa escolher medida
      $('#cpMed', m).style.display = meds.length > 1 || (meds.length === 1 && meds[0] !== 'Único') ? '' : 'none'; };
    $('#cpAdd', m).onclick = () => { const p = selProd(); if (!p) return toast('Escolha um produto da lista', true);
      const md = $('#cpMed', m).value || 'Único', tec = $('#cpTec', m).style.display === 'none' ? '' : ($('#cpTec', m).value || ''), c = custoDe(p.id, md, tec);
      const cx = caixasDe(p.id, md)[0] || null; // para estoque já vem na menor caixa
      // primeiro item do pedido para estoque: o fornecedor vem do produto
      if (!its.length) { const f = fornecedorDe(p.id, md); if (fornecedores.includes(f) && f !== C.fornecedor) { C.fornecedor = f; C.pagamento = pagtoPadrao(f); P = prev(); montarParc(); } }
      its.push({ produto_id: p.id, descricao: p.nome_lista || p.nome, medida: md, tecido: tec, qtd: cx ? cx.qtd : 1, caixa: cx, custo: Number(cx?.custo || c?.custo_tabela || 0), espelho_lr: !!c?.espelho_lr }); mexeu = true; desenhar(); };
    $('#cpForn', m).onchange = e => { C.fornecedor = e.target.value; C.pagamento = pagtoPadrao(C.fornecedor); P = prev(); montarParc(); desenhar(); };
    $$('[data-c]', m).forEach(i => i.onchange = () => { C[i.dataset.c] = i.value; mexeu = true; if (i.dataset.c === 'data') { P = prev(); montarParc(); desenhar(); } });
    $('#cpPde', m).onchange = e => P.de = e.target.value; $('#cpPate', m).onchange = e => P.ate = e.target.value;
    $$('#cpPg .chip', m).forEach(c => c.onclick = () => { C.pagamento = c.dataset.p; montarParc(); desenhar(); });
    $$('[data-venc]', m).forEach(i => i.onchange = () => parc[Number(i.dataset.venc)].vencimento = i.value);
    const cl = $('#cpLr', m); if (cl) cl.onchange = () => { C.lr_split = cl.checked; mexeu = true; desenhar(); };
    $('#cpOk', m).onclick = salvar;
  };
  const salvar = async () => {
    if (!its.length) return toast('Coloque pelo menos um item', true);
    if (its.some(x => !x.custo) && !confirm('Tem item sem custo. Registrar mesmo assim?')) return;
    if (!(await pinOk('salvar o pedido de compra'))) return;
    $('#cpOk', m).disabled = true;
    const fab = FABRICA.includes(C.fornecedor);
    let ref = [...new Set(its.filter(x => x.venda).map(x => String(x.venda.numero).padStart(4, '0')))].join('/');
    if (!ref && fab) { const r = await sb.rpc('proximo_pedido_estoque'); if (r.error) { $('#cpOk', m).disabled = false; return falhou(r.error); } ref = r.data; }
    const itensEnv = its.map(x => ({ ...x, venda: undefined, espelho_lr: lrDe(x), caixa: x.caixa ? { qtd: x.caixa.qtd, codigo: x.caixa.codigo } : null }));
    const { data, error } = await sb.rpc('salvar_compra', { c: { ...C, previsao_chegada: P.de || '', previsao_ate: P.ate || '', status: fab ? 'enviado' : 'confirmado', ref_loja: ref }, itens: itensEnv, parcelas: parc });
    if (error) { $('#cpOk', m).disabled = false; return falhou(error); }
    m.remove(); toast('Pedido registrado ✔');
    location.hash = '#compra/' + data.id;
  };
  desenhar();
}

// ---------- detalhe do pedido ----------
async function telaCompra(id) {
  const { data: c, error } = await sb.from('compras').select('*, compra_itens(*, venda_itens(venda_id, vendas(numero, cliente_nome))), pagar(*), notas_entrada(id, numero, emissao, valor), fornecedor_creditos(*)').eq('id', id).single();
  if (error) return falhou(error);
  const its = (c.compra_itens || []).sort((a, b) => a.id - b.id), pg = (c.pagar || []).sort((a, b) => a.vencimento.localeCompare(b.vencimento) || a.fornecedor.localeCompare(b.fornecedor));
  const ativos = its.filter(i => !i.cancelado_em), tn = ativos.reduce((s, i) => s + Number(i.custo_nota || 0) * i.qtd, 0), tr = ativos.reduce((s, i) => s + Number(i.custo_real || 0) * i.qtd, 0);
  moldura('compras', `<h1>Pedido ${esc(c.fornecedor)} ${c.numero_pedido ? 'nº ' + esc(c.numero_pedido) : ''} <span>${fmtData(c.data)} · ${PAGTO_COMPRA[c.pagamento] || ''}</span></h1>
   <div class="cols"><div class="colL">
    <div class="card"><h3>Itens</h3>
     <table class="t" style="box-shadow:none"><tr><th></th><th>Item</th><th>Destino</th><th style="text-align:right">Nota</th><th style="text-align:right">Custo real</th><th></th></tr>
     ${its.map(i => `<tr style="${i.cancelado_em ? 'opacity:.55' : ''}"><td>${i.chegou_em || i.cancelado_em ? '' : `<input type="checkbox" data-ch="${i.id}" checked>`}</td><td><b>${esc(i.descricao)}</b> ${i.qtd > 1 ? '× ' + i.qtd : ''}${i.caixa ? ` <span class="small muted">(${txtCaixa(i)})</span>` : ''}<div class="small muted">${esc(medidaTxt(i.medida) || '')}${i.tecido ? ' · ' + esc(i.tecido) : ''}</div></td>
       <td>${i.venda_itens ? `<a href="#venda/${i.venda_itens.venda_id}">Venda nº ${i.venda_itens.vendas?.numero}</a> · ${esc(i.venda_itens.vendas?.cliente_nome || '')}` : 'Estoque da loja'}</td>
       <td style="text-align:right">${brl2(i.custo_nota * i.qtd)}</td><td style="text-align:right">${brl2(i.custo_real * i.qtd)}</td>
       <td>${i.cancelado_em ? `<span class="vtag c" title="${esc(i.cancelado_obs || '')}">Cancelado ${fmtDataCurta(i.cancelado_em)}</span>` : i.chegou_em ? `<span class="vtag v">Chegou ${fmtDataCurta(i.chegou_em)}</span>` : `<span class="vtag a">A chegar</span><br><button class="btn lnk peq" data-cancit="${i.id}" title="A fábrica atrasou, comprou em outro lugar ou desistiu">↪ Cancelar / comprei em outro lugar</button>`}</td></tr>`).join('')}</table>
     ${its.some(i => !i.chegou_em && !i.cancelado_em) ? `<div class="row" style="margin-top:10px"><span class="sp small muted">Item de estoque entra no saldo da loja com o custo real. Item de venda fica "chegou" na venda.</span><input type="date" class="in" id="cdDia" value="${hojeISO()}" style="width:auto"><button class="btn peq" id="cdCheg">${c.pagamento === 'retirada' ? 'Confirmar chegada dos marcados' : 'Marcar chegada dos marcados'}</button></div>` : ''}
     <div class="row" style="margin-top:10px"><span class="sp">Total nota / custo real</span><b>${brl2(tn)} / ${brl2(tr)}</b></div>
    </div>
   </div><div class="colR">
    ${FABRICA.includes(c.fornecedor) && c.status === 'enviado' ? `<div class="card" style="border:2px solid #f0b37e"><h3>Aguardando o espelho da fábrica</h3>
      <p class="small">Pedido ${esc(c.ref_loja || '')} enviado ${c.enviado_em ? 'em ' + fmtData(c.enviado_em) : ''}. Quando o espelho chegar por e-mail, suba o PDF: o sistema confere os valores${c.pagamento === 'antecipado' ? ' e cria as contas para pagar' : ''}.</p>
      <div class="row" style="flex-wrap:wrap"><a class="btn peq wa" href="${esc(urlEmailPedido(c, its))}" target="_blank" rel="noopener">1) ✉️ Abrir e-mail do pedido (Gmail da loja)</a><label class="btn peq">2) 📄 Conferir espelho (PDF)<input type="file" id="cdEsp" accept="application/pdf" style="display:none"></label></div>
      <p class="small muted" style="margin-top:6px">O e-mail abre numa aba nova com tudo preenchido: confira que o remetente é restonic.riopreto@gmail.com e clique em Enviar.</p></div>` : ''}
    ${c.status === 'cancelado' ? `<div class="card" style="border:2px solid #e7b3b3"><h3>❌ Pedido cancelado</h3>${(c.fornecedor_creditos || []).map(cr => `<p class="small">💰 Crédito com ${esc(cr.fornecedor)}: <b>${brl2(cr.valor)}</b>${cr.usado_em ? ` · usado em ${fmtData(cr.usado_em)}` : ' · em aberto'}</p>`).join('') || '<p class="small muted">Sem crédito registrado.</p>'}</div>` : ''}
    ${c.status === 'confirmado' && c.confirmado_em ? `<p class="small muted">✔ Espelho conferido em ${fmtData(c.confirmado_em)}${c.espelho_url ? ` · <a href="${esc(c.espelho_url)}" target="_blank" rel="noopener">📄 ver espelho</a>` : ''}</p>` : ''}
    ${(c.notas_entrada || []).length ? `<div class="card"><h3>Notas deste pedido</h3>${c.notas_entrada.map(nf => `<div class="row" style="margin-bottom:4px"><a class="sp" href="#nota/${nf.id}">📄 NF ${esc(nf.numero)} · ${fmtData(nf.emissao)}</a><b>${brl2(nf.valor)}</b></div>`).join('')}</div>` : ''}
    <div class="card"><h3>Dados</h3>
     <label class="l">Nº do pedido na fábrica · código verificador</label><div class="row"><input class="in" id="cdNum" value="${esc(c.numero_pedido || '')}" placeholder="quando a fábrica mandar"><input class="in" id="cdVer" value="${esc(c.verificador || '')}" placeholder="Verificador" style="width:110px"></div>
     <label class="l" style="margin-top:8px">Chegada prevista</label><div class="row"><input type="date" class="in" id="cdPde" value="${c.previsao_chegada || ''}"><span class="small muted">a</span><input type="date" class="in" id="cdPate" value="${c.previsao_ate || ''}"></div>
     ${c.pagamento === 'retirada' ? '<p class="small muted" style="margin-top:8px">Sem nota: ao marcar a chegada, a conta do fornecedor é criada com vencimento no dia.</p>' : `<label class="l" style="margin-top:8px">Nº da nota fiscal</label><input class="in" id="cdNf" value="${esc(c.nf_numero || '')}" placeholder="Preenchido na entrada da nota">`}
     ${c.obs ? `<p class="small" style="margin-top:8px">${esc(c.obs)}</p>` : ''}
    </div>
    <div class="card"><h3>Contas a pagar</h3>
     ${pg.map(p => `<div class="row" style="margin-bottom:5px"><span class="sp">${fmtData(p.vencimento)} · <b>${esc(p.fornecedor)}</b>${p.de > 1 ? ` ${p.parcela}/${p.de}` : ''} · ${brl2(p.valor)}</span>${p.pago_em ? `<span class="vtag v">Pago ${fmtDataCurta(p.pago_em)}</span>` : `<button class="btn sec peq" data-pg="${p.id}">Paguei</button>`}</div>`).join('') || '<p class="muted small">Sem contas.</p>'}
    </div>
    ${its.every(i => !i.chegou_em) && pg.every(p => !p.pago_em) ? '<button class="btn sec" id="cdDel" style="width:100%">Excluir pedido</button>' : ''}
   </div></div>`);
  const upd = async campos => { const { error } = await sb.from('compras').update(campos).eq('id', c.id); if (error) return falhou(error); toast('Salvo ✔'); };
  $('#cdNum').onchange = e => upd({ numero_pedido: e.target.value || null });
  $('#cdVer').onchange = e => upd({ verificador: e.target.value || null });
  const ce = $('#cdEsp'); if (ce) ce.onchange = async () => { const f = ce.files[0]; if (!f) return; try { const E = await lerEspelho(f); E.file = f; conferirEspelho(c, its, E); } catch (er) { falhou(er); } };
  $('#cdPde').onchange = e => upd({ previsao_chegada: e.target.value || null });
  $('#cdPate').onchange = e => upd({ previsao_ate: e.target.value || null });
  if ($('#cdNf')) $('#cdNf').onchange = e => upd({ nf_numero: e.target.value || null });
  const bc = $('#cdCheg'); if (bc) bc.onclick = async () => {
    const ids = $$('[data-ch]:checked').map(x => Number(x.dataset.ch)); if (!ids.length) return toast('Marque os itens que chegaram', true);
    const dia = await confirmarData('Chegada dos itens', `${ids.length} ${ids.length > 1 ? 'itens marcados' : 'item marcado'}`, $('#cdDia').value || hojeISO()); if (!dia) return;
    const { error } = await sb.rpc('chegada_compra', { ids, dia }); if (error) return falhou(error);
    toast('Chegada registrada ✔'); telaCompra(c.id); };
  $$('[data-pg]').forEach(b => b.onclick = async () => { const dia = await confirmarData('Conta paga'); if (!dia) return; const { error } = await sb.from('pagar').update({ pago_em: dia, pago_por: S.perfil?.nome || null }).eq('id', b.dataset.pg); if (error) return falhou(error); toast('Pago ✔'); telaCompra(c.id); });
  $$('[data-cancit]').forEach(b => b.onclick = () => cancelarItemCompra(c, its.find(i => i.id === Number(b.dataset.cancit))));
  const bd = $('#cdDel'); if (bd) bd.onclick = async () => { if (!confirm('Excluir este pedido e as contas dele? Os itens das vendas voltam para "A comprar".')) return; if (!(await pinOk('excluir o pedido'))) return;
    const { error } = await sb.from('compras').delete().eq('id', c.id); if (error) return falhou(error); toast('Pedido excluído'); location.hash = '#compras'; };
}

// ================= CONTAS A PAGAR =================
const FP = { f: 'abrir', mes: hojeISO().slice(0, 7), q: '' };
const mesIni = ym => ym + '-01';
const ultimoDia = ym => { const [y, m] = ym.split('-').map(Number); return new Date(y, m, 0).getDate(); };
const proxMes = ym => { const [y, m] = ym.split('-').map(Number); return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`; };

// lança as despesas fixas do mês atual e do próximo (se ainda não estiverem lá)
async function gerarFixas() {
  const { data: fx } = await sb.from('despesas_fixas').select('*').eq('ativo', true);
  if (!fx?.length) return;
  const { data: fech } = await sb.from('meses_fechados').select('mes');
  const fechados = (fech || []).map(f => f.mes);
  const m1 = hojeISO().slice(0, 7), meses = [m1, proxMes(m1)].filter(ym => !fechados.includes(mesIni(ym)));
  if (!meses.length) return;
  // já lançada = mesma despesa fixa com vencimento no mês (imposto tem competência no mês anterior)
  const { data: ja } = await sb.from('pagar').select('despesa_fixa_id, vencimento').not('despesa_fixa_id', 'is', null).gte('vencimento', mesIni(meses[0])).lte('vencimento', `${meses[meses.length - 1]}-${ultimoDia(meses[meses.length - 1])}`);
  const tem = new Set((ja || []).map(p => p.despesa_fixa_id + '|' + String(p.vencimento).slice(0, 7)));
  const mesAnt = ym => { const [y, m] = ym.split('-').map(Number); return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`; };
  const novos = [];
  meses.forEach(ym => fx.forEach(f => { if (tem.has(f.id + '|' + ym)) return;
    novos.push({ despesa_fixa_id: f.id, fornecedor: f.fornecedor, descricao: f.descricao, categoria: f.categoria, subcategoria: f.subcategoria, valor: f.valor, conta: f.conta,
      vencimento: `${ym}-${String(Math.min(f.dia, ultimoDia(ym))).padStart(2, '0')}`, competencia: mesIni(f.categoria === 'Impostos' ? mesAnt(ym) : ym) }); }));
  if (novos.length) await sb.from('pagar').insert(novos);
}

async function categoriasPagar() {
  if (S.catPagar) return S.catPagar;
  const { data } = await sb.from('categorias_pagar').select('*').order('ordem').order('subcategoria');
  return (S.catPagar = data || []);
}
// fornecedores das contas: cada um com a categoria travada
async function fornecedoresPagar(forcar) {
  if (S.fornPagar && !forcar) return S.fornPagar;
  const { data } = await sb.from('fornecedores_pagar').select('*').order('nome');
  return (S.fornPagar = data || []);
}
const acharForn = nome => (S.fornPagar || []).find(f => semEsp(f.nome) === semEsp(nome || ''));
const catOpts = (cats, cat, sub) => '<option value="">— escolha —</option>' + cats.map(c => { const v = c.categoria + '|' + c.subcategoria; return `<option value="${esc(v)}" ${c.categoria === cat && (c.subcategoria || '') === (sub || '') ? 'selected' : ''}>${esc(c.categoria)}${c.subcategoria ? ' › ' + esc(c.subcategoria) : ''}</option>`; }).join('');

async function telaPagar() {
  const main = moldura('pagar', `<h1>Contas a pagar</h1>
    <div class="filtros"><div class="chips" id="pF">${[['abrir', 'A pagar'], ['vencidas', 'Vencidas'], ['semana', 'Próximos 7 dias'], ['mes', 'Do mês'], ['pagas', 'Pagas no mês']].map(([k, t]) => `<span class="chip ${FP.f === k ? 'on' : ''}" data-v="${k}">${t}</span>`).join('')}</div>
    <input type="month" class="in" id="pMes" value="${FP.mes}" style="width:auto"><input class="in" id="pQ" placeholder="Buscar fornecedor ou descrição…" value="${esc(FP.q)}" style="max-width:240px">
    <span class="sp"></span><button class="btn" id="pNova">+ Conta</button><button class="btn sec" id="pFornec">Fornecedores</button><button class="btn sec" id="pFixas">Despesas fixas</button><button class="btn sec" id="pFechar">🔒 Fechar mês</button></div>
    <div id="pLista"><p class="muted">Carregando…</p></div>`);
  try { await gerarFixas(); } catch (e) { console.warn(e); }
  const cats = await categoriasPagar(); await fornecedoresPagar();
  const ini = mesIni(FP.mes), fim = `${FP.mes}-${ultimoDia(FP.mes)}`, hoje = hojeISO();
  let q = sb.from('pagar').select('*').order('vencimento').order('fornecedor').limit(1000);
  if (FP.f === 'abrir' || FP.f === 'vencidas' || FP.f === 'semana') q = q.is('pago_em', null);
  if (FP.f === 'vencidas') q = q.lt('vencimento', hoje);
  if (FP.f === 'semana') q = q.lte('vencimento', somaDias(hoje, 7));
  if (FP.f === 'mes') q = q.gte('vencimento', ini).lte('vencimento', fim);
  if (FP.f === 'pagas') q = q.gte('pago_em', ini).lte('pago_em', fim);
  const [{ data, error }, { data: fech }] = await Promise.all([q, sb.from('meses_fechados').select('mes')]);
  if (error) return falhou(error);
  const fechados = new Set((fech || []).map(f => f.mes));
  const render = () => {
    const t = semEsp(FP.q);
    const l = (data || []).filter(p => !t || semEsp(p.fornecedor + ' ' + (p.descricao || '')).includes(t));
    const aberto = l.filter(p => !p.pago_em).reduce((s, p) => s + Number(p.valor), 0), pago = l.filter(p => p.pago_em).reduce((s, p) => s + Number(p.valor), 0);
    $('#pLista').innerHTML = l.length ? `<table class="t"><tr><th>Vencimento</th><th>Fornecedor</th><th>Descrição</th><th>Categoria</th><th style="text-align:right">Valor</th><th></th></tr>
      ${l.map(p => `<tr class="lnk" data-id="${p.id}"><td>${p.vencimento < hoje && !p.pago_em ? `<b style="color:#c0392b">${fmtData(p.vencimento)}</b>` : fmtData(p.vencimento)}</td>
        <td><b>${esc(p.fornecedor)}</b>${p.de > 1 ? ` <span class="small muted">${p.parcela}/${p.de}</span>` : ''}${p.despesa_fixa_id ? ' <span class="small muted" title="Despesa fixa">↻</span>' : ''}</td>
        <td class="small">${esc(p.descricao || '')}${p.nota_id ? ` <a href="#nota/${p.nota_id}" class="lnkx" title="Ver a nota: itens, espelho e XML">📄 ver nota</a>` : p.compra_id ? ` <a href="#compra/${p.compra_id}" class="lnkx" title="Ver o pedido">🧾 ver pedido</a>` : ''}</td><td class="small">${esc(p.categoria)}${p.subcategoria ? ' › ' + esc(p.subcategoria) : ''}${fechados.has(p.competencia) ? ' 🔒' : ''}</td>
        <td style="text-align:right">${brl2(p.valor)}</td><td style="white-space:nowrap">${p.pago_em ? `<span class="vtag v">Pago ${fmtDataCurta(p.pago_em)}</span>` : `${p.linha_digitavel ? `<button class="btn sec peq" data-cblin="${esc(p.linha_digitavel)}" title="Mostrar o código de barras para a câmera do banco">▥ Código</button> <button class="btn sec peq" data-cplin="${esc(p.linha_digitavel)}" title="Copiar a linha digitável do boleto">📋 Copiar</button> ` : p.boleto_url ? '<span class="small muted" title="Boleto anexado">📎</span> ' : ''}<button class="btn sec peq" data-pg="${p.id}">Paguei</button>`}</td></tr>`).join('')}</table>
      <div class="row" style="margin-top:10px;justify-content:flex-end;gap:22px"><span>A pagar: <b>${brl2(aberto)}</b></span><span>Pago: <b>${brl2(pago)}</b></span></div>` : '<div class="vazio">Nenhuma conta aqui.</div>';
    $$('#pLista [data-pg]').forEach(b => b.onclick = async e => { e.stopPropagation(); const dia = await confirmarData('Conta paga'); if (!dia) return; const { error } = await sb.from('pagar').update({ pago_em: dia, pago_por: S.perfil?.nome || null }).eq('id', b.dataset.pg); if (error) return falhou(error); toast('Pago ✔'); telaPagar(); });
    $$('#pLista .lnkx').forEach(a => a.onclick = e => e.stopPropagation());
    $$('#pLista [data-cplin]').forEach(b => b.onclick = e => { e.stopPropagation(); copiarLinha(b.dataset.cplin); });
    $$('#pLista [data-cblin]').forEach(b => b.onclick = e => { e.stopPropagation(); mostrarCodBarras(b.dataset.cblin); });
    $$('#pLista tr[data-id]').forEach(tr => tr.onclick = () => editarConta(data.find(p => p.id === Number(tr.dataset.id)), cats, fechados));
  };
  $$('#pF .chip').forEach(c => c.onclick = () => { FP.f = c.dataset.v; telaPagar(); });
  $('#pMes').onchange = e => { FP.mes = e.target.value || hojeISO().slice(0, 7); if (!['mes', 'pagas'].includes(FP.f)) FP.f = 'mes'; telaPagar(); };
  $('#pQ').oninput = e => { FP.q = e.target.value; render(); };
  $('#pNova').onclick = () => editarConta(null, cats, fechados);
  $('#pFixas').onclick = () => telaFixas(cats);
  $('#pFornec').onclick = () => telaFornecedores(cats);
  $('#pFechar').onclick = () => fecharMes(fechados);
  render();
}

function editarConta(p, cats, fechados) {
  const novo = !p;
  const P = p ? { ...p } : { fornecedor: '', descricao: '', categoria: '', subcategoria: '', valor: '', vencimento: hojeISO(), competencia: '', conta: '', pago_em: '', nParc: 1 };
  const trav = !novo && fechados.has(p.competencia);
  const m = document.createElement('div'); m.className = 'modal'; document.body.appendChild(m);
  m.__fechar = () => m.remove();
  m.innerHTML = `<div class="painel" style="max-width:560px;width:100%">
    <div class="row"><h1 style="margin:0">${novo ? 'Nova conta' : 'Conta a pagar'}</h1><span class="sp"></span><button class="x" data-x>×</button></div>
    ${trav ? '<p class="small" style="background:#fdeee3;padding:8px;border-radius:8px">🔒 Mês fechado: só dá para marcar como paga e mudar a conta.</p>' : ''}
    <div class="grid" style="grid-template-columns:1fr 1fr">
     <div><label class="l">Fornecedor</label><input class="in" data-p="fornecedor" list="ecFornL" value="${esc(P.fornecedor)}" placeholder="Escolha da lista…" autocomplete="off" ${trav ? 'disabled' : ''}><datalist id="ecFornL">${(S.fornPagar || []).filter(f => f.ativo).map(f => `<option value="${esc(f.nome)}">`).join('')}</datalist></div>
     <div><label class="l">Valor${novo ? ' (de cada parcela)' : ''}</label><input class="in" data-p="valor" value="${P.valor === '' ? '' : Number(P.valor).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}" inputmode="decimal" ${trav ? 'disabled' : ''}></div>
     <div style="grid-column:1/-1"><label class="l">Descrição</label><input class="in" data-p="descricao" value="${esc(P.descricao || '')}" ${trav ? 'disabled' : ''}></div>
     <div style="grid-column:1/-1" id="ecCatBox"></div>
     <div><label class="l">Vencimento${novo ? ' (1ª parcela)' : ''}</label><input type="date" class="in" data-p="vencimento" value="${P.vencimento}" ${trav ? 'disabled' : ''}></div>
     ${novo ? `<div><label class="l">Parcelas (mensais)</label><input class="in" data-p="nParc" value="1" inputmode="numeric"></div>` : `<div><label class="l">Mês da despesa (DRE)</label><input type="month" class="in" data-p="competencia" value="${(P.competencia || '').slice(0, 7)}" ${trav ? 'disabled' : ''}></div>`}
     <div><label class="l">Pago com (conta)</label><input class="in" data-p="conta" value="${esc(P.conta || '')}"></div>
     <div><label class="l">Pago em</label><input type="date" class="in" data-p="pago_em" value="${P.pago_em || ''}"></div>
    </div>
    <div id="ecBol" style="margin-top:12px;padding:10px 12px;border:1px solid #e3e8f0;border-radius:10px;background:#fafbfd"></div>
    <div class="row" style="margin-top:14px">${!novo && !trav && !p.compra_id ? '<button class="btn sec" id="ecDel">Excluir</button>' : ''}<span class="sp"></span><button class="btn" id="ecOk">Salvar</button></div>
    ${p?.compra_id ? `<p class="small muted" style="margin-top:8px">Conta de um pedido à fábrica: <a href="#compra/${p.compra_id}">abrir pedido</a>.</p>` : ''}
  </div>`;
  $('[data-x]', m).onclick = m.__fechar;
  listaBusca($('[data-p="fornecedor"]', m), () => (S.fornPagar || []).filter(f => f.ativo).map(f => f.nome));
  // categoria: vem travada do cadastro do fornecedor; fornecedor novo escolhe uma vez e fica salvo
  const origForn = p?.fornecedor || '';
  const catBox = () => {
    const f = acharForn(P.fornecedor), usar = f && (novo || semEsp(P.fornecedor) !== semEsp(origForn));
    if (usar) { P.fornecedor = f.nome; P.categoria = f.categoria; P.subcategoria = f.subcategoria || ''; }
    const b = $('#ecCatBox', m);
    if (usar || (f && !trav && f.categoria === P.categoria && (f.subcategoria || '') === (P.subcategoria || ''))) b.innerHTML = `<label class="l">Categoria</label><div class="in" style="background:#f4f6fa">${esc(P.categoria)}${P.subcategoria ? ' › ' + esc(P.subcategoria) : ''} <span class="small muted">· do cadastro do fornecedor</span></div>`;
    else { b.innerHTML = `<label class="l">Categoria (obrigatória)</label><select class="in" id="ecCat" ${trav ? 'disabled' : ''}>${catOpts(cats, P.categoria, P.subcategoria)}</select>${!f && P.fornecedor.trim() && !trav ? '<p class="small" style="color:#b9770e;margin-top:4px">Fornecedor novo: escolha a categoria. Ela fica salva para as próximas contas dele.</p>' : ''}`;
      $('#ecCat', m).onchange = e => { const [c, s] = e.target.value.split('|'); P.categoria = c || ''; P.subcategoria = s || ''; }; }
  };
  $$('[data-p]', m).forEach(i => i.oninput = () => { P[i.dataset.p] = i.value; if (i.dataset.p === 'fornecedor') catBox(); });
  catBox();
  blocoBoleto(m, P);
  $('#ecOk', m).onclick = async () => {
    const valor = numBR(P.valor);
    if (!P.fornecedor.trim() || !valor) return toast('Preencha fornecedor e valor', true);
    if (!P.categoria) return toast('Escolha a categoria', true);
    if (!acharForn(P.fornecedor)) { const { error: ef } = await sb.from('fornecedores_pagar').insert({ nome: P.fornecedor.trim(), categoria: P.categoria, subcategoria: P.subcategoria || '' }); if (ef) return falhou(ef); await fornecedoresPagar(true); }
    const lin = String(P.linha_digitavel || '').replace(/\D/g, '');
    if (lin && !linhaValida(lin) && !confirm('A linha digitável não confere (algum número está errado). Salvar assim mesmo?')) return;
    let boleto_url = P.boleto_url || null;
    if (P._arq) { try { boleto_url = await subirBoleto(P._arq); } catch (e) { return falhou(e); } }
    const base = { fornecedor: P.fornecedor.trim(), descricao: P.descricao || null, categoria: P.categoria, subcategoria: P.subcategoria || null, valor, conta: P.conta || null, pago_em: P.pago_em || null, linha_digitavel: lin || null, boleto_url };
    let error;
    if (novo) {
      const n = Math.max(1, parseInt(P.nParc) || 1);
      const linhas = Array.from({ length: n }, (_, k) => { const d = new Date(P.vencimento + 'T12:00:00'); d.setMonth(d.getMonth() + k); const v = d.toISOString().slice(0, 10);
        const cp = new Date(v.slice(0, 7) + '-15T12:00:00'); if (P.categoria === 'Impostos') cp.setMonth(cp.getMonth() - 1);
        return { ...base, vencimento: v, competencia: cp.toISOString().slice(0, 7) + '-01', parcela: n > 1 ? k + 1 : null, de: n > 1 ? n : null, pago_em: k === 0 ? base.pago_em : null, linha_digitavel: k === 0 ? base.linha_digitavel : null, boleto_url: k === 0 ? base.boleto_url : null }; });
      ({ error } = await sb.from('pagar').insert(linhas));
    } else if (trav) ({ error } = await sb.from('pagar').update({ conta: base.conta, pago_em: base.pago_em, linha_digitavel: base.linha_digitavel, boleto_url: base.boleto_url }).eq('id', p.id));
    else ({ error } = await sb.from('pagar').update({ ...base, vencimento: P.vencimento, competencia: (P.competencia || P.vencimento.slice(0, 7)).slice(0, 7) + '-01' }).eq('id', p.id));
    if (error) return falhou(error);
    m.remove(); toast('Salvo ✔'); telaPagar();
  };
  const del = $('#ecDel', m); if (del) del.onclick = async () => { if (!confirm('Excluir esta conta?')) return; if (!(await pinOk('excluir a conta'))) return; const { error } = await sb.from('pagar').delete().eq('id', p.id); if (error) return falhou(error); m.remove(); telaPagar(); };
}

async function telaFixas(cats) {
  const { data, error } = await sb.from('despesas_fixas').select('*').order('dia').order('fornecedor');
  if (error) return falhou(error);
  const l = data || [];
  const m = document.createElement('div'); m.className = 'modal'; document.body.appendChild(m);
  m.__fechar = () => { m.remove(); telaPagar(); };
  const linha = (f, k) => `<tr data-k="${k}"><td><input class="in" data-f="fornecedor" value="${esc(f.fornecedor || '')}"></td><td><input class="in" data-f="descricao" value="${esc(f.descricao || '')}"></td>
    <td><select class="in" data-cat>${catOpts(cats, f.categoria, f.subcategoria)}</select></td><td><input class="in" data-f="valor" value="${f.valor ? Number(f.valor).toLocaleString('pt-BR', { minimumFractionDigits: 2 }) : ''}" style="width:100px;text-align:right"></td>
    <td><input class="in" data-f="dia" value="${f.dia || 10}" style="width:50px;text-align:center"></td><td><input type="checkbox" data-f="ativo" ${f.ativo !== false ? 'checked' : ''} title="Ativa"></td></tr>`;
  const desenhar = () => {
    m.innerHTML = `<div class="painel" style="max-width:980px;width:100%">
      <div class="row"><h1 style="margin:0">Despesas fixas</h1><span class="sp"></span><button class="x" data-x>×</button></div>
      <p class="small muted">Todo mês o sistema lança estas contas sozinho em Contas a pagar (mês atual e o próximo). Se o valor variar, ajuste na própria conta do mês.</p>
      <table class="t" style="box-shadow:none"><tr><th>Fornecedor</th><th>Descrição</th><th>Categoria</th><th>Valor</th><th>Dia</th><th>Ativa</th></tr>${l.map(linha).join('')}</table>
      <div class="row" style="margin-top:10px"><button class="btn sec" id="fxAdd">+ Despesa fixa</button><span class="sp"></span><button class="btn" id="fxOk">Salvar</button></div></div>`;
    $('[data-x]', m).onclick = m.__fechar;
    $$('tr[data-k]', m).forEach(tr => { const f = l[Number(tr.dataset.k)];
      $$('[data-f]', tr).forEach(i => i.onchange = () => f[i.dataset.f] = i.type === 'checkbox' ? i.checked : i.value);
      $('[data-cat]', tr).onchange = e => { const [c, s] = e.target.value.split('|'); f.categoria = c; f.subcategoria = s || null; }; });
    $('#fxAdd', m).onclick = () => { l.push({ fornecedor: '', descricao: '', categoria: '', valor: '', dia: 10, ativo: true }); desenhar(); };
    $('#fxOk', m).onclick = async () => {
      const ok = l.filter(f => (f.fornecedor || '').trim());
      if (ok.some(f => !f.categoria || !numBR(f.valor))) return toast('Toda despesa fixa precisa de categoria e valor', true);
      const linhas = ok.map(f => ({ ...(f.id ? { id: f.id } : {}), fornecedor: f.fornecedor.trim(), descricao: f.descricao || null, categoria: f.categoria, subcategoria: f.subcategoria || null, valor: numBR(f.valor), dia: Math.min(31, Math.max(1, parseInt(f.dia) || 10)), ativo: f.ativo !== false }));
      const novas = linhas.filter(f => !f.id), velhas = linhas.filter(f => f.id);
      let r = velhas.length ? await sb.from('despesas_fixas').upsert(velhas) : {}; if (r.error) return falhou(r.error);
      r = novas.length ? await sb.from('despesas_fixas').insert(novas) : {}; if (r.error) return falhou(r.error);
      toast('Despesas fixas salvas ✔'); m.__fechar();
    };
  };
  desenhar();
}

async function telaFornecedores(cats) {
  const l = (await fornecedoresPagar(true)).map(f => ({ ...f }));
  const m = document.createElement('div'); m.className = 'modal'; document.body.appendChild(m);
  m.__fechar = () => { m.remove(); telaPagar(); };
  let q = '';
  const desenhar = () => {
    const t = semEsp(q), vis = l.map((f, k) => [f, k]).filter(([f]) => !t || semEsp(f.nome + ' ' + f.categoria + ' ' + f.subcategoria).includes(t));
    m.innerHTML = `<div class="painel" style="max-width:820px;width:100%">
      <div class="row"><h1 style="margin:0">Fornecedores</h1><span class="sp"></span><button class="x" data-x>×</button></div>
      <p class="small muted">Cada fornecedor tem a sua categoria. Na conta nova ela vem sozinha. Mudar aqui vale para as próximas contas.</p>
      <input class="in" id="fnQ" placeholder="Buscar…" value="${esc(q)}" style="margin:6px 0 10px">
      <table class="t" style="box-shadow:none"><tr><th>Nome</th><th>Categoria</th><th>Ativo</th></tr>${vis.map(([f, k]) => `<tr data-k="${k}"><td><input class="in" data-f="nome" value="${esc(f.nome)}"></td><td><select class="in" data-cat>${catOpts(cats, f.categoria, f.subcategoria)}</select></td><td><input type="checkbox" data-f="ativo" ${f.ativo ? 'checked' : ''}></td></tr>`).join('')}</table>
      <div class="row" style="margin-top:10px"><button class="btn sec" id="fnAdd">+ Fornecedor</button><span class="sp"></span><button class="btn" id="fnOk">Salvar</button></div></div>`;
    $('[data-x]', m).onclick = m.__fechar;
    const fq = $('#fnQ', m); fq.oninput = e => { q = e.target.value; desenhar(); const n = $('#fnQ', m); n.focus(); n.setSelectionRange(q.length, q.length); };
    $$('tr[data-k]', m).forEach(tr => { const f = l[Number(tr.dataset.k)]; f._mex = f._mex || false;
      $$('[data-f]', tr).forEach(i => i.onchange = () => { f[i.dataset.f] = i.type === 'checkbox' ? i.checked : i.value; f._mex = true; });
      $('[data-cat]', tr).onchange = e => { const [c, s] = e.target.value.split('|'); f.categoria = c; f.subcategoria = s || ''; f._mex = true; }; });
    $('#fnAdd', m).onclick = () => { l.unshift({ nome: '', categoria: '', subcategoria: '', ativo: true, _mex: true }); q = ''; desenhar(); };
    $('#fnOk', m).onclick = async () => {
      const mex = l.filter(f => f._mex && (f.nome || '').trim());
      if (mex.some(f => !f.categoria)) return toast('Todo fornecedor precisa de categoria', true);
      for (const f of mex) { const row = { nome: f.nome.trim(), categoria: f.categoria, subcategoria: f.subcategoria || '', ativo: f.ativo !== false };
        const { error } = f.id ? await sb.from('fornecedores_pagar').update(row).eq('id', f.id) : await sb.from('fornecedores_pagar').insert(row);
        if (error) return falhou(error); }
      await fornecedoresPagar(true); toast('Fornecedores salvos ✔'); m.__fechar();
    };
  };
  desenhar();
}

async function fecharMes(fechados) {
  const sug = (() => { const d = new Date(hojeISO() + 'T12:00:00'); d.setMonth(d.getMonth() - 1); return d.toISOString().slice(0, 7); })();
  const m = document.createElement('div'); m.className = 'modal'; document.body.appendChild(m); m.__fechar = () => m.remove();
  const lista = [...fechados].sort().reverse();
  m.innerHTML = `<div class="painel" style="max-width:460px;width:100%">
    <div class="row"><h1 style="margin:0">Fechar mês</h1><span class="sp"></span><button class="x" data-x>×</button></div>
    <p class="small">Depois de fechado, as contas daquele mês não podem mais ser criadas, mudadas ou excluídas (só marcar como paga). Assim o DRE não muda depois de pronto.</p>
    <div class="row"><input type="month" class="in" id="fmMes" value="${sug}" style="width:auto"><button class="btn" id="fmOk">🔒 Fechar</button></div>
    ${lista.length ? `<h3 style="margin-top:14px">Meses fechados</h3><p>${lista.map(x => x.slice(5, 7) + '/' + x.slice(0, 4)).join(' · ')}</p>` : ''}</div>`;
  $('[data-x]', m).onclick = m.__fechar;
  $('#fmOk', m).onclick = async () => { const ym = $('#fmMes', m).value; if (!ym) return;
    if (!confirm(`Fechar ${ym.slice(5)}/${ym.slice(0, 4)}? Depois disso as contas desse mês ficam travadas.`)) return;
    const { error } = await sb.from('meses_fechados').insert({ mes: mesIni(ym) }); if (error) return falhou(error);
    m.remove(); toast('Mês fechado 🔒'); telaPagar(); };
}

// ---------- e-mail do pedido para o representante (sai do Gmail da loja) ----------
const fmtCod = s => { const d = String(s || '').replace(/\D/g, ''); return d.length === 11 ? `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 7)}.${d.slice(7, 9)}-${d.slice(9)}` : (d.length === 9 ? `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 7)}.${d.slice(7, 9)}-?? (cor)` : (s || 's/ código')); };
function urlEmailPedido(c, its) {
  // no e-mail vai o valor cheio (100%); a fábrica divide 75/25 com a LR
  const cheio = x => Number(x.custo_real || x.custo_nota || 0);
  const tot = its.reduce((s, x) => s + cheio(x) * x.qtd, 0), lr = its.some(x => x.espelho_lr);
  const linhas = its.map(x => `- ${fmtCod(x.caixa ? x.caixa.codigo : custoDe(x.produto_id, x.medida)?.codigo_fornecedor)} · ${x.descricao}${x.medida && x.medida !== 'Único' ? ' · ' + medidaTxt(x.medida) : ''}${x.tecido ? ' · ' + x.tecido : ''} · ${x.caixa ? `${x.qtd / x.caixa.qtd} caixa(s) com ${x.caixa.qtd} (${x.qtd} un.)` : x.qtd + ' un.'} · ${brl2(cheio(x))}${x.qtd > 1 ? ' cada un.' : ''}`).join('\n');
  const corpo = `Olá Eliseu, tudo bem?\n\nSegue o pedido nº ${c.ref_loja || ''} da Restonic Rio Preto.\n\nPagamento: ${c.pagamento === 'antecipado' ? 'ANTECIPADO' : 'A PRAZO'}\nPedido 75/25 (com LR): ${lr ? 'SIM' : 'NÃO'}\n\nItens:\n${linhas}\n\nTotal: ${brl2(tot)}${c.obs ? '\n\nObs.: ' + c.obs : ''}\n\nObrigado!\n${S.perfil?.nome || ''}\nRestonic Rio Preto`;
  const para = S.config.email_representante || 'eliseu.sp@orbhes.com.br';
  return `https://mail.google.com/mail/?authuser=restonic.riopreto@gmail.com&view=cm&fs=1&to=${encodeURIComponent(para)}&su=${encodeURIComponent('Pedido ' + (c.ref_loja || '') + ' – Restonic Rio Preto')}&body=${encodeURIComponent(corpo)}`;
}

// ---------- espelho do pedido da fábrica (PDF) ----------
async function lerEspelho(file) {
  if (!window.pdfjsLib) await new Promise((ok, erro) => { const s = document.createElement('script'); s.src = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js'; s.onload = ok; s.onerror = () => erro(new Error('Não consegui abrir o leitor de PDF')); document.head.appendChild(s); });
  pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
  const pdf = await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
  let txt = '', estrela = false;
  for (let p = 1; p <= pdf.numPages; p++) {
    // o PDF da fábrica vem embaralhado: remonta as linhas pela posição na página
    const pe = (await (await pdf.getPage(p)).getTextContent()).items.filter(i => i.str.trim());
    if (pe.some(i => i.str.trim() === '*')) estrela = true;
    const lin = [];
    pe.forEach(i => { const l = lin.find(l => Math.abs(l.y - i.transform[5]) < 3); if (l) l.it.push(i); else lin.push({ y: i.transform[5], it: [i] }); });
    lin.sort((a, b) => b.y - a.y).forEach(l => txt += l.it.sort((a, b) => a.transform[4] - b.transform[4]).map(i => i.str.trim()).join(' ') + '\n');
  }
  const num = s => Number(String(s).replace(/\./g, '').replace(',', '.'));
  const itens = [];
  for (const ln of txt.split('\n')) {
    const mm = ln.match(/(\d{2}\.\d{3}\.\d{2}\.\d{2}-\d{2})\s+(.*?)\s(\d+,\d+)\s+UN\s+(.*)$/); if (!mm) continue;
    const vals = (mm[4].match(/\d{1,3}(?:\.\d{3})*,\d{2}/g) || []).map(num);
    itens.push({ codigo: mm[1].replace(/\D/g, ''), desc: mm[2].replace(/\s+/g, ' ').trim(), qtd: num(mm[3]), unit: vals.length >= 3 ? vals[vals.length - 3] : null });
  }
  return { numero: (txt.match(/PEDIDO NR\.*:\s*0*(\d+)/) || [])[1] || '', verificador: (txt.match(/Verificador:\s*(\d+)/) || [])[1] || '', ref: (txt.match(/PEDIDO CLIENTE:\s*(\d+)/) || [])[1] || '', estrela, itens, txt };
}

function conferirEspelho(c, its, E) {
  const refs = String(c.ref_loja || '').split('/').filter(Boolean);
  const refOk = !refs.length || refs.some(r => E.ref ? Number(E.ref) === Number(r) : new RegExp('\\b0*' + Number(r) + '\\b').test(E.txt));
  const usados = new Set();
  const linhas = its.map(i => {
    const cod = String((i.caixa ? i.caixa.codigo : custoDe(i.produto_id, i.medida)?.codigo_fornecedor) || '').replace(/\D/g, '');
    let e = E.itens.find((x, k) => !usados.has(k) && cod && x.codigo.startsWith(cod) && usados.add(k)) || null, codDif = false;
    // mesmo produto com outro começo de código (ex.: 99.207... no cadastro e 93.207... no espelho)
    if (!e && cod.length >= 9) { e = E.itens.find((x, k) => !usados.has(k) && x.codigo.slice(2).startsWith(cod.slice(2)) && usados.add(k)) || null; codDif = !!e; }
    // caixa: o espelho traz o preço da caixa; o sistema guarda o de 1 peça
    if (e && i.caixa && e.unit != null) e = { ...e, unit: Math.round(e.unit / i.caixa.qtd * 100) / 100 };
    return { i, e, codDif, unit: e?.unit ?? Number(i.custo_nota) };
  });
  const lrPed = its.some(i => i.espelho_lr);
  const sobra = E.itens.filter((x, k) => !usados.has(k));
  const caros = linhas.filter(l => l.e && l.e.unit - Number(l.i.custo_nota) > 5);
  const problemas = [!refOk && `o espelho é do pedido ${E.ref || '(sem nº)'} e o nosso é o ${c.ref_loja}`, E.estrela !== lrPed && (E.estrela ? 'veio com * (75/25), mas pedimos sem LR' : 'pedimos 75/25 e veio sem o *'),
    ...linhas.filter(l => !l.e).map(l => `não veio: ${l.i.descricao} ${medidaTxt(l.i.medida) || ''}`), ...sobra.map(x => `veio a mais: ${x.desc} (${brl2(x.unit)})`),
    ...caros.map(l => `${l.i.descricao}: pedimos ${brl2(l.i.custo_nota)} e veio ${brl2(l.e.unit)}`)].filter(Boolean);
  const urlRecl = `https://mail.google.com/mail/?authuser=restonic.riopreto@gmail.com&view=cm&fs=1&to=${encodeURIComponent(S.config.email_representante || 'eliseu.sp@orbhes.com.br')}&su=${encodeURIComponent('Pedido ' + (c.ref_loja || '') + ' – conferência do espelho ' + (E.numero || ''))}&body=${encodeURIComponent(`Olá Eliseu, tudo bem?\n\nConferi o espelho ${E.numero || ''} (cód. verificador ${E.verificador || '-'}) do nosso pedido ${c.ref_loja || ''} e encontrei:\n\n${problemas.map(p => '- ' + p).join('\n')}\n\nPode verificar, por favor?\n\nObrigado!\n${S.perfil?.nome || ''}\nRestonic Rio Preto`)}`;
  const m = document.createElement('div'); m.className = 'modal'; document.body.appendChild(m); m.__fechar = () => m.remove();
  m.innerHTML = `<div class="painel" style="max-width:860px;width:100%">
    <div class="row"><h1 style="margin:0">Conferência do espelho</h1><span class="sp"></span><button class="x" data-x>×</button></div>
    <div class="grid" style="grid-template-columns:1fr 1fr;margin:8px 0"><div><label class="l">Nº do pedido na fábrica</label><input class="in" id="ceNum" value="${esc(E.numero)}"></div><div><label class="l">Código verificador</label><input class="in" id="ceVer" value="${esc(E.verificador)}"></div></div>
    ${refOk ? `<p class="small">✔ O espelho é do nosso pedido ${esc(c.ref_loja || '')}.</p>` : `<p class="small" style="color:#c0392b">⚠️ Este espelho é do pedido <b>${esc(E.ref || 'sem nº')}</b> (nº fábrica ${esc(E.numero || '-')}), e este pedido é o <b>${esc(c.ref_loja || '')}</b>. Confira se é o PDF certo.</p>`}
    ${E.estrela === lrPed ? `<p class="small">✔ ${lrPed ? 'Espelho com * (75/25), como pedimos.' : 'Espelho sem * (sem LR), como pedimos.'}</p>` : `<p class="small" style="color:#c0392b">⚠️ ${E.estrela ? 'O espelho veio com * (75/25), mas o pedido foi sem LR.' : 'O pedido foi 75/25, mas o espelho veio sem o *.'} Reclame com a fábrica.</p>`}
    <table class="t" style="box-shadow:none"><tr><th>Item</th><th style="text-align:right">Pedimos</th><th style="text-align:right">Veio no espelho</th><th></th></tr>
    ${linhas.map((l, k) => { const d = l.e && l.e.unit != null ? l.e.unit - Number(l.i.custo_nota) : null;
      return `<tr><td><b>${esc(l.i.descricao)}</b> <span class="small muted">${esc(medidaTxt(l.i.medida) || '')}${l.i.qtd > 1 ? ' × ' + l.i.qtd : ''}${l.i.caixa ? ' (' + txtCaixa(l.i) + ', valor por peça)' : ''}</span></td><td style="text-align:right">${brl2(l.i.custo_nota)}</td>
        <td style="text-align:right"><input class="in" data-u="${k}" value="${Number(l.unit).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}" style="width:110px;text-align:right"></td>
        <td>${l.codDif ? `<div class="small" style="color:#b9770e">código no espelho ${esc(fmtCod(l.e.codigo))}, no cadastro ${esc(fmtCod(custoDe(l.i.produto_id, l.i.medida)?.codigo_fornecedor))}</div>` : ''}${!l.e ? '<span class="vtag a">não achei no espelho</span>' : d > 5 ? `<span class="vtag a">⚠️ ${brl2(d)} acima</span>` : d < -0.5 ? `<span class="vtag v">✔ ${brl2(-d)} abaixo (corrigido)</span>` : '<span class="vtag v">✔ ok</span>'}</td></tr>`; }).join('')}</table>
    ${linhas.some(l => l.e && l.e.unit - Number(l.i.custo_nota) > 5) ? '<p class="small" style="color:#c0392b">⚠️ A fábrica cobrou mais de R$ 5 acima do esperado em algum item. Reclame com a fábrica antes de pagar.</p>' : ''}
    ${sobra.length ? `<p class="small" style="color:#c0392b">⚠️ No espelho veio o que não está neste pedido:</p><ul class="small" style="margin:4px 0 0 18px">${sobra.map(x => `<li>${esc(fmtCod(x.codigo))} · ${esc(x.desc)} · ${x.qtd} un. · ${brl2(x.unit)}</li>`).join('')}</ul>` : ''}
    ${problemas.length ? `<div style="margin-top:12px;padding:10px;border-radius:8px;background:#fdecea">
      <b>Não confirme ainda:</b> o espelho não bate com o pedido. Reclame com a fábrica e espere o espelho certo.
      <div class="row" style="margin-top:8px;flex-wrap:wrap"><a class="btn peq" href="${esc(urlRecl)}" target="_blank" rel="noopener">✉️ Reclamar com o Eliseu</a><button class="btn sec peq" data-x>✖ Recusar (fechar)</button><span class="sp"></span><label class="small"><input type="checkbox" id="ceMesmo"> Confirmar mesmo assim</label></div></div>` : ''}
    <div class="row" style="margin-top:12px"><span class="sp small muted">${c.pagamento === 'antecipado' ? 'Ao confirmar, as contas (fábrica com o valor do espelho e LR Móveis) vencem hoje.' : 'Pedido a prazo: as contas vêm na nota.'}</span><button class="btn" id="ceOk" ${problemas.length ? 'disabled' : ''}>✔ Confirmar pedido</button></div></div>`;
  $$('[data-x]', m).forEach(b => b.onclick = m.__fechar);
  const cm = $('#ceMesmo', m); if (cm) cm.onchange = () => $('#ceOk', m).disabled = !cm.checked;
  $$('[data-u]', m).forEach(inp => inp.onchange = () => linhas[Number(inp.dataset.u)].unit = numBR(inp.value));
  $('#ceOk', m).onclick = async () => {
    $('#ceOk', m).disabled = true;
    const { error } = await sb.rpc('confirmar_compra', { cid: c.id, numero: $('#ceNum', m).value.trim(), verificador: $('#ceVer', m).value.trim(), itens: linhas.map(l => ({ id: l.i.id, nota_unit: l.unit })) });
    if (error) { $('#ceOk', m).disabled = false; return falhou(error); }
    // guarda o PDF do espelho junto do pedido (aparece no pedido e na nota)
    if (E.file) { const path = `espelhos/compra-${c.id}-${Date.now()}.pdf`;
      const up = await sb.storage.from('fotos').upload(path, E.file, { upsert: true, contentType: 'application/pdf' });
      if (up.error) toast('Pedido confirmado, mas o PDF do espelho não foi guardado: ' + up.error.message, true);
      else await sb.from('compras').update({ espelho_url: sb.storage.from('fotos').getPublicUrl(path).data.publicUrl }).eq('id', c.id); }
    m.remove(); toast('Pedido confirmado ✔'); telaCompra(c.id);
  };
}

// cancelar um item do pedido: fábrica atrasou / desistiu, com ou sem compra em outro fornecedor; o valor já pago pode virar crédito
function cancelarItemCompra(c, it) {
  const pago = (c.pagar || []).some(p => p.pago_em), m = document.createElement('div'); m.className = 'modal'; document.body.appendChild(m); m.__fechar = () => m.remove();
  m.innerHTML = `<div class="painel" style="max-width:520px;width:100%"><div class="row"><h1 style="margin:0">Cancelar item do pedido</h1><span class="sp"></span><button class="x" data-x>×</button></div>
    <p><b>${esc(it.descricao)}</b> · pedido ${esc(c.fornecedor)} ${esc(c.numero_pedido || '')}${it.venda_itens ? ` · venda nº ${it.venda_itens.vendas?.numero}` : ''}</p>
    <label class="l">Motivo</label><input class="in" id="kiObs" placeholder="ex.: fábrica atrasou">
    <label class="tog" style="margin-top:8px"><input type="checkbox" id="kiCred" ${pago ? 'checked' : ''}> O valor já pago (${brl2(Number(it.custo_real || it.custo_nota || 0) * it.qtd)}) fica como crédito com ${esc(c.fornecedor)}</label>
    <label class="tog" style="margin-top:8px"><input type="checkbox" id="kiOutro" ${it.venda_itens ? 'checked' : ''}> Comprei de outro fornecedor</label>
    <div id="kiNovo" style="margin-top:6px;${it.venda_itens ? '' : 'display:none'}">
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px"><div><label class="l">Fornecedor</label><input class="in" id="kiF" placeholder="ex.: Sleep Store"></div><div><label class="l">Custo (o que vai pagar)</label><input class="in" id="kiC" inputmode="decimal" placeholder="R$"></div>
      <div><label class="l">Valor da nota (se for diferente)</label><input class="in" id="kiN" inputmode="decimal" placeholder="R$"></div><div><label class="l">Nº da nota</label><input class="in" id="kiNf"></div>
      <div><label class="l">Chegou em (vazio se ainda não)</label><input type="date" class="in" id="kiCh"></div><div><label class="l">Já paguei em (vazio se não)</label><input type="date" class="in" id="kiPg"></div>
      <div><label class="l">Vencimento (se não pagou)</label><input type="date" class="in" id="kiV" value="${hojeISO()}"></div></div></div>
    <div class="row" style="margin-top:12px"><span class="sp"></span><button class="btn" id="kiOk">Confirmar</button></div></div>`;
  $('[data-x]', m).onclick = m.__fechar;
  $('#kiOutro', m).onchange = e => { $('#kiNovo', m).style.display = e.target.checked ? '' : 'none'; };
  const num = x => Number(String(x || '').replace(/[^\d,.-]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.')) || 0;
  $('#kiOk', m).onclick = async () => {
    let novo = null;
    if ($('#kiOutro', m).checked) { novo = { fornecedor: $('#kiF', m).value.trim(), custo: num($('#kiC', m).value), custo_nota: $('#kiN', m).value ? num($('#kiN', m).value) : '', nf: $('#kiNf', m).value.trim(), chegou: $('#kiCh', m).value, pago: $('#kiPg', m).value, vencimento: $('#kiV', m).value, data: hojeISO() };
      if (!novo.fornecedor || !novo.custo) return toast('Informe o fornecedor e o custo', true); }
    if (!confirm('Cancelar este item no pedido' + (novo ? ` e lançar a compra na ${novo.fornecedor} (${brl2(novo.custo)})` : '') + '?')) return;
    if (!(await pinOk('cancelar o item do pedido'))) return;
    $('#kiOk', m).disabled = true;
    const { data, error } = await sb.rpc('cancelar_item_compra', { p_item: it.id, p_obs: $('#kiObs', m).value.trim(), p_credito: $('#kiCred', m).checked, p_novo: novo });
    if (error) { $('#kiOk', m).disabled = false; return falhou(error); }
    m.remove(); toast('Item cancelado ✔' + (data?.credito ? ` · crédito de ${brl2(data.credito)}` : ''));
    if (data?.nova_compra) location.hash = '#compra/' + data.nova_compra; else telaCompra(c.id);
  };
}

// ---------- boleto na conta a pagar: foto/PDF guardado + linha digitável para copiar no dia de pagar ----------
function mod10(s) { let soma = 0, peso = 2; for (let i = s.length - 1; i >= 0; i--) { let n = Number(s[i]) * peso; if (n > 9) n = Math.floor(n / 10) + (n % 10); soma += n; peso = peso === 2 ? 1 : 2; } return (10 - (soma % 10)) % 10; }
function mod11Banco(s) { let soma = 0, peso = 2; for (let i = s.length - 1; i >= 0; i--) { soma += Number(s[i]) * peso; peso = peso === 9 ? 2 : peso + 1; } const r = 11 - (soma % 11); return r === 0 || r === 10 || r === 11 ? 1 : r; }
function mod11Conc(s) { let soma = 0, peso = 2; for (let i = s.length - 1; i >= 0; i--) { soma += Number(s[i]) * peso; peso = peso === 9 ? 2 : peso + 1; } const r = soma % 11; return r === 0 || r === 1 ? 0 : 11 - r; }
// confere os dígitos verificadores: boleto bancário (47) ou conta de consumo/tributo (48)
function linhaValida(l) {
  l = String(l || '').replace(/\D/g, '');
  if (l.length === 47) {
    if (mod10(l.slice(0, 9)) !== Number(l[9]) || mod10(l.slice(10, 20)) !== Number(l[20]) || mod10(l.slice(21, 31)) !== Number(l[31])) return false;
    const cod = l.slice(0, 4) + l.slice(33, 47) + l.slice(4, 9) + l.slice(10, 20) + l.slice(21, 31);
    return mod11Banco(cod) === Number(l[32]);
  }
  if (l.length === 48 && l[0] === '8') {
    const f = ['6', '7'].includes(l[2]) ? mod10 : mod11Conc;
    for (let k = 0; k < 4; k++) { const b = l.slice(k * 12, k * 12 + 11); if (f(b) !== Number(l[k * 12 + 11])) return false; }
    return true;
  }
  return false;
}
function fmtLinha(l) {
  l = String(l || '').replace(/\D/g, '');
  if (l.length === 47) return `${l.slice(0, 5)}.${l.slice(5, 10)} ${l.slice(10, 15)}.${l.slice(15, 21)} ${l.slice(21, 26)}.${l.slice(26, 32)} ${l[32]} ${l.slice(33)}`;
  if (l.length === 48) return [0, 1, 2, 3].map(k => l.slice(k * 12, k * 12 + 11) + '-' + l[k * 12 + 11]).join(' ');
  return l;
}
async function copiarLinha(l) {
  l = String(l || '').replace(/\D/g, ''); if (!l) return;
  try { await navigator.clipboard.writeText(l); }
  catch (e) { const ta = document.createElement('textarea'); ta.value = l; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); } catch (e2) { } ta.remove(); }
  toast('Linha digitável copiada ✔ Agora é só colar no app do banco');
}
async function subirBoleto(f) {
  const ext = /pdf/i.test(f.type) || /\.pdf$/i.test(f.name || '') ? 'pdf' : 'jpg';
  const corpo = ext === 'jpg' ? (await reduzirFoto(f, 2000)).blob : f;
  const path = `boletos/${new Date().toISOString().slice(0, 7)}/${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${ext}`;
  const up = await sb.storage.from('documentos').upload(path, corpo, { contentType: ext === 'pdf' ? 'application/pdf' : 'image/jpeg' }); if (up.error) throw up.error;
  return path;
}
function arqBase64(f) { return new Promise((ok, erro) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = () => erro(new Error('Não consegui abrir o arquivo')); r.readAsDataURL(f); }); }
function blocoBoleto(m, P) {
  const box = $('#ecBol', m);
  const desenhar = (aviso) => {
    const lin = String(P.linha_digitavel || '').replace(/\D/g, ''), ok = lin && linhaValida(lin);
    box.innerHTML = `<div class="row" style="gap:8px;flex-wrap:wrap"><b>Boleto</b><span class="sp"></span>
        ${P.boleto_url ? '<button class="btn lnk peq" id="bolVer">📄 Ver boleto</button>' : P._arq ? `<span class="small muted">📎 ${esc(P._arq.name || 'arquivo')} (salva ao clicar em Salvar)</span>` : ''}
        <label class="btn sec peq" style="margin:0">📎 ${P.boleto_url || P._arq ? 'Trocar boleto' : 'Anexar boleto (foto ou PDF)'}<input type="file" accept="image/*,application/pdf" id="bolArq" style="display:none"></label></div>
      <label class="l" style="margin-top:8px">Linha digitável</label>
      <div class="row" style="gap:6px"><input class="in" id="bolLin" inputmode="numeric" value="${esc(fmtLinha(lin))}" placeholder="Anexe o boleto que o sistema lê, ou digite os números"><button class="btn sec peq" id="bolCp" ${lin ? '' : 'disabled'}>📋 Copiar</button><button class="btn sec peq" id="bolCb" ${lin && ok ? '' : 'disabled'}>▥ Código de barras</button></div>
      <p class="small" id="bolSt" style="margin:4px 0 0">${!lin ? '<span class="muted">Sem linha digitável.</span>' : ok ? '<span style="color:#2e7d32">✔ Linha digitável conferida (dígitos verificadores ok)</span>' : '<b style="color:#c0392b">⚠ A linha não confere: algum número está errado. Confira com o boleto.</b>'}</p>
      ${aviso ? `<p class="small" style="margin:6px 0 0;background:#fdf3e1;padding:6px 8px;border-radius:6px">${aviso}</p>` : ''}`;
    const v = $('#bolVer', box); if (v) v.onclick = () => abrirDoc(P.boleto_url);
    $('#bolCp', box).onclick = () => copiarLinha(P.linha_digitavel);
    $('#bolCb', box).onclick = () => mostrarCodBarras(P.linha_digitavel);
    $('#bolLin', box).onchange = e => { P.linha_digitavel = e.target.value.replace(/\D/g, ''); desenhar(); };
    $('#bolArq', box).onchange = async e => { const f = e.target.files[0]; if (!f) return;
      if (f.size > 15 * 1024 * 1024) return toast('Arquivo muito grande (máx. 15 MB)', true);
      P._arq = f; box.innerHTML = '<p style="margin:0"><b>📄 Lendo o boleto…</b> <span class="small muted">uns 10 a 30 segundos</span></p>';
      let aviso = '';
      try {
        const pdf = /pdf/i.test(f.type) || /\.pdf$/i.test(f.name || '');
        const arquivo = pdf ? await arqBase64(f) : (await reduzirFoto(f, 2000)).b64;
        const r = await sb.functions.invoke('ler-boleto', { body: { arquivo, mime: pdf ? 'application/pdf' : 'image/jpeg' } });
        if (r.error) throw r.error; const d = r.data || {}; if (d.erro) throw new Error(d.erro);
        if (d.linha) P.linha_digitavel = d.linha;
        const dif = [];
        const vl = numBR(P.valor); if (d.valor && vl && Math.abs(d.valor - vl) > 0.009) dif.push(`valor do boleto <b>${brl2(d.valor)}</b> (na conta: ${brl2(vl)})`);
        if (d.valor && !vl) { P.valor = d.valor; const iv = $('[data-p="valor"]', m); if (iv && !iv.disabled) iv.value = Number(d.valor).toLocaleString('pt-BR', { minimumFractionDigits: 2 }); }
        if (d.vencimento && P.vencimento && d.vencimento !== P.vencimento) dif.push(`vencimento do boleto <b>${fmtData(d.vencimento)}</b> (na conta: ${fmtData(P.vencimento)})`);
        if (dif.length) aviso = '⚠ Não bate com a conta: ' + dif.join(' · ') + '. Confira e corrija se precisar.';
        if (!d.linha) aviso = (aviso ? aviso + '<br>' : '') + 'Não consegui ler a linha digitável. Digite os números do boleto.';
      } catch (er) { aviso = 'Não consegui ler o boleto (' + esc(er.message || er) + '). O arquivo fica anexado; digite a linha digitável.'; }
      desenhar(aviso); };
  };
  desenhar();
}

// código de barras do boleto (Interleaved 2 of 5, padrão Febraban) para ler com a câmera do app do banco
function codBarrasDaLinha(l) {
  l = String(l || '').replace(/\D/g, '');
  if (l.length === 47) return l.slice(0, 4) + l[32] + l.slice(33, 47) + l.slice(4, 9) + l.slice(10, 20) + l.slice(21, 31);
  if (l.length === 48) return l.slice(0, 11) + l.slice(12, 23) + l.slice(24, 35) + l.slice(36, 47);
  return '';
}
function svgITF(cod) {
  const P = ['nnwwn', 'wnnnw', 'nwnnw', 'wwnnn', 'nnwnw', 'wnwnn', 'nwwnn', 'nnnww', 'wnnwn', 'nwnwn'], N = 2, W = 6, Q = 20;
  let x = Q, r = '';
  const barra = (w, preta) => { if (preta) r += `<rect x="${x}" y="0" width="${w}" height="100"/>`; x += w; };
  barra(N, 1); barra(N, 0); barra(N, 1); barra(N, 0);
  for (let i = 0; i < cod.length; i += 2) { const a = P[+cod[i]], b = P[+cod[i + 1]];
    for (let k = 0; k < 5; k++) { barra(a[k] === 'w' ? W : N, 1); barra(b[k] === 'w' ? W : N, 0); } }
  barra(W, 1); barra(N, 0); barra(N, 1);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${x + Q} 100" preserveAspectRatio="none" style="width:100%;height:130px;background:#fff;display:block" shape-rendering="crispEdges">${r}</svg>`;
}
function mostrarCodBarras(l) {
  const cod = codBarrasDaLinha(l); if (cod.length !== 44) return toast('Linha digitável incompleta: não dá para gerar o código de barras', true);
  const m = document.createElement('div'); m.className = 'modal'; m.style.cssText = 'justify-content:center;align-items:center;z-index:80'; document.body.appendChild(m);
  m.__fechar = () => m.remove();
  m.innerHTML = `<div class="painel" style="height:auto;max-width:900px;width:96%;border-radius:14px;padding:22px;background:#fff">
    <div class="row"><b>Código de barras do boleto</b><span class="sp"></span><button class="x" data-x>×</button></div>
    <p class="small muted" style="margin:4px 0 14px">Aponte a câmera do app do banco aqui. Se não ler, deixe a tela mais clara ou use o 📋 Copiar.</p>
    <div style="padding:18px 8px;background:#fff">${svgITF(cod)}</div>
    <p style="text-align:center;font-family:monospace;font-size:15px;margin:12px 0 0">${esc(fmtLinha(l))}</p>
    <div class="row" style="margin-top:12px"><span class="sp"></span><button class="btn sec" data-cp>📋 Copiar linha</button></div></div>`;
  m.querySelector('[data-x]').onclick = m.__fechar; m.querySelector('[data-cp]').onclick = () => copiarLinha(l);
  m.onclick = e => { if (e.target === m) m.remove(); };
}
