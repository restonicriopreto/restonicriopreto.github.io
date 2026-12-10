// ===== Restonic Rio Preto – Nota fiscal de venda (NF-e pela Focus) e notas recebidas =====
// Ambiente: homologação (teste, sem valor fiscal) até virar a chave em Ajustes (config nfe_ambiente = producao).
const NFE_TPAG = { pix: '17', dinheiro: '01', cartao: '03', debito: '04', a_prazo: '05', credito: '05' };
const nfeAmb = () => (S.config.nfe_ambiente === 'producao' ? 'producao' : 'homologacao');
const focus = async body => { const r = await sb.functions.invoke('focus', { body }); if (r.error) throw r.error; if (r.data?.erro) throw new Error(r.data.erro); return r.data; };
const erroFocus = d => { const x = d?.dados || {}; return [x.mensagem, ...(x.erros || []).map(e => `${e.campo || ''}: ${e.mensagem}`), x.mensagem_sefaz].filter(Boolean).join(' · ') || ('erro ' + d?.http); };
const b64Blob = (b64, tipo) => new Blob([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], { type: tipo });

// monta a nota a partir da venda (o que já saía nas notas da loja: VENDA USUARIO FINAL, CFOP 5102, CSOSN 102, PIS/COFINS 99)
function montarNFe(v, its, o) {
  const fora = (v.uf || 'SP').toUpperCase() !== 'SP';
  const soma = its.reduce((a, i) => a + Number(i.valor), 0), alvo = Number(v.valor_total) || soma;
  let acum = 0;
  const items = its.map((i, k) => {
    const p = produto(i.produto_id) || {}, ncm = String(p.ncm || '').replace(/\D/g, '');
    const bruto = k === its.length - 1 ? Math.round((alvo - acum) * 100) / 100 : Math.round(Number(i.valor) * alvo / soma * 100) / 100; acum += bruto;
    const fab = o.fabrica && (i.triangulada || !its.some(x => x.triangulada)), st = !!p.icms_st, cfop = fab ? (fora ? '6120' : '5120') : st ? (fora ? '6404' : '5405') : (fora ? '6102' : '5102');
    const cest = String(p.cest || (/^94042[19]/.test(ncm) ? '2806100' : '')).replace(/\D/g, '');
    return { numero_item: k + 1, codigo_produto: String(i.produto_id || i.id), descricao: `${semInterno(p.nome_lista || i.descricao || '')} ${medidaTxt(i.medida) || ''}`.trim().toUpperCase().slice(0, 120),
      cfop, unidade_comercial: p.unidade || 'UN', quantidade_comercial: Number(i.qtd), valor_unitario_comercial: Math.round(bruto / Number(i.qtd) * 10000) / 10000, valor_bruto: bruto,
      unidade_tributavel: p.unidade || 'UN', quantidade_tributavel: Number(i.qtd), valor_unitario_tributavel: Math.round(bruto / Number(i.qtd) * 10000) / 10000,
      codigo_ncm: ncm, ...(cest ? { cest } : {}), icms_origem: Number(p.origem || 0), icms_situacao_tributaria: st ? '500' : '102', pis_situacao_tributaria: '99', cofins_situacao_tributaria: '99' };
  });
  const pags = v.forma === 'varios' ? (v.pagamentos || []).map(p => ({ f: p.forma, val: Number(p.valor), deb: p.forma === 'debito' || /débito/i.test(p.bandeira || '') }))
    : [...(Number(v.entrada) ? [{ f: v.entrada_forma === 'dinheiro' ? 'dinheiro' : 'pix', val: Number(v.entrada) }] : []), { f: v.forma, val: alvo - Number(v.entrada || 0), deb: /débito/i.test(v.bandeira || '') }];
  const formas_pagamento = pags.filter(p => p.val > 0).map(p => { const t = p.f === 'cartao' && p.deb ? '04' : NFE_TPAG[p.f] || '99';
    return { indicador_pagamento: p.f === 'a_prazo' ? 1 : 0, forma_pagamento: t, valor_pagamento: Math.round(p.val * 100) / 100, ...(t === '03' || t === '04' ? { tipo_integracao: 2 } : {}) }; });
  const doc = String(v.cpf || '').replace(/\D/g, '');
  return { natureza_operacao: 'VENDA USUARIO FINAL', data_emissao: new Date().toISOString(), tipo_documento: 1, finalidade_emissao: 1, consumidor_final: 1, presenca_comprador: 1, local_destino: fora ? 2 : 1,
    cnpj_emitente: '47190232000113', ...(doc.length === 14 ? { cnpj_destinatario: doc } : { cpf_destinatario: doc }), nome_destinatario: (v.cliente_nome || '').toUpperCase().slice(0, 60),
    logradouro_destinatario: v.endereco || '', numero_destinatario: v.numero_end || 'S/N', ...(v.complemento ? { complemento_destinatario: v.complemento } : {}), bairro_destinatario: v.bairro || '',
    municipio_destinatario: v.cidade || '', uf_destinatario: (v.uf || 'SP').toUpperCase(), cep_destinatario: String(v.cep || '').replace(/\D/g, ''), pais_destinatario: 'Brasil',
    ...(v.telefone ? { telefone_destinatario: String(v.telefone).replace(/\D/g, '') } : {}), ...(v.email ? { email_destinatario: v.email } : {}),
    indicador_inscricao_estadual_destinatario: 9, modalidade_frete: 9, valor_produtos: alvo, valor_total: alvo, items, formas_pagamento,
    informacoes_adicionais_contribuinte: o.obs };
}

