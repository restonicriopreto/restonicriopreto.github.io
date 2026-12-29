// ===== Restonic Rio Preto – Entrada de nota do fornecedor (XML) =====
const CNPJ_FORN = { '05937946000100': 'Orbhes', '36091849000165': 'Ultraflex' };
// Orbhes e Ultraflex são a mesma fábrica Restonic: pedido lançado numa pode vir faturado pela outra
const GRUPO_RESTONIC = ['Orbhes', 'Ultraflex'];

function lerXmlNota(txt) {
  const doc = new DOMParser().parseFromString(txt, 'text/xml');
  const g = (el, t) => (el && el.getElementsByTagNameNS('*', t)[0]?.textContent) || '';
  const inf = doc.getElementsByTagNameNS('*', 'infNFe')[0];
  if (!inf) throw new Error('Esse arquivo não é o XML de uma nota');
  const emit = doc.getElementsByTagNameNS('*', 'emit')[0];
  const cnpj = g(emit, 'CNPJ');
  const nome = g(emit, 'xFant') || g(emit, 'xNome');
  const cpl = g(doc, 'infCpl');
  return {
    chave: (inf.getAttribute('Id') || '').replace(/^NFe/, ''), numero: g(doc, 'nNF'), serie: g(doc, 'serie'),
    cnpj, fornecedor: CNPJ_FORN[cnpj] || ['Bonan', 'Noa', 'Sergio'].find(k => nome.toUpperCase().includes(k.toUpperCase())) || nome, emissao: g(doc, 'dhEmi').slice(0, 10), valor: Number(g(doc, 'vNF')),
    destCnpj: g(doc.getElementsByTagNameNS('*', 'dest')[0], 'CNPJ'),
    natOp: g(doc, 'natOp'), cfops: [...new Set([...doc.getElementsByTagNameNS('*', 'CFOP')].map(e => e.textContent))], cpl,
    pedCli: (cpl.match(/PED\.CLI:([^;]*)/) || [])[1]?.trim() || '',
    itens: [...doc.getElementsByTagNameNS('*', 'det')].map(d => ({
      cProd: g(d, 'cProd'), xProd: g(d, 'xProd'), ncm: g(d, 'NCM'), qCom: Number(g(d, 'qCom')), vUn: Number(g(d, 'vUnCom')), vProd: Number(g(d, 'vProd')), xPed: g(d, 'xPed') })),
    dups: [...doc.getElementsByTagNameNS('*', 'dup')].map(d => ({ vencimento: g(d, 'dVenc'), valor: Number(g(d, 'vDup')) }))
  };
}

async function entradaNota() {
  const m = document.createElement('div'); m.className = 'modal'; document.body.appendChild(m);
  m.__fechar = () => m.remove();
  m.innerHTML = `<div class="painel" style="max-width:560px;width:100%"><div class="row"><h1 style="margin:0">Entrada de nota</h1><span class="sp"></span><button class="x" data-x>×</button></div>
    <p>Escolha o arquivo <b>XML</b> da nota do fornecedor (o que vem por e-mail).</p><input type="file" id="enArq" accept=".xml,text/xml" class="in"></div>`;
  $('[data-x]', m).onclick = m.__fechar;
  $('#enArq', m).onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    let N, xml;
    try { xml = await f.text(); N = lerXmlNota(xml); } catch (er) { return toast(er.message, true); }
    if (N.destCnpj && N.destCnpj !== '47190232000113') return toast('Essa nota não é da loja (outro destinatário)', true);
    const { data: ja } = await sb.from('notas_entrada').select('id').eq('chave', N.chave).maybeSingle();
    if (ja) return toast(`A nota ${N.numero} já foi lançada`, true);
    // remessa / retorno de conserto: não mexe no estoque nem gera conta a pagar
    if (/CONSERTO|REPARO/i.test(N.natOp) || N.cfops.some(c => /^[1256]91[56]$/.test(c))) { m.remove(); return notaConserto(N, xml); }
    m.remove(); conferirNota(N, xml);
  };
}

