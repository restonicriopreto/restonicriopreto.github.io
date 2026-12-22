// ===== Restonic Rio Preto – Assistência / garantia (tabela consertos + consertos_hist) =====
// Na venda: abrir assistência num item, anotar o histórico com data, peça emprestada e concluir.
// No Hoje: assistências abertas (Pós-venda). A nota de remessa para conserto continua no botão 🔧 de cada item.

function janelaAss(titulo, corpo) {
  return new Promise(ok => {
    const m = document.createElement('div'); m.className = 'modal'; document.body.appendChild(m);
    const sair = v => { m.remove(); ok(v); }; m.__fechar = () => sair(null);
    m.innerHTML = `<div class="painel" style="max-width:480px"><h2 style="margin:0 0 8px">${titulo}</h2>${corpo}
      <p class="small muted" style="margin-top:6px">Fica registrado: ${esc(S.perfil?.nome || '')}</p>
      <div class="row" style="margin-top:12px"><button class="btn sec" data-n>Cancelar</button><span class="sp"></span><button class="btn" data-s>✔ Salvar</button></div></div>`;
    $('[data-n]', m).onclick = () => sair(null);
    $('[data-s]', m).onclick = () => { const v = {}; $$('[data-k]', m).forEach(i => v[i.dataset.k] = i.value.trim()); sair(v); };
    setTimeout(() => { const f = $('textarea, input, select', m); if (f) f.focus(); }, 50);
  });
}

const assDias = d => Math.max(0, Math.round((new Date(hojeISO()) - new Date(d)) / 864e5));
const assHora = t => new Date(t).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' });

