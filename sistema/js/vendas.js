// ===== Restonic Rio Preto – Vendas (fechar venda, lista, detalhe, pedido impresso) =====
const FORMAS = { pix: 'PIX', dinheiro: 'Dinheiro', cartao: 'Cartão', a_prazo: 'A prazo' };
const FORMAS_TXT = { ...FORMAS, varios: 'Vários' };
// formas de cada linha em "Vários pagamentos" (credito = crédito da loja, de uma devolução)
const FORMAS_PAG = { pix: 'PIX', dinheiro: 'Dinheiro', debito: 'Débito', cartao: 'Crédito (cartão)', a_prazo: 'A prazo', credito: 'Crédito da loja' };
const taxaDe = (bandeira, forma, parcelas) => { const t = (S.config.taxas_cartao || {})[bandeira] || {}; return forma === 'debito' ? Number(t.debito) || 0 : forma === 'cartao' ? Number(t[String(parcelas || 1)]) || 0 : 0; };
// texto de uma linha de pagamento: "R$ 2.808 no crédito em 6x de R$ 468"
function txtPag(p) {
  const v = brl(p.valor), n = Number(p.parcelas) || 1;
  return { pix: `${v} no PIX`, dinheiro: `${v} em dinheiro`, debito: `${v} no débito${p.bandeira ? ' (' + p.bandeira + ')' : ''}`,
    cartao: n > 1 ? `${v} no crédito em ${n}x de ${brl(Math.floor(p.valor / n))}${p.bandeira ? ' (' + p.bandeira + ')' : ''}` : `${v} no crédito à vista`,
    a_prazo: `${v} a prazo em ${n}x`, credito: `${v} em crédito da loja` }[p.forma] || v;
}
const TIPO_TXT = { colchao: 'Colchão', base: 'Base/cama', acessorio: 'Acessório' };
const arred = (v, base) => (Number(base) % 10 === 0 ? r0 : r9)(v);

// fator de preço pela forma de pagamento: 18x = tabela; 12x −4%; 10x −5%; 6x −7%; 4x −8%; PIX/dinheiro/débito/crédito 1x −10%
function fatorForma(forma, parcelas, debito) {
  const n = Number(parcelas) || 1;
  if (forma === 'pix' || forma === 'dinheiro' || (forma === 'cartao' && (debito || n <= 1))) return 0.90;
  if (forma !== 'cartao') return 1;
  if (n <= 4) return 0.92;
  if (n <= 6) return 0.93;
  if (n <= 10) return 0.95;
  if (n <= 12) return 0.96;
  return 1;
}

// ---------- itens do orçamento -> itens da venda ----------
function itensDoOrcamento(o) {
  const its = [];
  o.opcoes.forEach((op, i) => {
    if (!op.medida) return;
    const p = produto(op.produto_id);
    op.linhas.forEach((l, j) => {
      const c = calcLinha(op, l, o.arquiteto);
      const grupo = `Opção ${i + 1}${op.linhas.length > 1 ? '.' + (j + 1) : ''}`;
      const fav = !!l.favorita, q = Math.max(1, Number(op.qtd) || 1);
      // preço de showroom das peças marcadas no orçamento (vale se a peça sair do showroom)
      const s = l.showroom || {}, sr = linhaShowroom(op, l), cs = sr && calcLinha({ ...sr.op, qtd: q }, sr.l, o.arquiteto);
      its.push({ grupo, fav, produto_id: op.produto_id, descricao: op.produto_nome, tipo: p?.tipo || 'colchao', medida: op.medida, tecido: op.tecido || '', obs: p?.tipo === 'colchao' ? '' : (l.tecido || ''), qtd: q, tabela: c.colchao / q, tabela_sr: cs && s.c ? cs.colchao / q : null });
      if (l.base_id) { const b = produto(l.base_id); its.push({ grupo, fav, produto_id: l.base_id, descricao: l.base_nome, tipo: b?.tipo || 'base', medida: medidaBase(b, op.medida), tecido: b?.tecs.length ? (l.tecido || '') : '', obs: b?.tecs.length ? '' : (l.tecido || ''), qtd: q, tabela: c.base / q, tabela_sr: cs && s.b ? cs.base / q : null }); }
      (l.extras || []).forEach((x, k) => { const xp = produto(x.produto_id); its.push({ grupo, fav, produto_id: x.produto_id, descricao: x.nome, tipo: xp?.tipo || 'acessorio', medida: x.medida, tecido: x.tecido || '', obs: '', qtd: q, tabela: (c.extras[k]?.valor || x.preco_18x * q) / q, tabela_sr: cs && (s.x || []).includes(k) ? cs.extras[k].valor / q : null }); });
    });
  });
  // mesma peça em duas opções (ex.: o colchão nas linhas de base) aparece uma vez só
  const vistos = {}, unicos = [];
  its.forEach(x => { const k = [x.grupo.split('.')[0], x.produto_id, x.medida, x.tecido].join('|'); if (vistos[k]) { if (x.fav) vistos[k].fav = true; return; } vistos[k] = x; unicos.push(x); });
  return unicos
    .map((x, n) => ({ ...x, tabela_novo: x.tabela, ordem: n, sel: x.fav, manual: false, origem: 'pedido', data_pedido: hojeISO(), valor: x.tabela * x.qtd }));
}

async function saldosEstoque(ids) {
  if (!ids.length) return {};
  const { data } = await sb.from('estoque_saldo').select('*').in('produto_id', ids);
  const m = {}; (data || []).forEach(s => m[[s.produto_id, s.medida, s.tecido || ''].join('|')] = s); return m;
}