async function notaConserto(N, xml) {
  const m = document.createElement('div'); m.className = 'modal'; document.body.appendChild(m); m.__fechar = () => m.remove();
  m.innerHTML = `<div class="painel" style="max-width:600px;width:100%"><div class="row"><h1 style="margin:0">🔧 Nota ${esc(N.numero)} · ${esc(N.fornecedor)}</h1><span class="sp"></span><button class="x" data-x>×</button></div>
    <p><b>${esc(N.natOp || 'Conserto')}</b> · ${fmtData(N.emissao)} · ${brl2(N.valor)}</p>
    <div class="card">${N.itens.map(i => `<div class="small" style="margin-bottom:4px">${esc(i.xProd)} · ${i.qCom} un.</div>`).join('')}${N.cpl ? `<div class="small muted" style="margin-top:6px">${esc(N.cpl.slice(0, 300))}</div>` : ''}</div>
    <p class="small">É nota de <b>conserto</b>: <b>não entra no estoque</b> e <b>não gera conta a pagar</b>. Fica registrada; se for <b>retorno</b>, aparece em <b>Chegadas</b> para você conferir quando chegar, e entra no histórico de garantia da venda.</p>
    <div class="row"><span class="sp"></span><button class="btn" id="ncOk">✔ Registrar</button></div></div>`;
  $('[data-x]', m).onclick = m.__fechar;
  $('#ncOk', m).onclick = async () => { $('#ncOk', m).disabled = true;
    const agora = new Date().toISOString();
    const { error } = await sb.from('notas_entrada').insert({ chave: N.chave, numero: N.numero, serie: N.serie, fornecedor: N.fornecedor, cnpj: N.cnpj, emissao: N.emissao, valor: N.valor, xml, status: 'conserto',
      itens: N.itens.map(i => ({ xprod: i.xProd, codigo: i.cProd, qtd: i.qCom, recebido: i.qCom, nota_unit: i.vUn, descricao: i.xProd })), faturada_em: agora, concluida_em: agora, ciente_por: S.perfil?.nome || '' });
    if (error) { $('#ncOk', m).disabled = false; return falhou(error); }
    m.remove(); toast(`Nota ${N.numero} (conserto) registrada, sem estoque e sem conta ✔`); };
}

