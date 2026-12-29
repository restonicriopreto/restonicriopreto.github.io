// ===== Restonic Rio Preto – Ficha do produto, Clientes e Arquitetos (tudo ligado por links) =====
const lnkCli = (id, nome) => id ? `<a href="#cliente/${id}">${esc(nome || 'cliente')}</a>` : esc(nome || '');
const lnkVenda = (id, num) => id ? `<a href="#venda/${id}">venda ${num}</a>` : '';
const lnkProd = (id, nome) => id ? `<a href="#produto/${id}">${esc(nome || produto(id)?.nome || 'produto')}</a>` : esc(nome || '');

// ---------- ficha do produto ----------
async function telaProduto(id) {
  const p = produto(id); if (!p) return falhou('Produto não encontrado');
  try { await carregarCustos(); } catch (e) { return falhou(e); }
  const [rs, rm, rc, rv, ru] = await Promise.all([
    sb.from('estoque_saldo').select('*').eq('produto_id', id),
    sb.from('estoque_mov').select('*, venda_itens(venda_id, vendas(numero, cliente_id, cliente_nome))').eq('produto_id', id).order('em', { ascending: false }).limit(500),
    sb.from('compra_itens').select('*, compras(id, ref_loja, numero_pedido, fornecedor, data, previsao_chegada), notas_entrada(id, numero), venda_itens(venda_id, vendas(numero, cliente_id, cliente_nome))').eq('produto_id', id).order('id', { ascending: false }).limit(300),
    sb.from('venda_itens').select('id, medida, qtd, valor, origem, entregue_em, devolvido_em, serie, vendas(id, numero, data, cliente_id, cliente_nome)').eq('produto_id', id).order('id', { ascending: false }).limit(300),
    sb.from('unidades').select('*, notas_entrada(id, numero), venda_itens(venda_id, vendas(numero, cliente_id, cliente_nome))').eq('produto_id', id).order('id', { ascending: false }).limit(500)]);
  for (const r of [rs, rm, rc, rv, ru]) if (r.error) return falhou(r.error);
  const saldo = m => (rs.data || []).filter(s => s.medida === m).reduce((a, s) => a + s.saldo, 0);
  const caminho = m => (rc.data || []).filter(c => c.medida === m && !c.chegou_em && !c.cancelado_em).reduce((a, c) => a + c.qtd, 0);
  const medidas = ORDEM_MEDIDAS.filter(m => custoDe(id, m) || p.precos[m] || saldo(m) || caminho(m));
  const caixas = Array.isArray(p.caixas) ? p.caixas : [];
  // linha do tempo: entradas, vendas, devoluções, acertos e pedidos
  const TIP = { entrada: '📥 Entrada', venda: '📤 Venda', ajuste: '✏️ Acerto', estorno: '↩️ Voltou' };
  const ev = [...(rm.data || []).map(e => ({ d: String(e.em).slice(0, 10), t: TIP[e.tipo] || e.tipo, m: e.medida, q: e.qtd, det: (e.venda_itens ? `${lnkVenda(e.venda_itens.venda_id, e.venda_itens.vendas?.numero)} · ${lnkCli(e.venda_itens.vendas?.cliente_id, e.venda_itens.vendas?.cliente_nome)} ` : '') + esc(e.obs || ''), c: e.custo_unit })),
    ...(rc.data || []).map(c => ({ d: c.compras?.data, t: '🧾 Pedido', m: c.medida, q: c.qtd, det: `<a href="#compra/${c.compras?.id}">pedido ${esc(c.compras?.ref_loja || c.compras?.numero_pedido || '')} ${esc(c.compras?.fornecedor || '')}</a>${c.notas_entrada ? ` · <a href="#nota/${c.notas_entrada.id}">NF ${esc(c.notas_entrada.numero)}</a>` : c.cancelado_em ? ' · ❌ cancelado' : c.chegou_em ? '' : ' · a caminho'}${c.venda_itens ? ` · para ${lnkVenda(c.venda_itens.venda_id, c.venda_itens.vendas?.numero)} (${lnkCli(c.venda_itens.vendas?.cliente_id, c.venda_itens.vendas?.cliente_nome)})` : ' · para o estoque'}`, c: c.custo_real }))]
    .sort((a, b) => String(b.d).localeCompare(String(a.d)));
  moldura('estoque', `<h1>${esc(p.nome)} <span>${esc(TIPO_TXT[p.tipo] || '')} · ${esc(p.fornecedor || 'sem fornecedor')}</span></h1>
   <div class="cols"><div class="colL">
    <div class="card"><h3>Por medida</h3>
     <table class="t" style="box-shadow:none"><tr><th>Medida</th><th>Código fornecedor</th><th>Fatura</th><th style="text-align:right">Custo tabela</th><th style="text-align:right">Na loja</th><th style="text-align:right">A caminho</th><th></th></tr>
     ${medidas.map(m => { const c = custoDe(id, m) || {}; return `<tr><td><b>${esc(medidaTxt(m) || 'único')}</b></td><td class="small">${esc(fmtCod(c.codigo_fornecedor) || '–')}</td><td class="small">${esc(c.faturador || '')}${c.espelho_lr ? ' <span class="vtag c">+ LR</span>' : ''}</td>
       <td style="text-align:right">${c.custo_tabela ? brl2(c.custo_tabela) : '–'}</td><td style="text-align:right"><b>${saldo(m)}</b></td><td style="text-align:right">${caminho(m) || '–'}</td>
       <td><button class="btn sec peq" data-hist="${esc(m)}">Histórico / acertar</button></td></tr>`; }).join('') || '<tr><td colspan="7" class="muted">Sem custo cadastrado.</td></tr>'}</table>
     <p class="small muted" style="margin-top:6px">Custo e código vêm da tabela da fábrica (Lista de Preços). Com LR, a nota sai 75% e a LR 25%.</p></div>
    <div class="card"><h3>Histórico</h3>
     <table class="t compacto" style="box-shadow:none"><tr><th>Data</th><th>O quê</th><th>Medida</th><th style="text-align:right">Qtd</th><th style="text-align:right">Custo</th><th>Detalhe</th></tr>
     ${ev.map(e => `<tr><td>${fmtData(e.d)}</td><td>${e.t}</td><td class="small">${esc(medidaTxt(e.m) || '')}</td><td style="text-align:right">${e.q > 0 && e.t !== '🧾 Pedido' ? '+' : ''}${e.q}</td><td style="text-align:right" class="small">${e.c ? brl2(e.c) : ''}</td><td class="small">${e.det}</td></tr>`).join('') || '<tr><td colspan="6" class="muted">Nada ainda.</td></tr>'}</table></div>
    ${(ru.data || []).length ? `<div class="card"><h3>Peças com nº de série</h3>${ru.data.map(u => `<div class="row small" style="margin-bottom:4px"><span class="sp"><b>${esc(u.serie || 'sem nº')}</b> · ${esc(medidaTxt(u.medida) || '')}${u.notas_entrada ? ` · <a href="#nota/${u.notas_entrada.id}">NF ${esc(u.notas_entrada.numero)}</a>` : ''} · ${u.venda_itens ? `${lnkVenda(u.venda_itens.venda_id, u.venda_itens.vendas?.numero)} · ${lnkCli(u.venda_itens.vendas?.cliente_id, u.venda_itens.vendas?.cliente_nome)}` : 'na loja'}</span>${u.foto_url ? `<a href="${esc(u.foto_url)}" target="_blank" rel="noopener">📷</a>` : ''}</div>`).join('')}</div>` : ''}
   </div><div class="colR">
    <div class="card"><h3>Dados fiscais</h3>
     <div class="grid" style="grid-template-columns:1fr 1fr">
      <div><label class="l">NCM</label><input class="in" data-pf="ncm" value="${esc(p.ncm || '')}" placeholder="vem da 1ª nota"></div>
      <div><label class="l">CEST</label><input class="in" data-pf="cest" value="${esc(p.cest || '')}"></div>
      <div><label class="l">Origem</label><select class="in" data-pf="origem">${[['0', '0 · Nacional'], ['1', '1 · Importado direto'], ['2', '2 · Importado (mercado interno)']].map(([v, t]) => `<option value="${v}" ${(p.origem || '0') === v ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
      <div><label class="l">Unidade</label><input class="in" data-pf="unidade" value="${esc(p.unidade || 'UN')}"></div></div>
     <p class="small muted" style="margin-top:6px">Usados na emissão da nota fiscal.</p></div>
    <div class="card"><h3>Fornecedor</h3><p>${esc(p.fornecedor || '–')}</p>
     <button class="btn sec peq" id="fpEdit" style="margin-top:6px">Editar foto, descrição e preços</button></div>
    ${p.tipo === 'acessorio' ? `<div class="card"><h3>Caixas (compra)</h3>
     ${caixas.map((c, k) => `<div class="row small" style="margin-bottom:4px"><span class="sp">${c.medida ? esc(medidaTxt(c.medida)) + ' · ' : ''}Caixa com <b>${c.qtd}</b> · código ${esc(fmtCod(c.codigo) || '–')}${c.preco ? ` · tabela ${brl2(c.preco)} → ${brl2(c.custo)} a peça` : ''}</span><button class="x" data-cxdel="${k}">×</button></div>`).join('') || '<p class="small muted">Nenhuma caixa cadastrada.</p>'}
     <div class="row" style="margin-top:6px"><input class="in" id="cxQ" inputmode="numeric" placeholder="qtd" style="width:60px"><input class="in" id="cxC" placeholder="código da caixa"><button class="btn sec peq" id="cxAdd">+</button></div>
     <p class="small muted" style="margin-top:6px">No pedido de estoque você escolhe a caixa: a quantidade e o custo já saem multiplicados. Tabela = preço cheio da caixa; a peça sai com a linha de desconto aplicada. Na nota, o valor da caixa é dividido pela quantidade.</p></div>` : ''}
   </div></div>`);
  $$('[data-hist]').forEach(b => b.onclick = () => { const m = b.dataset.hist; historicoEstoque({ produto_id: id, medida: m, tecido: '', saldo: saldo(m), custo: (rs.data || []).find(s => s.medida === m)?.custo_medio || custoDe(id, m)?.custo_tabela || null }, p.nome); });
  $$('[data-pf]').forEach(i => i.onchange = async () => { const campo = i.dataset.pf, v = i.value.trim() || null;
    const { error } = await sb.from('produtos').update({ [campo]: v }).eq('id', id); if (error) return falhou(error); p[campo] = v; toast('Salvo ✔'); });
  $('#fpEdit').onclick = () => editarProduto(p);
  const salvarCx = async l => { const { error } = await sb.from('produtos').update({ caixas: l.length ? l : null }).eq('id', id); if (error) return falhou(error); p.caixas = l; telaProduto(id); };
  $$('[data-cxdel]').forEach(b => b.onclick = () => salvarCx(caixas.filter((_, k) => k !== Number(b.dataset.cxdel))));
  const ca = $('#cxAdd'); if (ca) ca.onclick = () => { const q = parseInt($('#cxQ').value), c = soDigitos($('#cxC').value); if (!(q > 1)) return toast('Quantas peças vêm na caixa?', true); salvarCx([...caixas, { qtd: q, codigo: c }].sort((a, b) => a.qtd - b.qtd)); };
}

// ---------- clientes ----------
const FCL = { q: '' };
async function telaClientes() {
  moldura('clientes', `<h1>Clientes</h1><div class="filtros"><input class="in" id="clQ" placeholder="Buscar nome, telefone, CPF ou cidade…" value="${esc(FCL.q)}" style="max-width:340px"></div><div id="clL"><p class="muted">Carregando…</p></div>`);
  const [rc, ro, rv] = await Promise.all([sb.from('clientes').select('*').order('nome').limit(5000),
    sb.from('orcamentos').select('cliente_id, data').limit(20000), sb.from('vendas').select('cliente_id, data, valor_total').limit(20000)]);
  if (rc.error) return falhou(rc.error);
  const ag = {}; const a = id => ag[id] = ag[id] || { o: 0, v: 0, t: 0, ult: '' };
  (ro.data || []).forEach(o => { if (!o.cliente_id) return; const x = a(o.cliente_id); x.o++; if (o.data > x.ult) x.ult = o.data; });
  (rv.data || []).forEach(v => { if (!v.cliente_id) return; const x = a(v.cliente_id); x.v++; x.t += Number(v.valor_total || 0); if (v.data > x.ult) x.ult = v.data; });
  const render = () => { const q = semEsp(FCL.q);
    const l = (rc.data || []).filter(c => !q || semEsp([c.nome, c.telefone, c.cpf, c.cidade].join(' ')).includes(q));
    $('#clL').innerHTML = l.length ? `<table class="t"><tr><th>Cliente</th><th>Telefone</th><th>Cidade</th><th style="text-align:right">Orçamentos</th><th style="text-align:right">Vendas</th><th style="text-align:right">Comprou</th><th>Último contato</th></tr>
      ${l.slice(0, 500).map(c => { const x = ag[c.id] || {}; return `<tr class="lnk" data-id="${c.id}"><td><b>${esc(c.nome)}</b></td><td>${esc(c.telefone || '')}</td><td>${esc(c.cidade || '')}</td><td style="text-align:right">${x.o || ''}</td><td style="text-align:right">${x.v || ''}</td><td style="text-align:right">${x.t ? brl(x.t) : ''}</td><td>${fmtData(x.ult)}</td></tr>`; }).join('')}</table>` : '<div class="vazio">Nenhum cliente ainda. Eles entram sozinhos com o primeiro orçamento.</div>';
    $$('#clL tr[data-id]').forEach(tr => tr.onclick = () => location.hash = '#cliente/' + tr.dataset.id); };
  $('#clQ').oninput = e => { FCL.q = e.target.value; render(); }; render();
}

async function telaCliente(id) {
  const [rc, ro, rv, rcr] = await Promise.all([sb.from('clientes').select('*').eq('id', id).single(),
    sb.from('orcamentos').select('id, numero, data, status, valor_favorita, arquiteto_id, arquitetos(nome)').eq('cliente_id', id).order('data', { ascending: false }),
    sb.from('vendas').select('id, numero, data, valor_total, forma, arquiteto_id, arquitetos(nome), entregue_em, venda_itens(id, produto_id, descricao, medida, qtd, serie, entregue_em, devolvido_em)').eq('cliente_id', id).order('data', { ascending: false }),
    sb.from('creditos').select('*').eq('cliente_id', id)]);
  if (rc.error) return falhou(rc.error);
  const c = rc.data, vendas = rv.data || [], orcs = ro.data || [], creds = rcr.data || [];
  const arqs = [...new Map([...orcs, ...vendas].filter(x => x.arquiteto_id).map(x => [x.arquiteto_id, x.arquitetos?.nome])).entries()];
  moldura('clientes', `<h1>${esc(c.nome)} <span>${esc(c.telefone || '')}${c.cidade ? ' · ' + esc(c.cidade) : ''}</span></h1>
   <div class="cols"><div class="colL">
    <div class="card"><h3>Comprou</h3>
     ${vendas.map(v => `<div style="margin-bottom:10px"><div class="row"><b class="sp">${lnkVenda(v.id, v.numero)} · ${fmtData(v.data)}${v.arquitetos ? ` · arq. <a href="#arquiteto/${v.arquiteto_id}">${esc(v.arquitetos.nome)}</a>` : ''}</b><b>${brl(v.valor_total)}</b></div>
       ${(v.venda_itens || []).map(i => `<div class="small" style="margin-left:12px;${i.devolvido_em ? 'opacity:.55' : ''}">${lnkProd(i.produto_id, i.descricao)} ${esc(medidaTxt(i.medida) || '')}${i.qtd > 1 ? ' × ' + i.qtd : ''}${i.serie ? ' · série ' + esc(i.serie) : ''}${i.devolvido_em ? ' · devolvido' : i.entregue_em ? ' · entregue ' + fmtDataCurta(i.entregue_em) : ' · a entregar'}</div>`).join('')}</div>`).join('') || '<p class="muted small">Ainda não comprou.</p>'}
     ${creds.length ? `<h3 style="margin-top:10px">Créditos</h3>${creds.map(k => `<div class="small">💰 ${brl(k.valor)} · ${esc(k.obs || '')} · ${k.usado_venda_id ? `usado na <a href="#venda/${k.usado_venda_id}">venda</a>` : '<b>disponível</b>'}</div>`).join('')}` : ''}</div>
    <div class="card"><h3>Orçamentos</h3>
     ${orcs.map(o => `<div class="row small" style="margin-bottom:4px"><a class="sp" href="#orc/${o.id}">nº ${o.numero} · ${fmtData(o.data)}</a><span class="st">${esc(o.status || '')}</span><b style="margin-left:10px">${o.valor_favorita ? brl(o.valor_favorita) : ''}</b></div>`).join('') || '<p class="muted small">Nenhum.</p>'}
     <button class="btn sec peq" id="clNovo" style="margin-top:8px">+ Novo orçamento para este cliente</button></div>
   </div><div class="colR">
    <div class="card"><h3>Dados</h3>
     ${[['nome', 'Nome'], ['telefone', 'Telefone'], ['email', 'E-mail'], ['cpf', 'CPF/CNPJ'], ['cep', 'CEP'], ['endereco', 'Rua'], ['numero_end', 'Nº'], ['complemento', 'Complemento'], ['bairro', 'Bairro'], ['cidade', 'Cidade'], ['uf', 'UF'], ['referencia', 'Referência']].map(([k, t]) => `<label class="l" style="margin-top:6px">${t}</label><input class="in" data-cl="${k}" value="${esc(c[k] || '')}">`).join('')}
     <label class="l" style="margin-top:6px">Observações</label><textarea class="in" data-cl="obs" rows="2">${esc(c.obs || '')}</textarea></div>
    ${arqs.length ? `<div class="card"><h3>Arquiteto</h3>${arqs.map(([aid, nome]) => `<a href="#arquiteto/${aid}">${esc(nome || '')}</a>`).join('<br>')}</div>` : ''}
   </div></div>`);
  $$('[data-cl]').forEach(i => i.onchange = async () => { const k = i.dataset.cl; let v = i.value.trim();
    if (k === 'telefone') v = fmtTel(v); if (k === 'cpf') { v = fmtCpf(v); if (v && !docValido(v)) return toast('CPF/CNPJ inválido', true); } if (k === 'cep') v = fmtCep(v);
    i.value = v; const { error } = await sb.from('clientes').update({ [k]: v || null }).eq('id', id); if (error) return falhou(error); toast('Salvo ✔'); });
  $('#clNovo').onclick = () => { proximoE = { ...novoOrc(), cliente_id: c.id, cliente_nome: c.nome, telefone: c.telefone || '', cidade: c.cidade || '', chamar_de: (c.nome || '').split(' ')[0] }; location.hash = '#novo'; };
}

// ---------- arquitetos ----------
async function telaArquitetos() {
  moldura('arquitetos', `<h1>Arquitetos</h1><div class="filtros"><input class="in" id="aqQ" placeholder="Buscar…" style="max-width:300px"><span class="sp"></span><button class="btn" id="aqNovo">+ Arquiteto</button></div><div id="aqL"><p class="muted">Carregando…</p></div>`);
  const [ra, ro, rv, rp] = await Promise.all([sb.from('arquitetos').select('*').order('nome'),
    sb.from('orcamentos').select('arquiteto_id').not('arquiteto_id', 'is', null).limit(20000),
    sb.from('vendas').select('arquiteto_id, valor_total, data').not('arquiteto_id', 'is', null).limit(20000),
    sb.from('pagar').select('arquiteto_id, valor, pago_em').not('arquiteto_id', 'is', null).limit(20000)]);
  if (ra.error) return falhou(ra.error);
  const ag = {}; const a = id => ag[id] = ag[id] || { o: 0, v: 0, t: 0, cp: 0, ca: 0, ult: '' };
  (ro.data || []).forEach(o => a(o.arquiteto_id).o++);
  (rv.data || []).forEach(v => { const x = a(v.arquiteto_id); x.v++; x.t += Number(v.valor_total || 0); if (v.data > x.ult) x.ult = v.data; });
  (rp.data || []).forEach(p => { const x = a(p.arquiteto_id); p.pago_em ? x.cp += Number(p.valor) : x.ca += Number(p.valor); });
  const render = q => { q = semEsp(q || ''); const l = (ra.data || []).filter(x => !q || semEsp([x.nome, x.escritorio, x.telefone].join(' ')).includes(q));
    $('#aqL').innerHTML = l.length ? `<table class="t"><tr><th>Arquiteto</th><th>Escritório</th><th>Telefone</th><th style="text-align:right">Orçamentos</th><th style="text-align:right">Vendas</th><th style="text-align:right">Vendido</th><th style="text-align:right">Comissão a pagar</th><th>Última venda</th></tr>
      ${l.map(x => { const g = ag[x.id] || {}; return `<tr class="lnk" data-id="${x.id}"><td><b>${esc(x.nome)}</b></td><td>${esc(x.escritorio || '')}</td><td>${esc(x.telefone || '')}</td><td style="text-align:right">${g.o || ''}</td><td style="text-align:right">${g.v || ''}</td><td style="text-align:right">${g.t ? brl(g.t) : ''}</td><td style="text-align:right">${g.ca ? brl2(g.ca) : ''}</td><td>${fmtData(g.ult)}</td></tr>`; }).join('')}</table>` : '<div class="vazio">Nenhum arquiteto. Cadastre aqui ou direto no orçamento (Indicação de arquiteto).</div>';
    $$('#aqL tr[data-id]').forEach(tr => tr.onclick = () => location.hash = '#arquiteto/' + tr.dataset.id); };
  $('#aqQ').oninput = e => render(e.target.value); render();
  $('#aqNovo').onclick = async () => { const a2 = await novoArquiteto(); if (a2) location.hash = '#arquiteto/' + a2.id; };
}

async function novoArquiteto(nome0) {
  const nome = (prompt('Nome do arquiteto:', nome0 || '') || '').trim(); if (!nome) return null;
  const tel = fmtTel((prompt('Telefone (pode deixar em branco):', '') || '').trim());
  const { data, error } = await sb.from('arquitetos').insert({ nome, telefone: tel || null }).select('*').single();
  if (error) { falhou(error); return null; } toast('Arquiteto cadastrado ✔'); return data;
}

async function telaArquiteto(id) {
  const [ra, ro, rv, rp] = await Promise.all([sb.from('arquitetos').select('*').eq('id', id).single(),
    sb.from('orcamentos').select('id, numero, data, status, cliente_id, cliente_nome, valor_favorita').eq('arquiteto_id', id).order('data', { ascending: false }),
    sb.from('vendas').select('id, numero, data, cliente_id, cliente_nome, valor_total, valor_liquido').eq('arquiteto_id', id).order('data', { ascending: false }),
    sb.from('pagar').select('*').eq('arquiteto_id', id).order('vencimento', { ascending: false })]);
  if (ra.error) return falhou(ra.error);
  const x = ra.data, vs = rv.data || [], os = ro.data || [], cs = rp.data || [];
  moldura('arquitetos', `<h1>${esc(x.nome)} <span>${esc(x.escritorio || '')}${x.telefone ? ' · ' + esc(x.telefone) : ''}</span></h1>
   <div class="cols"><div class="colL">
    <div class="card"><h3>Vendas indicadas <span class="muted small">(${vs.length} · ${brl(vs.reduce((a, v) => a + Number(v.valor_total || 0), 0))})</span></h3>
     ${vs.map(v => `<div class="row small" style="margin-bottom:4px"><span class="sp">${lnkVenda(v.id, v.numero)} · ${fmtData(v.data)} · ${lnkCli(v.cliente_id, v.cliente_nome)}</span><b>${brl(v.valor_total)}</b></div>`).join('') || '<p class="muted small">Nenhuma ainda.</p>'}</div>
    <div class="card"><h3>Orçamentos</h3>
     ${os.map(o => `<div class="row small" style="margin-bottom:4px"><span class="sp"><a href="#orc/${o.id}">nº ${o.numero}</a> · ${fmtData(o.data)} · ${lnkCli(o.cliente_id, o.cliente_nome)}</span><span class="st">${esc(o.status || '')}</span></div>`).join('') || '<p class="muted small">Nenhum.</p>'}</div>
    <div class="card"><h3>Comissões</h3>
     ${cs.map(p => `<div class="row small" style="margin-bottom:4px"><span class="sp">${fmtData(p.vencimento)} · ${esc(p.descricao || '')}</span><b>${brl2(p.valor)}</b> ${p.pago_em ? `<span class="vtag v" style="margin-left:6px">Pago ${fmtDataCurta(p.pago_em)}</span>` : '<span class="vtag a" style="margin-left:6px">A pagar</span>'}</div>`).join('') || '<p class="muted small">Nenhuma.</p>'}</div>
   </div><div class="colR">
    <div class="card"><h3>Dados</h3>
     ${[['nome', 'Nome'], ['escritorio', 'Escritório'], ['telefone', 'Telefone'], ['email', 'E-mail'], ['instagram', 'Instagram']].map(([k, t]) => `<label class="l" style="margin-top:6px">${t}</label><input class="in" data-aq="${k}" value="${esc(x[k] || '')}">`).join('')}
     <label class="l" style="margin-top:6px">Observações</label><textarea class="in" data-aq="obs" rows="3">${esc(x.obs || '')}</textarea></div>
   </div></div>`);
  $$('[data-aq]').forEach(i => i.onchange = async () => { const k = i.dataset.aq; let v = i.value.trim(); if (k === 'telefone') v = fmtTel(v); if (k === 'nome' && !v) return toast('O nome não pode ficar vazio', true);
    i.value = v; const { error } = await sb.from('arquitetos').update({ [k]: v || null }).eq('id', id); if (error) return falhou(error); toast('Salvo ✔'); });
}