async function abrirNotaFiscal(vendaId) {
  const [{ data: v, error }, { data: notas }] = await Promise.all([sb.from('vendas').select('*, venda_itens(*)').eq('id', vendaId).single(),
    sb.from('nfe_saida').select('*').eq('venda_id', vendaId).order('id', { ascending: false })]);
  if (error) return falhou(error);
  const its = (v.venda_itens || []).filter(i => !i.devolvido_em).sort((a, b) => a.ordem - b.ordem);
  const atual = (notas || []).find(n => ['autorizado', 'processando_autorizacao'].includes(n.status));
  const m = document.createElement('div'); m.className = 'modal'; document.body.appendChild(m); m.__fechar = () => m.remove();
  const o = { fabrica: (v.venda_itens || []).some(i => i.triangulada && !i.devolvido_em), amb: atual?.ambiente || nfeAmb(), obs: `PEDIDO DE COMPRA NR. ${v.numero} - PAGTO ${textoPagamento(v).toUpperCase()}` };
  if (o.fabrica) o.obs += ' | Mercadoria sera entregue por Orbhes Espumas e Colchoes Ltda, CNPJ: 05.937.946/0001-00, IE: 254.656.420';
  const desenhar = n => {
    const d = montarNFe(v, its, o), faltam = [];
    if (!d.cpf_destinatario && !d.cnpj_destinatario) faltam.push('CPF do cliente'); if (!d.logradouro_destinatario || !d.cep_destinatario || !d.municipio_destinatario) faltam.push('endereço completo do cliente');
    d.items.forEach(x => { if (x.codigo_ncm.length !== 8) faltam.push('a classificação fiscal do produto ' + x.descricao + ' (me avise que eu cadastro)'); });
    const horas = n?.emitida_em ? (Date.now() - new Date(n.emitida_em)) / 36e5 : 0;
    m.innerHTML = `<div class="painel" style="max-width:820px;width:100%"><div class="row"><h1 style="margin:0">Nota fiscal · venda ${v.numero}</h1><span class="sp"></span><button class="x" data-x>×</button></div>
     ${o.amb === 'homologacao' ? '<p><span class="vtag a">TESTE (homologação) · sem valor fiscal</span></p>' : '<p><span class="vtag v">PRODUÇÃO · nota de verdade</span></p>'}
     ${n ? `<div class="card"><h3>${n.status === 'autorizado' ? `✅ NF ${esc(n.numero)} série ${esc(n.serie)} autorizada` : n.status === 'cancelado' ? `❌ NF ${esc(n.numero)} cancelada` : '⏳ ' + esc(n.status)}</h3>
        <p class="small">${n.chave ? 'Chave ' + esc(n.chave) + '<br>' : ''}${n.emitida_em ? 'Emitida ' + new Date(n.emitida_em).toLocaleString('pt-BR') : ''}${n.mensagem ? '<br>' + esc(n.mensagem) : ''}</p>
        <div class="row" style="flex-wrap:wrap;gap:8px">${n.danfe_url ? `<a class="btn sec peq" href="${esc(n.danfe_url)}" target="_blank" rel="noopener">📄 DANFE (PDF)</a>` : ''}${n.xml_url ? `<a class="btn sec peq" href="${esc(n.xml_url)}" target="_blank" rel="noopener">XML</a>` : ''}
          ${n.status === 'autorizado' ? `<button class="btn sec peq" id="nfWa">💬 Enviar ao cliente</button><button class="btn sec peq" id="nfCce">✏️ Carta de correção (${(n.cces || []).length}/20)</button><button class="btn sec peq" id="nfCan" style="color:#c0392b">❌ Cancelar ${horas < 24 ? `(faltam ${Math.max(0, Math.floor(24 - horas))}h)` : '(prazo de 24h passou)'}</button>` : ''}
          ${n.status === 'processando_autorizacao' ? '<button class="btn sec peq" id="nfAtu">🔄 Atualizar</button>' : ''}</div>
        ${(n.cces || []).length ? `<p class="small muted" style="margin-top:6px">Cartas: ${n.cces.map(c => `<a href="${esc(c.url || '#')}" target="_blank" rel="noopener">${esc(c.data || '')}</a>`).join(' · ')}</p>` : ''}</div>` : ''}
     ${!n || n.status === 'cancelado' ? `<div class="card"><h3>Conferir antes de emitir</h3>
        <p class="small">${esc(d.nome_destinatario)} · ${esc(d.cpf_destinatario || d.cnpj_destinatario || 'sem CPF')}<br>${esc(d.logradouro_destinatario)}, ${esc(d.numero_destinatario)} · ${esc(d.bairro_destinatario)} · ${esc(d.municipio_destinatario)}/${esc(d.uf_destinatario)} · CEP ${esc(d.cep_destinatario)}</p>
        <table class="t compacto" style="box-shadow:none"><tr><th>Item</th><th style="text-align:right">Qtd</th><th style="text-align:right">Valor</th></tr>
        ${d.items.map(x => `<tr><td class="small">${esc(x.descricao)}</td><td style="text-align:right">${x.quantidade_comercial}</td><td style="text-align:right">${brl2(x.valor_bruto)}</td></tr>`).join('')}
        <tr><td colspan="2"><b>Total</b></td><td style="text-align:right"><b>${brl2(d.valor_total)}</b></td></tr></table>
        <p class="small" style="margin-top:6px">Pagamento: ${d.formas_pagamento.map(f => `${{ '17': 'PIX', '01': 'Dinheiro', '03': 'Crédito', '04': 'Débito', '05': 'Crédito loja/a prazo' }[f.forma_pagamento] || f.forma_pagamento} ${brl2(f.valor_pagamento)}`).join(' + ')}</p>
        <label class="tog" style="margin-top:6px"><input type="checkbox" id="nfFab" ${o.fabrica ? 'checked' : ''}> A Orbhes entrega direto no cliente</label>
        <label class="l" style="margin-top:8px">Informações adicionais</label><textarea class="in" id="nfObs" rows="2">${esc(o.obs)}</textarea>
        ${faltam.length ? `<p class="small" style="color:#c0392b;margin-top:6px">Falta: ${faltam.map(esc).join(' · ')}. Complete na venda.</p>` : ''}
        <div class="row" style="margin-top:10px;gap:8px;flex-wrap:wrap"><select class="in" id="nfAmb" style="width:auto"><option value="homologacao" ${o.amb === 'homologacao' ? 'selected' : ''}>Teste (homologação)</option><option value="producao" ${o.amb === 'producao' ? 'selected' : ''}>Produção (vale de verdade)</option></select>
          <span class="sp"></span><button class="btn sec" id="nfEsp">📄 Espelho</button><button class="btn" id="nfEmi" ${faltam.length ? 'disabled' : ''}>✅ Emitir</button></div>
        <p class="small muted" style="margin-top:6px">O espelho é um PDF sem valor fiscal, para conferir (e mandar ao Valdinei) antes de enviar à Sefaz.</p></div>` : ''}
     <p class="small muted"><a href="#" id="nfInu">Inutilizar um número pulado…</a></p></div>`;
    $('[data-x]', m).onclick = m.__fechar;
    const obs = $('#nfObs', m); if (obs) obs.oninput = () => o.obs = obs.value;
    const fab = $('#nfFab', m); if (fab) fab.onchange = () => { o.fabrica = fab.checked; if (o.fabrica && !/ORBHES/.test(o.obs)) o.obs += ' | Mercadoria sera entregue por Orbhes Espumas e Colchoes Ltda, CNPJ: 05.937.946/0001-00, IE: 254.656.420'; desenhar(n); };
    const amb = $('#nfAmb', m); if (amb) amb.onchange = () => { if (amb.value === 'producao' && !confirm('Produção emite nota de VERDADE na Sefaz. Continuar?')) { amb.value = 'homologacao'; return; } o.amb = amb.value; desenhar(n); };
    const esp = $('#nfEsp', m); if (esp) esp.onclick = async () => { esp.disabled = true; esp.textContent = 'Gerando…';
      try { const r = await focus({ acao: 'espelho', amb: o.amb, dados: montarNFe(v, its, o) }); if (!r.base64) throw new Error(erroFocus(r)); window.open(URL.createObjectURL(b64Blob(r.base64, 'application/pdf')), '_blank'); }
      catch (e) { falhou(e); } esp.disabled = false; esp.textContent = '📄 Espelho'; };
    const emi = $('#nfEmi', m); if (emi) emi.onclick = async () => {
      if (!confirm(o.amb === 'producao' ? 'Emitir a NOTA DE VERDADE agora? Depois só cancela (24h) ou com carta de correção.' : 'Emitir em TESTE (homologação)?')) return;
      emi.disabled = true; emi.textContent = 'Enviando à Sefaz…';
      const dados = montarNFe(v, its, o), ref = `v${v.id}-${Date.now()}`;
      const { data: reg, error: e1 } = await sb.from('nfe_saida').insert({ venda_id: v.id, ref, ambiente: o.amb, status: 'enviando', dados, criado_por: S.perfil?.nome || '' }).select('*').single();
      if (e1) return falhou(e1);
      try { const r = await focus({ acao: 'emitir', amb: o.amb, ref, dados }); await salvarRetorno(reg, r, v); } catch (e) { await sb.from('nfe_saida').update({ status: 'erro', mensagem: String(e.message || e) }).eq('id', reg.id); falhou(e); }
      m.remove(); abrirNotaFiscal(v.id); };
    const atu = $('#nfAtu', m); if (atu) atu.onclick = async () => { try { const r = await focus({ acao: 'consultar', amb: n.ambiente, ref: n.ref }); await salvarRetorno(n, r, v); } catch (e) { return falhou(e); } m.remove(); abrirNotaFiscal(v.id); };
    const can = $('#nfCan', m); if (can) can.onclick = async () => {
      if (horas >= 24 && !confirm('Já passou o prazo de 24h. Em SP ainda dá para pedir até 480h, mas pode haver multa. Tentar mesmo assim? (O normal agora é nota de devolução ou carta de correção.)')) return;
      const j = (prompt('Motivo do cancelamento (mínimo 15 letras):') || '').trim(); if (j.length < 15) return toast('O motivo precisa ter pelo menos 15 caracteres', true);
      try { const r = await focus({ acao: 'cancelar', amb: n.ambiente, ref: n.ref, justificativa: j }); if (r.dados?.status !== 'cancelado') throw new Error(erroFocus(r));
        await sb.from('nfe_saida').update({ status: 'cancelado', cancelada_em: new Date().toISOString(), justificativa: j }).eq('id', n.id); await sb.from('vendas').update({ nf_numero: null }).eq('id', v.id); toast('Nota cancelada ✔'); }
      catch (e) { return falhou(e); } m.remove(); abrirNotaFiscal(v.id); };
    const cce = $('#nfCce', m); if (cce) cce.onclick = () => cartaCorrecao(n, () => { m.remove(); abrirNotaFiscal(v.id); });
    const wa = $('#nfWa', m); if (wa) wa.onclick = () => window.open(linkWA(v.telefone, `Olá ${(v.cliente_nome || '').split(' ')[0]}! Segue a nota fiscal da sua compra na Restonic Rio Preto (pedido ${v.numero}): ${n.danfe_url}`), '_blank');
    $('#nfInu', m).onclick = e => { e.preventDefault(); inutilizarNumero(o.amb); };
  };
  desenhar(atual || (notas || [])[0]);
}
// grava o retorno da Focus e guarda o PDF e o XML no nosso armazenamento
async function salvarRetorno(reg, r, v) {
  const x = r.dados || {}, st = x.status || (r.http >= 400 ? 'erro' : reg.status);
  const up = { status: st, mensagem: st === 'autorizado' ? null : erroFocus(r), numero: x.numero || reg.numero, serie: x.serie || reg.serie, chave: x.chave_nfe || reg.chave, caminho_danfe: x.caminho_danfe || reg.caminho_danfe, caminho_xml: x.caminho_xml_nota_fiscal || reg.caminho_xml };
  if (st === 'autorizado') {
    up.emitida_em = reg.emitida_em || new Date().toISOString();
    for (const [campo, cam, ext, tipo] of [['danfe_url', up.caminho_danfe, 'pdf', 'application/pdf'], ['xml_url', up.caminho_xml, 'xml', 'application/xml']]) {
      if (!cam || reg[campo]) continue;
      try { const b = await focus({ acao: 'baixar', amb: reg.ambiente, caminho: cam }); if (!b.base64) continue;
        const path = `nfe/${reg.ambiente}/${up.chave}.${ext}`; const { error } = await sb.storage.from('fotos').upload(path, b64Blob(b.base64, tipo), { upsert: true, contentType: tipo });
        if (!error) up[campo] = sb.storage.from('fotos').getPublicUrl(path).data.publicUrl; } catch (e) { }
    }
    if (reg.ambiente === 'producao') await sb.from('vendas').update({ nf_numero: up.numero }).eq('id', v.id);
  }
  const { error } = await sb.from('nfe_saida').update(up).eq('id', reg.id); if (error) throw error;
  toast(st === 'autorizado' ? `NF ${up.numero} autorizada ✔` : st === 'processando_autorizacao' ? 'Sefaz processando… toque em Atualizar' : 'Nota não autorizada: ' + up.mensagem, st !== 'autorizado' && st !== 'processando_autorizacao');
}
function cartaCorrecao(n, depois) {
  if ((n.cces || []).length >= 20) return toast('Essa nota já tem 20 cartas (o máximo)', true);
  const m = document.createElement('div'); m.className = 'modal'; document.body.appendChild(m);
  m.innerHTML = `<div class="painel" style="max-width:560px;width:100%"><div class="row"><h1 style="margin:0">Carta de correção · NF ${esc(n.numero)}</h1><span class="sp"></span><button class="x" data-x>×</button></div>
    <p class="small">Serve para corrigir dados como CFOP, informações adicionais e transporte. <b>Não</b> pode mudar valores, impostos (base, alíquota), quem compra/vende nem a data de saída: aí é cancelar (24h) ou nota de devolução.</p>
    <p class="small muted">Cada carta nova substitui a anterior: escreva a correção completa.</p>
    <textarea class="in" id="ccTxt" rows="4" maxlength="1000" placeholder="Ex.: Onde se lê CFOP 5102, leia-se CFOP 5405."></textarea><div class="small muted" id="ccN">0/1000 (mínimo 15)</div>
    <div class="row" style="margin-top:8px"><span class="sp"></span><button class="btn" id="ccOk">Enviar carta</button></div></div>`;
  $('[data-x]', m).onclick = () => m.remove();
  $('#ccTxt', m).oninput = e => $('#ccN', m).textContent = `${e.target.value.length}/1000 (mínimo 15)`;
  $('#ccOk', m).onclick = async () => { const t = $('#ccTxt', m).value.trim(); if (t.length < 15) return toast('Mínimo de 15 caracteres', true);
    try { const r = await focus({ acao: 'cce', amb: n.ambiente, ref: n.ref, correcao: t }); const x = r.dados || {}; if (x.status !== 'autorizado') throw new Error(erroFocus(r));
      let url = null; if (x.caminho_pdf_carta_correcao) { try { const b = await focus({ acao: 'baixar', amb: n.ambiente, caminho: x.caminho_pdf_carta_correcao });
        const path = `nfe/${n.ambiente}/${n.chave}-cce${(n.cces || []).length + 1}.pdf`; await sb.storage.from('fotos').upload(path, b64Blob(b.base64, 'application/pdf'), { upsert: true, contentType: 'application/pdf' }); url = sb.storage.from('fotos').getPublicUrl(path).data.publicUrl; } catch (e) { } }
      await sb.from('nfe_saida').update({ cces: [...(n.cces || []), { texto: t, data: new Date().toLocaleString('pt-BR'), url }] }).eq('id', n.id); toast('Carta de correção registrada ✔'); m.remove(); depois(); }
    catch (e) { falhou(e); } };
}
async function inutilizarNumero(amb) {
  const serie = prompt('Série (a loja usa 2):', '2'); if (!serie) return;
  const de = prompt('Número inicial a inutilizar:'); if (!de) return; const ate = prompt('Número final:', de); if (!ate) return;
  const j = (prompt('Motivo (mínimo 15 letras):', 'Numero pulado por erro na emissao') || '').trim(); if (j.length < 15) return toast('Motivo muito curto', true);
  if (!confirm(`Inutilizar a numeração ${de} a ${ate} da série ${serie} em ${amb === 'producao' ? 'PRODUÇÃO' : 'teste'}?`)) return;
  try { const r = await focus({ acao: 'inutilizar', amb, serie, de, ate, justificativa: j }); if (!['autorizado', 'inutilizado'].includes(r.dados?.status) && r.http >= 300) throw new Error(erroFocus(r)); toast('Numeração inutilizada ✔'); } catch (e) { falhou(e); }
}

