// ===== Restonic Rio Preto – Relatórios de vendas e compras (parte comercial; lucro e contas ficam no DRE) =====
const FREL = { per: 'mes', de: '', ate: '', mes: '' };
const REL_PER = [['mes', 'Este mês'], ['ano', 'Este ano'], ['12m', 'Últimos 12 meses'], ['livre', 'Escolher datas']];
const REL_FORMA = { cartao: 'Cartão', pix: 'Pix', a_prazo: 'A prazo', dinheiro: 'Dinheiro', varios: 'Vários' };

const relMes = (iso, n) => { const d = new Date(iso.slice(0, 7) + '-01T12:00:00'); d.setMonth(d.getMonth() + n); return d.toISOString().slice(0, 10); };
const relFimMes = iso => { const d = new Date(relMes(iso, 1) + 'T12:00:00'); d.setDate(0); return d.toISOString().slice(0, 10); };
const relDias = (a, b) => Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 864e5);
const relSomaDias = (iso, n) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };

function relPeriodo() {
  const h = hojeISO();
  if (FREL.per === 'mes') return [h.slice(0, 8) + '01', h];
  // mês clicado no gráfico
  if (FREL.per === 'mesx' && FREL.mes) { const i = FREL.mes + '-01', f = relFimMes(i); return [i, f > h ? h : f]; }
  if (FREL.per === 'ano') return [h.slice(0, 4) + '-01-01', h];
  if (FREL.per === '12m') return [relMes(h, -11), h];
  return [FREL.de || h.slice(0, 8) + '01', FREL.ate || h];
}
// período anterior de mesmo tamanho (mês contra mês, ano contra o mesmo trecho do ano passado)
function relAnterior(de, ate) {
  if (FREL.per === 'mes' || FREL.per === 'mesx') { const i = relMes(de, -1); return [i, ate === relFimMes(de) ? relFimMes(i) : relSomaDias(i, relDias(de, ate))]; }
  if (FREL.per === 'ano') return [String(Number(de.slice(0, 4)) - 1) + de.slice(4), String(Number(ate.slice(0, 4)) - 1) + ate.slice(4)];
  const n = relDias(de, ate) + 1; return [relSomaDias(de, -n), relSomaDias(de, -1)];
}

