// ===== Restonic Rio Preto – Hoje por grupos (Financeiro, Oportunidades, Pedidos, Pós-venda, Estoque) e Contas a receber =====
const HJ = { abertos: new Set() };
(function () { const s = document.createElement('style'); s.textContent = `
.hg{background:#fff;border-radius:12px;box-shadow:0 1px 3px #0001;margin-bottom:10px;overflow:hidden}
.hg-h{display:flex;align-items:center;gap:10px;padding:14px 16px;cursor:pointer;font-weight:700;font-size:16px}
.hg-h .seta{margin-left:auto;color:var(--cinza);font-size:13px}
.bol{display:inline-block;min-width:24px;padding:2px 8px;border-radius:12px;background:#c9cfdc;color:#fff;font-size:12.5px;font-weight:800;text-align:center}
.bol.r{background:var(--verm)}.bol.z{background:#e6e9f0;color:var(--cinza)}
.hg-b{padding:0 12px 12px}
.hs{border-top:1px solid #eef0f5;padding-top:8px;margin-top:4px}
.hs-h{display:flex;align-items:center;gap:8px;padding:6px 4px;cursor:pointer;font-weight:600}
.hs-h .seta{margin-left:auto;color:var(--cinza);font-size:12px}
.hs-l{padding:4px 0 6px}
.hs-l .vazio{padding:8px}
.hs-prox{opacity:.65}` ; document.head.appendChild(s); })();

const bolinha = (n, verm) => `<span class="bol ${n ? (verm ? 'r' : '') : 'z'}">${n}</span>`;
const linhaT = (tg, cls, tit, sub, botoes) => `<div class="tarefa"><span class="tg ${cls}">${tg}</span><div class="info"><b>${tit}</b><small>${sub}</small></div>${botoes || ''}</div>`;

