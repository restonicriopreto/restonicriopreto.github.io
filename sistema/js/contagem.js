// ===== Restonic Rio Preto – Contagem de estoque (celular) e showroom =====
// Depósito = o que pode ser vendido. Showroom = peças expostas; com 8 meses de loja podem ir para oferta ("Liberar para venda").
const MESES_SHOWROOM = 8;
const CT_KEY = 'contagem_rascunho';
const ctLer = () => { try { return JSON.parse(localStorage.getItem(CT_KEY)) || null; } catch (e) { return null; } };
const ctSalvar = c => { try { localStorage.setItem(CT_KEY, JSON.stringify(c)); } catch (e) { } };
function ehRolled(pid, desc) { return !!produto(pid)?.rolled || /rolled/i.test(desc || ''); }
// lê só a data "abrir até" de uma foto (etiqueta separada do rolled)
async function lerDataAbrir(file) {
  const ft = await reduzirFoto(file); const r = await sb.functions.invoke('ler-serie', { body: { imagem: ft.b64, mime: 'image/jpeg' } });
  if (r.error) throw r.error; if (r.data?.erro) throw new Error(r.data.erro); return r.data?.abrir_ate || null;
}
const somaMeses = (iso, n) => { const d = new Date(iso + 'T12:00:00'); d.setMonth(d.getMonth() + n); return d.toISOString().slice(0, 10); };
// data de produção pela série da Restonic: os 6 primeiros números são dia, mês e ano (3011260006 = 30/11/2026)
const prodSerie = s => { const d = String(s || '').replace(/\D/g, ''); if (d.length < 10) return null; const iso = `20${d.slice(4, 6)}-${d.slice(2, 4)}-${d.slice(0, 2)}`;
  const t = new Date(iso + 'T12:00:00'); return isNaN(t) || t.toISOString().slice(0, 10) !== iso || iso > hojeISO() ? null : iso; };
// showroom: pode ir para oferta 8 meses depois da produção (sem série: 8 meses a partir de hoje); dá para mudar na peça
const ofertaDe = x => x.oferta_em || somaMeses(x.fabricado_em || prodSerie(x.serie) || x.chegou_loja || hojeISO(), MESES_SHOWROOM);