// planilha (abre no Excel): separador ; e acentos certos
function relBaixar(nome, linhas) {
  const csv = '﻿' + linhas.map(l => l.map(c => { const s = typeof c === 'number' ? String(c).replace('.', ',') : String(c ?? ''); return /[;"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(';')).join('\r\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = nome + '.csv'; document.body.appendChild(a); a.click(); a.remove();
}

async function telaRelatorios() {
  const [de, ate] = relPeriodo(), [pde, pate] = relAnterior(de, ate);
  moldura('rel', `<h1>Relatórios <span>vendas e compras</span></h1>
    <div class="filtros"><div class="chips" id="rPer">${REL_PER.map(([v, t]) => `<span class="chip ${FREL.per === v ? 'on' : ''}" data-v="${v}">${t}</span>`).join('')}</div>
      ${FREL.per === 'livre' ? `<input type="date" class="in" id="rDe" value="${de}" style="width:auto"> até <input type="date" class="in" id="rAte" value="${ate}" style="width:auto">` : ''}
      <span class="small muted">${fmtData(de)} a ${fmtData(ate)} · comparado com ${fmtData(pde)} a ${fmtData(pate)}</span></div>
    <div id="rFech"></div><div id="rCorpo"><p class="muted">Carregando…</p></div>`);
  if (typeof cardFechamento === 'function') cardFechamento($('#rFech'));
  $$('#rPer .chip').forEach(c => c.onclick = () => { FREL.per = c.dataset.v; if (FREL.per === 'livre') { FREL.de = de; FREL.ate = ate; } telaRelatorios(); });
  if ($('#rDe')) { $('#rDe').onchange = e => { FREL.de = e.target.value; telaRelatorios(); }; $('#rAte').onchange = e => { FREL.ate = e.target.value; telaRelatorios(); }; }

  // o gráfico fica sempre nos 12 meses até hoje quando o mês vem de um clique nele
  const fim12 = FREL.per === 'mesx' ? hojeISO() : ate, ini12 = relMes(fim12, -11), desde = [pde, ini12, de].sort()[0];
  const [rv, ro, rc, ra, rq] = await Promise.all([
    sb.from('vendas').select('id, numero, data, valor_total, forma, arquiteto_id, venda_itens(produto_id, tipo, descricao, medida, qtd, valor, custo_unit, devolvido_em)').gte('data', desde).lte('data', fim12 > ate ? fim12 : ate).limit(5000),
    sb.from('orcamentos').select('id, data, status').gte('data', de).lte('data', ate).limit(5000),
    sb.from('compras').select('id, fornecedor, data, numero_pedido, compra_itens(qtd, custo_nota, custo_real, chegou_em, venda_item_id)').gte('data', pde < de ? pde : de).lte('data', ate).limit(5000),
    sb.from('compra_itens').select('qtd, custo_nota, custo_real, descricao, compras!inner(fornecedor, data, numero_pedido)').is('chegou_em', null).is('cancelado_em', null).limit(5000),
    sb.from('arquitetos').select('id, nome')]);
  for (const r of [rv, ro, rc, ra]) if (r.error) return falhou(r.error);
  const V = rv.data || [], dentro = (d, a, b) => d >= a && d <= b;
  const vP = V.filter(v => dentro(v.data, de, ate)), vA = V.filter(v => dentro(v.data, pde, pate));
  const vivos = v => (v.venda_itens || []).filter(i => !i.devolvido_em);
  const resumo = l => { let fat = 0, rec = 0, cus = 0, semC = 0;
    l.forEach(v => { fat += Number(v.valor_total || 0); vivos(v).forEach(i => { rec += Number(i.valor || 0); if (i.custo_unit == null) semC++; else cus += Number(i.custo_unit) * Number(i.qtd || 1); }); });
    return { fat, n: l.length, tk: l.length ? fat / l.length : 0, mg: rec - cus, mgp: rec ? (rec - cus) / rec * 100 : 0, semC }; };
  const R = resumo(vP), A = resumo(vA);
  const delta = (a, b) => { if (!b) return '<span class="small muted">—</span>'; const p = (a - b) / Math.abs(b) * 100;
    return `<span class="small" style="color:${p >= 0 ? '#2e7d4f' : '#c0392b'};font-weight:600">${p >= 0 ? '▲' : '▼'} ${Math.abs(p).toFixed(0)}%</span>`; };
  const kpi = (t, v, d, sub) => `<div class="card" style="margin:0;padding:14px 16px"><div class="small muted">${t}</div><div style="font-size:24px;font-weight:700;margin:2px 0">${v}</div>${d}${sub ? `<div class="small muted">${sub}</div>` : ''}</div>`;
  const barras = (l, fmt) => { const mx = Math.max(1, ...l.map(x => x[1]));
    return l.map(([t, v, extra]) => `<div style="display:grid;grid-template-columns:minmax(90px,38%) 1fr auto;gap:8px;align-items:center;margin:5px 0">
      <span class="small" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${esc(t)}">${esc(t)}</span>
      <div style="background:#eef1f4;border-radius:4px;height:14px"><div style="width:${Math.max(2, v / mx * 100)}%;height:14px;border-radius:4px;background:var(--marca,#89A2C4)"></div></div>
      <span class="small" style="white-space:nowrap;text-align:right"><b>${fmt(v)}</b>${extra ? ' · ' + extra : ''}</span></div>`).join('') || '<p class="small muted">Nada no período.</p>'; };
  const bloco = (id, titulo, corpo, nota) => `<div class="card" style="margin:0"><div class="row"><h3 style="margin:0" class="sp">${titulo}</h3><button class="btn lnk peq" data-csv="${id}" title="Baixar para abrir no Excel">⬇ Excel</button></div>${nota ? `<p class="small muted" style="margin:2px 0 6px">${nota}</p>` : ''}${corpo}</div>`;
  const CSV = {};

  // ---- vendas mês a mês (12 meses até o fim do período)
  const meses = Array.from({ length: 12 }, (_, k) => relMes(ini12, k).slice(0, 7));
  const porMes = meses.map(m => { const l = V.filter(v => v.data.slice(0, 7) === m); return [m, l.reduce((s, v) => s + Number(v.valor_total || 0), 0), l.length]; });
  const nomeMes = m => ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'][Number(m.slice(5)) - 1] + '/' + m.slice(2, 4);
  const mxM = Math.max(1, ...porMes.map(x => x[1]));
  const grafMes = `<div style="display:flex;align-items:flex-end;gap:6px;height:170px;margin-top:8px">${porMes.map(([m, v, n]) => `<div data-mes="${m}" style="flex:1;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;height:100%;cursor:pointer" title="${nomeMes(m)}: ${brl(v)} em ${n} vendas · clique para ver este mês">
      <span style="font-size:10px;color:#63666A;white-space:nowrap">${v ? (v / 1000).toFixed(0) + 'k' : ''}</span>
      <div style="width:100%;height:${v / mxM * 130}px;min-height:${v ? 2 : 0}px;background:${m >= de.slice(0, 7) && m <= ate.slice(0, 7) ? 'var(--azul,#4E6282)' : 'var(--marca,#89A2C4)'};border-radius:4px 4px 0 0"></div>
      <span style="font-size:10px;color:#63666A;margin-top:3px">${nomeMes(m)}</span></div>`).join('')}</div>`;
  CSV.mes = [['Mês', 'Faturamento', 'Vendas'], ...porMes.map(([m, v, n]) => [nomeMes(m), v, n])];

  // ---- o que mais vende
  const itens = vP.flatMap(v => vivos(v).map(i => ({ ...i, p: produto(i.produto_id) })));
  const agrupa = (l, chave) => { const g = {}; l.forEach(i => { const k = chave(i); if (!k) return; g[k] = g[k] || [k, 0, 0]; g[k][1] += Number(i.valor || 0); g[k][2] += Number(i.qtd || 1); }); return Object.values(g).sort((a, b) => b[1] - a[1]); };
  const nomeP = i => i.p?.nome || i.descricao || 'Sem cadastro';
  const colch = agrupa(itens.filter(i => (i.tipo || i.p?.tipo) === 'colchao'), nomeP);
  const bases = agrupa(itens.filter(i => (i.tipo || i.p?.tipo) === 'base'), i => i.p?.fornecedor || 'Sem cadastro');
  const aces = agrupa(itens.filter(i => (i.tipo || i.p?.tipo) === 'acessorio'), nomeP);
  const medidas = agrupa(itens.filter(i => (i.tipo || i.p?.tipo) === 'colchao'), i => medidaTxt(i.medida) || i.medida || 'Sem medida').sort((a, b) => b[2] - a[2]);
  const lin = l => l.map(([t, v, q]) => [t, v, q + (q > 1 ? ' un.' : ' un.')]);
  CSV.colch = [['Colchão', 'Valor vendido', 'Unidades'], ...colch.map(x => [x[0], x[1], x[2]])];
  CSV.bases = [['Fornecedor', 'Valor vendido', 'Unidades'], ...bases.map(x => [x[0], x[1], x[2]])];
  CSV.aces = [['Acessório', 'Valor vendido', 'Unidades'], ...aces.map(x => [x[0], x[1], x[2]])];
  CSV.med = [['Medida', 'Unidades', 'Valor vendido'], ...medidas.map(x => [x[0], x[2], x[1]])];

  // ---- pagamento e arquitetos
  const formas = {}; vP.forEach(v => { const k = REL_FORMA[v.forma] || v.forma || 'Não informado'; formas[k] = formas[k] || [k, 0, 0]; formas[k][1] += Number(v.valor_total || 0); formas[k][2]++; });
  const fl = Object.values(formas).sort((a, b) => b[1] - a[1]);
  CSV.forma = [['Forma', 'Valor', 'Vendas'], ...fl];
  const arqN = {}; (rq.data || []).forEach(a => arqN[a.id] = a.nome);
  const arqs = {}; vP.filter(v => v.arquiteto_id).forEach(v => { const k = arqN[v.arquiteto_id] || 'Arquiteto ' + v.arquiteto_id; arqs[k] = arqs[k] || [k, 0, 0]; arqs[k][1] += Number(v.valor_total || 0); arqs[k][2]++; });
  const al = Object.values(arqs).sort((a, b) => b[1] - a[1]);
  CSV.arq = [['Arquiteto', 'Valor', 'Vendas'], ...al];

  // ---- funil dos orçamentos feitos no período
  const O = ro.data || [], cont = s => O.filter(o => o.status === s).length;
  const fun = [['Orçamentos feitos', O.length], ['Viraram venda', cont('Venda Efetuada')], ['Em aberto (pesquisando)', cont('Pesquisando')], ['Adiaram', cont('Adiou')], ['Perdemos para a concorrência', cont('Concorrência')], ['Sem resposta', cont('Sem resposta')]];
  const conv = O.length ? cont('Venda Efetuada') / O.length * 100 : 0;
  CSV.funil = [['Etapa', 'Quantidade'], ...fun, ['Conversão (%)', Number(conv.toFixed(1))]];

  // ---- compras
  const forn = f => ['Orbhes', 'Ultraflex'].includes(f) ? 'Orbhes / UltraFlex' : (f || 'Sem fornecedor');
  const custoCi = i => Number(i.qtd || 1) * Number(i.custo_real ?? i.custo_nota ?? 0);
  const C = (rc.data || []).filter(c => dentro(c.data, de, ate)), CA = (rc.data || []).filter(c => dentro(c.data, pde, pate));
  const totC = l => l.reduce((s, c) => s + (c.compra_itens || []).reduce((t, i) => t + custoCi(i), 0), 0);
  const cf = {}; C.forEach(c => { const k = forn(c.fornecedor); cf[k] = cf[k] || [k, 0, 0]; cf[k][1] += (c.compra_itens || []).reduce((t, i) => t + custoCi(i), 0); cf[k][2]++; });
  const cfl = Object.values(cf).sort((a, b) => b[1] - a[1]);
  let paraVenda = 0, paraEst = 0; C.forEach(c => (c.compra_itens || []).forEach(i => { if (i.venda_item_id) paraVenda += custoCi(i); else paraEst += custoCi(i); }));
  const pz = {}; C.forEach(c => { const ch = (c.compra_itens || []).map(i => i.chegou_em).filter(Boolean); if (!ch.length) return; const d = relDias(c.data, ch.sort().pop()); if (d < 0) return; const k = forn(c.fornecedor); pz[k] = pz[k] || [k, 0, 0]; pz[k][1] += d; pz[k][2]++; });
  const pzl = Object.values(pz).map(([k, s, n]) => [k, s / n, n]).sort((a, b) => b[1] - a[1]);
  const ac = {}; (ra.data || []).forEach(i => { const k = forn(i.compras?.fornecedor); ac[k] = ac[k] || [k, 0, 0]; ac[k][1] += custoCi(i); ac[k][2] += Number(i.qtd || 1); });
  const acl = Object.values(ac).sort((a, b) => b[1] - a[1]);
  CSV.cforn = [['Fornecedor', 'Valor comprado', 'Pedidos'], ...cfl];
  CSV.cdest = [['Destino', 'Valor comprado'], ['Para vendas feitas', paraVenda], ['Para o estoque', paraEst]];
  CSV.prazo = [['Fornecedor', 'Dias em média (pedido até chegar)', 'Pedidos'], ...pzl.map(([k, d, n]) => [k, Number(d.toFixed(1)), n])];
  CSV.chegar = [['Fornecedor', 'Valor a chegar', 'Unidades'], ...acl];

  const grid = 'display:grid;grid-template-columns:repeat(auto-fit,minmax(330px,1fr));gap:14px;margin-bottom:14px';
  $('#rCorpo').innerHTML = `
    <h2>Vendas</h2>
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:14px;margin-bottom:14px">
      ${kpi('Faturamento', brl(R.fat), delta(R.fat, A.fat), 'antes: ' + brl(A.fat))}
      ${kpi('Vendas', R.n, delta(R.n, A.n), 'antes: ' + A.n)}
      ${kpi('Ticket médio', brl(R.tk), delta(R.tk, A.tk), 'antes: ' + brl(A.tk))}
      ${kpi('Margem bruta', brl(R.mg), delta(R.mg, A.mg), R.mgp.toFixed(0) + '% sobre o vendido' + (R.semC ? ` · ⚠️ ${R.semC} ${R.semC > 1 ? 'itens' : 'item'} sem custo` : ''))}
    </div>
    <div style="${grid}">${bloco('mes', 'Mês a mês (12 meses)', grafMes, 'Clique numa coluna para ver os números daquele mês. Em azul escuro, o período escolhido.')}</div>
    <div style="${grid}">
      ${bloco('colch', 'Colchões mais vendidos', barras(lin(colch.slice(0, 10)), brl))}
      ${bloco('bases', 'Bases e camas por fornecedor', barras(lin(bases), brl))}
      ${bloco('aces', 'Acessórios mais vendidos', barras(lin(aces.slice(0, 10)), brl))}
      ${bloco('med', 'Colchões por medida', barras(medidas.map(([t, v, q]) => [t, q, brl(v)]), q => q + ' un.'))}
      ${bloco('forma', 'Forma de pagamento', barras(fl.map(([t, v, n]) => [t, v, n + (n > 1 ? ' vendas' : ' venda')]), brl))}
      ${bloco('arq', 'Indicação de arquitetos', barras(al.map(([t, v, n]) => [t, v, n + (n > 1 ? ' vendas' : ' venda')]), brl), al.length ? `${al.reduce((s, x) => s + x[2], 0)} de ${R.n} vendas vieram de arquiteto.` : '')}
      ${bloco('funil', 'Orçamentos → vendas', barras(fun.map(([t, n]) => [t, n]), n => String(n)), O.length ? `<b>${conv.toFixed(0)}%</b> dos orçamentos feitos no período já viraram venda.` : '')}
    </div>
    <h2>Compras</h2>
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:14px;margin-bottom:14px">
      ${kpi('Total comprado', brl(totC(C)), delta(totC(C), totC(CA)), 'antes: ' + brl(totC(CA)))}
      ${kpi('Pedidos feitos', C.length, delta(C.length, CA.length), 'antes: ' + CA.length)}
      ${kpi('A chegar (hoje)', brl(acl.reduce((s, x) => s + x[1], 0)), '', acl.reduce((s, x) => s + x[2], 0) + ' unidades já pedidas')}
    </div>
    <div style="${grid}">
      ${bloco('cforn', 'Comprado por fornecedor', barras(cfl.map(([t, v, n]) => [t, v, n + (n > 1 ? ' pedidos' : ' pedido')]), brl))}
      ${bloco('cdest', 'Para venda ou para estoque', barras([['Para vendas feitas', paraVenda], ['Para o estoque', paraEst]].filter(x => x[1]), brl))}
      ${bloco('prazo', 'Prazo médio de entrega', barras(pzl.map(([t, d, n]) => [t, d, n + (n > 1 ? ' pedidos' : ' pedido')]), d => d.toFixed(0) + ' dias'), 'Do dia do pedido até a chegada na loja, nos pedidos do período que já chegaram.')}
      ${bloco('chegar', 'A chegar por fornecedor', barras(acl.map(([t, v, q]) => [t, v, q + ' un.']), brl), 'Tudo o que já foi pedido e ainda não chegou, de qualquer data.')}
    </div>`;
  const nomeArq = { mes: 'Vendas mês a mês', colch: 'Colchões mais vendidos', bases: 'Bases por fornecedor', aces: 'Acessórios mais vendidos', med: 'Colchões por medida', forma: 'Forma de pagamento', arq: 'Arquitetos', funil: 'Orçamentos e vendas', cforn: 'Compras por fornecedor', cdest: 'Compras por destino', prazo: 'Prazo de entrega', chegar: 'A chegar' };
  $$('[data-mes]').forEach(b => b.onclick = () => { const m = b.dataset.mes; if (m === hojeISO().slice(0, 7)) FREL.per = 'mes'; else { FREL.per = 'mesx'; FREL.mes = m; } telaRelatorios(); });
  $$('[data-csv]').forEach(b => b.onclick = () => relBaixar(`${nomeArq[b.dataset.csv]} ${de} a ${ate}`, CSV[b.dataset.csv]));
}
