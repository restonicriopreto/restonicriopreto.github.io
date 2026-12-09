// ===== Restonic Rio Preto – Entrada de nota do fornecedor (XML) =====
const CNPJ_FORN = { '05937946000100': 'Orbhes', '36091849000165': 'Ultraflex' };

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
    m.remove(); conferirNota(N, xml);
  };
}

async function conferirNota(N, xml) {
  await carregarCustos();
  const [{ data: cods }, { data: abertas }] = await Promise.all([
    sb.from('codigos_fornecedor').select('*'),
    sb.from('compras').select('*, compra_itens(*, venda_itens(venda_id, vendas(numero, cliente_nome)))').eq('fornecedor', N.fornecedor).order('data', { ascending: false }).limit(60)]);
  const mapa = {}; (cods || []).forEach(c => mapa[c.codigo] = c);
  const pedidos = (abertas || []).filter(c => (c.compra_itens || []).some(i => !i.chegou_em));
  const xPeds = [...new Set(N.itens.map(i => i.xPed).filter(Boolean))];
  let compra = pedidos.find(c => xPeds.includes(String(c.numero_pedido || '').trim())) || null;
  const usados = new Set();
  const its = N.itens.map(x => {
    const dig = x.cProd.replace(/\D/g, ''), c = mapa[dig] || mapa[dig.slice(0, 9)];
    return { ...x, codigo: c ? c.codigo : dig, produto_id: c?.produto_id || null, medida: c?.medida || '', fator: Number(c?.fator || 1), tecido: '', compra_item_id: null, conhecido: !!c };
  });
  const ligar = () => { usados.clear(); its.forEach(x => { x.compra_item_id = null;
    const ci = compra && compra.compra_itens.find(i => !i.chegou_em && !usados.has(i.id) && i.produto_id === x.produto_id && i.medida === x.medida);
    if (ci) { x.compra_item_id = ci.id; x.tecido = ci.tecido || ''; usados.add(ci.id); } }); };
  ligar();
  const fotos = {};      // `${item}-${k}` -> File
  const series = {};
  const m = document.createElement('div'); m.className = 'modal'; document.body.appendChild(m);
  m.__fechar = () => { if (confirm('Sair sem lançar a nota?')) m.remove(); };
  const prodOpts = S.produtos.filter(p => p.ativo).map(p => `<option value="${esc(p.nome_lista || p.nome)}">`).join('');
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
         return `<tr data-n="${n}"><td class="small"><b>${esc(x.xProd)}</b><br>${esc(x.cProd)} · ${x.qCom} un. × ${brl2(x.vUn)}</td>
          <td><input class="in" data-prod list="enLista" value="${esc(p ? (p.nome_lista || p.nome) : '')}" placeholder="Escolha o produto" style="min-width:200px">
            <select class="in" data-med style="width:auto;margin-top:4px">${['', ...ORDEM_MEDIDAS].map(md => `<option ${md === x.medida ? 'selected' : ''} value="${md}">${md || '— medida —'}</option>`).join('')}</select>${x.conhecido ? '' : '<div class="small" style="color:#b85b16">Código novo: o sistema aprende</div>'}</td>
          <td><select class="in" data-fat style="width:auto">${[[0.5, '÷2 (metades)'], [1, '1'], [2, '×2'], [4, '×4'], [5, '×5'], [6, '×6'], [8, '×8'], [10, '×10'], [12, '×12'], [18, '×18'], [36, '×36']].concat([0.5, 1, 2, 4, 5, 6, 8, 10, 12, 18, 36].includes(x.fator) ? [] : [[x.fator, '×' + x.fator]]).map(([v, t]) => `<option value="${v}" ${v === x.fator ? 'selected' : ''}>${t}</option>`).join('')}</select></td>
          <td><b>${k.qtd}</b></td>
          <td style="text-align:right">${brl2(k.unit)}${k.lr ? `<div class="small muted">+ LR ${brl2(k.unit / 3)}</div><div class="small"><b>custo ${brl2(k.unit / 0.75)}</b></div>` : ''}</td>
          <td style="text-align:right">${k.esperado ? `${brl2(k.esperado)}${k.lr ? '<div class="small muted">(75% da tabela)</div>' : ''}${k.pct > 1.005 ? `<div><span class="vtag a">⚠️ ${Math.round((k.pct - 1) * 100)}% acima</span></div>` : k.pct < 0.995 ? `<div class="small" style="color:#1e8449">✔ ${Math.round((1 - k.pct) * 100)}% abaixo</div>` : '<div class="small" style="color:#1e8449">✔ igual</div>'}` : '<span class="small muted">sem custo</span>'}</td>
          <td>${compra ? `<select class="in" data-ci style="width:auto"><option value="">Estoque da loja</option>${compra.compra_itens.filter(i => !i.chegou_em).map(i => `<option value="${i.id}" ${x.compra_item_id === i.id ? 'selected' : ''}>${esc(i.descricao)} ${esc(i.medida || '')}${i.venda_itens ? ' · venda ' + i.venda_itens.vendas?.numero : ' · estoque'}</option>`).join('')}</select>` : 'Estoque da loja'}</td></tr>`; }).join('')}
       </table><datalist id="enLista">${prodOpts}</datalist>
      </div>
      ${(() => { const cols = []; its.forEach((x, n) => { const k = calc(x); if (k.tipo === 'colchao') for (let u = 0; u < Math.round(k.qtd); u++) cols.push([n, u, x]); });
        return cols.length ? `<div class="card"><h3>Etiquetas dos colchões (nº de série e foto)</h3><p class="small muted">Uma linha por colchão. A foto pode ser da etiqueta grande, da embalagem ou da amarela. Depois de lançado, o nº de série não muda mais.</p>
          ${cols.map(([n, u, x]) => { const key = n + '-' + u; return `<div class="row" style="margin-bottom:6px;flex-wrap:wrap"><span class="small" style="min-width:260px">${esc(produto(x.produto_id)?.nome_lista || x.xProd)} ${esc(x.medida)} · ${u + 1}</span>
            <input class="in" data-serie="${key}" value="${esc(series[key] || '')}" placeholder="Nº de série" style="width:160px">
            <label class="btn sec peq">${fotos[key] ? '✔ Foto' : '📷 Foto da etiqueta'}<input type="file" accept="image/*" capture="environment" data-foto="${key}" style="display:none"></label></div>`; }).join('')}</div>` : ''; })()}
      <div class="card"><h3>Contas</h3>
       ${!compra || pg === 'prazo' ? `${N.dups.length ? N.dups.map(d => `<div>${fmtData(d.vencimento)} · ${brl2(d.valor)}</div>`).join('') : `<div>Sem duplicata na nota: uma conta de ${brl2(N.valor)} vencendo em ${fmtData(N.emissao)} (mude depois em Contas a pagar se precisar).</div>`}
         ${its.some(x => calc(x).lr) ? '<div class="small muted" style="margin-top:4px">+ espelho LR Móveis (25% do custo) nos mesmos vencimentos.</div>' : ''}`
         : `<div class="small">Pedido ${pg === 'antecipado' ? 'pago antecipado' : 'pago na retirada'}: as contas já existem, nada novo é criado.</div>`}
      </div>
      <div class="row"><span class="sp"></span><button class="btn" id="enOk">✔ Lançar nota</button></div></div>`;
    $('[data-x]', m).onclick = m.__fechar;
    $('#enPed', m).onchange = e => { compra = pedidos.find(c => c.id === Number(e.target.value)) || null; ligar(); desenhar(); };
    $$('tr[data-n]', m).forEach(tr => { const x = its[Number(tr.dataset.n)];
      $('[data-prod]', tr).onchange = e => { const p = S.produtos.find(p => (p.nome_lista || p.nome) === e.target.value); x.produto_id = p?.id || null; ligar(); desenhar(); };
      $('[data-med]', tr).onchange = e => { x.medida = e.target.value; ligar(); desenhar(); };
      $('[data-fat]', tr).onchange = e => { x.fator = Number(e.target.value); desenhar(); };
      const ci = $('[data-ci]', tr); if (ci) ci.onchange = e => { x.compra_item_id = Number(e.target.value) || null; desenhar(); }; });
    $$('[data-serie]', m).forEach(i => i.oninput = () => series[i.dataset.serie] = i.value.trim());
    $$('[data-foto]', m).forEach(i => i.onchange = () => { if (i.files[0]) { fotos[i.dataset.foto] = i.files[0]; desenhar(); } });
    $('#enOk', m).onclick = lancar;
  };

  const lancar = async () => {
    if (its.some(x => !x.produto_id || !x.medida)) return toast('Escolha o produto e a medida de todos os itens', true);
    const unids = [];
    its.forEach((x, n) => { const k = calc(x); if (k.tipo === 'colchao') for (let u = 0; u < Math.round(k.qtd); u++) unids.push({ item: n, key: n + '-' + u }); });
    const faltam = unids.filter(u => !series[u.key] || !fotos[u.key]).length;
    if (faltam) return toast(`Falta nº de série ou foto em ${faltam} colchão(ões)`, true);
    const acima = its.filter(x => (calc(x).pct || 0) > 1.005).length;
    if (acima && !confirm(`${acima} item(ns) vieram acima do esperado. Lançar mesmo assim? (Lembre de reclamar com a fábrica.)`)) return;
    $('#enOk', m).disabled = true; $('#enOk', m).textContent = 'Enviando fotos…';
    try {
      for (const u of unids) {
        const f = fotos[u.key], ext = (f.name.split('.').pop() || 'jpg').toLowerCase();
        const path = `etiquetas/${N.chave}-${u.key}.${ext}`;
        const { error } = await sb.storage.from('fotos').upload(path, f, { upsert: true, contentType: f.type || 'image/jpeg' });
        if (error) throw error;
        u.foto_url = sb.storage.from('fotos').getPublicUrl(path).data.publicUrl; u.serie = series[u.key];
      }
      const itens = its.map(x => { const k = calc(x); return { codigo: x.codigo, ncm: x.ncm, produto_id: x.produto_id, medida: x.medida, tecido: x.tecido, fator: x.fator, qtd: k.qtd, nota_unit: k.unit, custo_real: k.lr ? Math.round(k.unit / 0.75 * 100) / 100 : k.unit, espelho_lr: k.lr, compra_item_id: x.compra_item_id }; });
      const { error } = await sb.rpc('entrada_nota', { n: { chave: N.chave, numero: N.numero, serie: N.serie, fornecedor: N.fornecedor, cnpj: N.cnpj, emissao: N.emissao, valor: N.valor, compra_id: compra?.id || '', xml },
        itens, dups: N.dups, unids: unids.map(u => ({ item: u.item, serie: u.serie, foto_url: u.foto_url })) });
      if (error) throw error;
    } catch (er) { $('#enOk', m).disabled = false; $('#enOk', m).textContent = '✔ Lançar nota'; return falhou(er); }
    m.remove(); toast(`Nota ${N.numero} lançada ✔`);
    location.hash = compra ? '#compra/' + compra.id : '#compras';
  };
  desenhar();
}