async function conferirNota(N, xml) {
  await carregarCustos();
  const [{ data: cods }, { data: abertas }] = await Promise.all([
    sb.from('codigos_fornecedor').select('*'),
    sb.from('compras').select('*, compra_itens(*, venda_itens(venda_id, vendas(numero, cliente_nome)))').order('data', { ascending: false }).limit(300)]);
  const mapa = {}; (cods || []).forEach(c => mapa[c.codigo] = c);
  // fornecedor da nota vem com razão social ("ESTILO CAPITONE COMERCIO ELETRONICO LTDA"); no pedido está "Estilo Capitone"
  const nrm = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(w => w.length > 2 && !['ltda', 'eireli', 'comercio', 'industria', 'moveis'].includes(w));
  const fN = nrm(N.fornecedor);
  const mesmoForn = f => GRUPO_RESTONIC.includes(N.fornecedor) ? GRUPO_RESTONIC.includes(f) : (f === N.fornecedor || (nrm(f).length > 0 && nrm(f).every(w => fN.includes(w))));
  const pedidos = (abertas || []).filter(c => mesmoForn(c.fornecedor) && (c.compra_itens || []).some(i => !i.chegou_em && !i.cancelado_em));
  const xPeds = [...new Set(N.itens.map(i => i.xPed).filter(Boolean))];
  let compra = pedidos.find(c => xPeds.includes(String(c.numero_pedido || '').trim())) || null;
  const usados = new Set();
  const its = N.itens.map(x => {
    const dig = x.cProd.replace(/\D/g, ''), c = mapa[dig] || mapa[dig.slice(0, 9)];
    return { ...x, uid: Math.random(), codigo: c ? c.codigo : dig, produto_id: c?.produto_id || null, medida: c?.medida || '', fator: Number(c?.fator || 1), tecido: '', compra_item_id: null, conhecido: !!c };
  });
  // itens em aberto de TODOS os pedidos do fornecedor (uma nota pode trazer peças de pedidos diferentes)
  const abertos = () => { const ord = compra ? [compra, ...pedidos.filter(c => c !== compra)] : pedidos, l = [];
    ord.forEach(c => c.compra_itens.filter(i => !i.chegou_em && !i.cancelado_em).forEach(i => l.push({ i, c }))); return l; };
  const qtdDe = x => Math.round(x.qCom * x.fator * 1000) / 1000;
  const ligar = () => { usados.clear();
    // desfaz divisões anteriores
    for (let k = its.length - 1; k >= 0; k--) { const x = its[k]; if (x.parte) { const o = its.find(y => y.uid === x.uid && !y.parte); if (o) o.qCom += x.qCom; its.splice(k, 1); } }
    // linha com 2+ peças iguais que são de pedidos/itens diferentes: divide em uma linha por peça
    its.slice().forEach(x => { const q = qtdDe(x); if (!x.produto_id || q < 2 || q !== Math.floor(q)) return;
      const n = abertos().filter(({ i }) => i.produto_id === x.produto_id && i.medida === x.medida).length; if (n < 2) return;
      const partes = Math.min(q, n), um = x.qCom / q, pos = its.indexOf(x);
      for (let k = 1; k < partes; k++) its.splice(pos + k, 0, { ...x, qCom: um, parte: true });
      x.qCom = x.qCom - um * (partes - 1); });
    its.forEach(x => { x.compra_item_id = null;
      const a = abertos().find(({ i }) => !usados.has(i.id) && i.produto_id === x.produto_id && i.medida === x.medida);
      if (a) { x.compra_item_id = a.i.id; x.tecido = a.i.tecido || ''; usados.add(a.i.id); } });
    // sem pedido escolhido: usa o pedido da primeira peça ligada
    if (!compra) { const a = abertos().find(({ i }) => its.some(x => x.compra_item_id === i.id)); if (a) compra = a.c; } };
  ligar();
  // contas que já existem para os pedidos (ex.: pago antecipado): não cria de novo
  const { data: jaPg } = pedidos.length ? await sb.from('pagar').select('compra_id, valor, vencimento, pago_em, descricao').in('compra_id', pedidos.map(c => c.id)) : { data: [] };
  const FORMAS = ['Boleto', 'PIX', 'Cartão', 'Dinheiro', 'Transferência'];
  // fatura: duplicatas da nota, ou uma conta só com o total (dá para mudar forma, data, valor e dividir)
  const fat = N.dups.length ? N.dups.map(d => ({ vencimento: d.vencimento, valor: Number(d.valor), forma: 'Boleto' })) : [{ vencimento: N.emissao, valor: Number(N.valor), forma: 'PIX' }];
  const ligadas = () => [...new Set(its.map(x => x.compra_item_id).filter(Boolean).map(id => abertos().find(a => a.i.id === id)?.c).filter(Boolean))];
  const existentes = () => { const ids = ligadas().map(c => c.id); return (jaPg || []).filter(p => ids.includes(p.compra_id)); };
  const m = document.createElement('div'); m.className = 'modal'; document.body.appendChild(m);
  m.__fechar = () => { if (confirm('Sair sem lançar a nota?')) m.remove(); };
  const prodOpts = S.produtos.filter(p => p.ativo).map(p => `<option value="${esc(rotLista(p))}">`).join('');
  const calc = x => {
    const c = custoDe(x.produto_id, x.medida), qtd = Math.round(x.qCom * x.fator * 1000) / 1000, unit = Math.round(x.vUn / x.fator * 100) / 100;
    const esperado = c ? (c.espelho_lr ? c.custo_tabela * 0.75 : Number(c.custo_tabela)) : null;
    return { c, qtd, unit, esperado, pct: esperado ? unit / esperado : null, lr: !!c?.espelho_lr, tipo: produto(x.produto_id)?.tipo };
  };

  const desenhar = () => {
    const ae = document.activeElement; if (ae && m.contains(ae)) ae.blur();
    const pg = compra?.pagamento;
    m.innerHTML = `<div class="painel" style="max-width:1100px;width:100%">
      <div class="row"><h1 style="margin:0">Nota ${esc(N.numero)} · ${esc(N.fornecedor)}</h1><span class="muted">${fmtData(N.emissao)} · ${brl2(N.valor)}${N.pedCli ? ' · talão ' + esc(N.pedCli) : ''}</span><span class="sp"></span><button class="x" data-x>×</button></div>
      <div class="card"><div class="row" style="flex-wrap:wrap"><b>Pedido:</b>
        <select class="in" id="enPed" style="width:auto"><option value="">Sem pedido (entra no estoque)</option>${pedidos.map(c => `<option value="${c.id}" ${compra?.id === c.id ? 'selected' : ''}>${esc(c.fornecedor)} nº ${esc(c.numero_pedido || '—')} de ${fmtData(c.data)}</option>`).join('')}</select>
        ${xPeds.length ? `<span class="small muted">Pedido na nota: ${xPeds.map(esc).join(', ')}${compra ? ' ✔ achado' : ' (não achei no sistema)'}</span>` : ''}</div></div>
      <div class="card"><h3>Itens</h3>
       <table class="t" style="box-shadow:none"><tr><th>Na nota</th><th>Produto no sistema</th><th>Fator</th><th>Entra</th><th style="text-align:right">Nota / un.</th><th style="text-align:right">Tabela</th><th>Vai para</th></tr>
       ${its.map((x, n) => { const k = calc(x); const p = produto(x.produto_id);
         return `<tr data-n="${n}"><td class="small"><b>${esc(x.xProd)}</b><br>${esc(x.cProd)} · ${Math.round(x.qCom * 1000) / 1000} un. × ${brl2(x.vUn)}${x.parte ? '<br><span class="muted">(mesma linha da nota, outra peça)</span>' : ''}</td>
          <td><input class="in" data-prod list="enLista" value="${esc(p ? rotLista(p) : '')}" placeholder="Escolha o produto" style="min-width:200px">
            <select class="in" data-med style="width:auto;margin-top:4px">${['', ...ORDEM_MEDIDAS].map(md => `<option ${md === x.medida ? 'selected' : ''} value="${md}">${md || '— medida —'}</option>`).join('')}</select>${x.conhecido ? '' : '<div class="small" style="color:#b85b16">Código novo: o sistema aprende</div>'}</td>
          <td><select class="in" data-fat style="width:auto">${[[0.5, '÷2 (metades)'], [1, '1'], [2, '×2'], [4, '×4'], [5, '×5'], [6, '×6'], [8, '×8'], [10, '×10'], [12, '×12'], [18, '×18'], [36, '×36']].concat([0.5, 1, 2, 4, 5, 6, 8, 10, 12, 18, 36].includes(x.fator) ? [] : [[x.fator, '×' + x.fator]]).map(([v, t]) => `<option value="${v}" ${v === x.fator ? 'selected' : ''}>${t}</option>`).join('')}</select></td>
          <td><b>${k.qtd}</b></td>
          <td style="text-align:right">${brl2(k.unit)}${k.lr ? `<div class="small muted">+ LR ${brl2(k.unit / 3)}</div><div class="small"><b>custo ${brl2(k.unit / 0.75)}</b></div>` : ''}</td>
          <td style="text-align:right">${k.esperado ? `${brl2(k.esperado)}${k.lr ? '<div class="small muted">(75% da tabela)</div>' : ''}${k.pct > 1.005 ? `<div><span class="vtag a">⚠️ ${Math.round((k.pct - 1) * 100)}% acima</span></div>` : k.pct < 0.995 ? `<div class="small" style="color:#1e8449">✔ ${Math.round((1 - k.pct) * 100)}% abaixo</div>` : '<div class="small" style="color:#1e8449">✔ igual</div>'}` : '<span class="small muted">sem custo</span>'}</td>
          <td>${pedidos.length ? `<select class="in" data-ci style="width:auto"><option value="">Fora do pedido (entra no estoque)</option>${abertos().map(({ i, c }) => `<option value="${i.id}" ${x.compra_item_id === i.id ? 'selected' : ''}>Pedido ${esc(c.numero_pedido || c.ref_loja || '#' + c.id)} · ${esc(i.descricao)}${i.venda_itens ? ' (venda ' + i.venda_itens.vendas?.numero + ')' : ' (estoque)'}</option>`).join('')}</select>` : 'Estoque da loja'}</td></tr>`; }).join('')}
       </table><datalist id="enLista">${prodOpts}</datalist>
      </div>
      <p class="small muted">As etiquetas (nº de série e foto) entram quando o produto chegar na loja, em <b>Chegadas</b>.</p>
      <div class="card"><h3>Contas</h3>
       ${existentes().length ? `<div class="small">Este pedido já tem conta lançada, nada novo é criado:</div>${existentes().map(p => `<div class="small">${fmtData(p.vencimento)} · ${brl2(p.valor)} · ${esc(p.descricao || '')}${p.pago_em ? ' · <b style="color:#1e8449">pago</b>' : ''}</div>`).join('')}`
         : `<div class="small muted" style="margin-bottom:6px">${N.dups.length ? 'Duplicatas da nota' : 'Nota sem duplicata'}: escolha a forma e a data de cada pagamento.</div>
         ${fat.map((f, k) => `<div class="row" style="gap:6px;margin-top:4px" data-fk="${k}"><input type="date" class="in" data-fv value="${f.vencimento}" style="width:auto"><input class="in" data-fval value="${f.valor.toFixed(2)}" style="width:110px;text-align:right"><select class="in" data-ff style="width:auto">${FORMAS.map(o => `<option ${o === f.forma ? 'selected' : ''}>${o}</option>`).join('')}</select>${fat.length > 1 ? '<button class="btn sec peq" data-frm>×</button>' : ''}</div>`).join('')}
         <div class="row" style="margin-top:6px"><button class="btn sec peq" id="fatMais">+ dividir em mais um pagamento</button><span class="sp"></span><span class="small ${Math.abs(fat.reduce((a, f) => a + f.valor, 0) - N.valor) > 0.009 ? '' : 'muted'}" style="${Math.abs(fat.reduce((a, f) => a + f.valor, 0) - N.valor) > 0.009 ? 'color:#b85b16' : ''}">Total ${brl2(fat.reduce((a, f) => a + f.valor, 0))} de ${brl2(N.valor)}</span></div>
         ${its.some(x => calc(x).lr) ? '<div class="small muted" style="margin-top:4px">+ espelho LR Móveis (25% do custo) nos mesmos vencimentos.</div>' : ''}`}
      </div>
      <div class="row"><span class="sp"></span><button class="btn" id="enOk">✔ Registrar faturamento</button></div></div>`;
    $('[data-x]', m).onclick = m.__fechar;
    $('#enPed', m).onchange = e => { compra = pedidos.find(c => c.id === Number(e.target.value)) || null; ligar(); desenhar(); };
    $$('tr[data-n]', m).forEach(tr => { const x = its[Number(tr.dataset.n)];
      $('[data-prod]', tr).onchange = e => { const p = S.produtos.find(p => rotLista(p) === e.target.value); x.produto_id = p?.id || null; ligar(); desenhar(); };
      $('[data-med]', tr).onchange = e => { x.medida = e.target.value; ligar(); desenhar(); };
      $('[data-fat]', tr).onchange = e => { x.fator = Number(e.target.value); desenhar(); };
      const ci = $('[data-ci]', tr); if (ci) ci.onchange = e => { x.compra_item_id = Number(e.target.value) || null; desenhar(); }; });
    $$('[data-fk]', m).forEach(r => { const f = fat[Number(r.dataset.fk)];
      $('[data-fv]', r).onchange = e => { f.vencimento = e.target.value; };
      $('[data-fval]', r).onchange = e => { const t = String(e.target.value).trim(); f.valor = Number(t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t) || 0; desenhar(); };
      $('[data-ff]', r).onchange = e => { f.forma = e.target.value; };
      const rm = $('[data-frm]', r); if (rm) rm.onclick = () => { fat.splice(Number(r.dataset.fk), 1); desenhar(); }; });
    const fm = $('#fatMais', m); if (fm) fm.onclick = () => { const u = fat[fat.length - 1]; const met = Math.round(u.valor / 2 * 100) / 100; fat.push({ vencimento: u.vencimento, valor: Math.round((u.valor - met) * 100) / 100, forma: u.forma }); u.valor = met; desenhar(); };
    $('#enOk', m).onclick = lancar;
  };

  const lancar = async () => {
    if (its.some(x => !x.produto_id || !x.medida)) return toast('Escolha o produto e a medida de todos os itens', true);
    const acima = its.filter(x => (calc(x).pct || 0) > 1.005).length;
    if (acima && !confirm(`${acima} item(ns) vieram acima do esperado. Registrar mesmo assim? (Lembre de reclamar com a fábrica.)`)) return;
    const criar = !existentes().length;
    if (criar && Math.abs(fat.reduce((a, f) => a + f.valor, 0) - N.valor) > 0.009 && !confirm('A soma dos pagamentos é diferente do valor da nota. Registrar mesmo assim?')) return;
    if (criar && fat.some(f => !f.vencimento || !(f.valor > 0))) return toast('Confira data e valor de cada pagamento', true);
    $('#enOk', m).disabled = true; $('#enOk', m).textContent = 'Registrando…';
    try {
      const itens = its.map(x => { const k = calc(x); return { codigo: x.codigo, ncm: x.ncm, produto_id: x.produto_id, medida: x.medida, tecido: x.tecido, fator: x.fator, qtd: k.qtd, nota_unit: k.unit, custo_real: k.lr ? Math.round(k.unit / 0.75 * 100) / 100 : k.unit, espelho_lr: k.lr, compra_item_id: x.compra_item_id, descricao: produto(x.produto_id)?.nome || x.xProd, xprod: x.xProd || '' }; });
      const { error } = await sb.rpc('registrar_faturamento', { n: { chave: N.chave, numero: N.numero, serie: N.serie, fornecedor: N.fornecedor, cnpj: N.cnpj, emissao: N.emissao, valor: N.valor, compra_id: compra?.id || '', xml, criar_contas: criar },
        itens, dups: criar ? fat : [], quem: S.perfil?.nome || '' });
      if (error) throw error;
    } catch (er) { $('#enOk', m).disabled = false; $('#enOk', m).textContent = '✔ Registrar faturamento'; return falhou(er); }
    m.remove(); toast(`Nota ${N.numero} registrada: a caminho. Na chegada, use Chegadas ✔`);
    location.hash = '#chegadas';
  };
  desenhar();
}