// quadro da assistência dentro da venda
async function quadroAssistencia(v, its) {
  const { data: cs } = await sb.from('consertos').select('*, consertos_hist(id, em, texto, por)').eq('venda_id', v.id).order('id');
  if (!$('#main') || location.hash !== '#venda/' + v.id) return;
  const lista = cs || [];
  const bloco = c => {
    const hist = (c.consertos_hist || []).sort((a, b) => a.em.localeCompare(b.em));
    const aberta = c.status !== 'concluida';
    const nf = c.nf_remessa ? `Foi para a fábrica: NF ${esc(c.nf_remessa)}${c.remessa_em ? ' de ' + fmtData(c.remessa_em) : ''} · ${c.nf_retorno ? `voltou: NF ${esc(c.nf_retorno)}${c.retorno_em ? ' de ' + fmtData(c.retorno_em) : ''}${c.chegou_em ? ' · chegou na loja ' + fmtData(c.chegou_em) : ' · <b>a caminho</b>'}` : '<b>ainda na fábrica</b>'}<br>` : '';
    const emp = c.emprestimo ? `🔁 Emprestado: ${esc(c.emprestimo)} · ${c.emprestimo_devolvido_em ? 'devolvido ' + fmtData(c.emprestimo_devolvido_em) : `<b style="color:#b85b16">não devolvido</b> <button class="btn lnk peq" data-assdev="${c.id}">✔ Devolveram</button>`}<br>` : '';
    return `<div style="border-top:1px solid #eef1f6;padding:8px 0">
      <div class="row" style="gap:6px;align-items:center"><b>${esc(c.descricao || '')}</b>${c.serie ? '<span class="small"> · série ' + esc(c.serie) + '</span>' : ''}
        <span class="vtag ${aberta ? '' : 'v'}">${aberta ? 'ABERTA há ' + assDias(c.aberta_em || c.criado_em) + 'd' : 'CONCLUÍDA ' + fmtDataCurta(c.concluida_em)}</span></div>
      <div class="small" style="margin-top:3px">${c.problema ? 'Problema: ' + esc(c.problema) + '<br>' : ''}${c.atl ? 'ATL ' + esc(c.atl) + '<br>' : ''}${nf}${emp}${c.obs ? esc(c.obs) + '<br>' : ''}</div>
      ${hist.length ? `<div class="small" style="margin:4px 0 0 8px;border-left:2px solid #dfe4ee;padding-left:8px">${hist.map(h => `<div style="margin-bottom:3px"><span class="muted">${assHora(h.em)}${h.por ? ' · ' + esc(h.por) : ''}</span><br>${esc(h.texto)}</div>`).join('')}</div>` : ''}
      <div class="row" style="gap:6px;margin-top:6px"><button class="btn sec peq" data-assnota="${c.id}">✏️ Anotar</button>${!c.emprestimo ? `<button class="btn lnk peq" data-assemp="${c.id}">🔁 Emprestamos uma peça</button>` : ''}${aberta ? `<button class="btn sec peq" data-assok="${c.id}">✔ Concluir</button>` : `<button class="btn lnk peq" data-assreab="${c.id}">Reabrir</button>`}</div></div>`;
  };
  const ab = lista.filter(c => c.status !== 'concluida').length;
  $('#main').insertAdjacentHTML('beforeend', `<div class="card" id="vdAss"><div class="row" style="align-items:center"><h3 style="margin:0">🔧 Assistência / garantia ${ab ? `<span class="vtag">${ab} aberta${ab > 1 ? 's' : ''}</span>` : ''}</h3><span class="sp"></span><button class="btn sec peq" id="assNova">+ Abrir assistência</button></div>
    ${lista.length ? lista.map(bloco).join('') : '<p class="small muted" style="margin:6px 0 0">Nenhuma assistência nesta venda.</p>'}</div>`);
  const nome = S.perfil?.nome || '';
  const anotar = (id, texto) => sb.from('consertos_hist').insert({ conserto_id: id, texto, por: nome });
  const volta = () => telaVenda(v.id);
  $('#assNova').onclick = async () => {
    const ops = its.filter(i => !i.devolvido_em).map(i => `<option value="${i.id}">${esc(i.descricao || '')} ${esc(medidaTxt(i.medida) || '')}</option>`).join('');
    const r = await janelaAss('🔧 Abrir assistência', `<label class="l">Peça</label><select class="in" data-k="item">${ops}</select>
      <label class="l">Problema</label><textarea class="in" rows="3" data-k="problema" placeholder="Ex.: o baú embolorou"></textarea>
      <label class="l">Emprestamos alguma peça? (opcional)</label><input class="in" data-k="emprestimo" placeholder="Ex.: box Queen do depósito">`);
    if (!r) return; if (!r.problema) return toast('Escreva o problema', true);
    const it = its.find(i => i.id === Number(r.item));
    const { data: c, error } = await sb.from('consertos').insert({ venda_id: v.id, venda_item_id: it?.id || null, descricao: [it?.descricao, medidaTxt(it?.medida)].filter(Boolean).join(' '), serie: it?.serie || null,
      problema: r.problema, emprestimo: r.emprestimo || null, aberta_em: hojeISO(), status: 'aberta' }).select('id').single();
    if (error) return falhou(error);
    await anotar(c.id, 'Assistência aberta: ' + r.problema + (r.emprestimo ? ' · Emprestamos: ' + r.emprestimo : ''));
    toast('Assistência aberta ✔'); volta();
  };
  $$('[data-assnota]').forEach(b => b.onclick = async () => {
    const r = await janelaAss('✏️ Anotar na assistência', `<label class="l">O que aconteceu</label><textarea class="in" rows="4" data-k="t" placeholder="Ex.: fábrica confirmou a troca do tecido"></textarea>`);
    if (!r || !r.t) return; const { error } = await anotar(Number(b.dataset.assnota), r.t); if (error) return falhou(error); toast('Anotado ✔'); volta(); });
  $$('[data-assemp]').forEach(b => b.onclick = async () => {
    const r = await janelaAss('🔁 Peça emprestada', `<label class="l">Qual peça emprestamos</label><input class="in" data-k="e" placeholder="Ex.: box Queen do depósito">`);
    if (!r || !r.e) return; const id = Number(b.dataset.assemp);
    const { error } = await sb.from('consertos').update({ emprestimo: r.e, emprestimo_devolvido_em: null }).eq('id', id); if (error) return falhou(error);
    await anotar(id, 'Emprestamos: ' + r.e); toast('Empréstimo anotado ✔'); volta(); });
  $$('[data-assdev]').forEach(b => b.onclick = async () => { const d = await confirmarData('Peça emprestada devolvida'); if (!d) return; const id = Number(b.dataset.assdev);
    const { error } = await sb.from('consertos').update({ emprestimo_devolvido_em: d }).eq('id', id); if (error) return falhou(error);
    await anotar(id, 'Peça emprestada devolvida em ' + fmtData(d) + '.'); toast('Devolução anotada ✔'); volta(); });
  $$('[data-assok]').forEach(b => b.onclick = async () => { const d = await confirmarData('Concluir a assistência', 'A peça já está resolvida com o cliente?'); if (!d) return; const id = Number(b.dataset.assok);
    const { error } = await sb.from('consertos').update({ status: 'concluida', concluida_em: d, concluida_por: nome }).eq('id', id); if (error) return falhou(error);
    await anotar(id, 'Assistência concluída em ' + fmtData(d) + '.'); toast('Assistência concluída ✔'); volta(); });
  $$('[data-assreab]').forEach(b => b.onclick = async () => { const id = Number(b.dataset.assreab);
    const { error } = await sb.from('consertos').update({ status: 'aberta', concluida_em: null, concluida_por: null }).eq('id', id); if (error) return falhou(error);
    await anotar(id, 'Assistência reaberta.'); toast('Reaberta'); volta(); });
}