async function telaHoje() {
  moldura('hoje', '<h1>Hoje <span id="dt"></span></h1><div id="corpo" class="muted">Carregando…</div>');
  $('#dt').textContent = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' });
  const hoje = hojeISO(), em3 = somaDias(hoje, 3), amanha = somaDias(hoje, 1), ontem = somaDias(hoje, -1), d2 = somaDias(hoje, -2);
  const [ro, rp, rr, rv] = await Promise.all([
    sb.from('orcamentos').select('*').not('status', 'in', '("Venda Efetuada","Desistência")').order('numero'),
    sb.from('pagar').select('*').is('pago_em', null).lte('vencimento', em3).order('vencimento').limit(1000),
    sb.from('receber').select('*, vendas(id, numero, cliente_nome, telefone)').is('recebido_em', null).lte('vencimento', em3).order('vencimento').limit(1000),
    sb.from('vendas').select('id, numero, cliente_nome, data, entrega_prevista, entregue_em, venda_itens(origem, chegou_em, entregue_em, devolvido_em, descricao, triangulada)').is('entregue_em', null).limit(1000)]);
  if (ro.error) return falhou(ro.error);
  const G = [];  // grupos: { k, t, subs: [{ k, t, n, verm, html, depois, prox }] }

  // ---------- Financeiro ----------
  const pg = rp.data || [], rc = rr.data || [];
  const pgHoje = pg.filter(p => p.vencimento <= hoje), pgProx = pg.filter(p => p.vencimento > hoje);
  const rcHoje = rc.filter(r => r.vencimento <= hoje), rcProx = rc.filter(r => r.vencimento > hoje);
  const cPg = p => linhaT(p.vencimento < hoje ? 'ATRASADA' : p.vencimento === hoje ? 'HOJE' : fmtDataCurta(p.vencimento), p.vencimento < hoje ? 'atr' : p.vencimento === hoje ? 'hj' : 'pr',
    `${esc(p.fornecedor)} · ${brl2(p.valor)}`, `${esc(p.descricao || p.categoria || '')} · vence ${fmtData(p.vencimento)}`, `${p.linha_digitavel ? `<button class="btn sec peq" data-cblin="${esc(p.linha_digitavel)}">▥ Código de barras</button> <button class="btn sec peq" data-cplin="${esc(p.linha_digitavel)}">📋 Copiar linha</button> ` : ''}${p.boleto_url ? `<button class="btn lnk peq" data-bolver="${esc(p.boleto_url)}">📄 Boleto</button> ` : ''}<button class="btn sec peq" data-pg="${p.id}">✔ Paguei</button>`);
  const cRc = r => linhaT(r.vencimento < hoje ? 'ATRASADA' : r.vencimento === hoje ? 'HOJE' : fmtDataCurta(r.vencimento), r.vencimento < hoje ? 'atr' : r.vencimento === hoje ? 'hj' : 'pr',
    `${esc(r.vendas?.cliente_nome || '')} · ${brl2(r.valor)}`, `pedido ${r.vendas?.numero || ''} · parcela ${r.parcela} · vence ${fmtData(r.vencimento)}`,
    `${r.vendas?.telefone ? `<button class="btn wa peq" data-cob="${r.id}">💬 Cobrar</button>` : ''}<button class="btn sec peq" data-rec="${r.id}">✔ Recebi</button><a class="btn lnk peq" href="#venda/${r.venda_id}">Abrir</a>`);
  G.push({ k: 'fin', t: '💰 Financeiro', subs: [
    { k: 'pagar', t: 'Contas a pagar', n: pgHoje.length, verm: pgHoje.some(p => p.vencimento < hoje), html: pgHoje.map(cPg).join(''), prox: pgProx.map(cPg).join(''), link: '#pagar' },
    { k: 'receber', t: 'Contas a receber', n: rcHoje.length, verm: rcHoje.some(r => r.vencimento < hoje), html: rcHoje.map(cRc).join(''), prox: rcProx.map(cRc).join(''), link: '#receber' }] });

  // ---------- Oportunidades ----------
  const orcs = ro.data || [];
  const itens = orcs.map(o => ({ o, p: proximoPasso(o) })).filter(x => x.p.tipo !== 'fechado');
  // Saudáveis = sequência de toques (2º ao 5º). Repescagem (linha separada) = Adiou, Concorrência e quem já teve os 5 toques.
  const repesca = x => x.p.tipo === 'adiou' || x.p.tipo === 'reeng' || x.p.tipo === 'decidir';
  // régua de 30 dias: orçamento com mais de 30 dias que não chegou ao 5º toque sai dos saudáveis
  const lim30 = somaDias(hoje, -30), velho = x => x.p.tipo === 'toque' && (x.o.data || '') < lim30;
  const parou = itens.filter(x => velho(x) && x.p.quando <= hoje).sort((a, b) => (a.o.data || '').localeCompare(b.o.data || ''));
  const atras = itens.filter(x => !repesca(x) && !velho(x) && x.p.quando < hoje);
  const deHoje = itens.filter(x => !repesca(x) && !velho(x) && x.p.quando === hoje);
  const resp = itens.filter(x => repesca(x) && x.p.quando <= hoje).sort((a, b) => (a.p.quando || '').localeCompare(b.p.quando || ''));
  const tgR = x => x.p.tipo === 'adiou' ? 'ADIOU' : x.p.tipo === 'reeng' ? 'CONCORRÊNCIA' : '5 TOQUES';
  const naoEnv = orcs.filter(o => !o.enviado_em && o.data >= '2026-12-18' && o.status === 'Pesquisando');
  // alerta pra chamar (regra do Vitor 30/12): abriu 48h ou mais depois do envio, OU abriu pela 2ª vez.
  // Abrir uma vez dentro de 48h é o normal (ele acabou de receber): aparece na lista, sem alerta.
  // "2ª vez" = outra abertura 30 min ou mais depois da anterior (recarregar a página não conta).
  const voltou = o => !!o.enviado_em && (new Date(o.ultima_visualizacao) - new Date(o.enviado_em)) >= 48 * 3600e3;
  const viram0 = orcs.filter(o => o.ultima_visualizacao && (Date.now() - new Date(o.ultima_visualizacao)) < 48 * 3600e3);
  const nAb = {};
  if (viram0.length) { try { const rvz = await sb.from('visualizacoes').select('orcamento_id, em').in('orcamento_id', viram0.map(o => o.id)).order('em').limit(5000);
    const ult = {}, env = {}; viram0.forEach(o => { env[o.id] = o.enviado_em ? new Date(o.enviado_em).getTime() : 0; }); (rvz.data || []).forEach(v => { const t = new Date(v.em).getTime(); if (t < (env[v.orcamento_id] || 0)) return; if (!ult[v.orcamento_id] || t - ult[v.orcamento_id] >= 30 * 60e3) { nAb[v.orcamento_id] = (nAb[v.orcamento_id] || 0) + 1; ult[v.orcamento_id] = t; } }); } catch (e) { } }
  const aberturas = o => nAb[o.id] || Math.min(o.visualizacoes || 1, 1);
  const alerta = o => voltou(o) || aberturas(o) >= 2;
  const viram = viram0.sort((a, b) => (alerta(b) - alerta(a)) || b.ultima_visualizacao.localeCompare(a.ultima_visualizacao));
  const nVolta = viram.filter(alerta).length;
  const cOp = (x, tg, txt) => { let h = cartaoTarefa(x.o, x.p, tg, txt);
    if (x.p.tipo === 'decidir') h = h.replace('<a class="btn lnk peq"', `<button class="btn sec peq" data-adiar="${x.o.id}">📅 Adiar</button><button class="btn sec peq" data-encerrar="${x.o.id}">✖ Encerrar</button><a class="btn lnk peq"`);
    return h; };
  const cVi = o => linhaT(voltou(o) ? 'VOLTOU A OLHAR' : alerta(o) ? `ABRIU ${aberturas(o)}x` : 'ABRIU', alerta(o) ? 'atr' : 'vi', `${esc(o.cliente_nome)} · nº ${o.numero}`,
    `última vez ${new Date(o.ultima_visualizacao).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })} · ${brl(o.valor_favorita)} · ${voltou(o) ? '<b style="color:#d64545">enviado em ' + new Date(o.enviado_em).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) + ' · chama agora</b>' : alerta(o) ? '<b style="color:#d64545">abriu de novo · chama agora</b>' : 'abriu no prazo normal (até 48h do envio)'}`, `<a class="btn sec peq" href="#orc/${o.id}">Abrir</a>`);
  G.push({ k: 'op', t: '🎯 Oportunidades', subs: [
    { k: 'atras', t: 'Atrasadas', n: atras.length, verm: atras.length > 0, html: atras.map(x => cOp(x, 'atr', 'ATRASADO')).join('') },
    { k: 'hoje', t: 'Pra hoje', n: deHoje.length, html: deHoje.map(x => cOp(x, 'hj', 'HOJE')).join('') },
    { k: 'resp', t: '🔁 Repescagem (adiou, concorrência, 5 toques)', n: 0, extra: resp.length, html: resp.map(x => cOp(x, 'pr', tgR(x))).join('') },
    { k: 'parou', t: '🔁 Repescagem · sem toque final (orçamento +30 dias)', n: 0, extra: parou.length, html: parou.map(x => cOp(x, 'pr', fmtDataCurta(x.o.data))).join('') },
    ...(naoEnv.length ? [{ k: 'naoenv', t: '📤 Orçamentos não enviados', n: naoEnv.length, html: naoEnv.map(o => linhaT('NÃO ENVIADO', 'hj', `${esc(o.cliente_nome)} · nº ${o.numero}`, `feito ${fmtData(o.data)} · ${brl(o.valor_favorita)}`, `<a class="btn sec peq" href="#orc/${o.id}">Abrir e enviar</a>`)).join('') }] : []),
    ...(viram.length ? [{ k: 'viram', t: '👀 Abriram o orçamento (48h)', n: nVolta, verm: nVolta > 0, extra: viram.length, html: viram.map(cVi).join('') }] : [])] });

  // ---------- Pedidos ----------
  let naoComp = []; try { naoComp = await itensNaoComprados(); } catch (e) { }
  let notas = []; try { notas = await notasACaminho(); } catch (e) { }
  // andamento na fábrica (rastreio Orbhes): etapa que mudou e ainda não foi vista
  let fab = []; try { const r = await sb.from('rastreio_hist').select('id, compra_id, em, resumo, anterior, itens, compras(numero_pedido, ref_loja, status, compra_itens(descricao, venda_itens(descricao, vendas(id, numero, cliente_nome, telefone))))').is('visto_em', null).order('em'); fab = (r.data || []).filter(x => x.compras?.status !== 'cancelado'); } catch (e) { } // pedido cancelado sai do andamento
  const sexta = new Date().getDay() === 5 && new Date().getHours() >= 11;
  const vAbertas = (rv.data || []).map(v => ({ ...v, its: (v.venda_itens || []).filter(i => !i.devolvido_em) })).filter(v => v.its.some(i => !i.entregue_em));
  const prontas = vAbertas.filter(v => !v.entrega_prevista && v.its.every(i => i.entregue_em || i.origem !== 'pedido' || i.chegou_em || i.triangulada));
  const progr = vAbertas.filter(v => v.entrega_prevista && v.entrega_prevista <= amanha);
  // entregas já marcadas para os próximos 10 dias (depois de amanhã em diante): só para planejar a semana
  const prox = vAbertas.filter(v => v.entrega_prevista > amanha && v.entrega_prevista <= somaDias(hoje, 10)).sort((a, b) => a.entrega_prevista.localeCompare(b.entrega_prevista));
  const chegouEm = v => v.its.map(i => i.chegou_em || v.data).sort().pop();
  const cNc = i => linhaT((i.vendas?.data || '') <= d2 || sexta ? 'PEDIR' : 'NOVO', (i.vendas?.data || '') <= d2 || sexta ? 'atr' : 'hj', `${esc(i.descricao || '')} ${esc(medidaTxt(i.medida) || '')} × ${i.qtd}`,
    `venda ${i.vendas?.numero || ''} · ${esc(i.vendas?.cliente_nome || '')} · vendido ${fmtData(i.vendas?.data)}${sexta ? ' · sexta: pagar até 13h para entrar na produção' : ''}`, `<a class="btn sec peq" href="#compras">Pedir</a>`);
  const cNf = n => { const p = n.itens.filter(i => (i.recebido || 0) < i.qtd); const velha = (n.faturada_em || n.emissao || '') < somaDias(hoje, -10);
    return linhaT('NF ' + esc(n.numero), velha ? 'atr' : 'pr', `${esc(n.fornecedor)} · faturada ${fmtDataCurta(n.emissao)} · ${brl2(n.valor)}`, p.map(i => `${esc(i.descricao || '')} ${esc(medidaTxt(i.medida) || '')} × ${i.qtd - (i.recebido || 0)}`).join(' · '), `<a class="btn sec peq" href="#chegadas">📷 Chegou</a>`); };
  const cPr = v => { const ch = chegouEm(v), atr = ch < somaDias(hoje, -3);
    return linhaT(atr ? 'MARCAR' : 'PRONTA', atr ? 'atr' : 'hj', `${esc(v.cliente_nome)} · pedido ${v.numero}`, `tudo na loja desde ${fmtData(ch)} · combinar a entrega com o cliente`, `<a class="btn sec peq" href="#venda/${v.id}">Abrir</a>`); };
  const cPg2 = v => linhaT(v.entrega_prevista < hoje ? 'ATRASADA' : v.entrega_prevista === hoje ? 'HOJE' : 'AMANHÃ', v.entrega_prevista < hoje ? 'atr' : 'hj', `${esc(v.cliente_nome)} · pedido ${v.numero}`,
    `entrega ${fmtData(v.entrega_prevista)} · ${v.its.filter(i => !i.entregue_em).map(i => esc(i.descricao) + (i.triangulada && !i.chegou_em ? ' (🚚 fábrica entrega)' : '')).join(', ')}`, `<a class="btn sec peq" href="#venda/${v.id}">Abrir</a>`);
  const cProx = v => { const d = new Date(v.entrega_prevista + 'T12:00:00'), dia = ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB'][d.getDay()];
    const falta = v.its.filter(i => !i.entregue_em && i.origem === 'pedido' && !i.chegou_em && !i.triangulada);
    return linhaT(dia + ' ' + fmtDataCurta(v.entrega_prevista), falta.length ? 'atr' : 'pr', `${esc(v.cliente_nome)} · pedido ${v.numero}`,
      `${v.its.filter(i => !i.entregue_em).map(i => esc(i.descricao) + (i.triangulada && !i.chegou_em ? ' (🚚 fábrica entrega)' : '')).join(', ')}${falta.length ? ` · <b style="color:#c0392b">⏳ ainda não chegou: ${falta.map(i => esc(i.descricao)).join(', ')}</b>` : ' · tudo na loja'}`, `<a class="btn sec peq" href="#venda/${v.id}">Abrir</a>`); };
  const cFab = h => { const vs = vendasDaCompra(h.compras), v = vs[0];
    const tit = v ? `${esc(v.cliente_nome)} · pedido ${v.numero}` : `${esc(h.compras?.ref_loja || 'Loja')} · Orbhes ${esc(h.compras?.numero_pedido || '')}`;
    const its = (h.itens || []).map(i => `${esc(etapaCurta(i.etapa))}${i.dias != null ? ' (' + i.dias + 'd)' : ''}`).join(' · ');
    return linhaT('FÁBRICA', 'hj', tit, `agora: <b>${its}</b>${h.anterior ? ' · antes: ' + esc(h.anterior.split(' · ').map(etapaCurta).join(' · ')) : ''} · ${fmtDataCurta(h.em.slice(0, 10))}`,
      `${v && v.telefone ? `<button class="btn wa peq" data-fabwa="${h.id}">💬 Avisar cliente</button>` : ''}<button class="btn sec peq" data-fabok="${h.id}">✔ Visto</button>${v ? `<a class="btn lnk peq" href="#venda/${v.id}">Abrir</a>` : ''}`); };
  G.push({ k: 'ped', t: '📦 Pedidos', subs: [
    { k: 'pedir', t: 'A pedir à fábrica', n: naoComp.length, verm: naoComp.some(i => (i.vendas?.data || '') <= d2) || (sexta && naoComp.length > 0), html: naoComp.map(cNc).join('') },
    { k: 'cheg', t: 'Chegando da fábrica', n: notas.length, verm: notas.some(n => (n.faturada_em || n.emissao || '') < somaDias(hoje, -10)), html: notas.map(cNf).join(''), depois: el => window.cardsRecebidas && cardsRecebidas(el) },
    ...(fab.length ? [{ k: 'fab', t: '🏭 Andamento na fábrica', n: fab.length, html: fab.map(cFab).join('') }] : []),
    { k: 'prontas', t: 'Prontas, sem data de entrega', n: prontas.length, verm: prontas.some(v => chegouEm(v) < somaDias(hoje, -3)), html: prontas.map(cPr).join('') },
    { k: 'progr', t: 'Programadas pra partir', n: progr.length, verm: progr.some(v => v.entrega_prevista < hoje), html: progr.map(cPg2).join('') },
    ...(prox.length ? [{ k: 'prox', t: '📅 Entregas dos próximos 10 dias', n: 0, extra: prox.length, verm: false, html: prox.map(cProx).join('') }] : [])] });

  // ---------- Pós-venda (usa o mesmo bloco de antes, separado em dois) ----------
  const tmp = document.createElement('div'); try { if (window.posVendaHoje) await posVendaHoje(tmp); } catch (e) { }
  const tarefas = [...tmp.querySelectorAll('.tarefa')];
  let ass = []; try { if (window.assistenciasHoje) ass = await assistenciasHoje(); } catch (e) { }
  const tPar = tarefas.filter(t => t.querySelector('[data-c="parabens_em"]')), tDoc = tarefas.filter(t => t.querySelector('[data-c="docs_em"]'));
  G.push({ k: 'pos', t: '🎁 Pós-venda', subs: [
    { k: 'par', t: 'Pedido + parabéns', n: tPar.length, verm: tPar.some(t => t.querySelector('.tg.atr')), nodes: tPar },
    { k: 'docs', t: 'Documentos e avaliação', n: tDoc.length, verm: tDoc.some(t => t.querySelector('.tg.atr')), nodes: tDoc },
    ...(ass.length ? [{ k: 'ass', t: '🔧 Assistências abertas', n: 0, extra: ass.length, verm: ass.some(a => a.verm), html: ass.map(a => a.html).join('') }] : [])] });

  // ---------- Estoque ----------
  const lim8 = new Date(); lim8.setMonth(lim8.getMonth() - 8); const em60 = somaDias(hoje, 60), em15 = somaDias(hoje, 15);
  const [rsh, rro] = await Promise.all([
    sb.from('unidades').select('id, produto_id, medida, serie, chegou_loja, oferta_em').eq('local', 'showroom').is('venda_item_id', null).is('liberado_em', null).lte('oferta_em', hoje).order('oferta_em'),
    sb.from('unidades').select('id, produto_id, medida, serie, abrir_ate, local').is('venda_item_id', null).not('abrir_ate', 'is', null).lte('abrir_ate', em60).order('abrir_ate')]);
  const sh = rsh.data || [], rol = rro.data || [];
  G.push({ k: 'est', t: '🛏️ Estoque', subs: [
    { k: 'show', t: 'Showroom: já pode ir para oferta', n: sh.length, html: sh.map(u => linhaT('OFERTA', 'pr', `${esc(nomeInt(u.produto_id) || '?')} ${esc(medidaTxt(u.medida) || '')}`, `pode ir para oferta desde ${fmtData(u.oferta_em)}${u.serie ? ' · série ' + esc(u.serie) : ''}`, `<button class="btn sec peq" data-lib="${u.id}">🏷️ Colocar em oferta</button>`)).join('') },
    { k: 'rolled', t: 'Rolled perto da data de abrir', n: rol.length, verm: rol.some(u => u.abrir_ate <= em15), html: rol.map(u => linhaT(u.abrir_ate < hoje ? 'VENCIDO' : 'ATÉ ' + fmtDataCurta(u.abrir_ate), u.abrir_ate <= em15 ? 'atr' : 'hj', `${esc(nomeInt(u.produto_id) || '?')} ${esc(medidaTxt(u.medida) || '')}`, `abrir até ${fmtData(u.abrir_ate)}${u.serie ? ' · série ' + esc(u.serie) : ''}${u.local === 'showroom' ? ' · no showroom' : ''} · priorizar na venda ou desenrolar`)).join('') }] });

  // ---------- desenha ----------
  const corpo = $('#corpo'); corpo.className = ''; corpo.innerHTML = '';
  G.forEach(g => {
    const n = g.subs.reduce((s, x) => s + x.n, 0), verm = g.subs.some(x => x.verm && x.n), ab = HJ.abertos.has(g.k);
    const d = document.createElement('div'); d.className = 'hg';
    d.innerHTML = `<div class="hg-h">${g.t} ${bolinha(n, verm)}<span class="seta">${ab ? '▾' : '▸'}</span></div><div class="hg-b ${ab ? '' : 'hide'}"></div>`;
    const b = d.querySelector('.hg-b');
    g.subs.forEach(s => {
      const k = g.k + '.' + s.k, abS = HJ.abertos.has(k) || (g.subs.length === 1);
      const e = document.createElement('div'); e.className = 'hs';
      e.innerHTML = `<div class="hs-h">${esc(s.t)} ${bolinha(s.extra ?? s.n, s.verm && s.n)}${s.link ? `<a class="small" href="${s.link}" style="margin-left:8px">ver tudo</a>` : ''}<span class="seta">${abS ? '▾' : '▸'}</span></div><div class="hs-l ${abS ? '' : 'hide'}"></div>`;
      const l = e.querySelector('.hs-l');
      if (s.nodes) s.nodes.forEach(x => l.appendChild(x)); else l.innerHTML = s.html || '';
      if (s.prox) l.insertAdjacentHTML('beforeend', `<div class="small muted" style="margin:8px 4px 4px">Próximos 3 dias (não conta na bolinha)</div><div class="hs-prox">${s.prox}</div>`);
      if (!l.children.length && !(s.html || '').trim()) l.innerHTML = '<div class="vazio">Nada por aqui 👍</div>';
      if (s.depois) s.depois(l);
      e.querySelector('.hs-h').onclick = ev => { if (ev.target.closest('a')) return; HJ.abertos.has(k) ? HJ.abertos.delete(k) : HJ.abertos.add(k); l.classList.toggle('hide'); e.querySelector('.hs-h .seta').textContent = l.classList.contains('hide') ? '▸' : '▾'; };
      b.appendChild(e);
    });
    d.querySelector('.hg-h').onclick = () => { HJ.abertos.has(g.k) ? HJ.abertos.delete(g.k) : HJ.abertos.add(g.k); b.classList.toggle('hide'); d.querySelector('.hg-h .seta').textContent = b.classList.contains('hide') ? '▸' : '▾'; };
    corpo.appendChild(d);
  });

  // ---------- ações ----------
  $$('[data-wa]', corpo).forEach(b => b.onclick = () => { const o = orcs.find(x => x.id == b.dataset.wa); window.open(linkWA(o.telefone, msgToque(o, b.dataset.toque)), '_blank'); });
  $$('[data-feito]', corpo).forEach(b => b.onclick = async () => { const { error } = await sb.from('orcamentos').update({ [b.dataset.campo]: hojeISO() }).eq('id', b.dataset.feito); if (error) return falhou(error); toast('Marcado como feito ✔'); telaHoje(); });
  $$('[data-adiar]', corpo).forEach(b => b.onclick = async () => { const dia = await confirmarData('Retomar o contato em', '', somaDias(hoje, 30)); if (!dia) return;
    const { error } = await sb.from('orcamentos').update({ status: 'Adiou', retomar_em: dia }).eq('id', b.dataset.adiar); if (error) return falhou(error); toast('Adiado para ' + fmtData(dia) + ' ✔'); telaHoje(); });
  $$('[data-encerrar]', corpo).forEach(b => b.onclick = () => { const w = b.parentElement;
    w.querySelectorAll('button, a').forEach(x => x.classList.add('hide'));
    w.insertAdjacentHTML('beforeend', `<span class="small">Motivo:</span>${['Concorrência', 'Desistência', 'Sem resposta'].map(s => `<button class="btn sec peq" data-mot="${s}">${s}</button>`).join('')}<button class="btn lnk peq" data-motx>cancelar</button>`);
    w.querySelectorAll('[data-mot]').forEach(m => m.onclick = async () => { const { error } = await sb.from('orcamentos').update({ status: m.dataset.mot }).eq('id', b.dataset.encerrar); if (error) return falhou(error); toast('Encerrado: ' + m.dataset.mot + ' ✔'); telaHoje(); });
    w.querySelector('[data-motx]').onclick = () => telaHoje(); });
  $$('[data-pg]', corpo).forEach(b => b.onclick = async () => { const dia = await confirmarData('Conta paga'); if (!dia) return; const { error } = await sb.from('pagar').update({ pago_em: dia, pago_por: S.perfil?.nome || null }).eq('id', b.dataset.pg); if (error) return falhou(error); toast('Paga ✔'); telaHoje(); });
  $$('[data-cplin]', corpo).forEach(b => b.onclick = () => copiarLinha(b.dataset.cplin));
  $$('[data-cblin]', corpo).forEach(b => b.onclick = () => mostrarCodBarras(b.dataset.cblin));
  $$('[data-bolver]', corpo).forEach(b => b.onclick = () => abrirDoc(b.dataset.bolver));
  ligarReceber(corpo, rc, telaHoje);
  $$('[data-lib]', corpo).forEach(b => b.onclick = () => liberarShowroom(Number(b.dataset.lib), telaHoje));
  const fabVisto = async id => { const { error } = await sb.from('rastreio_hist').update({ visto_em: new Date().toISOString(), visto_por: S.perfil?.id || null }).eq('id', id); if (error) return falhou(error); };
  $$('[data-fabok]', corpo).forEach(b => b.onclick = async () => { await fabVisto(b.dataset.fabok); toast('Visto ✔'); telaHoje(); });
  $$('[data-fabwa]', corpo).forEach(b => b.onclick = async () => { const h = fab.find(x => x.id == b.dataset.fabwa), v = vendasDaCompra(h.compras)[0];
    window.open(linkWA(v.telefone, msgFabrica(v, h)), '_blank'); await fabVisto(h.id); telaHoje(); });
  if (window.atualizarBadge) try { atualizarBadge(); } catch (e) { }
}