// ---------- tela "Fechar venda" ----------
async function fecharVenda(o) {
  if (!o.id) return toast('Salve o orçamento antes de virar venda', true);
  const { data: ja } = await sb.from('vendas').select('id,numero').eq('orcamento_id', o.id).maybeSingle();
  if (ja && !confirm(`Este orçamento já virou a venda nº ${ja.numero}. Fazer outra venda mesmo assim?`)) return;
  let cli = {};
  if (o.cliente_id) { const { data } = await sb.from('clientes').select('*').eq('id', o.cliente_id).maybeSingle(); cli = data || {}; }
  const its = itensDoOrcamento(o);
  const pids = [...new Set(its.map(x => x.produto_id).filter(Boolean))];
  const [saldos, rcam, rcred, rsr] = await Promise.all([saldosEstoque(pids),
    pids.length ? sb.from('compra_itens').select('id, produto_id, medida, tecido, qtd, compras(ref_loja, numero_pedido, fornecedor, data, previsao_chegada)').is('chegou_em', null).is('cancelado_em', null).is('venda_item_id', null).in('produto_id', pids) : Promise.resolve({ data: [] }),
    o.cliente_id ? sb.from('creditos').select('*').eq('cliente_id', o.cliente_id).is('usado_venda_id', null) : Promise.resolve({ data: [] }),
    pids.length ? sb.from('unidades').select('id, produto_id, medida, chegou_loja').eq('local', 'showroom').is('venda_item_id', null).in('produto_id', pids).order('chegou_loja') : Promise.resolve({ data: [] })]);
  // peças do showroom (expostas) que podem ser vendidas: a mais antiga primeiro
  const showroom = {}; (rsr.data || []).forEach(u => { const k = u.produto_id + '|' + (u.medida || 'Único'); (showroom[k] = showroom[k] || []).push(u); });
  const srLivres = x => (showroom[x.produto_id + '|' + (x.medida || 'Único')] || []).filter(u => !its.some(y => y !== x && y.sel && y.origem === 'showroom' && (y.unidade_ids || []).includes(u.id)));
  const caminho = {}; (rcam.data || []).forEach(c => { const k = [c.produto_id, c.medida, c.tecido || ''].join('|'); (caminho[k] = caminho[k] || []).push(c); });
  const creditos = rcred.data || [];
  const V = {
    orcamento_id: o.id, cliente_id: o.cliente_id || null, cliente_nome: o.cliente_nome, telefone: o.telefone,
    cpf: cli.cpf || '', email: cli.email || '', endereco: cli.endereco || '', numero_end: cli.numero_end || '', complemento: cli.complemento || '', bairro: cli.bairro || '',
    cidade: cli.cidade || o.cidade || '', uf: cli.uf || 'SP', cep: cli.cep || '', referencia: cli.referencia || '', _cliNome: cli.nome || o.cliente_nome || '',
    vendedor: o.atendente_nome || S.perfil?.nome || '', data: hojeISO(), forma: 'pix', parcelas: 1, intervalo_dias: 30,
    conta: 'Itaú', taxa_pct: 0, entrada: 0, entrada_forma: 'pix', totalFixo: null, sug: (o.faixas || FX_PADRAO).includes('pix') ? 'pix' : '', outro: false, entrega_prevista: '', obs: '', bandeira: 'Visa/Master', debito: false, comissao: !!o.arquiteto, arquiteto_id: o.arquiteto ? (o.arquiteto_id || null) : null, arquiteto_nome: (S.arquitetos || []).find(a => a.id === o.arquiteto_id)?.nome || '', multi: false, pags: []
  };
  const bandPadrao = () => { const tt = S.config.taxas_cartao || {}; return Object.keys(tt).find(k => /visa/i.test(k)) || Object.keys(tt)[0] || ''; };
  const taxaAuto = () => { const tt = S.config.taxas_cartao || {}; if (!tt[V.bandeira]) V.bandeira = Object.keys(tt).find(k => /visa/i.test(k)) || Object.keys(tt)[0] || ''; const t = tt[V.bandeira] || {}; return Number(V.debito ? t.debito : t[String(V.parcelas || 1)]) || 0; };
  const m = document.createElement('div'); m.className = 'modal';
  document.body.appendChild(m);
  let mexeu = false;
  const fechar = () => { if (mexeu && !confirm('Sair sem salvar a venda?')) return; m.remove(); };
  m.__fechar = fechar;

  const recalc = () => {
    if (V.totalFixo) return;
    const E = Number(V.entrada) || 0;
    const fx = V.gaveta && V.forma === 'pix' ? 0.85 : fatorForma(V.forma, V.parcelas, V.debito);
    if (!E) return its.forEach(x => { if (!x.manual) x.valor = arred(x.tabela * x.qtd * fx, x.tabela); });
    // entrada: vale com o desconto do PIX; o resto segue a forma escolhida. Divide o total entre os itens pelo peso da tabela
    const sel = its.filter(x => x.sel), T = sel.reduce((s, x) => s + x.tabela * x.qtd, 0);
    if (!T) return;
    const resto = Math.max(0, T - E / 0.9), tot = Math.round(E + resto * fatorForma(V.forma, V.parcelas, V.debito));
    let acum = 0;
    sel.forEach((x, k) => { x.manual = false; x.valor = k < sel.length - 1 ? Math.round(tot * x.tabela * x.qtd / T) : tot - acum; acum += x.valor; });
  };
  // preço pela política para a forma escolhida (sem valores digitados): base da regra de desconto
  const refTotal = () => { const sel = its.filter(x => x.sel), T = sel.reduce((s, x) => s + x.tabela * x.qtd, 0); if (!T) return 0;
    if (V.multi) { const tp = somaPags() || 1; return Math.round(V.pags.reduce((s, p) => s + T * (Number(p.valor) || 0) / tp * (p.forma === 'cartao' ? fatorForma('cartao', p.parcelas, false) : p.forma === 'a_prazo' ? 1 : 0.9), 0)); }
    const E = Number(V.entrada) || 0;
    if (!E) { const fx = V.gaveta && V.forma === 'pix' ? 0.85 : fatorForma(V.forma, V.parcelas, V.debito); return sel.reduce((s, x) => s + arred(x.tabela * x.qtd * fx, x.tabela), 0); }
    return Math.round(E + Math.max(0, T - E / 0.9) * fatorForma(V.forma, V.parcelas, V.debito)); };
  const AUT = () => S.config.autoriza_desconto || { nome: 'Vitor', abaixo_pct: 5, acima_pct: 30 };
  const linhaPolitica = () => { const r = refTotal(), d = r ? (total() - r) / r : 0, a = AUT(); if (Math.abs(d) < 0.005) return '';
    return `<div class="small" style="margin-top:2px;color:${d < -a.abaixo_pct / 100 ? '#c0392b' : d > a.acima_pct / 100 ? '#b85b16' : '#555'}">Pela política: ${brl(r)} · ${d > 0 ? '+' : ''}${(d * 100).toFixed(1).replace('.', ',')}%${d < -a.abaixo_pct / 100 ? ' · vai pedir confirmação' : d > a.acima_pct / 100 ? ' · bem acima da tabela' : ''}</div>`; };
  // opções que foram para o cliente no orçamento
  const sugestoes = () => {
    const s = (o.faixas || FX_PADRAO).filter(k => k !== 'pix' && k !== 'pixg').map(k => { const f = FAIXAS.find(x => x.k === k); return { k, rot: f.n + 'x', forma: 'cartao', parcelas: f.n, entrada: 0 }; });
    entradasDe(o).forEach((e, i) => s.push({ k: 'ent' + i, rot: 'Entrada ' + brl(e.v) + ' + ' + e.n + 'x', forma: 'cartao', parcelas: e.n, entrada: e.v }));
    if ((o.faixas || FX_PADRAO).includes('pix')) s.push({ k: 'pix', rot: 'PIX', forma: 'pix', parcelas: 1, entrada: 0 });
    s.push({ k: 'gaveta', rot: 'Desc. Gaveta', forma: 'pix', parcelas: 1, entrada: 0, gaveta: true });
    return s;
  };
  // texto claro da condição escolhida
  const somaPags = () => Math.round(V.pags.reduce((s, p) => s + (Number(p.valor) || 0), 0) * 100) / 100;
  const liqPags = () => Math.round(V.pags.reduce((s, p) => s + (Number(p.valor) || 0) * (1 - taxaDe(p.bandeira, p.forma, p.parcelas) / 100), 0) * 100) / 100;
  const descPag = () => {
    if (V.multi) return V.pags.length ? V.pags.map(p => txtPag(p)).join(' + ') + `<div class="small muted" style="margin-top:2px">Total da venda: ${brl(total())}</div>` + linhaPolitica() : 'Adicione os pagamentos abaixo';
    const E = Number(V.entrada) || 0, tot = total(), rest = tot - E, n = Math.max(1, V.parcelas || 1);
    const f = V.forma === 'pix' ? (V.gaveta ? 'no PIX (desc. gaveta)' : 'no PIX') : V.forma === 'dinheiro' ? 'em dinheiro' : V.forma === 'cartao' ? (V.debito || n <= 1 ? 'no cartão à vista' : `em <b>${n}x de ${brl(Math.floor(rest / n))}</b> no cartão`) : `a prazo em <b>${n}x de ${brl(rest / n)}</b>`;
    return (E ? `Entrada <b>${brl(E)}</b> ${V.entrada_forma === 'dinheiro' ? 'em dinheiro' : 'no PIX'} + restante ${brl(rest)} ${f}` : `<b>${brl(tot)}</b> ${f}`) + `<div class="small muted" style="margin-top:2px">Total da venda: ${brl(tot)}</div>` + linhaPolitica();
  };
  const aplicarSug = g => { Object.assign(V, { multi: false, forma: g.forma, parcelas: g.parcelas, entrada: g.entrada, entrada_forma: 'pix', debito: false, sug: g.k, outro: false, totalFixo: null, gaveta: !!g.gaveta }); V.taxa_pct = V.forma === 'cartao' ? taxaAuto() : 0; its.forEach(x => x.manual = !!x.digitado); recalc(); };
  const total = () => its.filter(x => x.sel).reduce((s, x) => s + Number(x.valor || 0), 0);
  const chave = x => [x.produto_id, x.medida, x.tecido || ''].join('|');

  let desenhando = false;
  const desenhar = () => {
    if (desenhando) return; desenhando = true;
    const ae = document.activeElement; if (ae && m.contains(ae)) ae.blur();
    const tot = total(), E = Number(V.entrada) || 0, liq = V.multi ? liqPags() : Math.round((E + (tot - E) * (1 - Number(V.taxa_pct || 0) / 100)) * 100) / 100;
    const grupos = [...new Set(its.map(x => x.grupo.split('.')[0]))];
    m.innerHTML = `<div class="painel" style="max-width:1100px;width:100%">
      <div class="row"><h1 style="margin:0">Fechar venda</h1><span class="muted">Orçamento nº ${o.numero} · ${esc(o.cliente_nome)}</span><span class="sp"></span><button class="x" id="vfX">×</button></div>
      <div class="vcols">
       <div>
        <div class="card"><h3>Itens — marque só o que fechou e ajuste o valor</h3>
         ${grupos.map(g => `<div class="small muted" style="margin:8px 0 4px">${g}</div>` + its.map((x, n) => x.grupo.split('.')[0] !== g ? '' : (() => {
            const s = saldos[chave(x)], tem = s ? s.saldo : 0;
            const livres = (caminho[chave(x)] || []).filter(c => !its.some(y => y !== x && y.sel && y.compra_item_id === c.id)), cr = livres.find(c => c.id === x.compra_item_id) || livres[0];
            const refCr = cr ? (cr.compras?.ref_loja || cr.compras?.numero_pedido || '') : '';
            const sr = srLivres(x);
            return `<div class="vit ${x.sel ? '' : 'off'}" data-n="${n}">
             <div class="row"><input type="checkbox" data-sel ${x.sel ? 'checked' : ''}><div class="sp"><b>${esc(x.descricao)}</b><div class="small muted">${TIPO_TXT[x.tipo] || ''} · ${esc(medidaTxt(x.medida) || 'tamanho único')}${x.tecido ? ' · ' + esc(x.tecido) : ''}</div></div>
              <input class="in" data-qtd value="${x.qtd}" inputmode="numeric" style="width:52px;text-align:center" title="Quantidade">
              <input class="in" data-val value="${num(x.valor)}" inputmode="decimal" style="width:110px;text-align:right;font-weight:700${x.digitado ? ';border-color:#2e6bd6' : ''}" title="Valor total do item: pode digitar o valor combinado">${x.digitado ? '<a class="small" data-rst title="Voltar ao preço da tabela" style="cursor:pointer">↺</a>' : ''}</div>
             ${x.sel ? `<div class="row" style="margin:8px 0 0 26px;flex-wrap:wrap">
              <span class="estq ${tem > 0 ? 'ok' : ''}">${tem > 0 ? tem + ' na loja' : '0 na loja'}</span>${livres.length ? `<span class="estq" title="Pedido para o estoque, ainda não chegou">${livres.reduce((a, c) => a + c.qtd, 0)} a caminho</span>` : ''}${sr.length ? `<span class="estq ok" title="Peças expostas no showroom">${sr.length} no showroom</span>` : ''}
              <div class="seg" data-orig>${tem >= x.qtd ? `<span class="${x.origem === 'estoque' && x.levou ? 'on' : ''}" data-o="levou" title="Sai da loja agora com o cliente">Levou na hora</span><span class="${x.origem === 'estoque' && !x.levou ? 'on' : ''}" data-o="estoque">Entregar do estoque</span>` : ''}${cr && tem < x.qtd ? `<span class="${x.compra_item_id ? 'on' : ''}" data-o="reserva" data-ci="${cr.id}" title="Fica com o item que já foi pedido para o estoque">Reservar do pedido ${esc(refCr)}</span>` : ''}${sr.length >= x.qtd ? `<span class="${x.origem === 'showroom' ? 'on' : ''}" data-o="showroom" data-us="${sr.slice(0, x.qtd).map(u => u.id).join(',')}" title="Vende a peça exposta; ela sai do showroom e o pedido sai como peça de showroom">Peça do showroom</span>` : ''}<span class="${x.origem === 'pedido' && !x.compra_item_id ? 'on' : ''}" data-o="pedido">Pedir ao fornecedor</span></div>
              ${x.origem === 'showroom' ? `<label class="small" style="display:inline-flex;align-items:center;gap:6px;white-space:nowrap"><input type="checkbox" data-srlev ${x.levou ? 'checked' : ''}> levou na hora</label>` : ''}
              ${x.compra_item_id && cr ? `<span class="small muted">Pedido ${esc(refCr)} ${esc(cr.compras?.fornecedor || '')}${cr.compras?.previsao_chegada ? ' · chega ~' + fmtDataCurta(cr.compras.previsao_chegada) : ''}</span>` : ''}
              ${x.origem === 'pedido' && !x.compra_item_id ? `<label class="small muted" style="display:inline-flex;align-items:center;gap:6px;white-space:nowrap">Pedir em <input type="date" class="in" data-dped value="${x.data_pedido || ''}" style="width:auto"></label>` : ''}
              <input class="in" data-obs value="${esc(x.obs || '')}" placeholder="Obs. (cor, pés, detalhe)" style="flex:1;min-width:160px">
             </div>` : ''}
            </div>`; })()).join('')).join('')}
        </div>
        <div class="card"><div class="row" style="align-items:center"><h3 style="margin:0">Cliente ${V.nota_modo === 'sem' ? '(sem nota: só nome e telefone)' : '(complete o que faltar)'}</h3><span class="sp"></span><div class="seg" id="vNota"><span class="${V.nota_modo !== 'sem' ? 'on' : ''}" data-nm="nota">Com nota</span><span class="${V.nota_modo === 'sem' ? 'on' : ''}" data-nm="sem">Sem nota</span></div></div>
         <div style="position:relative;margin:8px 0 4px"><input class="in" id="vCliBusca" placeholder="🔎 Puxar cadastro de cliente: nome, telefone ou CPF" autocomplete="off"><div id="vCliRes" class="card" style="display:none;position:absolute;left:0;right:0;top:100%;z-index:20;max-height:240px;overflow:auto;padding:4px;margin:2px 0 0"></div></div>
         <div id="vCliAviso"></div>
         <div class="grid" style="grid-template-columns:2fr 1fr">
          <div><label class="l">Nome completo</label><input class="in" data-v="cliente_nome" value="${esc(V.cliente_nome)}"></div>
          <div><label class="l">CPF / CNPJ</label><input class="in" data-v="cpf" value="${esc(V.cpf)}" inputmode="numeric"></div></div>
         <div class="grid" style="grid-template-columns:2fr 70px 1fr 120px;margin-top:8px">
          <div><label class="l">Rua</label><input class="in" data-v="endereco" value="${esc(V.endereco)}"></div>
          <div><label class="l">Nº</label><input class="in" data-v="numero_end" value="${esc(V.numero_end)}"></div>
          <div><label class="l">Complemento</label><input class="in" data-v="complemento" value="${esc(V.complemento || '')}" placeholder="apto, bloco…"></div>
          <div><label class="l">CEP</label><input class="in" data-v="cep" value="${esc(V.cep)}" inputmode="numeric" title="Digite o CEP: rua, bairro e cidade vêm sozinhos"></div></div>
         <div class="grid" style="grid-template-columns:1fr 1fr 60px;margin-top:8px">
          <div><label class="l">Bairro</label><input class="in" data-v="bairro" value="${esc(V.bairro)}"></div>
          <div><label class="l">Cidade</label><input class="in" data-v="cidade" value="${esc(V.cidade)}"></div>
          <div><label class="l">UF</label><input class="in" data-v="uf" value="${esc(V.uf)}"></div></div>
         <div class="grid" style="grid-template-columns:1fr 1fr;margin-top:8px">
          <div><label class="l">Telefone</label><input class="in" data-v="telefone" value="${esc(V.telefone)}"></div>
          <div><label class="l">E-mail</label><input class="in" data-v="email" value="${esc(V.email)}"></div>
          <div style="grid-column:1/-1"><label class="l">Referência</label><input class="in" data-v="referencia" value="${esc(V.referencia)}"></div>
         </div></div>
       </div>
       <div>
        <div class="card"><h3>Pagamento</h3>
         <label class="l">Como o cliente vai pagar</label>
         <div class="chips" id="vSug">${sugestoes().map(g => `<span class="chip ${V.sug === g.k && !V.outro ? 'on' : ''}" data-g="${g.k}">${esc(g.rot)}</span>`).join('')}<span class="chip ${V.outro ? 'on' : ''}" data-g="outro">Outra condição</span><span class="chip ${V.multi ? 'on' : ''}" data-g="multi">Vários pagamentos</span></div>
         ${creditos.length ? `<div style="margin-top:8px;padding:8px 10px;border-radius:8px;background:#fff6e5;font-size:14px">💰 Cliente tem crédito de <b>${brl(creditos.reduce((a, c) => a + Number(c.valor), 0))}</b> (${esc(creditos.map(c => c.obs || 'devolução').join(', '))}) ${creditos.every(c => V.pags.some(p => p.credito_id === c.id)) ? '<span class="vtag v">em uso</span>' : '<button class="btn sec peq" id="vUsaCred">Usar crédito</button>'}</div>` : ''}
         <div style="margin:10px 0;padding:10px 12px;border-radius:8px;background:#eef2fb;font-size:15px">${descPag()}</div>
         ${V.multi ? `<div style="border:1px dashed #c9d2e6;border-radius:8px;padding:10px;margin-bottom:10px">
          <label class="l">Valor total combinado</label><input class="in" id="vOutro" inputmode="decimal" value="${num(total())}" style="max-width:160px">
          <div style="margin-top:8px">${V.pags.map((p, k) => `<div class="row" data-pg="${k}" style="flex-wrap:wrap;gap:6px;margin-bottom:6px">
            <select class="in" data-pf style="width:auto" ${p.forma === 'credito' ? 'disabled' : ''}>${Object.entries(FORMAS_PAG).filter(([f]) => f !== 'credito' || p.forma === 'credito').map(([f, t]) => `<option value="${f}" ${p.forma === f ? 'selected' : ''}>${t}</option>`).join('')}</select>
            ${p.forma === 'cartao' || p.forma === 'a_prazo' ? `<input class="in" data-pn value="${p.parcelas || 1}" inputmode="numeric" style="width:52px;text-align:center" title="Parcelas"><span class="small muted">x</span>` : ''}
            ${p.forma === 'cartao' || p.forma === 'debito' ? `<select class="in" data-pb style="width:auto">${Object.keys(S.config.taxas_cartao || {}).map(b => `<option ${p.bandeira === b ? 'selected' : ''}>${esc(b)}</option>`).join('')}</select>` : ''}
            <input class="in" data-pv value="${num(p.valor)}" inputmode="decimal" ${p.forma === 'credito' ? 'readonly' : ''} style="width:110px;text-align:right;font-weight:700">
            <span class="small muted">${taxaDe(p.bandeira, p.forma, p.parcelas) ? 'taxa ' + String(taxaDe(p.bandeira, p.forma, p.parcelas)).replace('.', ',') + '%' : ''}</span>
            <button class="x" data-pdel title="Tirar">×</button></div>`).join('')}</div>
          <div class="row"><button class="btn sec peq" id="vPAdd">+ Adicionar pagamento</button><span class="sp"></span>${(() => { const f = Math.round((total() - somaPags()) * 100) / 100; return f ? `<b style="color:#c0392b">${f > 0 ? 'Falta ' + brl2(f) : 'Passou ' + brl2(-f)}</b>` : '<span class="vtag v">✔ Fechou com o total</span>'; })()}</div>
          <p class="small muted" style="margin-top:6px">Uma linha por pagamento (ex.: PIX + débito + dois cartões). A soma tem que fechar com o total; cada cartão usa a sua taxa.</p>
         </div>` : ''}
         ${V.outro ? `<div style="border:1px dashed #c9d2e6;border-radius:8px;padding:10px;margin-bottom:10px">
          <div class="grid" style="grid-template-columns:1fr 1fr">
           <div><label class="l">Entrada (opcional)</label><input class="in" id="vEnt" inputmode="decimal" value="${Number(V.entrada) ? num(V.entrada) : ''}" placeholder="sem entrada"></div>
           <div><label class="l">Entrada em</label><select class="in" id="vEntF"><option value="pix" ${V.entrada_forma === 'pix' ? 'selected' : ''}>PIX</option><option value="dinheiro" ${V.entrada_forma === 'dinheiro' ? 'selected' : ''}>Dinheiro</option></select></div>
          </div>
          <label class="l" style="margin-top:8px">${Number(V.entrada) ? 'O restante vai em' : 'Forma de pagamento'}</label>
          <div class="chips" id="vForma">${Object.entries(FORMAS).map(([k, t]) => `<span class="chip ${V.forma === k ? 'on' : ''}" data-f="${k}">${t}</span>`).join('')}</div>
          <div class="grid" style="grid-template-columns:1fr 1fr;margin-top:8px">
           ${V.forma === 'cartao' || V.forma === 'a_prazo' ? `<div><label class="l">Parcelas</label><input class="in" data-v="parcelas" value="${V.parcelas}" inputmode="numeric"></div>` : ''}
           ${V.forma === 'a_prazo' ? `<div><label class="l">Intervalo (dias)</label><input class="in" data-v="intervalo_dias" value="${V.intervalo_dias}" inputmode="numeric"></div>` : ''}
           <div><label class="l">Valor total combinado (opcional)</label><input class="in" id="vOutro" inputmode="decimal" value="${V.totalFixo ? num(V.totalFixo) : ''}" placeholder="pela tabela: ${num(total())}"></div>
          </div>
          <p class="small muted" style="margin-top:6px">Sem valor combinado, o sistema calcula pela política (18x tabela · 12x −4% · 10x −5% · 6x −7% · 4x −8% · à vista −10%; a entrada vale com o desconto do PIX).</p>
         </div>` : ''}
         <div class="grid" style="grid-template-columns:1fr 1fr">
          ${V.forma === 'cartao' && !V.multi ? `<div style="grid-column:1/-1"><label class="l">Bandeira (o preço não muda; muda só a taxa da máquina)</label><div class="chips" id="vBand">${Object.keys(S.config.taxas_cartao || {}).map(b => { const t = (S.config.taxas_cartao[b] || {})[V.debito ? 'debito' : String(V.parcelas || 1)]; return `<span class="chip ${V.bandeira === b ? 'on' : ''}" data-b="${esc(b)}">${esc(b)}${t != null ? ' · ' + String(t).replace('.', ',') + '%' : ''}</span>`; }).join('')}</div></div>
          <div><label class="l">Taxa da máquina (%)</label><div class="row"><input class="in" data-v="taxa_pct" value="${V.taxa_pct}" inputmode="decimal" title="Vem da tabela do Armazém; pode mudar" style="width:90px"><label class="tog"><input type="checkbox" id="vDeb" ${V.debito ? 'checked' : ''}> Débito</label></div></div>` : ''}
          <div><label class="l">Conta</label><input class="in" data-v="conta" value="${esc(V.conta)}"></div>
          <div><label class="l">Vendedor</label><input class="in" data-v="vendedor" value="${esc(V.vendedor)}"></div>
         </div>
        </div>
        <div class="card"><h3>Entrega</h3>
         <label class="l">Entrega prevista</label><input type="date" class="in" data-v="entrega_prevista" value="${V.entrega_prevista}">
         <label class="l" style="margin-top:8px">Observações (endereço de entrega diferente, horário…)</label><textarea class="in" data-v="obs" rows="2">${esc(V.obs)}</textarea>
        </div>
        <div class="card"><h3>Resumo</h3>
         <div class="row"><span class="sp">Itens (${its.filter(x => x.sel).length})</span><b>${brl(tot)}</b></div>
         ${V.multi ? V.pags.map(p => `<div class="row small"><span class="sp">${FORMAS_PAG[p.forma]}${p.forma === 'cartao' && p.parcelas > 1 ? ' ' + p.parcelas + 'x' : ''}</span><span>${brl(p.valor)}</span></div>`).join('') + `<div class="row"><span class="sp">Valor líquido</span><b>${brl(liq)}</b></div>` : ''}
         ${E ? `<div class="row"><span class="sp">Entrada (${V.entrada_forma === 'dinheiro' ? 'dinheiro' : 'PIX'})</span><span>${brl(E)}</span></div><div class="row"><span class="sp">Restante ${V.forma === 'cartao' || V.forma === 'a_prazo' ? 'em ' + V.parcelas + 'x de ' + brl(Math.floor((tot - E) / (V.parcelas || 1))) : ''}</span><span>${brl(tot - E)}</span></div>` : ''}
         ${V.forma === 'cartao' && !V.multi ? `<div class="row"><span class="sp">Taxa da máquina</span><span>− ${brl(tot - liq)}</span></div><div class="row"><span class="sp">Valor líquido</span><b>${brl(liq)}</b></div>` : ''}
         ${V.forma === 'a_prazo' && !V.multi ? `<div class="small muted" style="margin-top:6px">${V.parcelas}x de ${brl((tot - E) / (V.parcelas || 1))} a cada ${V.intervalo_dias} dias → Contas a receber</div>` : ''}
         <div class="row" style="border-top:1px solid #eceff5;margin-top:8px;padding-top:8px;font-size:17px"><b class="sp">Total</b><b>${brl(tot)}</b></div>
         ${o.arquiteto ? `<div style="margin-top:10px;padding:8px;border-radius:8px;background:#eef2fb"><label class="tog"><input type="checkbox" id="vCom" ${V.comissao ? 'checked' : ''}> Gerar comissão do arquiteto: <b>${brl(Math.round(liq * 0.10 * 100) / 100)}</b> (10% do líquido)</label>
           ${V.comissao ? `<select class="in" id="vArq" style="margin-top:6px"><option value="">— escolha o arquiteto —</option>${(S.arquitetos || []).map(a => `<option value="${a.id}" ${V.arquiteto_id === a.id ? 'selected' : ''}>${esc(a.nome)}</option>`).join('')}<option value="novo">+ Cadastrar arquiteto…</option></select>` : ''}</div>` : ''}
         <button class="btn wa" id="vfOk" style="width:100%;margin-top:12px;font-size:15px">✔ Confirmar venda</button>
         <p class="small muted" style="margin-top:8px">Ao confirmar: a oportunidade vira "Venda Efetuada", o estoque baixa, o pedido ganha número e o parabéns aparece em Hoje.</p>
        </div>
       </div>
      </div></div>`;
    $('#vfX', m).onclick = fechar;
    $$('.vit', m).forEach(el => {
      const x = its[Number(el.dataset.n)];
      $('[data-sel]', el).onchange = e => { x.sel = e.target.checked; mexeu = true; recalc(); desenhar(); };
      $('[data-qtd]', el).onchange = e => { const q = Math.max(1, parseInt(e.target.value) || 1); if (!x.manual) x.valor = arred(x.tabela * q * (V.gaveta && V.forma === 'pix' ? 0.85 : fatorForma(V.forma, V.parcelas, V.debito)), x.tabela); else x.valor = x.valor / x.qtd * q; x.qtd = q; mexeu = true; desenhar(); };
      $('[data-val]', el).onchange = e => { const v = Number(String(e.target.value).replace(/\./g, '').replace(',', '.')); if (!isNaN(v)) { x.valor = v; x.manual = true; x.digitado = true; } mexeu = true; desenhar(); };
      const rs = $('[data-rst]', el); if (rs) rs.onclick = () => { x.digitado = false; x.manual = false; V.totalFixo = null; recalc(); mexeu = true; desenhar(); };
      $$('[data-o]', el).forEach(s => s.onclick = () => { const o2 = s.dataset.o; x.levou = o2 === 'levou'; x.compra_item_id = null; x.unidade_ids = o2 === 'showroom' ? s.dataset.us.split(',').map(Number) : null;
        if (o2 === 'reserva') { const c = (caminho[chave(x)] || []).find(c => c.id === Number(s.dataset.ci)); x.origem = 'pedido'; x.compra_item_id = c.id; x.data_pedido = c.compras?.data || hojeISO(); }
        else x.origem = x.levou ? 'estoque' : o2;
        // peça do showroom com preço próprio no orçamento: troca o preço junto com a origem
        if (x.tabela_sr) { x.tabela = x.origem === 'showroom' ? x.tabela_sr : x.tabela_novo; x.manual = false; recalc(); }
        mexeu = true; desenhar(); });
      const sl = $('[data-srlev]', el); if (sl) sl.onchange = e => { x.levou = e.target.checked; mexeu = true; };
      const dp = $('[data-dped]', el); if (dp) dp.onchange = e => { x.data_pedido = e.target.value; mexeu = true; };
      const ob = $('[data-obs]', el); if (ob) ob.oninput = e => { x.obs = e.target.value; mexeu = true; };
    });
    $$('[data-v]', m).forEach(i => i.oninput = () => { mexeu = true; V[i.dataset.v] = i.value; if (['parcelas', 'taxa_pct', 'intervalo_dias'].includes(i.dataset.v)) { V[i.dataset.v] = i.dataset.v === 'taxa_pct' ? (Number(String(i.value).replace(',', '.')) || 0) : (parseInt(String(i.value).replace(/\D/g, '')) || 1); } });
    $$('[data-v="parcelas"],[data-v="taxa_pct"],[data-v="intervalo_dias"]', m).forEach(i => i.onchange = () => { if (i.dataset.v === 'parcelas' && V.forma === 'cartao') { if (V.parcelas > 1) V.debito = false; V.taxa_pct = taxaAuto(); } recalc(); desenhar(); });
    $$('#vBand .chip', m).forEach(ch => ch.onclick = () => { V.bandeira = ch.dataset.b; V.taxa_pct = taxaAuto(); mexeu = true; desenhar(); });
    const vdb = $('#vDeb', m); if (vdb) vdb.onchange = () => { V.debito = vdb.checked; if (V.debito) { V._parcAntes = V.parcelas; V.parcelas = 1; } else V.parcelas = V._parcAntes || V.parcelas; V.taxa_pct = taxaAuto(); mexeu = true; recalc(); desenhar(); };
    $$('#vForma .chip', m).forEach(c => c.onclick = () => { V.forma = c.dataset.f; V.gaveta = false; V.taxa_pct = V.forma === 'cartao' ? taxaAuto() : 0; if (V.forma === 'pix' || V.forma === 'dinheiro') V.parcelas = 1; mexeu = true; recalc(); desenhar(); });
    $$('#vSug .chip', m).forEach(c => c.onclick = () => { mexeu = true;
      if (c.dataset.g === 'outro') { V.outro = true; V.multi = false; V.sug = ''; }
      else if (c.dataset.g === 'multi') { if (!V.multi) { V.multi = true; V.outro = false; V.sug = ''; V.entrada = 0; V.taxa_pct = 0;
        // os valores dos itens ficam como estavam; o total pode ser mudado no "valor total combinado"
        V.totalFixo = total(); its.forEach(x => x.manual = true); if (!V.pags.length) V.pags = [{ forma: 'pix', parcelas: 1, bandeira: bandPadrao(), valor: total() }]; } }
      else aplicarSug(sugestoes().find(g => g.k === c.dataset.g)); desenhar(); });
    const uc = $('#vUsaCred', m); if (uc) uc.onclick = () => { mexeu = true;
      if (!V.multi) { V.multi = true; V.outro = false; V.sug = ''; V.entrada = 0; V.taxa_pct = 0; V.totalFixo = total(); its.forEach(x => x.manual = true); V.pags = []; }
      creditos.filter(c => !V.pags.some(p => p.credito_id === c.id)).forEach(c => V.pags.unshift({ forma: 'credito', parcelas: 1, bandeira: '', valor: Number(c.valor), credito_id: c.id }));
      const f = Math.round((total() - somaPags()) * 100) / 100; const ot = V.pags.find(p => p.forma !== 'credito'); if (ot) ot.valor = Math.max(0, Math.round((Number(ot.valor) + f) * 100) / 100); else if (f > 0) V.pags.push({ forma: 'pix', parcelas: 1, bandeira: bandPadrao(), valor: f });
      desenhar(); };
    $$('[data-pg]', m).forEach(el => { const p = V.pags[Number(el.dataset.pg)];
      $('[data-pf]', el).onchange = e => { p.forma = e.target.value; if (p.forma !== 'cartao' && p.forma !== 'a_prazo') p.parcelas = 1; if (!p.bandeira) p.bandeira = bandPadrao(); mexeu = true; desenhar(); };
      const pn = $('[data-pn]', el); if (pn) pn.onchange = e => { p.parcelas = Math.max(1, parseInt(e.target.value) || 1); mexeu = true; desenhar(); };
      const pb = $('[data-pb]', el); if (pb) pb.onchange = e => { p.bandeira = e.target.value; mexeu = true; desenhar(); };
      $('[data-pv]', el).onchange = e => { p.valor = numBR(e.target.value) || 0; mexeu = true; desenhar(); };
      $('[data-pdel]', el).onclick = () => { V.pags.splice(Number(el.dataset.pg), 1); mexeu = true; desenhar(); }; });
    const pa = $('#vPAdd', m); if (pa) pa.onclick = () => { const f = Math.max(0, Math.round((total() - somaPags()) * 100) / 100); V.pags.push({ forma: 'cartao', parcelas: 1, bandeira: bandPadrao(), valor: f }); mexeu = true; desenhar(); };
    const vo = $('#vOutro', m); if (vo) vo.onchange = () => { const T = numBR(vo.value), sel = its.filter(x => x.sel), base = sel.reduce((s, x) => s + x.tabela * x.qtd, 0); mexeu = true;
      if (!T || !base) { V.totalFixo = null; its.forEach(x => x.manual = false); recalc(); return desenhar(); }
      V.totalFixo = T; let acum = 0; sel.forEach((x, k) => { x.manual = true; x.valor = k < sel.length - 1 ? Math.round(T * x.tabela * x.qtd / base * 100) / 100 : Math.round((T - acum) * 100) / 100; acum += x.valor; }); desenhar(); };
    const ve = $('#vEnt', m); if (ve) ve.onchange = () => { const e = numBR(ve.value); const T = its.filter(x => x.sel).reduce((s, x) => s + x.tabela * x.qtd, 0);
      if (e / 0.9 >= T) { toast('A entrada cobre a venda toda: use PIX', true); ve.value = ''; return; } V.entrada = e > 0 ? e : 0; mexeu = true; recalc(); desenhar(); };
    const vef = $('#vEntF', m); if (vef) vef.onchange = () => { V.entrada_forma = vef.value; mexeu = true; };
    { const cb = $('#vCliBusca', m), cr = $('#vCliRes', m); let t; if (cb) cb.oninput = () => { clearTimeout(t); const q = cb.value.trim(); if (q.length < 3) { cr.style.display = 'none'; return; }
      t = setTimeout(async () => { const l = await buscarCli(q);
        cr.innerHTML = l.length ? l.map(c => `<div data-cli="${c.id}" style="padding:6px 8px;cursor:pointer;border-radius:8px"><b>${esc(c.nome)}</b> <span class="small muted">${esc(c.telefone ? fmtTel(c.telefone) : '')}${c.cpf ? ' · CPF ' + esc(c.cpf) : ''}${c.cidade ? ' · ' + esc(c.cidade) : ''}</span></div>`).join('') : '<div class="small muted" style="padding:6px">Nenhum cadastro encontrado</div>';
        cr.style.display = ''; $$('[data-cli]', cr).forEach(d => d.onclick = () => usarCliente(l.find(c => c.id === Number(d.dataset.cli)))); }, 300); }; }
    $$('#vNota [data-nm]', m).forEach(s => s.onclick = () => { V.nota_modo = s.dataset.nm; mexeu = true; desenhar(); }); // com ou sem nota: sem nota só pede nome e telefone
    $$('[data-v="telefone"],[data-v="cpf"],[data-v="cep"]', m).forEach(i => i.onblur = () => { const k = i.dataset.v, f = { telefone: fmtTel, cpf: fmtCpf, cep: fmtCep }[k]; V[k] = f(i.value); i.value = V[k];
      if ((k === 'telefone' || k === 'cpf') && soDigitos(V[k]).length >= 8) avisoCli(k); // já existe cadastro com esse telefone/CPF?
      if (k === 'cpf' && V.cpf) { const ok = docValido(V.cpf); i.style.borderColor = ok ? '' : '#c0392b'; if (!ok) toast('CPF/CNPJ inválido: confira os números', true); }
      if (k === 'cep' && soDigitos(V.cep).length === 8 && V._cepBusca !== V.cep) { V._cepBusca = V.cep; // busca o endereço pelo CEP
        fetch(`https://viacep.com.br/ws/${soDigitos(V.cep)}/json/`).then(r => r.json()).then(e => {
          if (e.erro) { i.style.borderColor = '#c0392b'; return toast('CEP não encontrado: confira os números', true); }
          i.style.borderColor = ''; if (e.logradouro) V.endereco = e.logradouro; if (e.bairro) V.bairro = e.bairro; V.cidade = normCidade(e.localidade || V.cidade); V.uf = e.uf || V.uf;
          desenhar(); setTimeout(() => { const n = $('[data-v="numero_end"]', m); if (n && !n.value) n.focus(); }, 50);
        }).catch(() => { }); }
      if (k === 'cep' && V.cep && soDigitos(V.cep).length !== 8) { i.style.borderColor = '#c0392b'; toast('CEP tem 8 números', true); } });
    const va = $('#vArq', m); if (va) va.onchange = async () => { if (va.value === 'novo') { const a = await novoArquiteto(); if (a) { S.arquitetos.push(a); V.arquiteto_id = a.id; V.arquiteto_nome = a.nome; } desenhar(); return; }
      const a = (S.arquitetos || []).find(x => x.id === Number(va.value)); V.arquiteto_id = a?.id || null; V.arquiteto_nome = a?.nome || ''; mexeu = true; };
    const vc = $('#vCom', m); if (vc) vc.onchange = () => { V.comissao = vc.checked; mexeu = true; desenhar(); };
    $('#vfOk', m).onclick = confirmar;
    desenhando = false;
  };

  // cliente: puxar cadastro existente (nome, telefone ou CPF)
  const buscarCli = async q => { const d = soDigitos(q || ''); if (!d && String(q || '').trim().length < 3) return [];
    const r = d.length >= 8 ? await sb.from('clientes').select('*').or(`telefone.ilike.%${d.slice(-8)}%,cpf.eq.${d}`).limit(8) : await sb.from('clientes').select('*').ilike('nome', '%' + String(q).trim() + '%').order('nome').limit(8);
    return r.data || []; };
  const usarCliente = c => { if (!c) return; Object.assign(V, { cliente_id: c.id, cliente_nome: c.nome || V.cliente_nome, telefone: c.telefone ? fmtTel(c.telefone) : V.telefone, cpf: c.cpf ? fmtCpf(c.cpf) : '', email: c.email || '', endereco: c.endereco || '', numero_end: c.numero_end || '',
      complemento: c.complemento || '', bairro: c.bairro || '', cidade: c.cidade || V.cidade, uf: c.uf || 'SP', cep: c.cep ? fmtCep(c.cep) : '', referencia: c.referencia || '', _cliNome: c.nome || '' }); mexeu = true; toast('Cadastro de ' + c.nome + ' ✔'); desenhar(); };
  const avisoCli = async k => { const l = await buscarCli(V[k]), d = soDigitos(V[k]);
    const c = l.find(x => x.id !== V.cliente_id && (k === 'cpf' ? soDigitos(x.cpf || '') === d : soDigitos(x.telefone || '').endsWith(d.slice(-8))));
    const el = $('#vCliAviso', m); if (!el) return; if (!c) { el.innerHTML = ''; return; }
    el.innerHTML = `<div class="small" style="background:#eef2fb;border-radius:8px;padding:6px 10px;margin-bottom:6px">Achei o cadastro de <b>${esc(c.nome)}</b> com esse ${k === 'cpf' ? 'CPF' : 'telefone'}. <button class="btn lnk peq" id="vCliUsar">Usar este cadastro</button></div>`;
    $('#vCliUsar', m).onclick = () => usarCliente(c); };
  const primeiroNome = x => String(x || '').trim().split(/\s+/)[0].toLowerCase();

  const confirmar = async () => {
    const sel = its.filter(x => x.sel);
    if (!sel.length) return toast('Marque pelo menos um item', true);
    const falta = (V.nota_modo === 'sem' ? [['cliente_nome', 'nome'], ['telefone', 'telefone']] : [['cliente_nome', 'nome completo'], ['cpf', 'CPF'], ['telefone', 'telefone'], ['endereco', 'endereço'], ['numero_end', 'nº'], ['bairro', 'bairro'], ['cidade', 'cidade'], ['cep', 'CEP']])
      .filter(([k]) => !String(V[k] || '').trim() || (k === 'cpf' && !docValido(V.cpf)) || (k === 'cep' && soDigitos(V.cep).length !== 8));
    // só nome e telefone travam a venda; o resto (CPF, endereço) pode vir depois: a nota é que só sai com tudo completo
    if (falta.length) { $$('[data-v]', m).forEach(i => i.style.borderColor = falta.some(([k]) => k === i.dataset.v) ? '#c0392b' : '');
      const txt = falta.map(x => x[1] + (x[0] === 'cpf' && String(V.cpf || '').trim() ? ' (inválido)' : '')).join(', ');
      if (falta.some(([k]) => k === 'cliente_nome' || k === 'telefone')) return toast('Para registrar a venda, preencha pelo menos nome e telefone', true);
      if (!confirm(`Ainda falta: ${txt}.\n\nA venda é registrada assim mesmo. A nota fiscal só sai depois que completar esses dados na venda.\n\nConfirmar a venda?`)) return; }
    if (V.comissao && !V.arquiteto_id) return toast('Escolha o arquiteto da comissão', true);
    // outra pessoa no lugar do cliente do orçamento: não sobrescreve o cadastro dele
    if (V.cliente_id && V._cliNome && primeiroNome(V.cliente_nome) !== primeiroNome(V._cliNome)) {
      if (confirm(`O nome mudou de "${V._cliNome}" para "${V.cliente_nome}". É outra pessoa?\n\nOK = outra pessoa (fica com o cadastro dela)\nCancelar = é a mesma pessoa`)) V.cliente_id = null; else V._cliNome = V.cliente_nome; }
    if (!V.cliente_id) { // acha o cadastro pelo CPF/telefone ou cria um novo
      const dc = soDigitos(V.cpf || ''), dt = soDigitos(V.telefone || '');
      const ach = [...(dc ? await buscarCli(dc) : []), ...(dt.length >= 8 ? await buscarCli(dt) : [])].find(c => (dc && soDigitos(c.cpf || '') === dc) || (dt.length >= 8 && soDigitos(c.telefone || '').endsWith(dt.slice(-8))));
      if (ach) V.cliente_id = ach.id;
      else { const { data: nc, error: ec } = await sb.from('clientes').insert({ nome: V.cliente_nome.trim(), telefone: dt || null, cpf: dc || null, email: V.email || null, endereco: V.endereco || null, numero_end: V.numero_end || null, complemento: V.complemento || null,
          bairro: V.bairro || null, cidade: V.cidade || null, uf: V.uf || null, cep: V.cep || null, referencia: V.referencia || null }).select('id').single();
        if (ec) return falhou(ec); V.cliente_id = nc.id; } }
    if (!V.multi && (V.forma === 'cartao' || V.forma === 'a_prazo') && !(V.parcelas >= 1)) return toast('Informe o número de parcelas', true);
    if (V.multi) {
      if (!V.pags.length) return toast('Adicione os pagamentos', true);
      if (V.pags.some(p => !(Number(p.valor) > 0))) return toast('Tem pagamento com valor zerado', true);
      const f = Math.round((total() - somaPags()) * 100) / 100; if (Math.abs(f) >= 0.01) return toast(`A soma dos pagamentos não fecha com o total: ${f > 0 ? 'falta' : 'passou'} ${brl2(Math.abs(f))}`, true);
    }
    const semSaldo = sel.filter(x => x.origem === 'estoque' && !((saldos[chave(x)]?.saldo || 0) >= x.qtd));
    if (semSaldo.length) return toast(`Sem saldo na loja: ${semSaldo.map(x => x.descricao).join(', ')}. Marque "Pedir ao fornecedor".`, true);
    const semSr = sel.filter(x => x.origem === 'showroom' && (x.unidade_ids || []).length < x.qtd);
    if (semSr.length) return toast(`Não tem peças suficientes no showroom: ${semSr.map(x => x.descricao).join(', ')}. Escolha a opção de novo.`, true);
    if (sel.some(x => !(Number(x.valor) > 0))) return toast('Tem item com valor zerado', true);
    // política de preço: até 5% abaixo passa; mais que isso ou mais de 30% acima pede confirmação (qualquer um da equipe)
    let obsAut = ''; { const r = refTotal(), d = r ? (total() - r) / r : 0, a = AUT(), pc = (Math.abs(d) * 100).toFixed(1).replace('.', ',') + '%';
      if (d < -a.abaixo_pct / 100) { if (!(await autorizarPreco(`Esta venda está <b>${pc} abaixo</b> da política (${brl(r)} → ${brl(total())}).`))) return; obsAut = `Preço ${pc} abaixo da política (${brl2(r)}) confirmado por ${S.perfil?.nome || ''}`; }
      else if (d > a.acima_pct / 100 && !confirm(`Atenção: o valor está ${pc} acima da tabela (${brl2(r)} → ${brl2(total())}). Confirma assim mesmo?`)) return; }
    const tot = total();
    const E = Number(V.entrada) || 0, rest = tot - E;
    const liq = V.multi ? liqPags() : Math.round((E + rest * (1 - Number(V.taxa_pct || 0) / 100)) * 100) / 100;
    const parc = [];
    if (V.multi) { let k = 0; V.pags.filter(p => p.forma === 'a_prazo').forEach(p => { const n = Math.max(1, p.parcelas || 1), vp = Math.round(p.valor / n * 100) / 100;
      for (let i = 1; i <= n; i++) parc.push({ parcela: ++k, vencimento: somaDias(V.data, V.intervalo_dias * i), valor: i < n ? vp : Math.round((p.valor - vp * (n - 1)) * 100) / 100 }); }); }
    else if (V.forma === 'a_prazo') { const n = Math.max(1, V.parcelas || 1), vp = Math.round(rest / n * 100) / 100; for (let i = 1; i <= n; i++) parc.push({ parcela: i, vencimento: somaDias(V.data, V.intervalo_dias * i), valor: i < n ? vp : Math.round((rest - vp * (n - 1)) * 100) / 100 }); }
    const itens = sel.map((x, n) => ({ ordem: n, produto_id: x.produto_id, descricao: x.descricao, tipo: x.tipo, medida: x.medida, tecido: x.tecido, obs: x.obs, qtd: x.qtd, valor: x.valor, origem: x.origem, data_pedido: x.origem === 'pedido' ? x.data_pedido : null, compra_item_id: x.compra_item_id || null, unidade_ids: x.origem === 'showroom' ? x.unidade_ids : null, entregue_em: x.origem !== 'pedido' && x.levou ? V.data : null, entregue_por: x.origem !== 'pedido' && x.levou ? (S.perfil?.nome || '') : null }))
      // colchão com mais de 1 unidade vira uma linha por colchão (cada um tem sua série, termo e registro)
      .flatMap(it => it.tipo === 'colchao' && it.qtd > 1 && !it.compra_item_id ? Array.from({ length: it.qtd }, (_, k) => { const vu = Math.round(it.valor / it.qtd * 100) / 100;
        return { ...it, qtd: 1, valor: k < it.qtd - 1 ? vu : Math.round((it.valor - vu * (it.qtd - 1)) * 100) / 100, unidade_ids: it.unidade_ids ? it.unidade_ids.slice(k, k + 1) : null }; }) : [it])
      .map((it, n) => ({ ...it, ordem: n }));
    if (!(await pinOk('fechar a venda'))) return;
    $('#vfOk', m).disabled = true;
    // regra: todo item tem custo. O que o sistema não acha, pede aqui antes de gravar
    const { data: cps } = await sb.rpc('custo_previsto', { itens });
    const semC = itens.filter((it, k) => cps?.[k] == null || (Number(cps[k]) <= 0 && it.origem !== 'estoque')); // custo zero só vale para peça do estoque (VP)
    if (semC.length && !(await pedirCustos(semC))) { $('#vfOk', m).disabled = false; return; }
    const pagamentos = V.multi ? V.pags.map(p => ({ forma: p.forma, parcelas: Number(p.parcelas) || 1, bandeira: p.forma === 'cartao' || p.forma === 'debito' ? p.bandeira : null, valor: Number(p.valor), taxa_pct: taxaDe(p.bandeira, p.forma, p.parcelas), credito_id: p.credito_id || null })) : null;
    const vv = V.multi ? { ...V, forma: 'varios', parcelas: 1, entrada: 0, entrada_forma: '', bandeira: '', taxa_pct: tot ? Math.round((tot - liq) / tot * 10000) / 100 : 0, pagamentos } : { ...V, bandeira: V.forma === 'cartao' ? V.bandeira + (V.debito ? ' débito' : '') : '' };
    delete vv.pags; if (obsAut) vv.obs = [V.obs, obsAut].filter(Boolean).join(' · ');
    const { data, error } = await sb.rpc('salvar_venda', { v: { ...vv, valor_total: tot, valor_liquido: liq }, itens, parcelas: parc });
    if (error) { $('#vfOk', m).disabled = false; return falhou(error); }
    { const { error: en } = await sb.from('vendas').update({ nota_modo: V.nota_modo === 'sem' ? 'sem' : 'nota' }).eq('id', data.id); if (en) toast('Venda registrada, mas não gravou se é com ou sem nota: ' + en.message, true); }
    if (V.comissao) {
      const { error: ec } = await sb.from('pagar').insert({ arquiteto_id: V.arquiteto_id, venda_id: data.id, fornecedor: V.arquiteto_nome.trim(), descricao: `Comissão da venda nº ${data.numero} (10% do líquido) · lançar os pontos no Estrelas`,
        categoria: 'Comissões', subcategoria: 'Arquitetos', valor: Math.round(liq * 0.10 * 100) / 100, vencimento: V.data, competencia: V.data.slice(0, 7) + '-01' });
      if (ec) toast('Venda registrada, mas a comissão não foi lançada: ' + ec.message, true);
    }
    m.remove(); toast(`Venda nº ${data.numero} registrada ✔`);
    location.hash = '#venda/' + data.id;
  };
  // item que tem saldo na loja já abre em "Entregar do estoque" (antes abria sempre em Pedir ao fornecedor)
  its.forEach(x => { const s = saldos[chave(x)]; if (x.origem === 'pedido' && !x.compra_item_id && (s ? s.saldo : 0) >= x.qtd) { x.origem = 'estoque'; x.levou = false; } });
  aplicarSug(sugestoes()[0]); desenhar(); // abre na condição mais cara que foi cotada
}