// ---------- Chegadas: o que foi faturado e está a caminho; a foto da etiqueta dá a entrada ----------
async function notasACaminho() {
  const { data, error } = await sb.from('notas_entrada').select('id, numero, fornecedor, emissao, valor, itens, compra_id, faturada_em').eq('status', 'faturada').order('emissao');
  if (error) throw error;
  // pedido de cada item (compra_item -> venda_item -> venda), para mostrar de quem é
  const ids = [...new Set((data || []).flatMap(n => (n.itens || []).map(i => i.compra_item_id)).filter(Boolean))];
  if (ids.length) { const { data: ci } = await sb.from('compra_itens').select('id, venda_itens(vendas(numero, cliente_nome))').in('id', ids);
    const m = Object.fromEntries((ci || []).map(c => [c.id, c.venda_itens?.vendas || null]));
    (data || []).forEach(n => (n.itens || []).forEach(i => { i.ped = m[i.compra_item_id] || null; })); }
  return data || [];
}
const pedTxt = i => i.ped ? `pedido ${esc(i.ped.numero)} · ${esc(i.ped.cliente_nome || '')}` : 'para o estoque';
// Hoje: aviso das notas faturadas que ainda não chegaram
async function cardsChegadas(el) {
  let l; try { l = await notasACaminho(); } catch (e) { return; }
  if (!l.length || !el) return;
  const h = document.createElement('div');
  h.innerHTML = `<h2>📦 Faturado, a caminho <span class="muted small">(${l.length})</span></h2>` + l.map(n => { const p = n.itens.filter(i => (i.recebido || 0) < i.qtd);
    return `<div class="tarefa"><span class="tg pr">NF ${esc(n.numero)}</span><div class="info"><b>${esc(n.fornecedor)} · faturada ${fmtDataCurta(n.emissao)} · ${brl2(n.valor)}</b><small>${p.map(i => `${esc(i.descricao || '')} ${esc(medidaTxt(i.medida) || '')} × ${i.qtd - (i.recebido || 0)} (${pedTxt(i)})`).join(' · ')}</small></div><a class="btn sec peq" href="#chegadas">Chegou?</a></div>`; }).join('');
  el.prepend(h);
}
// reduz a foto (celular tira 4000px) para enviar rápido e ler a etiqueta
function reduzirFoto(file, max = 1600) {
  return new Promise((ok, erro) => { const img = new Image(); img.onload = () => { const k = Math.min(1, max / Math.max(img.width, img.height));
    const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    c.toBlob(b => { const r = new FileReader(); r.onload = () => ok({ blob: b, b64: String(r.result).split(',')[1] }); r.readAsDataURL(b); }, 'image/jpeg', 0.82); URL.revokeObjectURL(img.src); };
    img.onerror = () => erro(new Error('Não consegui abrir a foto')); img.src = URL.createObjectURL(file); });
}
async function telaChegadas() {
  moldura('chegadas', `<h1>Chegadas <span>o que foi faturado e está a caminho</span></h1>
    <label class="btn" style="display:block;text-align:center;font-size:18px;padding:16px;margin-bottom:12px">📷 Foto da etiqueta<input type="file" accept="image/*" capture="environment" id="chF" style="display:none"></label>
    <div id="chMsg"></div><div id="chL"><p class="muted">Carregando…</p></div>
    <p class="small muted" style="margin-top:10px">Tire a foto de uma etiqueta por vez (colchão, base ou caixa de travesseiro). O sistema lê o código e o nº de série e dá a entrada: no estoque ou reservado para a venda do cliente. Notas novas entram em Compras → Entrada de nota (XML).</p>`);
  let notas = [];
  const pend = () => notas.flatMap(n => n.itens.map((i, idx) => ({ n, i, idx })).filter(x => (x.i.recebido || 0) < x.i.qtd));
  const render = async () => {
    try { notas = await notasACaminho(); } catch (e) { return falhou(e); }
    $('#chL').innerHTML = notas.length ? notas.map(n => `<div class="card"><div class="row"><b class="sp">NF ${esc(n.numero)} · ${esc(n.fornecedor)}</b><span class="small muted">faturada ${fmtData(n.emissao)}</span></div>
      ${n.itens.map((i, idx) => { const falta = i.qtd - (i.recebido || 0); return `<div class="row small" style="margin-top:6px;${falta <= 0 ? 'opacity:.5' : ''}"><span class="sp"><b>${esc(i.descricao || '')}</b> ${esc(medidaTxt(i.medida) || '')}${i.fator > 1 ? ` · caixa com ${i.fator}` : ''} · ${pedTxt(i)}<br>${falta <= 0 ? '✔ chegou tudo' : `chegou ${i.recebido || 0} de ${i.qtd}`}</span>${falta > 0 ? `<button class="btn sec peq" data-man="${n.id}|${idx}">Chegou sem foto</button>` : ''}</div>`; }).join('')}</div>`).join('')
      : '<div class="vazio">Nada a caminho. Quando a fábrica faturar, lance o XML em Compras → Entrada de nota.</div>';
    // retornos de conserto: só conferir a chegada (não entra no estoque)
    const { data: cs } = await sb.from('consertos').select('*, vendas(numero, cliente_nome)').not('nota_retorno_id', 'is', null).is('chegou_em', null);
    if ((cs || []).length) { if (!notas.length) $('#chL').innerHTML = '';
      $('#chL').insertAdjacentHTML('afterbegin', `<div class="card" style="border-left:4px solid #b85b16"><h3>🔧 Voltando do conserto (confira se chegou)</h3>${cs.map(c => `<div class="row small" style="margin-top:6px"><span class="sp"><b>${esc(c.descricao || '')}</b>${c.vendas ? ` · pedido ${esc(c.vendas.numero)} · ${esc(c.vendas.cliente_nome || '')}` : ''}<br><span class="muted">NF de retorno ${esc(c.nf_retorno || '')} · foi na NF ${esc(c.nf_remessa || '?')}</span></span><button class="btn sec peq" data-cons="${c.id}">✔ Chegou</button></div>`).join('')}<p class="small muted" style="margin-top:6px">Não entra no estoque: é o colchão do cliente voltando da fábrica.</p></div>`);
      $$('[data-cons]').forEach(b => b.onclick = async () => { const d = new Date(); const hoje = new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
        const { error } = await sb.from('consertos').update({ chegou_em: hoje, chegou_por: S.perfil?.nome || '' }).eq('id', Number(b.dataset.cons)); if (error) return falhou(error); toast('Conserto conferido ✔'); render(); }); }
    $$('[data-man]').forEach(b => b.onclick = () => { const [nid, idx] = b.dataset.man.split('|').map(Number); const x = pend().find(p => p.n.id === nid && p.idx === idx);
      let s = ''; if (produto(x.i.produto_id)?.tipo === 'colchao') { s = (prompt('Nº de série do colchão (só números):') || '').replace(/\D/g, ''); if (!s) return toast('Sem nº de série não dá entrada no colchão', true); }
      darEntrada(x, s, null); });
  };
  const msg = (h, cor) => $('#chMsg').innerHTML = `<div class="card" style="${cor ? 'border-left:4px solid ' + cor : ''}">${h}</div>`;
  const darEntrada = async (x, serie, foto, lido = {}) => {
    const { data, error } = await sb.rpc('chegada_nota', { nid: x.n.id, idx: x.idx, p_serie: serie || null, p_foto: foto || null, quem: S.perfil?.nome || '' });
    if (error) return falhou(error);
    // dados da etiqueta amarela que a chegada não grava sozinha
    if (serie) { const up = {}; if (lido.pedido) up.pedido_fabrica = lido.pedido; if (lido.pedido_cliente) up.pedido_loja = lido.pedido_cliente; if (lido.abrir_ate) up.abrir_ate = lido.abrir_ate; if (lido.fabricado_em) up.fabricado_em = lido.fabricado_em;
      if (Object.keys(up).length) await sb.from('unidades').update(up).eq('serie', serie); }
    // de quem é a peça: pedido e cliente, para escrever na etiqueta da loja
    let dono = '📦 <b>ESTOQUE</b> (livre para vender)';
    if (data.venda_item_id) { const q = await sb.from('venda_itens').select('vendas(numero, cliente_nome)').eq('id', data.venda_item_id).maybeSingle(); const v = q.data?.vendas;
      dono = v ? `📌 <b>Pedido ${esc(v.numero)} · ${esc(v.cliente_nome || '')}</b>` : '📌 <b>Reservado para a venda do cliente</b>'; }
    const rol = serie && !lido.abrir_ate && (lido.rolled || (window.ehRolled && ehRolled(x.i.produto_id, x.i.descricao)));
    msg(`✔ <b>${esc(x.i.descricao || '')} ${esc(medidaTxt(x.i.medida) || '')}</b> chegou${serie ? ' · série ' + esc(serie) : ''}
      <div style="font-size:19px;margin:8px 0;padding:8px 10px;background:#f4f6fa;border-radius:8px">${dono}</div>
      <span class="small">${data.recebido} de ${data.total}${data.nota_completa ? ' · NF ' + esc(x.n.numero) + ' completa ✔' : ' · NF ' + esc(x.n.numero)}${lido.abrir_ate ? ' · abrir até <b>' + fmtData(lido.abrir_ate) + '</b>' : ''}</span>
      ${rol ? `<div style="margin-top:8px"><b>É rolled:</b> tire a foto da etiqueta da data (abrir até).<label class="btn" style="display:block;text-align:center;margin-top:6px">📅 Foto da etiqueta da data<input type="file" accept="image/*" capture="environment" id="chAb" style="display:none"></label>
        <div class="row small" style="gap:6px;margin-top:6px;flex-wrap:wrap">ou digite: <input type="date" class="in" id="chAbD" style="width:auto"><button class="btn sec peq" id="chAbOk">Salvar</button><span class="sp"></span><button class="btn sec peq" id="chAberto">📭 Veio aberto</button></div></div>` : ''}`, '#1e8449');
    if (rol) { const salvar = async d => { const { error } = await sb.from('unidades').update({ abrir_ate: d }).eq('serie', serie); if (error) return falhou(error); msg(`✔ ${esc(x.i.descricao || '')} · série ${esc(serie)} · abrir até <b>${fmtData(d)}</b><div style="font-size:19px;margin-top:8px">${dono}</div>`, '#1e8449'); };
      $('#chAb').onchange = async e => { const f = e.target.files[0]; if (!f) return; try { const d = await lerDataAbrir(f); if (!d) return toast('Não achei a data na foto. Digite ao lado.', true); salvar(d); } catch (er) { falhou(er); } };
      $('#chAbOk').onclick = () => { const d = $('#chAbD').value; if (!d) return toast('Escolha a data', true); salvar(d); };
      $('#chAberto').onclick = async () => { const { error } = await sb.from('unidades').update({ veio_aberto: true, abrir_ate: null }).eq('serie', serie); if (error) return falhou(error);
        msg(`✔ ${esc(x.i.descricao || '')} · série ${esc(serie)} · <b>veio aberto</b> (sem prazo de abrir)<div style="font-size:19px;margin-top:8px">${dono}</div>`, '#1e8449'); }; }
    render();
  };
  const casa = (cod, l) => { if (!cod) return []; const d = s => String(s || '').replace(/\D/g, '');
    return l.filter(x => d(x.i.codigo) === cod).concat(l.filter(x => d(x.i.codigo) !== cod && cod.length >= 9 && (d(x.i.codigo).slice(2) === cod.slice(2) || d(x.i.codigo).slice(0, 9) === cod.slice(0, 9)))); };
  $('#chF').onchange = async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    msg('⏳ Lendo a etiqueta…');
    let foto, lido;
    try { foto = await reduzirFoto(f);
      const r = await sb.functions.invoke('ler-serie', { body: { imagem: foto.b64, mime: 'image/jpeg' } }); if (r.error) throw r.error; lido = r.data || {}; if (lido.erro) throw new Error(lido.erro);
    } catch (er) { return msg('Não consegui ler a foto: ' + esc(er.message || er) + '. Tente de novo ou use "Chegou sem foto".', '#c0392b'); }
    // a etiqueta amarela traz a NF: o colchão só entra na nota que a etiqueta diz
    const nfLida = String(lido.nf || '').replace(/\D/g, '').replace(/^0+/, ''), soNum = s => String(s || '').replace(/\D/g, '').replace(/^0+/, '');
    // etiqueta de colchão voltando do conserto: confere pela NF de retorno ou pela série (não entra no estoque)
    if (nfLida || lido.serie) { const { data: csp } = await sb.from('consertos').select('id, descricao, serie, nf_retorno, vendas(numero, cliente_nome)').not('nota_retorno_id', 'is', null).is('chegou_em', null);
      const c = (csp || []).find(c => (nfLida && soNum(c.nf_retorno) === nfLida) || (lido.serie && c.serie && soNum(c.serie) === soNum(lido.serie)));
      if (c) { const d = new Date(), hj = new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
        const { error } = await sb.from('consertos').update({ chegou_em: hj, chegou_por: S.perfil?.nome || '' }).eq('id', c.id); if (error) return falhou(error);
        msg(`✔ <b>Conserto conferido:</b> ${esc(c.descricao || '')}${c.vendas ? ` · pedido ${esc(c.vendas.numero)} · ${esc(c.vendas.cliente_nome || '')}` : ''}<br><span class="small">NF de retorno ${esc(c.nf_retorno || '')}${lido.serie ? ' · série ' + esc(lido.serie) : ''}. Não entra no estoque: é o colchão do cliente.</span>`, '#1e8449');
        return render(); } }
    let l = pend();
    if (nfLida) { const daNf = l.filter(x => soNum(x.n.numero) === nfLida);
      if (!daNf.length) return msg(`⛔ Esta etiqueta é da <b>NF ${esc(nfLida)}</b>${lido.serie ? ' (série ' + esc(lido.serie) + ')' : ''}, que não está a caminho${notas.some(n => soNum(n.numero) === nfLida) ? ' ou já chegou toda' : ''}.<br><span class="small">Não dei entrada. Confira a peça; se for nota nova, lance o XML em Compras → Entrada de nota.</span>`, '#c0392b');
      l = daNf; }
    const achou = casa(lido.codigo, l);
    const ehColchao = x => produto(x.i.produto_id)?.tipo === 'colchao';
    if (!nfLida && (achou.length ? achou.some(ehColchao) : lido.serie))
      return msg('⛔ Não li a <b>NF</b> nesta foto. Colchão só entra pela <b>etiqueta amarela grande</b> (a que tem NF e PEDIDO). Tire a foto dela de novo, bem de frente.', '#c0392b');
    const subir = async () => { const path = `etiquetas/${Date.now()}-${lido.serie || 'sem'}.jpg`; const { error } = await sb.storage.from('fotos').upload(path, foto.blob, { upsert: true, contentType: 'image/jpeg' }); if (error) throw error; return sb.storage.from('fotos').getPublicUrl(path).data.publicUrl; };
    const escolher = lista => { msg(`Li o código <b>${esc(fmtCod(lido.codigo) || '—')}</b>${lido.serie ? ' e a série <b>' + esc(lido.serie) + '</b>' : ''}${lido.descricao ? ' (' + esc(lido.descricao) + ')' : ''}. ${lista === l ? 'Não achei esse código nas notas a caminho.' : 'Mais de um item bate.'} Qual é?
      ${lista.map((x, k) => `<button class="btn sec peq" style="margin:4px 4px 0 0" data-esc="${k}">${esc(x.i.descricao || '')} ${esc(medidaTxt(x.i.medida) || '')} · NF ${esc(x.n.numero)}</button>`).join('') || '<div class="small muted">Nada pendente.</div>'}`, '#b85b16');
      $$('[data-esc]').forEach(b => b.onclick = async () => { const x = lista[Number(b.dataset.esc)]; let s = lido.serie;
        if (produto(x.i.produto_id)?.tipo === 'colchao' && !s) { s = (prompt('Não li o nº de série. Digite (só números):') || '').replace(/\D/g, ''); if (!s) return; }
        try { darEntrada(x, s, await subir(), lido); } catch (er) { falhou(er); } }); };
    if (achou.length !== 1 && !(achou.length > 1 && achou.every(x => x.i.produto_id === achou[0].i.produto_id && x.i.medida === achou[0].i.medida))) return escolher(achou.length ? achou : l);
    const x = achou[0]; let s = lido.serie;
    if (produto(x.i.produto_id)?.tipo === 'colchao' && !s) { s = (prompt(`É ${x.i.descricao} ${medidaTxt(x.i.medida) || ''}. Não li o nº de série, digite (só números):`) || '').replace(/\D/g, ''); if (!s) return msg('Cancelado.'); }
    try { darEntrada(x, s, await subir(), lido); } catch (er) { falhou(er); }
  };
  render();
}