// botões Recebi / Cobrar (Hoje e tela de Contas a receber)
function ligarReceber(el, lista, depois) {
  $$('[data-rec]', el).forEach(b => b.onclick = async () => { const dia = await confirmarData('Parcela recebida'); if (!dia) return;
    const { error } = await sb.from('receber').update({ recebido_em: dia, recebido_por: S.perfil?.nome || null }).eq('id', b.dataset.rec); if (error) return falhou(error); toast('Recebido ✔'); depois(); });
  $$('[data-cob]', el).forEach(b => b.onclick = () => { const r = lista.find(x => x.id == b.dataset.cob); if (!r) return;
    const nome = (r.vendas?.cliente_nome || '').split(' ')[0], atr = r.vencimento < hojeISO();
    const msg = `Olá ${nome}, tudo bem? Aqui é da Restonic Rio Preto. ${atr ? 'Passando para lembrar' : 'Só um lembrete'} da parcela ${r.parcela} do pedido ${r.vendas?.numero || ''}, no valor de ${brl2(r.valor)}, com vencimento em ${fmtData(r.vencimento)}. Qualquer dúvida estou à disposição. Obrigado!`;
    window.open(linkWA(r.vendas?.telefone, msg), '_blank'); });
}

// ---------- tela Contas a receber ----------
const FR = { f: 'abrir', mes: hojeISO().slice(0, 7) };
async function telaReceber() {
  moldura('receber', `<h1>Contas a receber <span>parcelas dos clientes</span></h1>
    <div class="filtros"><div class="chips" id="rF">${[['abrir', 'A receber'], ['vencidas', 'Vencidas'], ['semana', 'Próximos 7 dias'], ['pagas', 'Recebidas no mês']].map(([k, t]) => `<span class="chip ${FR.f === k ? 'on' : ''}" data-f="${k}">${t}</span>`).join('')}</div>
    ${FR.f === 'pagas' ? `<input type="month" class="in" id="rMes" value="${FR.mes}" style="width:auto">` : ''}</div><div id="rTot"></div><div id="rLista"><p class="muted">Carregando…</p></div>`);
  $$('#rF [data-f]').forEach(c => c.onclick = () => { FR.f = c.dataset.f; telaReceber(); });
  const m = $('#rMes'); if (m) m.onchange = () => { FR.mes = m.value; telaReceber(); };
  const hoje = hojeISO();
  let q = sb.from('receber').select('*, vendas(id, numero, cliente_nome, telefone)').order('vencimento').limit(2000);
  if (FR.f !== 'pagas') q = q.is('recebido_em', null);
  if (FR.f === 'vencidas') q = q.lt('vencimento', hoje);
  if (FR.f === 'semana') q = q.lte('vencimento', somaDias(hoje, 7));
  if (FR.f === 'pagas') q = q.gte('recebido_em', FR.mes + '-01').lte('recebido_em', FR.mes + '-' + ultimoDia(FR.mes));
  const [{ data, error }, { data: abertos }] = await Promise.all([q, sb.from('receber').select('valor, vencimento').is('recebido_em', null).limit(5000)]);
  if (error) return falhou(error);
  const tot = (abertos || []).reduce((s, r) => s + Number(r.valor), 0), venc = (abertos || []).filter(r => r.vencimento < hoje).reduce((s, r) => s + Number(r.valor), 0);
  $('#rTot').innerHTML = `<div class="row" style="gap:20px;margin:6px 0 12px"><span>Total a receber: <b>${brl2(tot)}</b></span><span>Vencido: <b style="color:${venc ? 'var(--verm)' : 'inherit'}">${brl2(venc)}</b></span></div>`;
  const l = data || [];
  $('#rLista').innerHTML = l.length ? `<table class="t"><tr><th>Vencimento</th><th>Cliente</th><th>Pedido</th><th>Parcela</th><th style="text-align:right">Valor</th><th></th></tr>
    ${l.map(r => { const atr = !r.recebido_em && r.vencimento < hoje, dias = atr ? Math.round((new Date(hoje) - new Date(r.vencimento)) / 864e5) : 0;
      return `<tr style="${atr ? 'background:#fdecec' : !r.recebido_em && r.vencimento === hoje ? 'background:#fff6e0' : ''}"><td>${atr ? `<span class="tg atr" style="margin-right:6px">ATRASADA ${dias}d</span><b style="color:var(--verm)">${fmtData(r.vencimento)}</b>` : !r.recebido_em && r.vencimento === hoje ? `<span class="tg hj" style="margin-right:6px">HOJE</span>${fmtData(r.vencimento)}` : fmtData(r.vencimento)}</td><td>${esc(r.vendas?.cliente_nome || '')}</td>
      <td><a href="#venda/${r.venda_id}">${r.vendas?.numero || ''}</a></td><td>${r.parcela}</td><td style="text-align:right">${brl2(r.valor)}</td>
      <td style="white-space:nowrap">${r.recebido_em ? `<span class="vtag v">Recebido ${fmtDataCurta(r.recebido_em)}</span>` : `${r.vendas?.telefone ? `<button class="btn wa peq" data-cob="${r.id}">💬 Cobrar</button> ` : ''}<button class="btn sec peq" data-rec="${r.id}">✔ Recebi</button>`}</td></tr>`; }).join('')}
    <tr><td colspan="4"><b>Total da lista</b></td><td style="text-align:right"><b>${brl2(l.reduce((s, r) => s + Number(r.valor), 0))}</b></td><td></td></tr></table>`
    : '<div class="vazio">Nada por aqui 👍</div>';
  ligarReceber($('#rLista'), l, telaReceber);
}

