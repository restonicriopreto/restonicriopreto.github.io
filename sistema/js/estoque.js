// ===== Restonic Rio Preto – Estoque da loja e detalhe da nota de entrada =====
const FE = { q: '', f: 'tudo', todos: false, sr: true, abertos: new Set(), fechados: new Set() };
// grupos da lista: colchões, bases/camas Orbhes, bases/camas de terceiros, acessórios
const GRUPOS_EST = [['colchao', 'Colchões'], ['base_orbhes', 'Bases e camas Orbhes'], ['base_terc', 'Bases e camas de terceiros'], ['acessorio', 'Acessórios'], ['outro', 'Sem cadastro']];
const grupoEst = id => { const p = produto(id); if (!p) return 'outro'; if (p.tipo === 'base') return /restonic|orbhes/i.test(p.fornecedor || '') ? 'base_orbhes' : 'base_terc'; return p.tipo === 'colchao' ? 'colchao' : 'acessorio'; };

// uma linha por produto; clicando abre as medidas com a quantidade de cada uma
async function telaEstoque() {
  moldura('estoque', `<h1>Estoque <span>o que tem na loja e o que está a caminho</span></h1>
    <div class="filtros"><input class="in" id="eQ" placeholder="Buscar produto ou nº de série…" value="${esc(FE.q)}" style="max-width:300px">
    <div class="chips" id="eF">${[['tudo', 'Tudo'], ['livre', 'Livre na loja'], ['vendido', 'Vendido, esperando entrega'], ['caminho', 'A caminho'], ['showroom', 'Showroom']].map(([k, t]) => `<span class="chip ${FE.f === k ? 'on' : ''}" data-f="${k}">${t}</span>`).join('')}</div>
    <label class="tog"><input type="checkbox" id="eT" ${FE.todos ? 'checked' : ''}> Mostrar todos os produtos (para contagem)</label><label class="tog"><input type="checkbox" id="eSR" ${FE.sr ? 'checked' : ''}> Somar o showroom no livre</label><span class="sp"></span>
    <button class="btn sec" id="eCont">📋 Contagem</button><button class="btn sec" id="eNotas">📄 Notas lançadas</button></div>
    <div id="eSerie"></div><div id="eCorpo"><p class="muted">Carregando…</p></div>`);
  $('#eNotas').onclick = () => listaNotas(); $('#eCont').onclick = () => location.hash = '#contagem';
  const [rs, rc, ru, rv] = await Promise.all([
    sb.from('estoque_saldo').select('*'),
    sb.from('compra_itens').select('id, produto_id, descricao, medida, tecido, qtd, venda_item_id, compra_id, compras(ref_loja, numero_pedido, fornecedor, previsao_chegada), venda_itens(venda_id, triangulada, vendas(numero, cliente_id, cliente_nome))').is('chegou_em', null).is('cancelado_em', null).limit(2000),
    sb.from('unidades').select('id, produto_id, medida, tecido, serie, foto_url, local, chegou_loja, oferta_em, abrir_ate, liberado_em').is('venda_item_id', null).limit(5000),
    sb.from('venda_itens').select('id, produto_id, medida, tecido, qtd, serie, venda_id, vendas(numero, cliente_id, cliente_nome)').not('chegou_em', 'is', null).is('entregue_em', null).is('devolvido_em', null).not('produto_id', 'is', null).limit(2000)]);
  if (rs.error) return falhou(rs.error); if (rc.error) return falhou(rc.error); if (ru.error) return falhou(ru.error);
  // vendidos que já chegaram e esperam entrega: estão na loja, mas reservados
  const rr = rv.error ? [] : (rv.data || []);
  const ur = rr.length ? await sb.from('unidades').select('id, venda_item_id, serie, abrir_ate, foto_url').in('venda_item_id', rr.map(v => v.id)) : { data: [] };
  const uPorVi = {}; (ur.data || []).forEach(u => uPorVi[u.venda_item_id] = u);
  const P = {};
  const prod = id => P[id] = P[id] || { id, med: {}, saldo: 0, caminho: 0, res: 0, series: [], sr: 0 };
  const med = (id, m, t) => { const k = (m || 'Único') + (t ? ' · ' + t : ''); const x = prod(id); return x.med[k] = x.med[k] || { produto_id: id, medida: m || 'Único', tecido: t || '', saldo: 0, custo: null, caminho: [], series: [], res: [], sr: [] }; };
  (rs.data || []).forEach(s => { const l = med(s.produto_id, s.medida, s.tecido); l.saldo = s.saldo; l.custo = s.custo_medio; prod(s.produto_id).saldo += s.saldo; });
  (rc.data || []).filter(c => !c.venda_itens?.triangulada).forEach(c => { med(c.produto_id, c.medida, c.tecido).caminho.push(c); prod(c.produto_id).caminho += c.qtd; });
  rr.forEach(v => { med(v.produto_id, v.medida, v.tecido).res.push({ ...v, u: uPorVi[v.id] }); prod(v.produto_id).res += Number(v.qtd) || 1; });
  const showroom = (ru.data || []).filter(u => u.local === 'showroom').sort((a, b) => String(a.chegou_loja).localeCompare(String(b.chegou_loja)));
  // peças livres do showroom entram no livre quando "Somar o showroom" está marcado
  showroom.forEach(u => { med(u.produto_id, u.medida, u.tecido).sr.push(u); prod(u.produto_id).sr += 1; });
  (ru.data || []).filter(u => u.local !== 'showroom').forEach(u => { med(u.produto_id, u.medida, u.tecido).series.push(u); prod(u.produto_id).series.push(u); });
  if (FE.todos) S.produtos.filter(p => p.ativo).forEach(p => { const x = prod(p.id); Object.keys(p.precos).forEach(m => med(p.id, m, '')); });
  const nome = id => id ? (nomeInt(id) || '(produto apagado)') : '(sem cadastro)';
  const todas = Object.values(P).sort((a, b) => nome(a.id).localeCompare(nome(b.id)));
  const render = () => {
    const q = semEsp(FE.q);
    const lv = x => Math.max(0, x.saldo) + (FE.sr ? x.sr : 0), lvm = m => m.saldo + (FE.sr ? m.sr.length : 0);
    const fOk = x => FE.f === 'livre' ? lv(x) > 0 : FE.f === 'vendido' ? x.res > 0 : FE.f === 'caminho' ? x.caminho > 0 : FE.f !== 'showroom';
    const l = todas.filter(x => fOk(x) && (FE.todos || x.saldo !== 0 || x.caminho || x.res || (FE.sr && x.sr)) && (!q || semEsp(nome(x.id) + ' ' + x.series.map(s => s.serie).join(' ')).includes(q)));
    const pecas = l.reduce((s, x) => s + lv(x), 0), pecasRes = l.reduce((s, x) => s + x.res, 0);
    const ser = s => (s.foto_url ? `<a href="${esc(s.foto_url)}" target="_blank" rel="noopener" title="Foto da etiqueta">${esc(s.serie || 'sem nº')} 📷</a>` : esc(s.serie || 'sem nº')) + (s.abrir_ate ? ` <span style="${s.abrir_ate <= somaDias(hojeISO(), 60) ? 'color:#c0392b;font-weight:bold' : ''}">(abrir até ${fmtDataCurta(s.abrir_ate)})</span>` : (s.id && window.ehRolled && ehRolled(s.produto_id) ? ` <button class="btn lnk peq" data-ab="${s.id}" title="Rolled sem a data de abrir">📅 abrir até?</button>` : ''));
    const resv = r => `<div class="small">${r.qtd} · ${r.u ? 'série ' + ser({ ...r.u, produto_id: r.produto_id }) + ' · ' : ''}<b>vendido</b>, espera entrega · <a href="#venda/${r.venda_id}">venda ${r.vendas?.numero}</a> (${lnkCli(r.vendas?.cliente_id, r.vendas?.cliente_nome)})</div>`;
    const cam = c => { const cp = c.compras || {}; return `<div class="small">${c.qtd} · pedido ${esc(cp.ref_loja || cp.numero_pedido || '')}${cp.previsao_chegada ? ' · chega ' + fmtDataCurta(cp.previsao_chegada) : ''}${c.venda_itens ? ` · reservado <a href="#venda/${c.venda_itens.venda_id}">venda ${c.venda_itens.vendas?.numero}</a> (${lnkCli(c.venda_itens.vendas?.cliente_id, c.venda_itens.vendas?.cliente_nome)})` : ' · livre'}</div>`; };
    $('#eCorpo').innerHTML = FE.f === 'showroom' ? '' : l.length ? `<table class="t"><tr><th>Produto</th><th>Tipo</th><th style="text-align:right">${FE.sr ? 'Livre (depósito + showroom)' : 'Livre no depósito'}</th><th style="text-align:right">Vendido, na loja</th><th style="text-align:right">A caminho</th><th></th></tr>
      ${GRUPOS_EST.map(([g, gt]) => { const lg = l.filter(x => grupoEst(x.id) === g); if (!lg.length) return ''; const fg = FE.fechados.has(g) && !q;
        const tot = k => lg.reduce((s, x) => s + Math.max(0, x[k] || 0), 0);
        return `<tr class="lnk" data-g="${g}" style="background:#eef2f9"><td colspan="2"><b>${fg ? '▸' : '▾'} ${gt}</b> <span class="small muted">(${lg.length})</span></td><td style="text-align:right"><b>${lg.reduce((s, x) => s + lv(x), 0)}</b></td><td style="text-align:right">${tot('res') || '–'}</td><td style="text-align:right">${tot('caminho') || '–'}</td><td></td></tr>` + (fg ? '' : lg.map(x => { const ab = FE.abertos.has(x.id) || !!q; const ms = Object.values(x.med).sort((a, b) => ORDEM_MEDIDAS.indexOf(a.medida) - ORDEM_MEDIDAS.indexOf(b.medida));
        return `<tr class="lnk" data-p="${x.id}"><td style="padding-left:22px"><b>${ab ? '▾' : '▸'} ${esc(nome(x.id))}</b></td><td class="small">${esc(TIPO_TXT[produto(x.id)?.tipo] || '')}</td><td style="text-align:right"><b>${lv(x)}</b>${FE.sr && x.sr ? ` <span class="small muted">(${x.sr} no showroom)</span>` : ''}</td><td style="text-align:right">${x.res || '–'}</td><td style="text-align:right">${x.caminho || '–'}</td><td>${x.id ? `<a href="#produto/${x.id}" class="small">ficha do produto ›</a>` : ''}</td></tr>
        ${ab ? ms.map(m => `<tr class="sub" style="background:#fafbfd"><td style="padding-left:34px">${esc(medidaTxt(m.medida) || 'único')}${m.tecido ? ' · ' + esc(m.tecido) : ''}</td><td class="small">${m.series.map(ser).join(' · ')}${FE.sr && m.sr.length ? (m.series.length ? '<br>' : '') + '🛏️ showroom: ' + m.sr.map(ser).join(' · ') : ''}</td>
          <td style="text-align:right"><b style="${m.saldo < 0 ? 'color:#c0392b' : ''}">${FE.sr ? lvm(m) : m.saldo}</b>${FE.sr && m.sr.length ? `<br><span class="small muted">depósito ${m.saldo} · showroom ${m.sr.length}</span>` : ''}</td><td colspan="2">${m.res.map(resv).join('')}${m.caminho.map(cam).join('')}${!m.res.length && !m.caminho.length ? '<span class="small muted">–</span>' : ''}</td>
          <td><button class="btn sec peq" data-h="${x.id}|${esc(m.medida)}|${esc(m.tecido)}">Histórico / acertar</button>${m.saldo > 0 ? ` <button class="btn sec peq" data-sr="${x.id}|${esc(m.medida)}|${esc(m.tecido)}" title="Tirar 1 peça do depósito e pôr no showroom">→ Showroom</button>` : ''}</td></tr>`).join('') : ''}`; }).join('')); }).join('')}</table>
      <div class="row" style="margin-top:10px;justify-content:flex-end"><span>Peças na loja: <b>${pecas}</b> livres${pecasRes ? ` + <b>${pecasRes}</b> vendidas esperando entrega` : ''}</span></div>
      <p class="small muted" style="margin-top:6px">Clique no produto para ver as medidas. Para lançar o estoque inicial ou depois de uma contagem, marque "Mostrar todos os produtos" e use <b>Histórico / acertar</b>.</p>` : '<div class="vazio">Nada no estoque ainda. Ele enche com a entrada das notas (Compras → Entrada de nota). Para lançar o estoque que já está na loja, marque "Mostrar todos os produtos".</div>';
    if (showroom.length && (FE.f === 'tudo' || FE.f === 'showroom')) { const hoje = hojeISO(); $('#eCorpo').insertAdjacentHTML('beforeend', `<h2 style="margin-top:18px">🛏️ Showroom <span class="muted small">(${showroom.length} peça${showroom.length > 1 ? 's' : ''} exposta${showroom.length > 1 ? 's' : ''}, fora do estoque de venda)</span></h2>
      <table class="t"><tr><th>Peça</th><th>Na loja desde</th><th>Oferta a partir de</th><th></th></tr>${[...showroom].sort((a, b) => (produto(b.produto_id)?.tipo === 'colchao') - (produto(a.produto_id)?.tipo === 'colchao')).map(u => { const col = produto(u.produto_id)?.tipo === 'colchao'; // oferta é só para colchão
        const of = col ? (u.oferta_em || (u.chegou_loja ? somaMeses(u.chegou_loja, MESES_SHOWROOM) : null)) : null;
        return `<tr><td>${u.foto_url ? `<a href="${esc(u.foto_url)}" target="_blank" rel="noopener">📷</a> ` : ''}<b>${esc(nome(u.produto_id))}</b> ${esc(medidaTxt(u.medida) || '')}${u.serie ? `<br><span class="small">série ${esc(u.serie)}</span>` : ''}${u.abrir_ate ? `<br><span class="small">abrir até ${fmtData(u.abrir_ate)}</span>` : ''}</td><td>${u.chegou_loja ? fmtData(u.chegou_loja) : '–'}</td>
          <td>${!col ? '<span class="small muted">sem oferta</span>' : `${of ? (of <= hoje ? '<b style="color:#2e7d32">já pode</b>' : fmtData(of)) : '–'} <button class="btn lnk peq" data-ofe="${u.id}" data-ofv="${esc(of || '')}" title="Mudar a data da oferta">✏️</button>`}</td><td>${u.liberado_em ? `<span class="estq ok" title="Em oferta desde ${fmtData(u.liberado_em)}">🏷️ Em oferta</span> <button class="btn lnk peq" data-tira="${u.id}" title="Tirar da oferta">tirar</button>` : col ? `<button class="btn sec peq" data-lib="${u.id}">🏷️ Colocar em oferta</button>` : ''}</td></tr>`; }).join('')}</table>`);
      $$('#eCorpo [data-lib]').forEach(b => b.onclick = () => liberarShowroom(Number(b.dataset.lib), telaEstoque));
      $$('#eCorpo [data-tira]').forEach(b => b.onclick = async () => { if (!confirm('Tirar esta peça da oferta? Ela continua no showroom.')) return; const { error } = await sb.from('unidades').update({ liberado_em: null }).eq('id', Number(b.dataset.tira)); if (error) return falhou(error); toast('Peça fora da oferta'); telaEstoque(); });
      $$('#eCorpo [data-ofe]').forEach(b => b.onclick = async () => { const d = await confirmarData('Pode ir para oferta a partir de', 'O sistema calcula pela data de produção (8 meses). Mude aqui quando quiser outra data.', b.dataset.ofv); if (!d) return;
        const { error } = await sb.from('unidades').update({ oferta_em: d }).eq('id', Number(b.dataset.ofe)); if (error) return falhou(error); toast('Data da oferta salva'); telaEstoque(); }); }
    $$('#eCorpo [data-ab]').forEach(b => b.onclick = async e => { e.stopPropagation(); const d = await confirmarData('Abrir até (data da etiqueta do rolled)', '', ''); if (!d) return; const { error } = await sb.from('unidades').update({ abrir_ate: d }).eq('id', Number(b.dataset.ab)); if (error) return falhou(error); toast('Data salva'); telaEstoque(); });
    $$('#eCorpo tr[data-g]').forEach(tr => tr.onclick = () => { const g = tr.dataset.g; FE.fechados.has(g) ? FE.fechados.delete(g) : FE.fechados.add(g); render(); });
    $$('#eCorpo tr[data-p]').forEach(tr => tr.onclick = e => { if (e.target.closest('a')) return; const id = Number(tr.dataset.p); FE.abertos.has(id) ? FE.abertos.delete(id) : FE.abertos.add(id); render(); });
    // mover 1 peça do depósito para o showroom (colchão com série: escolhe a peça; a data vem da etiqueta)
    $$('#eCorpo [data-sr]').forEach(b => b.onclick = async () => { const [pid, md, tc] = b.dataset.sr.split('|'); const x = P[pid].med[md + (tc ? ' · ' + tc : '')];
      const us = x.series || []; let u = us[0] || null;
      if (us.length > 1) { const k = prompt('Qual peça vai para o showroom?\n' + us.map((s, n) => `${n + 1}) série ${s.serie || 's/ nº'}`).join('\n'), '1'); if (!k) return; u = us[Number(k) - 1]; if (!u) return toast('Número inválido', true); }
      const sd = String(u?.serie || ''), dt = `20${sd.slice(4, 6)}-${sd.slice(2, 4)}-${sd.slice(0, 2)}`, ok = /^\d{6}/.test(sd) && /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(dt);
      const d = await confirmarData(`${esc(nome(Number(pid)))} ${esc(medidaTxt(md) || '')} → showroom`, 'Na loja desde (data de produção da etiqueta). A oferta fica para 8 meses depois.', ok ? dt : hojeISO()); if (!d) return;
      const { error } = await sb.rpc('mover_showroom', { p_produto: Number(pid), p_medida: md, p_tecido: tc || '', p_unidade: u ? u.id : null, p_desde: d, quem: S.perfil?.nome || '' }); if (error) return falhou(error);
      toast('Foi para o showroom ✔'); telaEstoque(); });
    $$('#eCorpo [data-h]').forEach(b => b.onclick = () => { const [pid, m, t] = b.dataset.h.split('|'); const x = P[pid].med[m + (t ? ' · ' + t : '')]; historicoEstoque({ ...x, custo: x.custo || custoDe(Number(pid), m)?.custo_tabela || null }, nome(Number(pid))); });
  };
  try { await carregarCustos(); } catch (e) { }
  $('#eQ').oninput = e => { FE.q = e.target.value; render(); buscaSerie(); };
  // garantia: digitou um nº de série → mostra de onde veio (NF, pedido) e para quem foi vendido
  let tSerie; const buscaSerie = () => { clearTimeout(tSerie); const d = String(FE.q || '').replace(/\D/g, ''); const el = $('#eSerie'); if (!el) return;
    if (d.length < 6) { el.innerHTML = ''; return; }
    tSerie = setTimeout(async () => { const { data, error } = await sb.rpc('buscar_serie', { p: d }); if (error) return falhou(error); const l = data || [];
      const loc = { deposito: 'no depósito', showroom: 'no showroom' };
      el.innerHTML = `<div class="card" style="margin-bottom:12px"><h3>🔎 Série ${esc(d)}${l.length ? '' : ' — não achei'}</h3>${l.map(u => `<div style="border-top:1px solid #eee;padding:8px 0">
        <b>${esc(nomeInt(u.produto_id) || '?')} ${esc(medidaTxt(u.medida) || '')}${u.tecido ? ' · ' + esc(u.tecido) : ''}</b> · série <b>${esc(u.serie)}</b>
        <div class="small">${u.nf ? `NF de compra <b>${esc(u.nf)}</b>${u.nf_data ? ' de ' + fmtData(u.nf_data) : ''}${u.fornecedor ? ' · ' + esc(u.fornecedor) : ''}` : '<span style="color:#c0392b">sem NF de compra ligada</span>'}${u.pedido_fabrica ? ' · pedido fábrica ' + esc(u.pedido_fabrica) : ''}${u.pedido_loja ? ' · pedido cliente ' + esc(u.pedido_loja) : ''}</div>
        <div class="small">${u.venda_numero ? `Vendido: <a href="#venda/${u.venda_id}">pedido ${esc(u.venda_numero)} · ${esc(u.cliente || '')}</a>${u.entregue_em ? ' · entregue ' + fmtData(u.entregue_em) : ' · ainda não entregue'}` : 'Livre ' + (loc[u.local] || '')}${u.veio_aberto ? ' · veio aberto' : u.abrir_ate ? ' · abrir até ' + fmtData(u.abrir_ate) : ''}
        ${window.fichaHistSerie ? fichaHistSerie(u) : ''}${u.foto ? ` · <a href="${esc(u.foto)}" target="_blank" rel="noopener">📷 etiqueta</a>` : ''}${u.termo && /^https?:/.test(u.termo) ? ` · <a href="${esc(u.termo)}" target="_blank" rel="noopener">termo</a>` : ''}</div></div>`).join('')}</div>`; }, 400); };
  buscaSerie();
  $('#eT').onchange = e => { FE.todos = e.target.checked; telaEstoque(); };
  $('#eSR').onchange = e => { FE.sr = e.target.checked; render(); };
  $$('#eF .chip').forEach(c => c.onclick = () => { FE.f = c.dataset.f; $$('#eF .chip').forEach(x => x.classList.toggle('on', x === c)); render(); });
  render();
}