// ---------- Hoje: notas que a fábrica (ou outro fornecedor) emitiu contra a loja ----------
async function cardsRecebidas(el) {
  if (!el || nfeAmb() !== 'producao') return;
  let r; try { r = await focus({ acao: 'recebidas', amb: 'producao', pendente_ciencia: 1 }); } catch (e) { return; }
  const l = (Array.isArray(r.dados) ? r.dados : []).filter(n => n.situacao === 'autorizada'); if (!l.length) return;
  const h = document.createElement('div');
  h.innerHTML = `<h2>🧾 Notas emitidas contra a loja <span class="muted small">(${l.length})</span></h2>` + l.map(n => `<div class="tarefa"><span class="tg hj">NOVA</span><div class="info"><b>${esc(n.nome_emitente)} · ${brl2(n.valor_total)}</b><small>emitida ${fmtData(String(n.data_emissao).slice(0, 10))} · chave …${esc(String(n.chave_nfe).slice(-8))}</small></div>
    <button class="btn sec peq" data-cie="${esc(n.chave_nfe)}">✔ Ok, ciente</button><button class="btn lnk peq" data-des="${esc(n.chave_nfe)}">✖ Não reconheço</button></div>`).join('');
  el.prepend(h);
  $$('[data-cie]', h).forEach(b => b.onclick = async () => { b.disabled = true; b.textContent = 'Registrando…';
    try { const r1 = await focus({ acao: 'manifestar', amb: 'producao', chave: b.dataset.cie, tipo: 'ciencia' }); if (r1.http >= 300) throw new Error(erroFocus(r1));
      const x = await focus({ acao: 'xml_recebida', amb: 'producao', chave: b.dataset.cie });
      if (!x.base64) { toast('Ciência registrada ✔ O XML completo chega em alguns minutos; volte aqui depois.'); return telaHoje(); }
      const xml = new TextDecoder().decode(Uint8Array.from(atob(x.base64), c => c.charCodeAt(0))); conferirNota(lerXmlNota(xml), xml);
    } catch (e) { b.disabled = false; b.textContent = '✔ Ok, ciente'; falhou(e); } });
  $$('[data-des]', h).forEach(b => b.onclick = async () => { if (!confirm('Registrar na Sefaz que a loja NÃO reconhece esta nota? Use só para nota que vocês não compraram.')) return;
    try { const r1 = await focus({ acao: 'manifestar', amb: 'producao', chave: b.dataset.des, tipo: 'desconhecimento' }); if (r1.http >= 300) throw new Error(erroFocus(r1)); toast('Desconhecimento registrado ✔'); telaHoje(); } catch (e) { falhou(e); } });
}