async function telaContagem() {
  const C = ctLer() || { local: 'deposito', completa: true, itens: [] };
  const main = moldura('estoque', `<h1>Contagem <span>do estoque</span></h1><div id="ctCorpo"><p class="muted">Carregando…</p></div>`);
  const { data: cods } = await sb.from('codigos_fornecedor').select('codigo, produto_id, medida, fator').limit(5000);
  try { await carregarCustos(); } catch (e) { } // tecidos (Sergio, Bonan, Noa) e custos: sem isso a contagem não pedia o tecido ao abrir direto
  const so = s => String(s || '').replace(/\D/g, '');
  const casaCod = cod => { cod = so(cod); if (!cod) return []; const l = cods || [];
    const ex = l.filter(c => so(c.codigo) === cod); if (ex.length) return ex;
    return l.filter(c => cod.length >= 9 && (so(c.codigo).slice(2) === cod.slice(2) || so(c.codigo).slice(0, 9) === cod.slice(0, 9))); };
  const medidas = pid => { const p = produto(pid); const ms = Object.keys(p?.precos || {}); return ms.length ? ms.sort((a, b) => ORDEM_MEDIDAS.indexOf(a) - ORDEM_MEDIDAS.indexOf(b)) : ['Único']; };
  const nomeIt = x => `${nomeInt(x.produto_id) || '?'}${x.medida && x.medida !== 'Único' ? ' ' + medidaTxt(x.medida) : ''}${x.tecido ? ' · ' + x.tecido : ''}`;
  // produtos com custo por tecido (Box/Baú do Sergio, camas Bonan e Noa…): a peça contada precisa do tecido
  const tecsDe = pid => [...new Set(Object.values(S.custos || {}).filter(c => c.produto_id === pid && c.tecido).map(c => c.tecido))].sort();
  const ativos = S.produtos.filter(p => p.ativo).sort((a, b) => a.nome_int.localeCompare(b.nome_int));
  let msg = '';

  const render = () => {
    ctSalvar(C);
    const sr = C.local === 'showroom', tot = C.itens.reduce((s, x) => s + (Number(x.qtd) || 1), 0);
    const faltaData = false, faltaTec = C.itens.some(x => !x.tecido && tecsDe(x.produto_id).length);
    $('#ctCorpo').innerHTML = `
      <div class="chips" style="margin-bottom:10px"><span class="chip ${!sr ? 'on' : ''}" data-loc="deposito" style="font-size:16px;padding:8px 16px">📦 Depósito</span><span class="chip ${sr ? 'on' : ''}" data-loc="showroom" style="font-size:16px;padding:8px 16px">🛏️ Showroom</span></div>
      <p class="small muted" style="margin:0 0 10px">${sr ? 'Peças expostas. Não entram no estoque de venda; com ' + MESES_SHOWROOM + ' meses de loja avisam no Hoje para ir para oferta.' : 'O que está guardado e pode ser vendido.'}</p>
      <label class="btn" style="display:block;text-align:center;font-size:18px;padding:16px;margin-bottom:8px">📷 Foto da etiqueta<input type="file" accept="image/*" capture="environment" id="ctF" style="display:none"></label>
      <button class="btn sec" id="ctMan" style="width:100%;margin-bottom:10px">+ Item sem etiqueta</button>
      <div id="ctMsg">${msg}</div>
      <div class="card"><h3>Contados aqui: ${tot} ${tot === 1 ? 'peça' : 'peças'}</h3>
        ${C.itens.length ? C.itens.map((x, k) => `<div class="row" style="border-top:1px solid #eee;padding:8px 0;gap:8px;flex-wrap:wrap">
          ${x.foto ? `<a href="${esc(x.foto)}" target="_blank" rel="noopener"><img src="${esc(x.foto)}" style="width:44px;height:44px;object-fit:cover;border-radius:6px"></a>` : ''}
          <span class="sp"><b>${esc(nomeIt(x))}</b>${x.serie ? `<br><span class="small">série ${esc(x.serie)}${x.nf_numero ? ' · NF ' + esc(x.nf_numero) : ''}</span>` : ''}${x.caixa_serie ? `<br><span class="small">caixa · série ${esc(x.caixa_serie)}</span>` : ''}</span>
          ${x.serie ? '' : `<input type="number" min="1" class="in" data-q="${k}" value="${x.qtd || 1}" style="width:64px">`}
          ${tecsDe(x.produto_id).length ? `<label class="small">tecido<br><select class="in" data-tc="${k}" style="width:auto;${x.tecido ? '' : 'border-color:#c0392b'}"><option value="">escolha…</option>${tecsDe(x.produto_id).map(t => `<option ${t === x.tecido ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>` : ''}
          ${(ehRolled(x.produto_id) || x.rolled) && x.veio_aberto ? '<span class="small">📭 veio aberto</span>' : ''}
          ${(ehRolled(x.produto_id) || x.rolled) && !x.veio_aberto ? `<label class="small">abrir até<br><input type="date" class="in" data-ab="${k}" value="${esc(x.abrir_ate || '')}" style="width:auto"></label><label class="btn sec peq" title="Foto da etiqueta da data">📅📷<input type="file" accept="image/*" capture="environment" data-abf="${k}" style="display:none"></label>` : ''}
          ${sr ? `<label class="small">oferta a partir de<br><input type="date" class="in" data-of="${k}" value="${esc(ofertaDe(x))}" style="width:auto"></label>` : ''}
          <button class="x" data-rm="${k}" title="Tirar">×</button></div>`).join('') : '<p class="small muted">Nada contado ainda.</p>'}
      </div>
      <label class="tog" style="margin:10px 0"><input type="checkbox" id="ctComp" ${C.completa ? 'checked' : ''}> Contei tudo do ${sr ? 'showroom' : 'depósito'} (o que não foi contado sai do sistema)</label>
      ${faltaData ? '<p class="small" style="color:#c0392b">Falta o mês em que chegou na loja em alguma peça do showroom.</p>' : ''}
      ${faltaTec ? '<p class="small" style="color:#c0392b">Falta escolher o tecido de alguma peça (marcada em vermelho).</p>' : ''}
      <div class="row" style="gap:8px"><button class="btn lnk" id="ctLimpa">Recomeçar</button><span class="sp"></span><button class="btn" id="ctGrava" ${!C.itens.length || faltaData || faltaTec ? 'disabled' : ''}>✔ Gravar contagem</button></div>`;
    $$('[data-loc]').forEach(b => b.onclick = () => { if (b.dataset.loc === C.local) return; if (C.itens.length && !confirm('Trocar de local? O que já foi contado aqui continua na lista e vai junto com o novo local.')) return; C.local = b.dataset.loc; msg = ''; render(); });
    $$('[data-q]').forEach(i => i.onchange = () => { C.itens[i.dataset.q].qtd = Math.max(1, Number(i.value) || 1); render(); });
    $$('[data-of]').forEach(i => i.onchange = () => { C.itens[i.dataset.of].oferta_em = i.value || null; render(); });
    $$('[data-tc]').forEach(i => i.onchange = () => { const x = C.itens[i.dataset.tc]; x.tecido = i.value || '';
      // junta com outra linha igual (mesmo produto, medida e tecido) sem série
      const j = !x.serie && C.itens.find(o => o !== x && !o.serie && !o.foto && o.produto_id === x.produto_id && o.medida === x.medida && (o.tecido || '') === x.tecido);
      if (j && x.tecido) { j.qtd = (Number(j.qtd) || 1) + (Number(x.qtd) || 1); C.itens.splice(C.itens.indexOf(x), 1); } render(); });
    $$('[data-ab]').forEach(i => i.onchange = () => { C.itens[i.dataset.ab].abrir_ate = i.value || null; render(); });
    $$('[data-abf]').forEach(i => i.onchange = async () => { const f = i.files[0]; if (!f) return; const k = Number(i.dataset.abf); aviso('⏳ Lendo a data…');
      try { const d = await lerDataAbrir(f); if (!d) return aviso('Não achei a data "abrir até" na foto. Digite no campo da peça.', '#b85b16'); C.itens[k].abrir_ate = d; aviso(`✔ Abrir até <b>${fmtData(d)}</b> · ${esc(nomeIt(C.itens[k]))}`, '#2e7d32'); render(); }
      catch (er) { aviso('Não consegui ler a foto: ' + esc(er.message || er), '#c0392b'); } });
    $$('[data-rm]').forEach(b => b.onclick = () => { C.itens.splice(Number(b.dataset.rm), 1); render(); });
    $('#ctComp').onchange = e => { C.completa = e.target.checked; ctSalvar(C); };
    $('#ctLimpa').onclick = () => { if (C.itens.length && !confirm('Apagar a lista desta contagem (nada foi gravado ainda)?')) return; C.itens = []; msg = ''; render(); };
    $('#ctMan').onclick = () => escolherProduto(null);
    $('#ctF').onchange = foto;
    $('#ctGrava').onclick = gravar;
  };
  const aviso = (h, cor) => { msg = `<div class="card" style="${cor ? 'border-left:4px solid ' + cor : ''}">${h}</div>`; const el = $('#ctMsg'); if (el) el.innerHTML = msg; };
  const adicionar = x => {
    if (x.serie && C.itens.some(i => i.serie === x.serie)) { const j = C.itens.find(i => i.serie === x.serie);
      // etiqueta amarela do mesmo colchão rolled: só completa a data
      if (x.abrir_ate && !j.abrir_ate) { j.abrir_ate = x.abrir_ate; aviso(`✔ Abrir até <b>${fmtData(x.abrir_ate)}</b> · ${esc(nomeIt(j))}`, '#2e7d32'); return render(); }
      return aviso(`⚠️ A série <b>${esc(x.serie)}</b> já foi contada.`, '#b85b16'); }
    if (x.caixa_serie && C.itens.some(i => i.caixa_serie === x.caixa_serie)) return aviso(`⚠️ Esta caixa (série <b>${esc(x.caixa_serie)}</b>) já foi contada.`, '#b85b16');
    const igual = !x.serie && !x.foto && C.itens.find(i => !i.serie && i.produto_id === x.produto_id && i.medida === x.medida && (i.tecido || '') === (x.tecido || ''));
    if (igual) igual.qtd = (Number(igual.qtd) || 1) + (Number(x.qtd) || 1); else C.itens.unshift({ qtd: 1, ...x });
    aviso(`✔ <b>${esc(nomeIt(x))}</b>${x.serie ? ' · série ' + esc(x.serie) : ''}${Number(x.qtd) > 1 ? ` · <b>${Number(x.qtd)} unidades</b>` : ''} contado`, '#2e7d32'); render();
    // rolled sem a data lida na foto: pede o "abrir até" na hora, sem precisar voltar depois
    if ((ehRolled(x.produto_id) || x.rolled) && !x.abrir_ate) pedirAbrir(igual || C.itens[0]);
  };
  const pedirAbrir = alvo => {
    const m = document.createElement('div'); m.className = 'modal'; document.body.appendChild(m);
    const sair = () => m.remove(); m.__fechar = sair;
    m.innerHTML = `<div class="painel" style="max-width:420px"><h2 style="margin:0 0 8px">Abrir até</h2><p class="small"><b>${esc(nomeIt(alvo))}</b> é rolled. Fotografe a etiqueta do "Abrir até" ou digite a data.</p>
      <label class="btn" style="display:block;text-align:center;margin-bottom:8px">📷 Foto da etiqueta do Abrir até<input type="file" accept="image/*" capture="environment" id="abF" style="display:none"></label>
      <input type="date" class="in" id="abDia"><div class="row" style="margin-top:12px;gap:6px;flex-wrap:wrap"><button class="btn sec" data-n>Depois</button><button class="btn sec" data-ab0>📭 Já está aberto</button><span class="sp"></span><button class="btn" data-s>✔ Salvar</button></div></div>`;
    $('[data-n]', m).onclick = sair;
    $('[data-ab0]', m).onclick = () => { alvo.veio_aberto = true; alvo.abrir_ate = null; sair(); aviso(`✔ ${esc(nomeIt(alvo))} · <b>já aberto</b> (sem prazo de abrir)`, '#2e7d32'); render(); };
    $('#abF', m).onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; toast('Lendo a data…');
      try { const d = await lerDataAbrir(f); if (!d) return toast('Não achei a data na foto. Digite no campo.', true); $('#abDia', m).value = d; toast('Data lida: ' + fmtData(d) + '. Confira e salve.'); }
      catch (er) { toast('Não consegui ler a foto. Digite a data.', true); } };
    $('[data-s]', m).onclick = () => { const v = $('#abDia', m).value; if (!v) return toast('Digite a data', true); alvo.abrir_ate = v; sair(); aviso(`✔ Abrir até <b>${fmtData(v)}</b> · ${esc(nomeIt(alvo))}`, '#2e7d32'); render(); };
    setTimeout(() => { const i = $('#abDia', m); if (i) i.focus(); }, 50);
  };
  // escolher produto/medida à mão (sem etiqueta ou quando a etiqueta não bate com nada)
  const escolherProduto = base => {
    aviso(`<b>${base ? 'Não reconheci o código da etiqueta' + (base.serie ? ' (série ' + esc(base.serie) + ')' : '') + '. Qual é o produto?' : 'Item sem etiqueta'}</b>${!base && C.local === 'deposito' ? '<br><span class="small">Colchão não entra aqui: só pela foto da etiqueta amarela com a NF.</span>' : ''}
      <input class="in" id="ctBusca" list="ctLista" placeholder="Digite o nome… (ex.: harway, trav ultracel)" style="margin-top:8px">
      <datalist id="ctLista">${(base || C.local !== 'deposito' ? ativos : ativos.filter(p => p.tipo !== 'colchao')).map(p => `<option value="${esc(p.nome_int)}">`).join('')}</datalist>
      <div class="row" style="gap:8px;margin-top:8px;flex-wrap:wrap"><select class="in" id="ctMed" style="width:auto"></select><select class="in" id="ctTec" style="width:auto;display:none"></select>${base?.serie ? '' : '<input type="number" min="1" class="in" id="ctQ" value="1" style="width:70px">'}<span class="sp"></span><button class="btn" id="ctOk">Adicionar</button></div>`);
    const achar = () => ativos.find(p => p.nome_int === $('#ctBusca').value && (base || C.local !== 'deposito' || p.tipo !== 'colchao'));
    $('#ctBusca').oninput = () => { const p = achar(); $('#ctMed').innerHTML = p ? medidas(p.id).map(m => `<option value="${esc(m)}">${esc(medidaTxt(m) || 'único')}</option>`).join('') : '';
      const tecs = p ? tecsDe(p.id) : []; $('#ctTec').innerHTML = '<option value="">tecido…</option>' + tecs.map(t => `<option>${esc(t)}</option>`).join(''); $('#ctTec').style.display = tecs.length ? '' : 'none'; };
    $('#ctOk').onclick = () => { const p = achar(); if (!p) return toast('Escolha o produto na lista', true);
      if (tecsDe(p.id).length && !$('#ctTec').value) return toast('Escolha o tecido', true);
      adicionar({ ...(base || {}), produto_id: p.id, medida: $('#ctMed').value || 'Único', tecido: $('#ctTec').value || '', qtd: base?.serie ? 1 : Math.max(1, Number($('#ctQ')?.value) || 1) }); };
    $('#ctBusca').focus();
  };
  const foto = async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    aviso('⏳ Lendo a etiqueta…');
    let ft, lido;
    try { ft = await reduzirFoto(f);
      const r = await sb.functions.invoke('ler-serie', { body: { imagem: ft.b64, mime: 'image/jpeg' } }); if (r.error) throw r.error; lido = r.data || {}; if (lido.erro) throw new Error(lido.erro);
    } catch (er) { return aviso('Não consegui ler a foto: ' + esc(er.message || er) + '. Tente de novo ou use "Item sem etiqueta".', '#c0392b'); }
    let url = null;
    try { const path = `etiquetas/contagem-${Date.now()}-${lido.serie || 'sem'}.jpg`; const { error } = await sb.storage.from('fotos').upload(path, ft.blob, { upsert: true, contentType: 'image/jpeg' });
      if (!error) url = sb.storage.from('fotos').getPublicUrl(path).data.publicUrl; } catch (er) { }
    if (lido.abrir_ate && !so(lido.codigo) && !so(lido.serie)) { const alvo = C.itens.find(i => (ehRolled(i.produto_id) || i.rolled) && !i.abrir_ate);
      if (!alvo) return aviso(`Li a data <b>${fmtData(lido.abrir_ate)}</b>, mas não tem colchão rolled sem data na lista. Fotografe primeiro a etiqueta do colchão.`, '#b85b16');
      alvo.abrir_ate = lido.abrir_ate; aviso(`✔ Abrir até <b>${fmtData(lido.abrir_ate)}</b> · ${esc(nomeIt(alvo))}`, '#2e7d32'); return render(); }
    const serie = so(lido.serie) || null, ach = casaCod(lido.codigo);
    const unicos = [...new Map(ach.map(c => [c.produto_id + '|' + (c.medida || 'Único'), c])).values()];
    // rolled: vem escrito na etiqueta ("COLCHAO ROLLED"); o cadastro também pode marcar
    // mesma série já contada: a etiqueta do "Abrir até" só completa a data
    const ja = serie && C.itens.find(i => i.serie === serie);
    if (ja) { if (lido.abrir_ate && !ja.abrir_ate) { ja.abrir_ate = lido.abrir_ate; aviso(`✔ Abrir até <b>${fmtData(lido.abrir_ate)}</b> · ${esc(nomeIt(ja))}`, '#2e7d32'); return render(); }
      return aviso(`⚠️ A série <b>${esc(serie)}</b> já foi contada.`, '#b85b16'); }
    // regra: todo colchão entra pela etiqueta amarela grande, que tem a NF de origem (garantia)
    const ehColchao = lido.rolled || /colch/i.test(lido.descricao || '') || unicos.some(c => produto(c.produto_id)?.tipo === 'colchao');
    if (C.local === 'deposito' && ehColchao && !lido.nf) return aviso('<b>Colchão: fotografe a etiqueta amarela grande</b>, a que tem <b>NF</b> e <b>PEDIDO</b>. Essa foto não trouxe a nota, então o colchão não foi contado.', '#c0392b');
    // termo de autenticidade da Restonic (pela série e código do colchão): traz a NF de faturamento
    let termo = null;
    if (ehColchao) {
      const cod = so(lido.codigo) || so((S.custos && unicos[0] && custoDe(unicos[0].produto_id, unicos[0].medida)?.codigo_fornecedor) || '');
      if (!serie || cod.length !== 11) { if (C.local === 'showroom') return aviso('Não li a série ou o código do colchão na etiqueta. Tire a foto de novo, mais de perto.', '#c0392b'); }
      else { aviso('⏳ Buscando o termo na Restonic…');
        try { const t = await sb.functions.invoke('termo-nf', { body: { serie, codigo: cod } }); termo = t.data || { erro: t.error?.message || '' }; } catch (er) { termo = { erro: String(er.message || er) }; }
        if (C.local === 'showroom' && !termo?.ok) return aviso(`Não consegui a NF pelo termo da Restonic: ${esc(termo?.erro || '')} O colchão não foi contado.`, '#c0392b');
        if (C.local === 'deposito' && termo?.ok && lido.nf && termo.nf !== lido.nf) return aviso(`⚠️ A NF da etiqueta amarela (<b>${esc(lido.nf)}</b>) não bate com a do termo da Restonic (<b>${esc(termo.nf)}</b>). Confira a peça: o colchão não foi contado.`, '#c0392b'); }
    }
    const base = { serie, foto: url, chegou_loja: null, fabricado_em: lido.fabricado_em || null, abrir_ate: lido.abrir_ate || null, rolled: !!lido.rolled,
      nf_numero: lido.nf || termo?.nf || null, nf_data: lido.nf_data || termo?.nf_data || null, termo_url: termo?.path || null, pedido_fabrica: lido.pedido || null, pedido_loja: lido.pedido_cliente || null };
    // caixa (pillow top com 2, travesseiros com 5 ou 12): a série é da caixa, não de uma peça; conta a quantidade que vem nela
    const comCaixa = (b, c) => { const fat = Number(c.fator) > 1 ? Number(c.fator) : 1, it = { ...b, produto_id: c.produto_id, medida: c.medida || 'Único' };
      return fat > 1 ? { ...it, serie: null, caixa_serie: b.serie, qtd: fat } : { ...it, qtd: 1 }; };
    if (unicos.length === 1) { const c = unicos[0];
      if (!serie && produto(c.produto_id)?.tipo === 'colchao') { const s = so(prompt(`É ${nomeInt(c.produto_id)} ${medidaTxt(c.medida) || ''}. Não li o nº de série, digite (só números) ou deixe vazio:`) || ''); base.serie = s || null; }
      return adicionar(comCaixa(base, c)); }
    if (unicos.length > 1) { aviso(`Li o código <b>${esc(lido.codigo || '')}</b>. Qual é?<br>${unicos.map((c, k) => `<button class="btn sec peq" style="margin:4px 4px 0 0" data-ce="${k}">${esc(nomeInt(c.produto_id) || '?')} ${esc(medidaTxt(c.medida) || '')}</button>`).join('')}`, '#b85b16');
      return $$('[data-ce]').forEach(b => b.onclick = () => { const c = unicos[Number(b.dataset.ce)]; adicionar(comCaixa(base, c)); }); }
    escolherProduto(base);
  };
  const gravar = async () => {
    const sr = C.local === 'showroom', tot = C.itens.reduce((s, x) => s + (Number(x.qtd) || 1), 0);
    if (!confirm(`Gravar a contagem do ${sr ? 'SHOWROOM' : 'DEPÓSITO'}: ${tot} peça(s)?${C.completa ? `\n\nComo você marcou que contou tudo, o que estava no sistema e não foi contado sai do ${sr ? 'showroom' : 'estoque'}.` : ''}`)) return;
    if (!(await pinOk('gravar a contagem'))) return;
    const b = $('#ctGrava'); b.disabled = true; b.textContent = 'Gravando…';
    const { data, error } = await sb.rpc('gravar_contagem', { p_local: C.local, p_itens: C.itens.map(x => ({ produto_id: x.produto_id, medida: x.medida || 'Único', qtd: Number(x.qtd) || 1, serie: x.serie || null, foto: x.foto || null, chegou_loja: x.chegou_loja || (sr ? prodSerie(x.serie) : null), oferta_em: sr ? ofertaDe(x) : null, abrir_ate: x.abrir_ate || null, veio_aberto: !!x.veio_aberto, tecido: x.tecido || null, nf_numero: x.nf_numero || null, nf_data: x.nf_data || null, termo_url: x.termo_url || null, pedido_fabrica: x.pedido_fabrica || null, pedido_loja: x.pedido_loja || null, fabricado_em: x.fabricado_em || null })), p_completa: C.completa, quem: S.perfil?.nome || '' });
    if (error) { b.disabled = false; b.textContent = '✔ Gravar contagem'; return falhou(error); }
    try { localStorage.removeItem(CT_KEY); } catch (e) { }
    toast(`Contagem gravada ✔ ${data.unidades} peça(s) com etiqueta${sr ? '' : ` · ${data.ajustes} acerto(s) no estoque`}`); location.hash = '#estoque';
  };
  render();
}

// ---------- Hoje: peças do showroom que já podem ir para oferta ----------
async function cardsShowroom(el) {
  if (!el) return;
  const lim2 = new Date(); lim2.setDate(lim2.getDate() + 60);
  const { data: rol } = await sb.from('unidades').select('id, produto_id, medida, serie, abrir_ate, local').is('venda_item_id', null).not('abrir_ate', 'is', null).lte('abrir_ate', lim2.toISOString().slice(0, 10)).order('abrir_ate');
  if (rol?.length) { const h2 = document.createElement('div'); const hoje = hojeISO();
    h2.innerHTML = `<h2>📦 Rolled perto da data de abrir <span class="muted small">(${rol.length})</span></h2>` + rol.map(u => `<div class="tarefa"><span class="tg ${u.abrir_ate < hoje ? 'atr' : 'hj'}">${u.abrir_ate < hoje ? 'VENCIDO' : 'ATÉ ' + fmtDataCurta(u.abrir_ate)}</span>
      <div class="info"><b>${esc(produto(u.produto_id)?.nome || '?')} ${esc(medidaTxt(u.medida) || '')}</b><small>abrir até ${fmtData(u.abrir_ate)}${u.serie ? ' · série ' + esc(u.serie) : ''}${u.local === 'showroom' ? ' · no showroom' : ''} · priorizar na venda ou desenrolar</small></div></div>`).join('');
    el.appendChild(h2); }
  const { data } = await sb.from('unidades').select('id, produto_id, medida, serie, chegou_loja, oferta_em').eq('local', 'showroom').is('venda_item_id', null).is('liberado_em', null).lte('oferta_em', hojeISO()).order('oferta_em');
  if (!data?.length) return;
  const h = document.createElement('div');
  h.innerHTML = `<h2>🛏️ Showroom: já pode entrar em oferta <span class="muted small">(${data.length})</span></h2>` + data.map(u => `<div class="tarefa"><span class="tg pr">OFERTA</span>
    <div class="info"><b>${esc(produto(u.produto_id)?.nome || '?')} ${esc(medidaTxt(u.medida) || '')}</b><small>pode ir para oferta desde ${fmtData(u.oferta_em)}${u.serie ? ' · série ' + esc(u.serie) : ''}</small></div>
    <button class="btn sec peq" data-lib="${u.id}">🏷️ Colocar em oferta</button></div>`).join('');
  el.appendChild(h);
  $$('[data-lib]', h).forEach(b => b.onclick = () => liberarShowroom(Number(b.dataset.lib), telaHoje));
}
async function liberarShowroom(id, depois) {
  if (!confirm('Colocar esta peça em oferta? Ela continua no showroom, só fica marcada como em oferta (pode vender).')) return;
  const { error } = await sb.rpc('liberar_showroom', { p_unidade: id, quem: S.perfil?.nome || '' });
  if (error) return falhou(error); toast('Peça em oferta ✔'); depois && depois();
}