// ---------- rastreio da fábrica (Orbhes) ----------
function vendasDaCompra(c) { const m = new Map(); (c?.compra_itens || []).forEach(ci => { const v = ci.venda_itens?.vendas; if (v && !m.has(v.id)) m.set(v.id, { ...v, itens: [] }); if (v) m.get(v.id).itens.push(ci.venda_itens.descricao || ci.descricao); }); return [...m.values()]; }
// etapa da fábrica em texto curto (para a equipe)
function etapaCurta(e) { e = String(e || '').trim(); if (!e || e === '?') return 'sem leitura';
  const m = e.match(/^Aguardando\s+(.+)$/i); return m ? 'aguardando ' + m[1].toLowerCase().replace(/\//g, ' / ') : e.toLowerCase(); }
// etapa da fábrica em linguagem de cliente
function etapaCliente(e) { e = String(e || '').toLowerCase();
  if (/não programado|nao programado/.test(e)) return 'já está na fila de produção da fábrica';
  if (/fatur|expedi|carreg|embarq/.test(e)) return 'ficou pronto e está sendo preparado para sair da fábrica';
  if (/finaliza|acabamento|embala/.test(e)) return 'já está na fase final de produção, no acabamento';
  if (/produzid|pronto|conclu/.test(e)) return 'ficou pronto na fábrica';
  const m = e.match(/aguardando\s+(.+)/); if (m) return 'está em produção, na etapa de ' + m[1].replace(/\//g, ' e ');
  return 'está em produção na fábrica'; }
function msgFabrica(v, h) { const nome = String(v.cliente_nome || '').trim().split(/\s+/)[0] || '';
  const nomeC = nome ? nome[0].toUpperCase() + nome.slice(1).toLowerCase() : '';
  const it = h.itens || [], prod = (v.itens || [])[0] || 'colchão';
  const etapa = etapaCliente((it.find(i => i.etapa) || {}).etapa);
  return `Olá${nomeC ? ', ' + nomeC : ''}! Passando para contar como está o seu ${prod}: ele ${etapa}. 🛏️\n\nAssim que chegar aqui na loja eu te aviso para combinarmos a entrega.\n\nRestonic Rio Preto`; }