async function historicoEstoque(x, nome) {
  let q = sb.from('estoque_mov').select('*, venda_itens(venda_id, vendas(numero, cliente_id, cliente_nome))').eq('produto_id', x.produto_id).eq('medida', x.medida).order('em', { ascending: false }).limit(300);
  q = x.tecido ? q.eq('tecido', x.tecido) : q.or('tecido.is.null,tecido.eq.');
  const { data, error } = await q; if (error) return falhou(error);
  const TIP = { entrada: 'Entrada', venda: 'Venda', ajuste: 'Ajuste', estorno: 'Voltou' };
  const m = document.createElement('div'); m.className = 'modal'; document.body.appendChild(m); m.__fechar = () => m.remove();
  m.innerHTML = `<div class="painel" style="max-width:760px;width:100%">
    <div class="row"><h1 style="margin:0">${esc(nome)}</h1><span class="muted">${esc(medidaTxt(x.medida) || 'único')}${x.tecido ? ' · ' + esc(x.tecido) : ''} · ${x.saldo} na loja</span><span class="sp"></span><button class="x" data-x>×</button></div>
    <table class="t" style="box-shadow:none;margin-top:8px"><tr><th>Data</th><th>Movimento</th><th style="text-align:right">Qtd</th><th style="text-align:right">Custo</th><th>Detalhe</th></tr>
    ${(data || []).map(e => `<tr><td>${fmtData(String(e.em).slice(0, 10))}</td><td>${TIP[e.tipo] || e.tipo}</td><td style="text-align:right"><b style="color:${e.qtd < 0 ? '#c0392b' : '#1e8449'}">${e.qtd > 0 ? '+' : ''}${e.qtd}</b></td><td style="text-align:right">${e.custo_unit ? brl2(e.custo_unit) : ''}</td>
      <td class="small">${e.venda_itens ? `<a href="#venda/${e.venda_itens.venda_id}" data-x>Venda ${e.venda_itens.vendas?.numero}</a> · <a href="#cliente/${e.venda_itens.vendas?.cliente_id}" data-x>${esc(e.venda_itens.vendas?.cliente_nome || '')}</a>` : ''} ${esc(e.obs || '')}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">Sem movimentos.</td></tr>'}</table>
    <div class="card" style="margin-top:12px"><h3>Acertar o saldo (contagem)</h3>
     <div class="row" style="flex-wrap:wrap"><span class="small">Contei</span><input class="in" id="ajQ" inputmode="numeric" value="${x.saldo}" style="width:70px;text-align:center"><span class="small">peças.</span>
      <input class="in" id="ajO" placeholder="Motivo (ex.: contagem de janeiro, avaria, mostruário)" style="flex:1;min-width:220px"><button class="btn peq" id="ajOk">Acertar</button></div>
     <p class="small muted" style="margin-top:6px">Lança a diferença como ajuste, com o custo médio atual. Fica no histórico com o seu nome.</p></div></div>`;
  $$('[data-x]', m).forEach(b => b.onclick = () => m.remove());
  $('#ajOk', m).onclick = async () => {
    const n = parseInt($('#ajQ', m).value), dif = n - x.saldo, obs = $('#ajO', m).value.trim();
    if (isNaN(n) || n < 0) return toast('Digite quantas peças você contou', true);
    if (!dif) return toast('O saldo já é esse');
    if (!obs) return toast('Escreva o motivo do acerto', true);
    if (!confirm(`Acertar ${nome} ${medidaTxt(x.medida) || ''} de ${x.saldo} para ${n} (${dif > 0 ? '+' : ''}${dif})?`)) return;
    const { error } = await sb.from('estoque_mov').insert({ produto_id: x.produto_id, medida: x.medida, tecido: x.tecido || '', qtd: dif, custo_unit: dif > 0 ? x.custo : null, tipo: 'ajuste', obs: `${obs} · ${S.perfil?.nome || ''}`, por: S.perfil?.id || null });
    if (error) return falhou(error); m.remove(); toast('Saldo acertado ✔'); telaEstoque();
  };
}

async function listaNotas() {
  const { data, error } = await sb.from('notas_entrada').select('id, numero, fornecedor, emissao, valor, compra_id, compras(ref_loja, numero_pedido)').order('emissao', { ascending: false }).limit(300);
  if (error) return falhou(error);
  const m = document.createElement('div'); m.className = 'modal'; document.body.appendChild(m); m.__fechar = () => m.remove();
  m.innerHTML = `<div class="painel" style="max-width:760px;width:100%"><div class="row"><h1 style="margin:0">Notas lançadas</h1><span class="sp"></span><button class="x" data-x>×</button></div>
    <table class="t" style="box-shadow:none;margin-top:8px"><tr><th>Nota</th><th>Fornecedor</th><th>Emissão</th><th>Pedido</th><th style="text-align:right">Valor</th></tr>
    ${(data || []).map(n => `<tr class="lnk" data-n="${n.id}"><td><b>${esc(n.numero)}</b></td><td>${esc(n.fornecedor)}</td><td>${fmtData(n.emissao)}</td><td>${n.compras ? esc(n.compras.ref_loja || n.compras.numero_pedido || '') : '<span class="small muted">sem pedido</span>'}</td><td style="text-align:right">${brl2(n.valor)}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">Nenhuma nota lançada.</td></tr>'}</table></div>`;
  $$('[data-x]', m).forEach(b => b.onclick = () => m.remove());
  $$('tr[data-n]', m).forEach(tr => tr.onclick = () => { m.remove(); location.hash = '#nota/' + tr.dataset.n; });
}

// ---------- detalhe da nota: itens do XML, pedido, espelho, contas e etiquetas num lugar só ----------
async function telaNota(id) {
  const { data: n, error } = await sb.from('notas_entrada').select('*, compras(id, ref_loja, numero_pedido, fornecedor, data, espelho_url, pagamento)').eq('id', id).single();
  if (error) return falhou(error);
  const [rp, ru, rci] = await Promise.all([
    sb.from('pagar').select('*').or(`nota_id.eq.${id}${n.compra_id ? ',compra_id.eq.' + n.compra_id : ''}`).order('vencimento'),
    sb.from('unidades').select('*, venda_itens(venda_id, vendas(numero, cliente_nome))').eq('nota_id', id).order('id'),
    sb.from('compra_itens').select('*, venda_itens(venda_id, vendas(numero, cliente_nome))').eq('nota_id', id).order('id')]);
  let X = null; try { X = n.xml ? lerXmlNota(n.xml) : null; } catch (e) { X = null; }
  const pg = rp.data || [], un = ru.data || [], ci = rci.data || [];
  moldura('compras', `<h1>Nota ${esc(n.numero)} · ${esc(n.fornecedor)} <span>${fmtData(n.emissao)} · ${brl2(n.valor)}</span></h1>
   <div class="cols"><div class="colL">
    <div class="card"><h3>Itens da nota</h3>
     ${X ? `<table class="t" style="box-shadow:none"><tr><th>Código</th><th>Descrição</th><th style="text-align:right">Qtd</th><th style="text-align:right">Unitário</th><th style="text-align:right">Total</th></tr>
      ${X.itens.map(i => `<tr><td class="small">${esc(i.cProd)}</td><td>${esc(i.xProd)}</td><td style="text-align:right">${i.qCom}</td><td style="text-align:right">${brl2(i.vUn)}</td><td style="text-align:right">${brl2(i.vProd)}</td></tr>`).join('')}</table>` : '<p class="muted small">XML não guardado.</p>'}
     ${ci.length ? `<h3 style="margin-top:12px">Para onde foi</h3>${ci.map(i => `<div class="small" style="margin-bottom:3px"><b>${esc(i.descricao)}</b> ${esc(medidaTxt(i.medida) || '')} × ${i.qtd} → ${i.venda_itens ? `<a href="#venda/${i.venda_itens.venda_id}">venda ${i.venda_itens.vendas?.numero} · ${esc(i.venda_itens.vendas?.cliente_nome || '')}</a>` : 'estoque da loja'} · custo ${brl2(i.custo_real)}</div>`).join('')}` : ''}
    </div>
    ${un.length ? `<div class="card"><h3>Etiquetas (nº de série)</h3>${un.map(u => `<div class="row" style="margin-bottom:5px"><span class="sp">${esc(nomeInt(u.produto_id) || '')} ${esc(medidaTxt(u.medida) || '')} · <b>${esc(u.serie || 'sem nº')}</b>${u.venda_itens ? ` · <a href="#venda/${u.venda_itens.venda_id}">venda ${u.venda_itens.vendas?.numero}</a>` : ' · na loja'}</span>${u.foto_url ? `<a class="btn sec peq" href="${esc(u.foto_url)}" target="_blank" rel="noopener">📷 Foto</a>` : ''}</div>`).join('')}</div>` : ''}
   </div><div class="colR">
    <div class="card"><h3>Documentos</h3>
     <div class="row" style="flex-wrap:wrap;gap:6px">${n.xml ? '<button class="btn sec peq" id="nXml">⬇ XML da nota</button>' : ''}
      ${n.compras ? `<a class="btn sec peq" href="#compra/${n.compras.id}">🧾 Pedido ${esc(n.compras.ref_loja || n.compras.numero_pedido || '')}</a>` : '<span class="small muted">Entrou sem pedido</span>'}
      ${n.compras?.espelho_url ? `<a class="btn sec peq" href="${esc(n.compras.espelho_url)}" target="_blank" rel="noopener">📄 Espelho da fábrica</a>` : ''}</div>
     <p class="small muted" style="margin-top:8px">Chave: ${esc(n.chave || '')}</p></div>
    <div class="card"><h3>Contas a pagar</h3>
     ${pg.map(p => `<div class="row" style="margin-bottom:5px"><span class="sp">${fmtData(p.vencimento)} · <b>${esc(p.fornecedor)}</b>${p.de > 1 ? ` ${p.parcela}/${p.de}` : ''} · ${brl2(p.valor)}</span>${p.pago_em ? `<span class="vtag v">Pago ${fmtDataCurta(p.pago_em)}</span>` : '<span class="vtag a">A pagar</span>'}</div>`).join('') || '<p class="muted small">Sem contas.</p>'}
    </div>
   </div></div>`);
  const bx = $('#nXml'); if (bx) bx.onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([n.xml], { type: 'text/xml' })); a.download = `NF ${n.numero} ${n.fornecedor}.xml`; a.click(); };
}