// Hoje: assistências abertas
async function assistenciasHoje() {
  const { data } = await sb.from('consertos').select('id, descricao, problema, aberta_em, criado_em, emprestimo, emprestimo_devolvido_em, nf_remessa, nf_retorno, chegou_em, vendas(id, numero, cliente_nome), consertos_hist(em, texto)').neq('status', 'concluida').order('aberta_em');
  return (data || []).map(c => { const h = (c.consertos_hist || []).sort((a, b) => b.em.localeCompare(a.em))[0], dias = assDias(c.aberta_em || c.criado_em);
    const sit = c.chegou_em ? 'voltou da fábrica, falta entregar' : c.nf_retorno ? 'voltando da fábrica' : c.nf_remessa ? 'na fábrica' : '';
    return { verm: dias > 30, html: linhaT(dias + ' DIAS', dias > 30 ? 'atr' : 'pr', `${esc(c.vendas?.cliente_nome || '')} · pedido ${c.vendas?.numero || ''}`,
      `${esc(c.descricao || '')}${c.problema ? ' · ' + esc(c.problema) : ''}${sit ? ' · <b>' + sit + '</b>' : ''}${c.emprestimo && !c.emprestimo_devolvido_em ? ' · <b style="color:#b85b16">🔁 emprestado: ' + esc(c.emprestimo) + '</b>' : ''}${h ? '<br>última anotação ' + fmtDataCurta(h.em.slice(0, 10)) + ': ' + esc(h.texto) : ''}`,
      `<a class="btn sec peq" href="#venda/${c.vendas?.id}">Abrir</a>`) }; });
}

// ficha da série (Estoque > buscar série): fabricação, produção na fábrica e assistências com o histórico
function fichaHistSerie(u) {
  let h = '';
  if (u.fabricado_em) h += `<br>🏭 Fabricado em ${fmtData(u.fabricado_em)}${u.oferta_em && !u.venda_id ? ' · pode ir para oferta em ' + fmtData(u.oferta_em) : ''}`;
  if ((u.producao || []).length) h += `<br>🏭 Produção na fábrica: ${u.producao.map(p => fmtDataCurta(String(p.em).slice(0, 10)) + ' ' + esc(window.etapaCurta ? etapaCurta(p.resumo) : p.resumo)).join(' → ')}`;
  (u.consertos || []).forEach(c => {
    const ab = c.status !== 'concluida';
    h += `<br>🔧 <b>Assistência ${ab ? 'ABERTA' : 'concluída' + (c.concluida_em ? ' ' + fmtData(c.concluida_em) : '')}</b>${c.aberta_em ? ' · aberta ' + fmtData(c.aberta_em) : ''}${c.problema ? ' · ' + esc(c.problema) : ''}`;
    if (c.nf_remessa) h += `<br>&nbsp;&nbsp;foi NF ${esc(c.nf_remessa)}${c.remessa_em ? ' de ' + fmtData(c.remessa_em) : ''}${c.atl ? ' (ATL ' + esc(c.atl) + ')' : ''} · ${c.nf_retorno ? 'voltou NF ' + esc(c.nf_retorno) + (c.chegou_em ? ', chegou ' + fmtData(c.chegou_em) : ', a caminho') : 'ainda na fábrica'}`;
    if (c.emprestimo) h += `<br>&nbsp;&nbsp;🔁 emprestado: ${esc(c.emprestimo)}${c.emprestimo_devolvido_em ? ' (devolvido ' + fmtData(c.emprestimo_devolvido_em) + ')' : ' (não devolvido)'}`;
    (c.hist || []).forEach(x => { h += `<br>&nbsp;&nbsp;${fmtDataCurta(String(x.em).slice(0, 10))}: ${esc(x.texto)}`; });
  });
  return h;
}