// item com custo conhecido (custo zero só para peça do estoque que entrou sem custo, ex.: VP)
const temCusto = (i, dia) => i.custo_unit != null && (Number(i.custo_unit) > 0 || i.origem === 'estoque' || (dia || '9') < '2026-12-19'); // venda antiga (antes da regra): custo zero fica como está
// janela que pede o custo unitário dos itens sem custo (grava em it.custo_unit). Devolve true se tudo foi preenchido
function pedirCustos(lista, alterar) {
  return new Promise(ok => {
    const m = document.createElement('div'); m.className = 'modal'; document.body.appendChild(m);
    const sair = v => { m.remove(); ok(v); }; m.__fechar = () => sair(false);
    m.innerHTML = `<div class="painel" style="max-width:480px"><h2 style="margin:0 0 6px">${alterar ? 'Custo do item' : 'Item sem custo'}</h2>
      <p class="small muted" style="margin-bottom:10px">${alterar ? 'Custo unitário (o que a loja paga por uma peça).' : 'Todo item da venda precisa de custo. Informe o custo unitário (o que a loja paga por uma peça) de:'}</p>
      ${lista.map((it, k) => `<label class="l">${esc(it.descricao || 'Item')}${it.medida ? ' · ' + esc(medidaTxt(it.medida) || it.medida) : ''}${it.qtd > 1 ? ` (${it.qtd} peças)` : ''}</label>
        <input class="in" data-k="${k}" inputmode="decimal" placeholder="R$ 0,00" value="${Number(it.custo_unit) > 0 ? String(it.custo_unit).replace('.', ',') : ''}" style="margin-bottom:8px">`).join('')}
      <div class="row" style="margin-top:8px"><button class="btn sec" data-n>Cancelar</button><span class="sp"></span><button class="btn" data-s>✔ Gravar custo</button></div></div>`;
    const num = s => Number(String(s).replace(/[^\d,.-]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'));
    $('[data-n]', m).onclick = () => sair(false);
    $('[data-s]', m).onclick = () => { const vs = $$('[data-k]', m).map(i => num(i.value)); if (vs.some(v => !(v > 0))) return toast('Informe o custo de todos os itens', true);
      lista.forEach((it, k) => it.custo_unit = Math.round(vs[k] * 100) / 100); sair(true); };
    setTimeout(() => $('[data-k]', m)?.focus(), 50);
  });
}

// ---------- lista de vendas ----------
const FV = { f: 'todas', q: '' };
function situacao(v) {
  const its = (v.venda_itens || []).filter(i => !i.devolvido_em);
  if (v.entregue_em) return 'entregue';
  if (its.some(i => i.origem === 'pedido' && !i.chegou_em && !i.triangulada)) return its.some(i => i.entregue_em) ? 'parcial' : 'chegar';
  return its.some(i => i.entregue_em) ? 'parcial' : 'entregar';
}
async function telaVendas() {
  FV.f = 'todas'; // sempre abre em Todas (Vitor); o filtro escolhido vale só enquanto está na tela
  const main = moldura('vendas', `<h1>Vendas</h1>
    <div class="filtros"><div class="chips" id="fvf">${[['abertas', 'Em andamento'], ['chegar', 'A chegar'], ['entregar', 'A entregar'], ['entregue', 'Entregues'], ['todas', 'Todas'], ['assist', '🔧 Assistências']].map(([k, t]) => `<span class="chip ${FV.f === k ? 'on' : ''}" data-v="${k}">${t}<span id="fv_${k}"></span></span>`).join('')}</div>
    <input class="in" id="fvq" placeholder="Buscar cliente, nº, CPF ou telefone…" value="${esc(FV.q)}"></div><div id="lv"><p class="muted">Carregando…</p></div>`);
  const { data, error } = await sb.from('vendas').select('*, venda_itens(origem, chegou_em, entregue_em, descricao, devolvido_em, triangulada), consertos!consertos_venda_id_fkey(status)').order('numero', { ascending: false }).limit(1000);
  if (error) return falhou(error);
  // assistência aberta: a venda aparece em andamento e no filtro 🔧 Assistências
  const assAb = v => (v.consertos || []).some(c => c.status !== 'concluida');
  const nAss = (data || []).filter(assAb).length; if (nAss && $('#fv_assist')) $('#fv_assist').textContent = ' (' + nAss + ')';
  const render = () => {
    const q = semEsp(FV.q);
    const l = (data || []).filter(v => { const s = situacao(v); return (FV.f === 'todas' || (FV.f === 'assist' ? assAb(v) : FV.f === 'abertas' ? (s !== 'entregue' || assAb(v)) : FV.f === 'entregar' ? (s === 'entregar' || s === 'parcial') : s === FV.f)) && (!q || semEsp([v.numero, v.cliente_nome, v.cpf, v.telefone].join(' ')).includes(q)); });
    const tag = { chegar: '<span class="vtag a">A chegar</span>', entregar: '<span class="vtag c">A entregar</span>', entregue: '<span class="vtag v">Entregue</span>', parcial: '<span class="vtag c">Entregue parcial</span>' };
    $('#lv').innerHTML = l.length ? `<table class="t"><tr><th>Nº</th><th>Data</th><th>Cliente</th><th>Itens</th><th>Pagamento</th><th style="text-align:right">Total</th><th>Situação</th></tr>
      ${l.map(v => `<tr class="lnk" data-id="${v.id}"><td><b>${v.numero}</b></td><td>${fmtData(v.data)}</td><td>${esc(v.cliente_nome)}</td><td class="small">${esc((v.venda_itens || []).map(i => i.descricao).join(' + '))}</td><td>${FORMAS_TXT[v.forma] || ''}${v.parcelas > 1 ? ' ' + v.parcelas + 'x' : ''}</td><td style="text-align:right">${brl(v.valor_total)}</td><td>${tag[situacao(v)]}${assAb(v) ? ' <span class="vtag a">🔧 Assistência</span>' : ''}</td></tr>`).join('')}</table>` : '<div class="vazio">Nenhuma venda aqui.</div>';
    $$('#lv tr[data-id]').forEach(tr => tr.onclick = () => location.hash = '#venda/' + tr.dataset.id);
  };
  $$('#fvf .chip').forEach(c => c.onclick = () => { FV.f = c.dataset.v; $$('#fvf .chip').forEach(x => x.classList.toggle('on', x === c)); render(); });
  $('#fvq').oninput = e => { FV.q = e.target.value; render(); };
  render();
}

// ---------- detalhe da venda ----------
async function telaVenda(id) {
  const { data: v, error } = await sb.from('vendas').select('*, venda_itens(*), receber(*)').eq('id', id).single();
  if (error) return falhou(error);
  const { data: creds } = await sb.from('creditos').select('*').eq('venda_id', id);
  try { await carregarCustos(); } catch (e) { } // código da fábrica para o termo e o registro
  const its = (v.venda_itens || []).sort((a, b) => a.ordem - b.ordem), rec = (v.receber || []).sort((a, b) => a.parcela - b.parcela);
  const cmv = its.filter(i => !i.devolvido_em).reduce((s, i) => s + (Number(i.custo_unit) || 0) * i.qtd, 0), semCusto = its.filter(i => !i.devolvido_em && !temCusto(i, v.data)).length;
  const main = moldura('vendas', `<h1>Venda nº ${v.numero} <span>${fmtData(v.data)} · ${esc(v.vendedor || '')}${v.orcamento_id ? ` · <a href="#orc/${v.orcamento_id}">ver orçamento</a>` : ''}</span></h1>
   <div class="cols"><div class="colL">
    <div class="card"><h3>Itens</h3>
     <table class="t" style="box-shadow:none"><tr><th>Item</th><th>Qtd</th><th style="text-align:right">Valor</th><th>Origem</th><th></th></tr>
     ${its.map(i => `<tr style="${i.devolvido_em ? 'opacity:.55' : ''}"><td><b>${lnkProd(i.produto_id, i.descricao)}</b><div class="small muted">${esc(medidaTxt(i.medida) || '')}${i.tecido ? ' · ' + esc(i.tecido) : ''}${i.obs ? ' · ' + esc(i.obs) : ''}${i.serie ? ' · série ' + esc(i.serie) : ''}</div>${i.devolvido_em ? '' : temCusto(i, v.data) ? `<div class="small cu" hidden style="color:#5d6780">Custo ${brl2(i.custo_unit)}${i.qtd > 1 ? ` × ${i.qtd} = ${brl2(i.custo_unit * i.qtd)}` : ''} <button class="btn lnk peq" data-cu="${i.id}">alterar</button></div>` : `<div class="small" style="color:var(--verm);font-weight:700">⚠ Sem custo <button class="btn peq" data-cu="${i.id}">Informar custo</button></div>`}</td><td>${i.qtd}</td><td style="text-align:right">${brl(i.valor)}</td>
       <td>${i.origem === 'estoque' ? 'Estoque da loja' : i.origem === 'showroom' ? 'Peça do showroom' : `Pedido em ${fmtData(i.data_pedido)}`}</td>
       <td style="white-space:nowrap">${i.devolvido_em ? `<span class="vtag a" title="${esc(i.devolvido_por || '')}">Devolvido ${fmtDataCurta(i.devolvido_em)}</span>` : i.entregue_em ? `<span class="vtag v" title="${esc(i.entregue_por || '')}">Entregue ${fmtDataCurta(i.entregue_em)}${i.entregue_por ? ' · ' + esc(i.entregue_por.split(' ')[0]) : ''}</span>`
         : i.origem === 'pedido' && !i.chegou_em && i.triangulada ? `<span class="vtag c" title="Venda triangulada: a fábrica entrega direto no cliente">🚚 Fábrica entrega <button class="x" data-trioff="${i.id}" title="Desfazer: vai chegar na loja">×</button></span> <button class="btn peq" data-tri="${i.id}">✔ Entregue</button>`
         : i.origem === 'pedido' && !i.chegou_em ? `<button class="btn sec peq" data-cheg="${i.id}">Chegou</button> <button class="btn lnk peq" data-trion="${i.id}" title="Venda triangulada: a fábrica entrega direto no cliente">🚚 fábrica entrega?</button>`
         : `${i.origem === 'pedido' ? `<span class="vtag c" title="${esc(i.chegou_por || '')}">Chegou ${fmtDataCurta(i.chegou_em)}</span> ` : ''}<button class="btn peq" data-ent="${i.id}">Entregar</button>`}</td></tr>`).join('')}
     </table>
     ${its.filter(i => !i.devolvido_em && !i.entregue_em && (i.origem !== 'pedido' || i.chegou_em)).length > 1 ? '<div class="row" style="margin-top:8px"><span class="sp"></span><button class="btn sec peq" id="vdEntTodos">Entregar todos os que estão na loja</button></div>' : ''}
     <div class="row" style="margin-top:10px"><span class="sp muted small">CMV ${semCusto ? `<b style="color:var(--verm)">(incompleto: ${semCusto} item${semCusto > 1 ? 's' : ''} sem custo)</b>` : ''} <button class="btn lnk peq" id="vdCustos">ver custo por item</button></span><b>${brl(cmv)}</b></div>
    </div>
    <div class="card"><h3>Cliente</h3><p>${lnkCli(v.cliente_id, v.cliente_nome)}${v.arquiteto_id ? ` · arq. <a href="#arquiteto/${v.arquiteto_id}">${esc((S.arquitetos || []).find(a => a.id === v.arquiteto_id)?.nome || 'arquiteto')}</a>` : ''}${v.cpf ? ' · CPF ' + esc(v.cpf) : ''}<br>${esc([v.endereco, v.numero_end, v.complemento].filter(Boolean).join(', '))}${v.bairro ? ' · ' + esc(v.bairro) : ''}<br>${esc([v.cidade, v.uf].filter(Boolean).join('/'))}${v.cep ? ' · CEP ' + esc(v.cep) : ''}${v.referencia ? '<br>Ref.: ' + esc(v.referencia) : ''}<br>${esc(v.telefone || '')}${v.email ? ' · ' + esc(v.email) : ''}</p></div>
   </div><div class="colR">
    <div class="card"><h3>Pagamento</h3><p>${v.forma === 'varios' ? (v.pagamentos || []).map(p => esc(txtPag(p))).join('<br>') : `${Number(v.entrada) ? `Entrada ${brl(v.entrada)} (${v.entrada_forma === 'dinheiro' ? 'dinheiro' : 'PIX'}) + ` : ''}<b>${FORMAS[v.forma]}</b>${v.bandeira ? ' ' + esc(v.bandeira) : ''}${v.parcelas > 1 ? ' em ' + v.parcelas + 'x' : ''}`} · ${esc(v.conta || '')}</p>
     <div class="row"><span class="sp">Total</span><b>${brl(v.valor_total)}</b></div>
     ${v.taxa_pct ? `<div class="row"><span class="sp">Líquido (taxa ${v.taxa_pct}%)</span><b>${brl(v.valor_liquido)}</b></div>` : ''}
     ${(creds || []).map(c => `<div class="row" style="margin-top:6px;padding:6px 8px;border-radius:8px;background:#fff6e5"><span class="sp small">💰 Crédito gerado: <b>${brl(c.valor)}</b> (${esc(c.obs || 'devolução')})</span>${c.usado_venda_id ? `<a class="small" href="#venda/${c.usado_venda_id}">usado</a>` : '<span class="vtag c">disponível</span>'}</div>`).join('')}
     ${rec.length ? `<h3 style="margin-top:12px">Parcelas a receber</h3>${(() => { const ok = rec.filter(r => r.recebido_em), ab = rec.filter(r => !r.recebido_em), som = l => l.reduce((s, r) => s + Number(r.valor), 0), venc = ab.filter(r => r.vencimento < hojeISO());
       return `<div class="row small" style="gap:14px;flex-wrap:wrap;margin-bottom:8px;padding:8px;border-radius:8px;background:#f4f6fb"><span>Recebido: <b style="color:var(--verde)">${brl2(som(ok))}</b> (${ok.length} de ${rec.length})</span><span>Falta: <b>${brl2(som(ab))}</b> (${ab.length} parcela${ab.length === 1 ? '' : 's'})</span>${venc.length ? `<span style="color:var(--verm)">Vencido: <b>${brl2(som(venc))}</b></span>` : ''}</div>`; })()}
       ${rec.map(r => `<div class="row" style="margin-bottom:4px"><span class="sp" style="white-space:nowrap;${!r.recebido_em && r.vencimento < hojeISO() ? 'color:var(--verm)' : ''}">${r.parcela}ª · ${fmtData(r.vencimento)} · ${brl2(r.valor)}</span>${r.recebido_em ? `<span class="vtag v">Recebido ${fmtDataCurta(r.recebido_em)}</span>` : `<button class="btn lnk peq" data-recedit="${r.id}" title="Mudar vencimento ou valor">✏️</button><button class="btn sec peq" data-rec="${r.id}">Recebi</button>`}</div>`).join('')}` : ''}
    </div>
    <div class="card"><h3>Entrega</h3>
     <label class="l">Entrega prevista</label><input type="date" class="in" id="vdPrev" value="${v.entrega_prevista || ''}">
     <p style="margin-top:8px">${v.entregue_em ? `<span class="vtag v">Entregue em ${fmtData(v.entregue_em)}</span>` : its.some(i => i.entregue_em) ? `<span class="vtag c">Entregue parcial (${its.filter(i => i.entregue_em && !i.devolvido_em).length} de ${its.filter(i => !i.devolvido_em).length} itens)</span>` : '<span class="small muted">Marque a entrega item por item, na lista de itens.</span>'}</p>
     ${v.obs ? `<p class="small" style="margin-top:8px">${esc(v.obs)}</p>` : ''}
    </div>
    ${v.arquiteto_id ? `<div class="card"><h3>⭐ Estrelas</h3>${v.estrelas?.vendaId ? `<p class="small"><span class="vtag v">Lançado ${fmtDataCurta(v.estrelas.em)}</span> ${brl2(v.estrelas.valor)}${v.estrelas.fator > 1 ? ' · <b>pontos em dobro</b>' : ''}${v.estrelas.por ? ' · ' + esc(v.estrelas.por) : ''}<br>${esc({ NAO_CALCULADA: 'Acabou de entrar', AGUARDANDO_COBERTURA: '⏳ Aguardando saldo na carteira', CREDITADA: '✅ Pontos creditados', ESTORNADA: '❌ Estornada' }[v.estrelas.status] || v.estrelas.status || '')}</p><button class="btn lnk peq" id="vdEstAt">🔄 Atualizar situação</button>` : '<button class="btn sec peq" id="vdEst">⭐ Lançar no Estrelas</button>'}</div>` : ''}
    <div class="card"><h3>Documentos</h3>
     <div class="docs"><button class="btn sec peq" id="vdPed">🧾 Pedido</button>${v.nota_modo === 'sem' && !v.nf_numero ? `<span class="vtag c" title="Escolhido depois da entrega: só documento">📄 Sem nota <button class="x" id="vdSemOff" title="Desfazer">×</button></span>` : `<button class="btn sec peq" id="vdNf">📄 ${v.nf_numero ? 'NF ' + esc(v.nf_numero) : 'Nota fiscal'}</button>`}</div>
     ${its.filter(i => i.tipo === 'colchao' && !i.devolvido_em).map(i => { const r = dadosRestonic(v, i);
       return `<div style="margin-top:8px;padding-top:8px;border-top:1px solid #eceff5"><b class="small">${esc(i.descricao)} ${esc(medidaTxt(i.medida) || '')}</b><div class="small muted">${r.ok ? `série ${esc(r.s)} · código ${esc(r.p)}-${esc(r.d)}` : esc(r.falta)}</div>
        ${!r.s ? `<label class="btn sec peq" style="cursor:pointer;margin-top:4px" title="Foto da etiqueta do colchão (ou digite a série)">📷 Pôr a série<input type="file" accept="image/*" capture="environment" hidden data-serie="${i.id}"></label> <button class="btn lnk peq" data-seriedig="${i.id}">digitar</button>` : ''}
        <div class="row" style="margin-top:4px;gap:6px;flex-wrap:wrap;align-items:center">${i.termo_url ? `<button class="btn sec peq" data-doc="${esc(i.termo_url)}">📄 Termo</button>` : `<button class="btn sec peq" data-termo="${i.id}" ${r.ok ? '' : 'disabled'}>🛡️ ${i.termo_em ? 'Salvar termo' : 'Tirar termo'}</button>`}
         ${i.registro_em ? `<span class="vtag v">✅ Registrado ${fmtDataCurta(i.registro_em)}</span>${i.registro_url ? `<button class="btn lnk peq" data-doc="${esc(i.registro_url)}">📎 comprovante</button>` : `<button class="btn lnk peq" data-regdoc="${i.id}">📎 anexar comprovante</button>`}` : `<button class="btn sec peq" data-reg="${i.id}" ${r.ok ? '' : 'disabled'}>✅ Registrar</button>`}
         <button class="btn lnk peq" data-cons="${i.id}" title="Nota de remessa para conserto (mandar à fábrica)">🔧 Conserto</button></div></div>`; }).join('')}
    </div>
    ${v.parabens_em ? '' : '<button class="btn wa" id="vdPar" style="width:100%">🎁 Parabéns + pedido (WhatsApp)</button><p class="small muted" style="margin-top:4px">Guarda o pedido no link do cliente e abre o WhatsApp com a mensagem de parabéns.</p>'}
    ${v.entregue_em ? `<button class="btn ${v.docs_em ? 'sec' : 'wa'}" id="vdDocs" style="width:100%;margin-top:8px">💬 ${v.docs_em ? 'Reenviar' : 'Enviar'} documentos + avaliação</button>${v.docs_em ? `<p class="small muted" style="margin-top:4px">Enviados em ${fmtData(v.docs_em)}.</p>` : ''}` : ''}
    ${v.parabens_em ? '<button class="btn sec" id="vdWa" style="width:100%;margin-top:8px">💬 WhatsApp do cliente</button>' : ''}
    <button class="btn lnk" id="vdDesf" style="width:100%;margin-top:8px;color:#c0392b">↩️ Desfazer ou devolver</button>
   </div></div>`);
  const eb = $('#vdEst'); if (eb) eb.onclick = () => lancarEstrelas(v);
  const ea = $('#vdEstAt'); if (ea) ea.onclick = async () => { ea.disabled = true;
    try { const r = await estrelasApi('GET', '/vendas/' + encodeURIComponent(v.estrelas.referencia)); if (r.status !== 200) throw new Error(estrelasErro(r));
      const { error } = await sb.from('vendas').update({ estrelas: { ...v.estrelas, status: r.dados.statusPontuacao } }).eq('id', v.id); if (error) throw error; toast('Situação atualizada ✔'); telaVenda(v.id); }
    catch (e) { ea.disabled = false; falhou(e); } };
  const salvar = async (campos, msg) => { const { error } = await sb.from('vendas').update({ ...campos, atualizado_em: new Date().toISOString() }).eq('id', v.id); if (error) return falhou(error); toast(msg || 'Salvo ✔'); telaVenda(v.id); };
  $('#vdPrev').onchange = e => salvar({ entrega_prevista: e.target.value || null });
  const nomeIt = id => { const i = its.find(x => x.id === Number(id)); return i ? `${i.descricao} ${medidaTxt(i.medida) || ''}` : ''; };
  $$('[data-cheg]').forEach(b => b.onclick = async () => { const dia = await confirmarData('Chegou na loja', esc(nomeIt(b.dataset.cheg))); if (!dia) return;
    const { error } = await sb.from('venda_itens').update({ chegou_em: dia, chegou_por: S.perfil?.nome || null }).eq('id', b.dataset.cheg); if (error) return falhou(error); toast('Chegada registrada ✔'); telaVenda(v.id); });
  $$('[data-trion],[data-trioff]').forEach(b => b.onclick = async () => { const on = !!b.dataset.trion, id = b.dataset.trion || b.dataset.trioff;
    if (on && !confirm(`${nomeIt(id)}: a fábrica entrega direto no cliente (venda triangulada)? Ele não passa pela loja nem entra no estoque.`)) return;
    const { error } = await sb.from('venda_itens').update({ triangulada: on }).eq('id', id); if (error) return falhou(error); telaVenda(v.id); });
  $$('[data-tri]').forEach(b => b.onclick = async () => { const dia = await confirmarData('A fábrica entregou ao cliente', esc(nomeIt(b.dataset.tri))); if (!dia) return;
    const { error } = await sb.rpc('entregar_triangulada', { ids: [Number(b.dataset.tri)], dia, quem: S.perfil?.nome || '' }); if (error) return falhou(error); toast('Entrega registrada ✔'); telaVenda(v.id); });
  const entregar = async (ids, txt) => { const dia = await confirmarData('Entregue ao cliente', txt); if (!dia) return;
    const { error } = await sb.rpc('entregar_itens', { ids, dia, quem: S.perfil?.nome || '' }); if (error) return falhou(error); toast('Entrega registrada ✔'); telaVenda(v.id); };
  $('#vdCustos').onclick = e => { const ab = e.target.textContent.startsWith('ver'); $$('.cu').forEach(d => d.hidden = !ab); e.target.textContent = ab ? 'esconder custos' : 'ver custo por item'; };
  $$('[data-cu]').forEach(b => b.onclick = async () => { const it = its.find(x => x.id == b.dataset.cu); const ok = await pedirCustos([it], true); if (!ok) return;
    const { error } = await sb.from('venda_itens').update({ custo_unit: it.custo_unit }).eq('id', it.id); if (error) return falhou(error); toast('Custo gravado ✔'); telaVenda(id); });
  $$('[data-ent]').forEach(b => b.onclick = () => entregar([Number(b.dataset.ent)], esc(nomeIt(b.dataset.ent))));
  const et = $('#vdEntTodos'); if (et) et.onclick = () => { const ids = its.filter(i => !i.entregue_em && (i.origem !== 'pedido' || i.chegou_em)).map(i => i.id); entregar(ids, ids.map(id => esc(nomeIt(id))).join('<br>')); };
  $$('[data-rec]').forEach(b => b.onclick = async () => { const r = rec.find(x => x.id === Number(b.dataset.rec)); const dia = await confirmarData('Parcela recebida', `${r.parcela}ª parcela · ${brl(r.valor)}`); if (!dia) return;
    const { error } = await sb.from('receber').update({ recebido_em: dia, recebido_por: S.perfil?.nome || null }).eq('id', b.dataset.rec); if (error) return falhou(error); toast('Recebimento registrado ✔'); telaVenda(v.id); });
  $$('[data-recedit]').forEach(b => b.onclick = async () => { const r = rec.find(x => x.id === Number(b.dataset.recedit));
    const dia = await confirmarData('Novo vencimento', `${r.parcela}ª parcela · ${brl2(r.valor)}`, r.vencimento); if (!dia) return;
    const vt = prompt('Valor da parcela (deixe como está se não mudou):', String(r.valor).replace('.', ',')); if (vt === null) return;
    const val = Number(String(vt).replace(/\./g, '').replace(',', '.')); if (!(val > 0)) return toast('Valor inválido', true);
    const { error } = await sb.from('receber').update({ vencimento: dia, valor: val }).eq('id', r.id); if (error) return falhou(error); toast('Parcela atualizada ✔'); telaVenda(v.id); });
  $('#vdPed').onclick = () => imprimirPedido(v, its.filter(i => !i.devolvido_em));
  const bNf = $('#vdNf'); if (bNf) bNf.onclick = () => abrirNotaFiscal(v.id);
  // assistência / garantia desta venda (assist.js)
  if (window.quadroAssistencia) quadroAssistencia(v, its);
  $$('[data-cons]').forEach(b => b.onclick = () => abrirRemessaConserto({ venda: v, item: its.find(x => x.id === Number(b.dataset.cons)) }));
  const bSo = $('#vdSemOff'); if (bSo) bSo.onclick = async () => { const { error } = await sb.from('vendas').update({ nota_modo: null }).eq('id', v.id); if (error) return falhou(error); telaVenda(v.id); };
  // termo: o sistema busca o PDF na Restonic e guarda na venda
  $$('[data-termo]').forEach(b => b.onclick = async () => { const i = its.find(x => x.id === Number(b.dataset.termo)), r = dadosRestonic(v, i);
    const w = window.open('', '_blank'); if (w) w.document.write('<p style="font-family:sans-serif;padding:20px">Buscando o termo na Restonic…</p>');
    b.disabled = true; b.textContent = '⏳ Buscando…';
    const { data, error } = await sb.functions.invoke('termo', { body: { item: i.id, venda: v.numero, serie: r.s, produto: r.p, derivacao: r.d } });
    if (error || !data?.ok) { if (w) w.close(); toast(data?.erro || 'Não consegui buscar o termo: ' + (error?.message || ''), true); return telaVenda(v.id); }
    if (data.path) await sb.from('venda_itens').update({ termo_url: data.path, termo_em: new Date().toISOString() }).eq('id', i.id); // garante o botão 📄 Termo
    if (w) w.location = data.url; else window.open(data.url, '_blank'); toast('Termo salvo na venda ✔'); telaVenda(v.id); });
  $$('[data-doc]').forEach(b => b.onclick = () => abrirDoc(b.dataset.doc));
  // série de colchão entregue antes do sistema (ou sem entrada de nota): foto da etiqueta ou digitada
  const gravarSerie = async (id, lida) => { const s = (prompt(lida ? 'Confira o nº de série lido na etiqueta:' : 'Digite o nº de série (só números):', lida || '') || '').replace(/\D/g, '');
    if (!s) return; const { error } = await sb.from('venda_itens').update({ serie: s }).eq('id', id); if (error) return falhou(error); toast('Série salva ✔'); telaVenda(v.id); };
  $$('[data-seriedig]').forEach(b => b.onclick = () => gravarSerie(Number(b.dataset.seriedig), ''));
  $$('[data-serie]').forEach(inp => inp.onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    toast('Lendo a etiqueta…'); let lido = {};
    try { const ft = await reduzirFoto(f); const r = await sb.functions.invoke('ler-serie', { body: { imagem: ft.b64, mime: 'image/jpeg' } }); if (r.error) throw r.error; lido = r.data || {}; if (lido.erro) throw new Error(lido.erro); }
    catch (er) { toast('Não consegui ler a foto. Digite a série.', true); }
    gravarSerie(Number(inp.dataset.serie), String(lido.serie || '').replace(/\D/g, '')); });
  $$('[data-regdoc]').forEach(b => b.onclick = () => anexarComprovante(v, its.find(x => x.id === Number(b.dataset.regdoc))));
  $$('[data-reg]').forEach(b => b.onclick = () => registrarColchao(v, its.find(x => x.id === Number(b.dataset.reg))));
  $('#vdDesf').onclick = () => desfazerVenda(v, its);
  const bw = $('#vdWa'); if (bw) bw.onclick = () => abrirAba(linkWA(v.telefone, ''), '💬 Abrir o WhatsApp');
  const bd = $('#vdDocs'); if (bd) bd.onclick = () => enviarDocs({ ...v, venda_itens: its }, () => telaVenda(v.id));
  const bp = $('#vdPar'); if (bp) bp.onclick = async () => {
    bp.disabled = true; bp.textContent = 'Gerando o PDF…';
    try { v._docs = await linkPedido(v, its.filter(i => !i.devolvido_em)); } catch (e) { toast('Não consegui gerar o PDF: ' + (e.message || e) + '. Use 🧾 Pedido e salve como PDF.', true); }
    abrirAba(linkWA(v.telefone, msgPos('msg_parabens', v)), '💬 Abrir o WhatsApp do cliente');
    bp.disabled = false; bp.textContent = '🎁 Parabéns + pedido (WhatsApp)';
    setTimeout(async () => { if (!confirm('Enviou o parabéns com o PDF do pedido?\n\nOK marca a 1ª fase do pós-venda como feita.')) return;
      const { error } = await sb.from('vendas').update({ parabens_em: hojeISO() }).eq('id', v.id); if (error) return falhou(error); toast('Parabéns feito ✔'); telaVenda(v.id); }, 800);
  };
}

// abre numa aba nova; se o navegador bloquear, mostra o botão
function abrirAba(url, rot) {
  const w = window.open(url, '_blank'); if (w) return;
  const m = document.createElement('div'); m.className = 'modal'; document.body.appendChild(m); m.__fechar = () => m.remove();
  m.innerHTML = `<div class="painel" style="max-width:420px;text-align:center"><a class="btn wa" href="${esc(url)}" target="_blank" rel="noopener" style="display:block;margin:12px 0">${rot}</a><button class="btn lnk" data-x>Fechar</button></div>`;
  $('a', m).onclick = () => setTimeout(() => m.remove(), 300); $('[data-x]', m).onclick = m.__fechar;
}

// ---------- desfazer a venda toda ou devolver itens (troca) ----------
function desfazerVenda(v, its) {
  const m = document.createElement('div'); m.className = 'modal'; document.body.appendChild(m); m.__fechar = () => m.remove();
  const ativos = its.filter(i => !i.devolvido_em);
  const est = i => i.entregue_em ? 'entregue' : i.origem === 'estoque' ? 'na loja' : i.chegou_em ? 'chegou, na loja' : 'pedido, a caminho';
  m.innerHTML = `<div class="painel" style="max-width:620px;width:100%">
    <div class="row"><h1 style="margin:0">Desfazer ou devolver</h1><span class="muted">Venda nº ${v.numero}</span><span class="sp"></span><button class="x" data-x>×</button></div>
    ${v.nf_numero ? `<p style="margin:8px 0;padding:8px 10px;border-radius:8px;background:#fdecea">⚠️ Esta venda tem a nota fiscal <b>${esc(v.nf_numero)}</b>. Depois de desfazer/devolver aqui, cancele ou faça a devolução da nota no emissor.</p>` : ''}
    <div class="card"><h3>Devolver só alguns itens (troca)</h3>
     ${ativos.map(i => `<label class="row" style="margin-bottom:6px"><input type="checkbox" data-dv="${i.id}"><span class="sp"><b>${esc(i.descricao)}</b> <span class="small muted">${esc(medidaTxt(i.medida) || '')} × ${i.qtd} · ${est(i)}</span></span><b>${brl(i.valor)}</b></label>`).join('') || '<p class="muted small">Todos os itens já foram devolvidos.</p>'}
     <label class="tog" style="margin-top:6px"><input type="checkbox" id="dvCred" checked> Gerar crédito para o cliente com o valor dos itens devolvidos</label>
     <p class="small muted" style="margin-top:6px">O item volta para o estoque (se ainda está a caminho, chega como estoque). O crédito aparece no fechamento da próxima venda do cliente.</p>
     <button class="btn" id="dvOk" style="margin-top:8px">Devolver os marcados</button></div>
    <div class="card"><h3>Desfazer a venda toda</h3>
     <p class="small">Apaga a venda, as parcelas a receber e a comissão não paga, e reabre o orçamento para corrigir.</p>
     <ul class="small" style="margin:6px 0 0 18px">
      ${its.some(i => i.origem === 'pedido' && !i.chegou_em) ? '<li>Item já pedido à fábrica: o pedido continua e o item <b>chega como estoque da loja</b>.</li>' : ''}
      ${its.some(i => i.chegou_em || i.origem === 'estoque') ? '<li>Item que está na loja ou foi entregue <b>volta para o estoque</b>.</li>' : ''}
      ${(v.receber || []).some(r => r.recebido_em) ? '<li>⚠️ Tem parcela já recebida: combine a devolução do dinheiro com o cliente.</li>' : ''}</ul>
     <button class="btn sec" id="dvTudo" style="margin-top:8px;color:#c0392b">↩️ Desfazer a venda toda</button></div></div>`;
  $$('[data-x]', m).forEach(b => b.onclick = m.__fechar);
  $('#dvOk', m).onclick = async () => {
    const ids = $$('[data-dv]:checked', m).map(x => Number(x.dataset.dv)); if (!ids.length) return toast('Marque o item que o cliente devolveu', true);
    const cred = $('#dvCred', m).checked, val = ativos.filter(i => ids.includes(i.id)).reduce((a, i) => a + Number(i.valor), 0);
    const dia = await confirmarData('Devolução', `${ids.length} ${ids.length > 1 ? 'itens' : 'item'} · ${brl(val)}${cred ? ' em crédito para o cliente' : ''}`); if (!dia) return;
    if (!(await pinOk('registrar a devolução'))) return;
    const { error } = await sb.rpc('devolver_itens', { ids, dia, quem: S.perfil?.nome || '', gerar_credito: cred }); if (error) return falhou(error);
    m.remove(); toast(cred ? `Devolvido ✔ · crédito de ${brl(val)} para o cliente` : 'Devolvido ✔'); telaVenda(v.id);
  };
  $('#dvTudo', m).onclick = async () => {
    if (!confirm(`Desfazer a venda nº ${v.numero} inteira?${v.nf_numero ? '\n\nLembre de cancelar/devolver a nota ' + v.nf_numero + ' no emissor.' : ''}`)) return;
    if (!(await pinOk('desfazer a venda'))) return;
    const { error } = await sb.rpc('cancelar_venda', { vid: v.id }); if (error) return falhou(error);
    m.remove(); toast('Venda desfeita'); location.hash = v.orcamento_id ? '#orc/' + v.orcamento_id : '#vendas';
  };
}

// texto da forma de pagamento (pedido impresso)
function textoPagamento(v) {
  if (v.forma === 'varios') return (v.pagamentos || []).map(txtPag).join(' + ');
  const restoV = Number(v.valor_total) - Number(v.entrada || 0);
  return (Number(v.entrada) ? `Entrada ${brl(v.entrada)} (${v.entrada_forma === 'dinheiro' ? 'dinheiro' : 'PIX'}) + restante ${brl(restoV)} ` : '') + { pix: 'no PIX', dinheiro: 'em dinheiro', cartao: /débito/.test(v.bandeira || '') ? 'no cartão de débito' : v.parcelas > 1 ? `no cartão em ${v.parcelas}x de ${Number.isInteger(restoV / v.parcelas) ? brl(restoV / v.parcelas) : 'R$ ' + (Math.round(restoV / v.parcelas * 100) / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : 'no cartão à vista', a_prazo: `a prazo em ${v.parcelas}x` }[v.forma];
}
const CSS_PEDIDO = `.pdoc{font-family:Montserrat,Arial,sans-serif;font-size:12px;color:#2E3236;background:#fff;position:relative;-webkit-print-color-adjust:exact;print-color-adjust:exact}
    .pdoc *{-webkit-print-color-adjust:exact;print-color-adjust:exact}
    .pdoc .hd{display:flex;align-items:stretch;gap:14px}
    .pdoc .marca{flex:1;background:#89A2C4;border-radius:12px;padding:16px 18px;color:#fff;display:flex;flex-direction:column;justify-content:center}
    .pdoc .marca img{width:230px;display:block}
    .pdoc .marca .sub{letter-spacing:5px;font-size:11px;font-weight:600;margin-top:6px}
    .pdoc .marca .ct{margin-top:10px;font-size:11.5px;line-height:1.5}
    .pdoc .marca .ct b{font-size:15px}
    .pdoc .emp{width:250px;display:flex;flex-direction:column;justify-content:space-between;text-align:right;font-size:10.5px;color:#63666A}
    .pdoc .emp b{color:#4E6282;font-size:13px}
    .pdoc .num{border:2px solid #4E6282;border-radius:12px;padding:8px 12px;text-align:center;margin-top:8px}
    .pdoc .num .t{color:#4E6282;font-weight:700;letter-spacing:3px;font-size:12px}
    .pdoc .num .n{color:#4E6282;font-weight:800;font-size:24px;letter-spacing:1px}
    .pdoc .num small{display:block;color:#888B8D;font-size:9px}
    .pdoc .sec{margin-top:14px;color:#4E6282;font-weight:700;font-size:10.5px;letter-spacing:2px;text-transform:uppercase;border-bottom:2px solid #89A2C4;padding-bottom:3px}
    .pdoc .g{display:grid;gap:0 12px;margin-top:2px}
    .pdoc .g div{border-bottom:1px solid #DDE4E6;padding:5px 0 4px;min-height:30px}
    .pdoc .g small{color:#888B8D;display:block;font-size:9px;text-transform:uppercase;letter-spacing:.6px}
    .pdoc table{width:100%;border-collapse:collapse;margin-top:6px}
    .pdoc th{background:#4E6282;color:#fff;font-weight:600;font-size:10.5px;padding:6px 8px;text-align:left}
    .pdoc th:first-child{border-radius:8px 0 0 0}.pdoc th:last-child{border-radius:0 8px 0 0}
    .pdoc td{border-bottom:1px solid #DDE4E6;padding:7px 8px;vertical-align:top}
    .pdoc td small{color:#63666A}
    .pdoc .r{text-align:right;white-space:nowrap}.pdoc .c{text-align:center}
    .pdoc .tot{display:flex;justify-content:flex-end;margin-top:8px}
    .pdoc .tot div{background:#DDE4E6;border-radius:10px;padding:8px 16px;font-size:12px;color:#4E6282}
    .pdoc .tot b{font-size:17px;margin-left:10px}
    .pdoc .pg{margin-top:6px;font-size:12px}
    .pdoc .cond{font-size:9.5px;color:#63666A;margin-top:14px;line-height:1.5;display:grid;grid-template-columns:1fr 1fr;gap:4px 16px}
    .pdoc .ass{display:flex;justify-content:space-between;margin-top:42px}
    .pdoc .ass div{width:44%;border-top:1px solid #4E6282;text-align:center;padding-top:4px;font-size:10px;color:#63666A}
    .pdoc .rod{margin-top:16px;text-align:center;color:#89A2C4;font-size:9.5px;letter-spacing:3px}`;
// obs que vai para o cliente: sem a anotação interna da política de preço
const obsCli = s => String(s || '').split(' · ').filter(p => !/da política .*confirmado por/i.test(p)).join(' · ').trim();
function imprimirPedido(v, its) {
  const w = window.open('', '_blank');
  if (!w) return toast('O navegador bloqueou a janela do pedido: libere as janelas deste site', true);
  w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>Pedido ${v.numero}</title><link href="https://fonts.googleapis.com/css2?family=Montserrat:wght@400;600;700;800&display=swap" rel="stylesheet"><style>body{margin:24px}${CSS_PEDIDO}
    @media print{body{margin:10mm}}</style></head><body>${pedidoHTML(v, its)}
    <script>window.onload=()=>window.print()<\/script></body></html>`);
  w.document.close();
}
// PDF do pedido (para anexar no WhatsApp do parabéns)
// parabéns: guarda o PDF do pedido e devolve o link da página do cliente (/docs). Se falhar, baixa o PDF como antes (null)
async function linkPedido(v, its) {
  if (!v.docs_token) { await pdfPedido(v, its); return null; }
  try { const blob = await pdfPedido(v, its, true), path = `pedidos/pedido-${v.numero}.pdf`;
    const up = await sb.storage.from('documentos').upload(path, blob, { upsert: true, contentType: 'application/pdf' }); if (up.error) throw up.error;
    const { error } = await sb.from('vendas').update({ pedido_url: path }).eq('id', v.id); if (error) throw error;
    return `https://restonicriopreto.com.br/docs/?t=${v.docs_token}`; }
  catch (e) { toast('Não consegui guardar o pedido no link (' + (e.message || e) + '): baixei o PDF para anexar', true); await pdfPedido(v, its); return null; }
}
async function pdfPedido(v, its, blob) {
  if (!window.html2pdf) await new Promise((ok, erro) => { const sc = document.createElement('script'); sc.src = 'https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js'; sc.onload = ok; sc.onerror = () => erro(new Error('não consegui carregar o gerador de PDF')); document.head.appendChild(sc); });
  // o gerador copia o elemento: ele não pode ser 'fixed' (a cópia ficava com altura 0 e o PDF saía em branco); quem fica fora da tela é o embrulho
  const wr = document.createElement('div'); wr.style.cssText = 'position:fixed;left:-10000px;top:0';
  const el = document.createElement('div'); el.style.cssText = 'box-sizing:border-box;width:733px;padding:10px 12px;background:#fff'; // 733px = largura útil da folha A4 com margem de 8 mm (maior que isso cortava a direita)
  el.innerHTML = `<style>${CSS_PEDIDO}</style>${pedidoHTML(v, its)}`; wr.appendChild(el); document.body.appendChild(wr);
  await Promise.all([...el.querySelectorAll('img')].map(i => i.complete ? 0 : new Promise(r => { i.onload = i.onerror = r; })));
  try { const w = html2pdf().set({ margin: 8, filename: `Pedido ${v.numero} - Restonic Rio Preto.pdf`, html2canvas: { scale: 2, useCORS: true }, jsPDF: { unit: 'mm', format: 'a4' } }).from(el); if (blob) return await w.outputPdf('blob'); await w.save(); }
  finally { wr.remove(); }
}
function pedidoHTML(v, its) {
  const pg = textoPagamento(v), img = new URL('img/logo-branco.png', location.href).href;
  const f = (r, x, s) => `<div${s ? ` style="grid-column:span ${s}"` : ''}><small>${r}</small>${x || ''}</div>`;
  return `<div class="pdoc">
    <div class="hd"><div class="marca"><img src="${img}" alt="RESTONIC"><div class="sub">RIO PRETO</div>
      <div class="ct"><b>(17) 3222-7270</b> · WhatsApp<br>@restonic.riopreto · São José do Rio Preto - SP</div></div>
     <div class="emp"><div><b>Casa Concept Colchões Ltda.</b><br>CNPJ 47.190.232/0001-13<br>I.E. 124.371.000.110</div>
      <div class="num"><div class="t">PEDIDO</div><div class="n">${String(v.numero).padStart(5, '0')}</div><small>1ª via cliente · 2ª via loja</small></div></div></div>
    <div class="sec">Cliente</div>
    <div class="g" style="grid-template-columns:1fr 1fr 1fr">${f('Data da venda', fmtData(v.data))}${f('Data da entrega', v.entrega_prevista ? fmtData(v.entrega_prevista) : '')}${f('Vendedor', esc(v.vendedor || ''))}</div>
    <div class="g" style="grid-template-columns:2fr 1fr">${f('Nome', esc(v.cliente_nome))}${f('CPF', esc(v.cpf || ''))}</div>
    <div class="g" style="grid-template-columns:3fr .7fr 1fr">${f('Endereço', esc([v.endereco, v.complemento].filter(Boolean).join(' · ')))}${f('Nº', esc(v.numero_end || ''))}${f('CEP', esc(v.cep || ''))}</div>
    <div class="g" style="grid-template-columns:1.4fr 1.4fr .5fr">${f('Bairro', esc(v.bairro || ''))}${f('Cidade', esc(v.cidade || ''))}${f('UF', esc(v.uf || ''))}</div>
    <div class="g" style="grid-template-columns:1fr">${f('Referência', esc(v.referencia || ''))}</div>
    <div class="g" style="grid-template-columns:1fr 2fr">${f('Telefone', esc(v.telefone || ''))}${f('E-mail', esc(v.email || ''))}</div>
    <div class="sec">Produtos</div>
    <table><tr><th>Produto</th><th>Medida</th><th class="c">Qtd.</th><th class="r">Valor un.</th><th class="r">Valor total</th></tr>
     ${its.map(i => `<tr><td><b>${esc(semInterno(i.descricao))}</b>${i.origem === 'showroom' ? ' (peça de showroom)' : ''}${i.tecido ? ' · ' + esc(i.tecido) : ''}${semInterno(i.obs) ? '<br><small>' + esc(semInterno(i.obs)) + '</small>' : ''}</td><td>${esc(medidaTxt(i.medida) || '')}</td><td class="c">${i.qtd}</td><td class="r">${brl(Number(i.valor || 0) / (i.qtd || 1))}</td><td class="r">${brl(i.valor)}</td></tr>`).join('')}</table>
    <div class="tot"><div>TOTAL<b>${brl(its.reduce((a, i) => a + Number(i.valor || 0), 0))}</b></div></div>
    <div class="pg"><b style="color:#4E6282">Forma de pagamento:</b> ${pg}</div>${obsCli(v.obs) ? `<div class="pg"><b style="color:#4E6282">Obs.:</b> ${esc(obsCli(v.obs))}</div>` : ''}
    <div class="sec">Condições da venda</div>
    <div class="cond"><div>1- Declaro a concordância com as informações e condições da venda no Manual de Instruções que segue dentro dos produtos.</div><div>2- Para ter total aproveitamento dos produtos, seguir as normas constantes.<br>3- Os produtos adquiridos foram livremente escolhidos pela minha pessoa.</div></div>
    <div class="ass"><div>Data: ${fmtData(v.data)}</div><div>Assinatura do comprador</div></div>
    <div class="rod">DREAM BIG</div></div>`;
}

// ---------- pós-venda (aparece em Hoje) ----------
const msgPos = (chave, v) => String(S.config[chave] || '').replace(/^.*\{docs\}.*$/m, l => v._docs ? l : 'Segue em anexo uma cópia do seu Pedido de Compra nº {numero}.').replaceAll('{docs}', v._docs || '').replaceAll('{nome}', (v.cliente_nome || '').split(' ')[0]).replaceAll('{numero}', v.numero)
  .replaceAll('{atendente}', v.vendedor || S.perfil?.nome || '').replaceAll('{link}', S.config.link_avaliacao || '');
// envio único: link da página do cliente (nota, termo, registro) + pedido de avaliação; pode mandar com pendência, a página mostra o que falta
async function enviarDocs(v, depois) { const st = statusDocs(v);
    if (st.falta.length && !confirm(`Ainda falta: ${st.falta.join(', ')}.\n\nO link já mostra o que está pronto, e o que faltar aparece nele assim que você cadastrar na venda. Enviar assim mesmo?`)) return;
    const nome = (v.cliente_nome || '').trim().split(' ')[0], nm = nome ? nome[0].toUpperCase() + nome.slice(1).toLowerCase() : '';
    // o pedido sempre vai na página (em venda sem nota ele fica no lugar da nota); se ainda não foi guardado, guarda agora
    if (!v.pedido_url) { const its = (v.venda_itens || []).filter(i => !i.devolvido_em).sort((x, y) => x.ordem - y.ordem); toast('Guardando o pedido no link…');
      try { if (await linkPedido(v, its)) v.pedido_url = 'ok'; } catch (e) { toast('Não consegui guardar o pedido no link: ' + (e.message || e), true); } }
    const url = `https://restonicriopreto.com.br/docs/?t=${v.docs_token}`;
    const txt = `Olá${nm ? ' ' + nm : ''}! 😊\n\nOs documentos da sua compra na Restonic Rio Preto (pedido ${v.numero}) ficam neste link: ${url}` +
      (st.falta.length ? `\n\nO que ainda está em preparação aparece nesse mesmo link assim que ficar pronto.` : '') + '\n\n' + msgPos('msg_avaliacao', v);
    abrirAba(linkWA(v.telefone, txt), '💬 Abrir o WhatsApp do cliente');
    setTimeout(async () => { if (!confirm('Enviou os documentos e a avaliação?\n\nOK marca como feito.')) return;
      const { error } = await sb.from('vendas').update({ docs_em: hojeISO() }).eq('id', v.id); if (error) return falhou(error); toast('Pós-venda feito ✔'); if (depois) depois(); }, 800);
}
// o que já foi feito na venda: nota (se for com nota), termo de autenticidade e registro (colchões)
function statusDocs(v) {
  const col = (v.venda_itens || []).filter(i => !i.devolvido_em && i.tipo === 'colchao'), itens = [];
  if (v.nota_modo !== 'sem') itens.push({ t: 'Nota', ok: !!v.nf_numero });
  if (col.length) { itens.push({ t: 'Termo de autenticidade', ok: col.every(i => i.termo_url) }); itens.push({ t: 'Registro', ok: col.every(i => i.registro_url) }); }
  return { itens, falta: itens.filter(x => !x.ok).map(x => x.t.toLowerCase()) };
}
async function posVendaHoje(corpo) {
  const { data, error } = await sb.from('vendas').select('*, venda_itens(*)').or('parabens_em.is.null,docs_em.is.null').order('numero');
  if (error) return falhou(error);
  const hoje = hojeISO();
  const par = (data || []).filter(v => !v.parabens_em);
  const docs = (data || []).filter(v => v.entregue_em && !v.docs_em).map(v => ({ v, prazo: somaDias(v.entregue_em, 5) }));
  if (!par.length && !docs.length) return;
  const temColchao = v => (v.venda_itens || []).some(i => i.tipo === 'colchao');
  const el = document.createElement('div');
  el.innerHTML = `<h2>🎁 Pós-venda <span class="muted small">(${par.length + docs.length})</span></h2>` +
    par.map(v => `<div class="tarefa"><span class="tg ${v.data < hoje ? 'atr' : 'hj'}">PARABÉNS</span>
      <div class="info"><b>${esc(v.cliente_nome)} · pedido ${v.numero}</b><small>${temColchao(v) ? 'Colchão' : 'Acessório'} · vendido em ${fmtData(v.data)}${v.vendedor ? ' por ' + esc(v.vendedor) : ''} · vai com o PDF do pedido</small></div>
      <button class="btn wa peq" data-pvwa="${v.id}" data-m="msg_parabens" title="Guarda o pedido no link do cliente e abre o WhatsApp com o parabéns">🎁 Parabéns + pedido</button>
      <button class="btn sec peq" data-pvok="${v.id}" data-c="parabens_em">✔ Feito</button><a class="btn lnk peq" href="#venda/${v.id}">Abrir</a></div>`).join('') +
    docs.map(({ v, prazo }) => { const tg = `<span class="tg ${prazo < hoje ? 'atr' : 'hj'}">${prazo < hoje ? 'ATRASADO' : 'ATÉ ' + fmtDataCurta(prazo)}</span>`, quem = `${esc(v.cliente_nome)} · pedido ${v.numero}`;
      // só controle: o que já foi feito. Nota, termo e registro se fazem dentro da venda; daqui só sai o envio (documentos + avaliação)
      const st = statusDocs(v), chip = (ok, t) => `<span class="vtag ${ok ? 'v' : 'a'}">${ok ? '✅' : '⏳'} ${t}</span>`;
      const escolha = !v.nota_modo && !v.nf_numero ? `<span class="small muted">Nota ou sem nota?</span> <button class="btn lnk peq" data-pvnota="${v.id}">🧾 Com nota</button><button class="btn lnk peq" data-pvsem="${v.id}">Sem nota</button>` : '';
      return `<div class="tarefa">${tg}<div class="info"><b>${quem}</b><small>entregue em ${fmtData(v.entregue_em)} · enviar até ${fmtData(prazo)}</small>
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:4px;align-items:center">${st.itens.map(x => chip(x.ok, x.t)).join('')}${escolha}</div></div>
      <button class="btn wa peq" data-pvdoc="${v.id}" title="Abre o WhatsApp com o link dos documentos e o pedido de avaliação">💬 Enviar documentos</button>
      <button class="btn sec peq" data-pvok="${v.id}" data-c="docs_em">✔ Feito</button><a class="btn lnk peq" href="#venda/${v.id}">Abrir venda</a></div>`; }).join('');
  corpo.prepend(el);
  const venda = id => data.find(v => v.id === Number(id));
  $$('[data-pvwa]', el).forEach(b => b.onclick = async () => { const v = venda(b.dataset.pvwa);
    if (b.dataset.m === 'msg_parabens') { const its = (v.venda_itens || []).filter(i => !i.devolvido_em).sort((a, c) => a.ordem - c.ordem);
      try { v._docs = await linkPedido(v, its); } catch (e) { toast('Não consegui gerar o PDF: ' + (e.message || e), true); } }
    abrirAba(linkWA(v.telefone, msgPos(b.dataset.m, v)), '💬 Abrir o WhatsApp do cliente');
    if (b.dataset.m === 'msg_parabens') setTimeout(async () => { if (!confirm('Enviou o parabéns com o PDF do pedido?\n\nOK marca como feito.')) return;
      const { error } = await sb.from('vendas').update({ parabens_em: hojeISO() }).eq('id', v.id); if (error) return falhou(error); toast('Parabéns feito ✔'); telaHoje(); }, 800); });
  $$('[data-pvnota]', el).forEach(b => b.onclick = async () => { const { error } = await sb.from('vendas').update({ nota_modo: 'nota' }).eq('id', b.dataset.pvnota); if (error) return falhou(error); toast('Venda com nota ✔ · emita pela tela da venda'); telaHoje(); });
  // envio único: link da página do cliente (nota, termo, registro) + pedido de avaliação; pode mandar com pendência, a página mostra o que falta
  $$('[data-pvdoc]', el).forEach(b => b.onclick = () => enviarDocs(venda(b.dataset.pvdoc), telaHoje));
  $$('[data-pvsem]', el).forEach(b => b.onclick = async () => { const { error } = await sb.from('vendas').update({ nota_modo: 'sem' }).eq('id', b.dataset.pvsem); if (error) return falhou(error); toast('Venda sem nota ✔'); telaHoje(); });
  $$('[data-pvok]', el).forEach(b => b.onclick = async () => {
    const { error } = await sb.from('vendas').update({ [b.dataset.c]: hojeISO() }).eq('id', b.dataset.pvok);
    if (error) return falhou(error); toast('Marcado como feito ✔'); telaHoje(); });
}

// ---------- Restonic: termo de autenticidade e registro do colchão ----------
// código da fábrica com 11 dígitos = produto (9) + derivação (2 últimos)
function dadosRestonic(v, i) {
  const cod = soDigitos(custoDe(i.produto_id, i.medida)?.codigo_fornecedor || ''), s = soDigitos(i.serie || '');
  const falta = !s ? 'falta o nº de série (vem na entrada da nota)' : cod.length !== 11 ? 'falta o código da fábrica deste colchão' : '';
  return { ok: !falta, falta, s, p: cod.slice(0, 9), d: cod.slice(9), n: v.cliente_nome || '', t: v.telefone || '', e: S.config.email_loja || 'restonic.riopreto@gmail.com',
    c: v.cidade || '', u: v.uf || '', dt: fmtData(v.data) };
}
// documentos guardados (termo, comprovante do registro): abre com link temporário
async function abrirDoc(path) {
  if (/^https?:/.test(path)) return window.open(path, '_blank'); // documento que ficou no Drive da loja
  const w = window.open('', '_blank');
  const { data, error } = await sb.storage.from('documentos').createSignedUrl(path, 3600);
  if (error) { if (w) w.close(); return falhou(error); }
  if (w) w.location = data.signedUrl; else window.open(data.signedUrl, '_blank');
}
// comprovante do registro: o e-mail de confirmação da Restonic (print ou PDF), colado com Ctrl+V ou escolhido
function anexarComprovante(v, i) {
  const m = document.createElement('div'); m.className = 'modal'; document.body.appendChild(m);
  const sair = () => { document.removeEventListener('paste', colar); m.remove(); telaVenda(v.id); }; m.__fechar = sair;
  m.innerHTML = `<div class="painel" style="max-width:520px;width:100%">
    <div class="row"><h1 style="margin:0">Comprovante do registro</h1><span class="sp"></span><button class="x" data-x>×</button></div>
    <p class="small">${esc(i.descricao)} ${esc(medidaTxt(i.medida) || '')} · pedido ${v.numero}</p>
    <p class="small" style="margin-top:8px">Abra o e-mail de confirmação da Restonic e:</p>
    <ul class="small" style="margin:6px 0 0 18px;line-height:1.7"><li><b>No computador:</b> tire um print (Windows + Shift + S) e aperte <b>Ctrl + V</b> aqui.</li><li><b>No celular:</b> tire um print e toque em <b>Escolher arquivo</b>.</li><li>Também aceita PDF.</li></ul>
    <label class="btn sec" style="margin-top:12px;display:inline-block">📎 Escolher arquivo<input type="file" accept="image/*,application/pdf" id="cpArq" style="display:none"></label>
    <p class="small muted" id="cpMsg" style="margin-top:8px"></p>
    <div class="row" style="margin-top:12px"><span class="sp"></span><button class="btn sec" data-x>Depois</button></div></div>`;
  $$('[data-x]', m).forEach(b => b.onclick = sair);
  const enviar = async f => { if (!f) return; $('#cpMsg', m).textContent = 'Salvando…';
    const ext = f.type === 'application/pdf' ? 'pdf' : (f.type.split('/')[1] || 'png'), path = `registros/pedido-${v.numero}-item-${i.id}.${ext}`;
    const up = await sb.storage.from('documentos').upload(path, f, { upsert: true, contentType: f.type || 'image/png' }); if (up.error) return falhou(up.error);
    const { error } = await sb.from('venda_itens').update({ registro_url: path }).eq('id', i.id); if (error) return falhou(error);
    toast('Comprovante salvo ✔'); sair(); };
  $('#cpArq', m).onchange = e => enviar(e.target.files[0]);
  function colar(e) { const it = [...(e.clipboardData?.items || [])].find(x => x.kind === 'file'); if (it) { e.preventDefault(); enviar(it.getAsFile()); } }
  document.addEventListener('paste', colar);
}
function abrirTermo(r) {
  // o formulário da Restonic não tem CAPTCHA: o sistema envia e o termo abre numa aba nova
  const f = document.createElement('form'); f.method = 'post'; f.action = 'https://restonic.com.br/senior/index.php'; f.target = '_blank';
  [['nr_serie', r.s], ['produto', r.p], ['derivacao', r.d]].forEach(([k, x]) => { const i = document.createElement('input'); i.type = 'hidden'; i.name = k; i.value = x; f.appendChild(i); });
  document.body.appendChild(f); f.submit(); f.remove();
}
// favorito que preenche o registro no site da Restonic com os dados que o sistema manda no endereço
const FAV_RESTONIC = "javascript:(()=>{try{const d=JSON.parse(decodeURIComponent(escape(atob(location.hash.split('rr=')[1]))));const s=(k,x)=>{const e=document.getElementById('wpforms-1208-field_'+k);if(!e)return;e.focus();e.value=x;['input','change','blur'].forEach(t=>e.dispatchEvent(new Event(t,{bubbles:true})))};s(15,d.s);s(0,d.p);s(3,d.d);s(23,d.n);s(11,d.t);s(1,d.e);s('1-secondary',d.e);s(7,d.c);s(10,d.u);s(4,d.dt);document.getElementById('wpforms-1208-field_15').scrollIntoView({block:'center'});alert('Preenchido! Confira, resolva o CAPTCHA e clique em Enviar.')}catch(e){alert('Abra pelo botão Registrar no sistema da loja.')}})()";
function registrarColchao(v, i) {
  const r = dadosRestonic(v, i);
  const url = 'https://restonic.com.br/registre-seu-colchao/#rr=' + btoa(unescape(encodeURIComponent(JSON.stringify(r))));
  const m = document.createElement('div'); m.className = 'modal'; document.body.appendChild(m); m.__fechar = () => m.remove();
  m.innerHTML = `<div class="painel" style="max-width:560px;width:100%">
    <div class="row"><h1 style="margin:0">Registrar colchão</h1><span class="sp"></span><button class="x" data-x>×</button></div>
    <p class="small">${esc(i.descricao)} ${esc(medidaTxt(i.medida) || '')} · série <b>${esc(r.s)}</b> · código <b>${esc(r.p)}</b> derivação <b>${esc(r.d)}</b><br>${esc(r.n)} · ${esc(r.t)} · ${esc(r.c)}/${esc(r.u)} · compra ${esc(r.dt)} · e-mail ${esc(r.e)}</p>
    <ol class="small" style="margin:10px 0 0 18px;line-height:1.7"><li>Toque em <b>Abrir o site da Restonic</b>.</li><li>No site, clique no favorito <b>Preencher Restonic</b>: os campos se preenchem sozinhos.</li><li>Resolva o CAPTCHA e clique em <b>Enviar</b>. A confirmação chega no e-mail da loja.</li><li>Volte aqui e toque em <b>✔ Já enviei</b>.</li></ol>
    <div class="row" style="margin-top:12px;flex-wrap:wrap;gap:8px"><a class="btn" href="${esc(url)}" target="_blank" rel="noopener">Abrir o site da Restonic</a><button class="btn sec" id="rgOk">✔ Já enviei</button></div>
    <p class="small muted" style="margin-top:14px">Só na primeira vez, em cada computador: arraste este botão para a barra de favoritos → <a class="btn sec peq" href="${esc(FAV_RESTONIC)}" onclick="event.preventDefault();toast('Arraste para a barra de favoritos (não clique aqui)')">⭐ Preencher Restonic</a></p></div>`;
  $('[data-x]', m).onclick = m.__fechar;
  $('#rgOk', m).onclick = async () => { const { error } = await sb.from('venda_itens').update({ registro_em: new Date().toISOString() }).eq('id', i.id); if (error) return falhou(error); m.remove(); toast('Registro anotado ✔'); anexarComprovante(v, i); };
}


// ---------- Estrelas Archi (pontos dos arquitetos): lançamento manual, conferido pelo Vitor ----------
const estrelasApi = async (metodo, caminho, corpo) => { const r = await sb.functions.invoke('estrelas', { body: { metodo, caminho, corpo } }); if (r.error) throw r.error; if (r.data?.erro) throw new Error(r.data.erro); return r.data; };
const estrelasErro = r => { const d = r.dados || {}; return `Estrelas respondeu ${r.status}: ${d.message || d.erro || d.error || JSON.stringify(d)}`; };
async function lancarEstrelas(v) {
  const { data: a } = await sb.from('arquitetos').select('*').eq('id', v.arquiteto_id).single();
  const m = document.createElement('div'); m.className = 'modal'; document.body.appendChild(m);
  m.innerHTML = `<div class="painel" style="max-width:520px;width:100%"><div class="row"><h1 style="margin:0">⭐ Lançar no Estrelas</h1><span class="sp"></span><button class="x" data-x>×</button></div>
    <p class="small muted">Venda nº ${v.numero} · confira antes de enviar.</p>
    <label class="l">Valor que vai para o Estrelas (R$)</label><input class="in" id="esVal" inputmode="decimal" value="${String(Number(v.valor_liquido || v.valor_total).toFixed(2)).replace('.', ',')}">
    <p class="small muted">Total ${brl2(v.valor_total)} · líquido ${brl2(v.valor_liquido)}</p>
    <label class="l">Data da venda</label><input type="date" class="in" id="esData" value="${v.data}">
    <label class="l">Cliente</label><div class="row" style="gap:6px"><input class="in" id="esCliNome" value="${esc(v.cliente_nome || '')}"><input class="in" id="esCliDoc" placeholder="CPF/CNPJ" value="${esc(v.cpf || '')}" style="max-width:170px"></div>
    <label class="l">Arquiteto</label><div class="row" style="gap:6px"><input class="in" id="esArqNome" value="${esc(a?.nome || '')}"><input class="in" id="esArqDoc" placeholder="CPF" value="${esc(a?.cpf ? fmtCpf(a.cpf) : '')}" style="max-width:170px"></div>
    <p class="small muted">O Estrelas só aceita com o CPF do arquiteto (copie do site deles na primeira vez; fica guardado no cadastro).</p>
    <label class="tog" style="margin-top:8px"><input type="checkbox" id="esDobro"> Pontos em dobro (promoção da loja)</label>
    <div class="row" style="margin-top:12px;gap:8px"><span class="sp"></span><button class="btn sec" id="esSim">Testar</button><button class="btn" id="esEnv">⭐ Enviar</button></div>
    <p class="small" id="esMsg" style="margin-top:8px"></p></div>`;
  $('[data-x]', m).onclick = () => m.remove();
  const corpo = simular => { const val = Number(String($('#esVal', m).value).replace(/\./g, '').replace(',', '.'));
    if (!(val > 0)) throw new Error('Valor inválido'); const cd = soDigitos($('#esCliDoc', m).value), ad = soDigitos($('#esArqDoc', m).value);
    if (!docValido(cd)) throw new Error('CPF/CNPJ do cliente inválido'); if (!cpfValido(ad)) throw new Error('CPF do arquiteto inválido');
    return { referencia: String(v.numero), dataVenda: $('#esData', m).value, valorCentavos: Math.round(val * 100), descricao: `Pedido ${v.numero}`,
      cliente: { doc: cd, nome: $('#esCliNome', m).value.trim(), ...(v.email ? { email: v.email } : {}), ...(v.telefone ? { telefone: soDigitos(v.telefone) } : {}) },
      arquiteto: { doc: ad, nome: $('#esArqNome', m).value.trim() }, fatorPontuacao: $('#esDobro', m).checked ? 2 : 1, ...(simular ? { simular: true } : {}) }; };
  const msg = (t, ok) => { const e = $('#esMsg', m); e.textContent = t; e.style.color = ok ? 'var(--verde)' : '#c0392b'; };
  $('#esSim', m).onclick = async () => { try { const r = await estrelasApi('POST', '/vendas', corpo(true));
      if (r.status !== 201 || !r.dados?.valido) return msg(estrelasErro(r)); msg(`Tudo certo para enviar ✔${r.dados.jaRegistrada ? ' (esta venda já está no Estrelas)' : ''}${r.dados.arquiteto === 'seria-cadastrado' ? ' · o arquiteto ainda não tem cadastro: o Estrelas cria e os pontos ficam com ele' : ''}`, true); }
    catch (e) { msg(String(e.message || e)); } };
  $('#esEnv', m).onclick = async () => { let c; try { c = corpo(false); } catch (e) { return msg(String(e.message || e)); }
    if (!confirm(`Lançar no Estrelas: ${brl2(c.valorCentavos / 100)}${c.fatorPontuacao > 1 ? ' com pontos em DOBRO' : ''}?`)) return;
    $('#esEnv', m).disabled = true;
    try { const r = await estrelasApi('POST', '/vendas', c); if (r.status !== 201) throw new Error(estrelasErro(r));
      if (a && soDigitos(a.cpf) !== c.arquiteto.doc) await sb.from('arquitetos').update({ cpf: c.arquiteto.doc }).eq('id', a.id);
      const est = { vendaId: r.dados.vendaId, referencia: c.referencia, valor: c.valorCentavos / 100, fator: c.fatorPontuacao, status: r.dados.statusPontuacao, em: new Date().toISOString(), por: S.perfil?.nome || '' };
      const { error } = await sb.from('vendas').update({ estrelas: est }).eq('id', v.id); if (error) throw error;
      m.remove(); toast(r.dados.jaRegistrada ? 'Esta venda já estava no Estrelas ✔' : 'Lançado no Estrelas ✔'); telaVenda(v.id); }
    catch (e) { $('#esEnv', m).disabled = false; msg(String(e.message || e)); } };
}

// autorização de preço abaixo da política: quem é o autorizador (Vitor) só confirma; outra pessoa precisa da senha dele
function autorizarPreco(texto) {
  const a = S.config.autoriza_desconto || {};
  if (S.perfil?.nome === a.nome || !a.email) return Promise.resolve(confirm(texto.replace(/<[^>]+>/g, '') + '\n\nConfirmar a venda assim?'));
  return new Promise(ok => {
    const m = document.createElement('div'); m.className = 'modal'; document.body.appendChild(m);
    const sair = v => { m.remove(); ok(v); }; m.__fechar = () => sair(false);
    m.innerHTML = `<div class="painel" style="max-width:420px"><h2 style="margin:0 0 8px">🔒 Autorização do ${esc(a.nome)}</h2><p style="margin:0 0 10px">${texto}</p>
      <p class="small muted" style="margin:0 0 6px">Abaixo de ${a.abaixo_pct || 5}% da política só passa com a senha do sistema do ${esc(a.nome)}. Ele mesmo digita aqui.</p>
      <input class="in" type="password" id="autS" autocomplete="off" placeholder="Senha do ${esc(a.nome)}">
      <div class="row" style="margin-top:12px"><button class="btn sec" data-n>Voltar e mudar o valor</button><span class="sp"></span><button class="btn" data-s>✔ Autorizar</button></div></div>`;
    $('[data-n]', m).onclick = () => sair(false);
    const vai = async () => { const pw = $('#autS', m).value; if (!pw) return; const b = $('[data-s]', m); b.disabled = true;
      // confere a senha num login separado, sem trocar quem está usando o sistema
      const c = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'sb-autoriza' } });
      const { error } = await c.auth.signInWithPassword({ email: a.email, password: pw });
      if (error) { b.disabled = false; $('#autS', m).value = ''; return toast('Senha não confere', true); }
      try { await c.auth.signOut({ scope: 'local' }); } catch (e) { }
      sair(true); };
    $('[data-s]', m).onclick = vai; $('#autS', m).onkeydown = e => { if (e.key === 'Enter') vai(); };
    setTimeout(() => $('#autS', m).focus(), 50);
  });
}
