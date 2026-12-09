// ===== Restonic Rio Preto – Vendas (fechar venda, lista, detalhe, pedido impresso) =====
const FORMAS = { pix: 'PIX', dinheiro: 'Dinheiro', cartao: 'Cartão', a_prazo: 'A prazo' };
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
      its.push({ grupo, fav, produto_id: op.produto_id, descricao: op.produto_nome, tipo: p?.tipo || 'colchao', medida: op.medida, tecido: op.tecido || '', obs: p?.tipo === 'colchao' ? '' : (l.tecido || ''), qtd: q, tabela: c.colchao / q });
      if (l.base_id) { const b = produto(l.base_id); its.push({ grupo, fav, produto_id: l.base_id, descricao: l.base_nome, tipo: b?.tipo || 'base', medida: medidaBase(b, op.medida), tecido: b?.tecs.length ? (l.tecido || '') : '', obs: b?.tecs.length ? '' : (l.tecido || ''), qtd: q, tabela: c.base / q }); }
      (l.extras || []).forEach((x, k) => { const xp = produto(x.produto_id); its.push({ grupo, fav, produto_id: x.produto_id, descricao: x.nome, tipo: xp?.tipo || 'acessorio', medida: x.medida, tecido: x.tecido || '', obs: '', qtd: q, tabela: (c.extras[k]?.valor || x.preco_18x * q) / q }); });
    });
  });
  // mesma peça em duas opções (ex.: o colchão nas linhas de base) aparece uma vez só
  const vistos = {}, unicos = [];
  its.forEach(x => { const k = [x.grupo.split('.')[0], x.produto_id, x.medida, x.tecido].join('|'); if (vistos[k]) { if (x.fav) vistos[k].fav = true; return; } vistos[k] = x; unicos.push(x); });
  return unicos
    .map((x, n) => ({ ...x, ordem: n, sel: x.fav, manual: false, origem: 'pedido', data_pedido: hojeISO(), valor: x.tabela * x.qtd }));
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
  const saldos = await saldosEstoque([...new Set(its.map(x => x.produto_id).filter(Boolean))]);
  const V = {
    orcamento_id: o.id, cliente_id: o.cliente_id || null, cliente_nome: o.cliente_nome, telefone: o.telefone,
    cpf: cli.cpf || '', email: cli.email || '', endereco: cli.endereco || '', numero_end: cli.numero_end || '', complemento: cli.complemento || '', bairro: cli.bairro || '',
    cidade: cli.cidade || o.cidade || '', uf: cli.uf || 'SP', cep: cli.cep || '', referencia: cli.referencia || '',
    vendedor: o.atendente_nome || S.perfil?.nome || '', data: hojeISO(), forma: 'pix', parcelas: 1, intervalo_dias: 30,
    conta: 'Itaú', taxa_pct: 0, entrada: 0, entrada_forma: 'pix', totalFixo: null, sug: (o.faixas || FX_PADRAO).includes('pix') ? 'pix' : '', outro: false, entrega_prevista: '', obs: '', bandeira: 'Visa/Master', debito: false, comissao: !!o.arquiteto, arquiteto_nome: ''
  };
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
  // opções que foram para o cliente no orçamento
  const sugestoes = () => {
    const s = (o.faixas || FX_PADRAO).filter(k => k !== 'pix').map(k => { const f = FAIXAS.find(x => x.k === k); return { k, rot: f.n + 'x', forma: 'cartao', parcelas: f.n, entrada: 0 }; });
    if (o.entrada) { const n = Number(o.entrada_parcelas) || 18; s.push({ k: 'ent', rot: 'Entrada ' + brl(o.entrada) + ' + ' + n + 'x', forma: 'cartao', parcelas: n, entrada: Number(o.entrada) }); }
    if ((o.faixas || FX_PADRAO).includes('pix')) s.push({ k: 'pix', rot: 'PIX', forma: 'pix', parcelas: 1, entrada: 0 });
    s.push({ k: 'gaveta', rot: 'Desc. Gaveta', forma: 'pix', parcelas: 1, entrada: 0, gaveta: true });
    return s;
  };
  // texto claro da condição escolhida
  const descPag = () => {
    const E = Number(V.entrada) || 0, tot = total(), rest = tot - E, n = Math.max(1, V.parcelas || 1);
    const f = V.forma === 'pix' ? (V.gaveta ? 'no PIX (desc. gaveta)' : 'no PIX') : V.forma === 'dinheiro' ? 'em dinheiro' : V.forma === 'cartao' ? (V.debito || n <= 1 ? 'no cartão à vista' : `em <b>${n}x de ${brl(Math.floor(rest / n))}</b> no cartão`) : `a prazo em <b>${n}x de ${brl(rest / n)}</b>`;
    return (E ? `Entrada <b>${brl(E)}</b> ${V.entrada_forma === 'dinheiro' ? 'em dinheiro' : 'no PIX'} + restante ${brl(rest)} ${f}` : `<b>${brl(tot)}</b> ${f}`) + `<div class="small muted" style="margin-top:2px">Total da venda: ${brl(tot)}</div>`;
  };
  const aplicarSug = g => { Object.assign(V, { forma: g.forma, parcelas: g.parcelas, entrada: g.entrada, entrada_forma: 'pix', debito: false, sug: g.k, outro: false, totalFixo: null, gaveta: !!g.gaveta }); V.taxa_pct = V.forma === 'cartao' ? taxaAuto() : 0; its.forEach(x => x.manual = false); recalc(); };
  const total = () => its.filter(x => x.sel).reduce((s, x) => s + Number(x.valor || 0), 0);
  const chave = x => [x.produto_id, x.medida, x.tecido || ''].join('|');

  let desenhando = false;
  const desenhar = () => {
    if (desenhando) return; desenhando = true;
    const ae = document.activeElement; if (ae && m.contains(ae)) ae.blur();
    const tot = total(), E = Number(V.entrada) || 0, liq = Math.round((E + (tot - E) * (1 - Number(V.taxa_pct || 0) / 100)) * 100) / 100;
    const grupos = [...new Set(its.map(x => x.grupo.split('.')[0]))];
    m.innerHTML = `<div class="painel" style="max-width:1100px;width:100%">
      <div class="row"><h1 style="margin:0">Fechar venda</h1><span class="muted">Orçamento nº ${o.numero} · ${esc(o.cliente_nome)}</span><span class="sp"></span><button class="x" id="vfX">×</button></div>
      <div class="vcols">
       <div>
        <div class="card"><h3>Itens — marque só o que fechou e ajuste o valor</h3>
         ${grupos.map(g => `<div class="small muted" style="margin:8px 0 4px">${g}</div>` + its.map((x, n) => x.grupo.split('.')[0] !== g ? '' : (() => {
            const s = saldos[chave(x)], tem = s ? s.saldo : 0;
            return `<div class="vit ${x.sel ? '' : 'off'}" data-n="${n}">
             <div class="row"><input type="checkbox" data-sel ${x.sel ? 'checked' : ''}><div class="sp"><b>${esc(x.descricao)}</b><div class="small muted">${TIPO_TXT[x.tipo] || ''} · ${esc(medidaTxt(x.medida) || 'tamanho único')}${x.tecido ? ' · ' + esc(x.tecido) : ''}</div></div>
              <input class="in" data-qtd value="${x.qtd}" inputmode="numeric" style="width:52px;text-align:center" title="Quantidade">
              <input class="in" data-val value="${num(x.valor)}" inputmode="decimal" style="width:110px;text-align:right;font-weight:700" title="Valor total do item"></div>
             ${x.sel ? `<div class="row" style="margin:8px 0 0 26px;flex-wrap:wrap">
              <span class="estq ${tem > 0 ? 'ok' : ''}">${tem > 0 ? tem + ' na loja' : '0 na loja'}</span>
              <div class="seg" data-orig>${tem >= x.qtd ? `<span class="${x.origem === 'estoque' && x.levou ? 'on' : ''}" data-o="levou" title="Sai da loja agora com o cliente">Levou na hora</span><span class="${x.origem === 'estoque' && !x.levou ? 'on' : ''}" data-o="estoque">Entregar do estoque</span>` : ''}<span class="${x.origem === 'pedido' ? 'on' : ''}" data-o="pedido">Pedir ao fornecedor</span></div>
              ${x.origem === 'pedido' ? `<label class="small muted" style="display:inline-flex;align-items:center;gap:6px;white-space:nowrap">Pedir em <input type="date" class="in" data-dped value="${x.data_pedido || ''}" style="width:auto"></label>` : ''}
              <input class="in" data-obs value="${esc(x.obs || '')}" placeholder="Obs. (cor, pés, detalhe)" style="flex:1;min-width:160px">
             </div>` : ''}
            </div>`; })()).join('')).join('')}
        </div>
        <div class="card"><h3>Cliente (complete o que faltar)</h3>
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
         <div class="chips" id="vSug">${sugestoes().map(g => `<span class="chip ${V.sug === g.k && !V.outro ? 'on' : ''}" data-g="${g.k}">${esc(g.rot)}</span>`).join('')}<span class="chip ${V.outro ? 'on' : ''}" data-g="outro">Outra condição</span></div>
         <div style="margin:10px 0;padding:10px 12px;border-radius:8px;background:#eef2fb;font-size:15px">${descPag()}</div>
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
          ${V.forma === 'cartao' ? `<div style="grid-column:1/-1"><label class="l">Bandeira (o preço não muda; muda só a taxa da máquina)</label><div class="chips" id="vBand">${Object.keys(S.config.taxas_cartao || {}).map(b => { const t = (S.config.taxas_cartao[b] || {})[V.debito ? 'debito' : String(V.parcelas || 1)]; return `<span class="chip ${V.bandeira === b ? 'on' : ''}" data-b="${esc(b)}">${esc(b)}${t != null ? ' · ' + String(t).replace('.', ',') + '%' : ''}</span>`; }).join('')}</div></div>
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
         ${E ? `<div class="row"><span class="sp">Entrada (${V.entrada_forma === 'dinheiro' ? 'dinheiro' : 'PIX'})</span><span>${brl(E)}</span></div><div class="row"><span class="sp">Restante ${V.forma === 'cartao' || V.forma === 'a_prazo' ? 'em ' + V.parcelas + 'x de ' + brl(Math.floor((tot - E) / (V.parcelas || 1))) : ''}</span><span>${brl(tot - E)}</span></div>` : ''}
         ${V.forma === 'cartao' ? `<div class="row"><span class="sp">Taxa da máquina</span><span>− ${brl(tot - liq)}</span></div><div class="row"><span class="sp">Valor líquido</span><b>${brl(liq)}</b></div>` : ''}
         ${V.forma === 'a_prazo' ? `<div class="small muted" style="margin-top:6px">${V.parcelas}x de ${brl((tot - E) / (V.parcelas || 1))} a cada ${V.intervalo_dias} dias → Contas a receber</div>` : ''}
         <div class="row" style="border-top:1px solid #eceff5;margin-top:8px;padding-top:8px;font-size:17px"><b class="sp">Total</b><b>${brl(tot)}</b></div>
         ${o.arquiteto ? `<div style="margin-top:10px;padding:8px;border-radius:8px;background:#eef2fb"><label class="tog"><input type="checkbox" id="vCom" ${V.comissao ? 'checked' : ''}> Gerar comissão do arquiteto: <b>${brl(Math.round(liq * 0.10 * 100) / 100)}</b> (10% do líquido)</label>
           ${V.comissao ? `<input class="in" data-v="arquiteto_nome" value="${esc(V.arquiteto_nome)}" placeholder="Nome do arquiteto" style="margin-top:6px">` : ''}</div>` : ''}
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
      $('[data-val]', el).onchange = e => { const v = Number(String(e.target.value).replace(/\./g, '').replace(',', '.')); if (!isNaN(v)) { x.valor = v; x.manual = true; } mexeu = true; desenhar(); };
      $$('[data-o]', el).forEach(s => s.onclick = () => { x.levou = s.dataset.o === 'levou'; x.origem = x.levou ? 'estoque' : s.dataset.o; mexeu = true; desenhar(); });
      const dp = $('[data-dped]', el); if (dp) dp.onchange = e => { x.data_pedido = e.target.value; mexeu = true; };
      const ob = $('[data-obs]', el); if (ob) ob.oninput = e => { x.obs = e.target.value; mexeu = true; };
    });
    $$('[data-v]', m).forEach(i => i.oninput = () => { mexeu = true; V[i.dataset.v] = i.value; if (['parcelas', 'taxa_pct', 'intervalo_dias'].includes(i.dataset.v)) { V[i.dataset.v] = i.dataset.v === 'taxa_pct' ? (Number(String(i.value).replace(',', '.')) || 0) : (parseInt(String(i.value).replace(/\D/g, '')) || 1); } });
    $$('[data-v="parcelas"],[data-v="taxa_pct"],[data-v="intervalo_dias"]', m).forEach(i => i.onchange = () => { if (i.dataset.v === 'parcelas' && V.forma === 'cartao') { if (V.parcelas > 1) V.debito = false; V.taxa_pct = taxaAuto(); } recalc(); desenhar(); });
    $$('#vBand .chip', m).forEach(ch => ch.onclick = () => { V.bandeira = ch.dataset.b; V.taxa_pct = taxaAuto(); mexeu = true; desenhar(); });
    const vdb = $('#vDeb', m); if (vdb) vdb.onchange = () => { V.debito = vdb.checked; if (V.debito) { V._parcAntes = V.parcelas; V.parcelas = 1; } else V.parcelas = V._parcAntes || V.parcelas; V.taxa_pct = taxaAuto(); mexeu = true; recalc(); desenhar(); };
    $$('#vForma .chip', m).forEach(c => c.onclick = () => { V.forma = c.dataset.f; V.gaveta = false; V.taxa_pct = V.forma === 'cartao' ? taxaAuto() : 0; if (V.forma === 'pix' || V.forma === 'dinheiro') V.parcelas = 1; mexeu = true; recalc(); desenhar(); });
    $$('#vSug .chip', m).forEach(c => c.onclick = () => { mexeu = true; if (c.dataset.g === 'outro') { V.outro = true; V.sug = ''; } else aplicarSug(sugestoes().find(g => g.k === c.dataset.g)); desenhar(); });
    const vo = $('#vOutro', m); if (vo) vo.onchange = () => { const T = numBR(vo.value), sel = its.filter(x => x.sel), base = sel.reduce((s, x) => s + x.tabela * x.qtd, 0); mexeu = true;
      if (!T || !base) { V.totalFixo = null; its.forEach(x => x.manual = false); recalc(); return desenhar(); }
      V.totalFixo = T; let acum = 0; sel.forEach((x, k) => { x.manual = true; x.valor = k < sel.length - 1 ? Math.round(T * x.tabela * x.qtd / base * 100) / 100 : Math.round((T - acum) * 100) / 100; acum += x.valor; }); desenhar(); };
    const ve = $('#vEnt', m); if (ve) ve.onchange = () => { const e = numBR(ve.value); const T = its.filter(x => x.sel).reduce((s, x) => s + x.tabela * x.qtd, 0);
      if (e / 0.9 >= T) { toast('A entrada cobre a venda toda: use PIX', true); ve.value = ''; return; } V.entrada = e > 0 ? e : 0; mexeu = true; recalc(); desenhar(); };
    const vef = $('#vEntF', m); if (vef) vef.onchange = () => { V.entrada_forma = vef.value; mexeu = true; };
    $$('[data-v="telefone"],[data-v="cpf"],[data-v="cep"]', m).forEach(i => i.onblur = () => { const k = i.dataset.v, f = { telefone: fmtTel, cpf: fmtCpf, cep: fmtCep }[k]; V[k] = f(i.value); i.value = V[k];
      if (k === 'cpf' && V.cpf) { const ok = docValido(V.cpf); i.style.borderColor = ok ? '' : '#c0392b'; if (!ok) toast('CPF/CNPJ inválido: confira os números', true); }
      if (k === 'cep' && soDigitos(V.cep).length === 8 && V._cepBusca !== V.cep) { V._cepBusca = V.cep; // busca o endereço pelo CEP
        fetch(`https://viacep.com.br/ws/${soDigitos(V.cep)}/json/`).then(r => r.json()).then(e => {
          if (e.erro) { i.style.borderColor = '#c0392b'; return toast('CEP não encontrado: confira os números', true); }
          i.style.borderColor = ''; if (e.logradouro) V.endereco = e.logradouro; if (e.bairro) V.bairro = e.bairro; V.cidade = normCidade(e.localidade || V.cidade); V.uf = e.uf || V.uf;
          desenhar(); setTimeout(() => { const n = $('[data-v="numero_end"]', m); if (n && !n.value) n.focus(); }, 50);
        }).catch(() => { }); }
      if (k === 'cep' && V.cep && soDigitos(V.cep).length !== 8) { i.style.borderColor = '#c0392b'; toast('CEP tem 8 números', true); } });
    const vc = $('#vCom', m); if (vc) vc.onchange = () => { V.comissao = vc.checked; mexeu = true; desenhar(); };
    $('#vfOk', m).onclick = confirmar;
    desenhando = false;
  };

  const confirmar = async () => {
    const sel = its.filter(x => x.sel);
    if (!sel.length) return toast('Marque pelo menos um item', true);
    const falta = [['cliente_nome', 'nome completo'], ['cpf', 'CPF'], ['telefone', 'telefone'], ['endereco', 'endereço'], ['numero_end', 'nº'], ['bairro', 'bairro'], ['cidade', 'cidade'], ['cep', 'CEP']]
      .filter(([k]) => !String(V[k] || '').trim() || (k === 'cpf' && !docValido(V.cpf)) || (k === 'cep' && soDigitos(V.cep).length !== 8));
    if (falta.length) { $$('[data-v]', m).forEach(i => i.style.borderColor = falta.some(([k]) => k === i.dataset.v) ? '#c0392b' : ''); return toast('Complete os dados do cliente: ' + falta.map(x => x[1] + (x[0] === 'cpf' && String(V.cpf || '').trim() ? ' (inválido)' : '')).join(', '), true); }
    if (V.comissao && !V.arquiteto_nome.trim()) return toast('Falta o nome do arquiteto da comissão', true);
    if ((V.forma === 'cartao' || V.forma === 'a_prazo') && !(V.parcelas >= 1)) return toast('Informe o número de parcelas', true);
    const semSaldo = sel.filter(x => x.origem === 'estoque' && !((saldos[chave(x)]?.saldo || 0) >= x.qtd));
    if (semSaldo.length) return toast(`Sem saldo na loja: ${semSaldo.map(x => x.descricao).join(', ')}. Marque "Pedir ao fornecedor".`, true);
    if (sel.some(x => !(Number(x.valor) > 0))) return toast('Tem item com valor zerado', true);
    const tot = total();
    const E = Number(V.entrada) || 0, rest = tot - E;
    const liq = Math.round((E + rest * (1 - Number(V.taxa_pct || 0) / 100)) * 100) / 100;
    const parc = [];
    if (V.forma === 'a_prazo') { const n = Math.max(1, V.parcelas || 1), vp = Math.round(rest / n * 100) / 100; for (let i = 1; i <= n; i++) parc.push({ parcela: i, vencimento: somaDias(V.data, V.intervalo_dias * i), valor: i < n ? vp : Math.round((rest - vp * (n - 1)) * 100) / 100 }); }
    const itens = sel.map((x, n) => ({ ordem: n, produto_id: x.produto_id, descricao: x.descricao, tipo: x.tipo, medida: x.medida, tecido: x.tecido, obs: x.obs, qtd: x.qtd, valor: x.valor, origem: x.origem, data_pedido: x.origem === 'pedido' ? x.data_pedido : null, entregue_em: x.origem === 'estoque' && x.levou ? V.data : null, entregue_por: x.origem === 'estoque' && x.levou ? (S.perfil?.nome || '') : null }));
    $('#vfOk', m).disabled = true;
    const { data, error } = await sb.rpc('salvar_venda', { v: { ...V, bandeira: V.forma === 'cartao' ? V.bandeira + (V.debito ? ' débito' : '') : '', valor_total: tot, valor_liquido: liq }, itens, parcelas: parc });
    if (error) { $('#vfOk', m).disabled = false; return falhou(error); }
    if (V.comissao) {
      const { error: ec } = await sb.from('pagar').insert({ fornecedor: V.arquiteto_nome.trim(), descricao: `Comissão da venda nº ${data.numero} (10% do líquido) · lançar os pontos no Estrelas`,
        categoria: 'Comissões', subcategoria: 'Arquitetos', valor: Math.round(liq * 0.10 * 100) / 100, vencimento: V.data, competencia: V.data.slice(0, 7) + '-01' });
      if (ec) toast('Venda registrada, mas a comissão não foi lançada: ' + ec.message, true);
    }
    m.remove(); toast(`Venda nº ${data.numero} registrada ✔`);
    location.hash = '#venda/' + data.id;
  };
  aplicarSug(sugestoes()[0]); desenhar(); // abre na condição mais cara que foi cotada
}

// ---------- lista de vendas ----------
const FV = { f: 'abertas', q: '' };
function situacao(v) {
  const its = v.venda_itens || [];
  if (v.entregue_em) return 'entregue';
  if (its.some(i => i.origem === 'pedido' && !i.chegou_em)) return its.some(i => i.entregue_em) ? 'parcial' : 'chegar';
  return its.some(i => i.entregue_em) ? 'parcial' : 'entregar';
}
async function telaVendas() {
  const main = moldura('vendas', `<h1>Vendas</h1>
    <div class="filtros"><div class="chips" id="fvf">${[['abertas', 'Em andamento'], ['chegar', 'A chegar'], ['entregar', 'A entregar'], ['entregue', 'Entregues'], ['todas', 'Todas']].map(([k, t]) => `<span class="chip ${FV.f === k ? 'on' : ''}" data-v="${k}">${t}</span>`).join('')}</div>
    <input class="in" id="fvq" placeholder="Buscar cliente, nº, CPF ou telefone…" value="${esc(FV.q)}"></div><div id="lv"><p class="muted">Carregando…</p></div>`);
  const { data, error } = await sb.from('vendas').select('*, venda_itens(origem, chegou_em, entregue_em, descricao)').order('numero', { ascending: false }).limit(500);
  if (error) return falhou(error);
  const render = () => {
    const q = semEsp(FV.q);
    const l = (data || []).filter(v => { const s = situacao(v); return (FV.f === 'todas' || (FV.f === 'abertas' ? s !== 'entregue' : FV.f === 'entregar' ? (s === 'entregar' || s === 'parcial') : s === FV.f)) && (!q || semEsp([v.numero, v.cliente_nome, v.cpf, v.telefone].join(' ')).includes(q)); });
    const tag = { chegar: '<span class="vtag a">A chegar</span>', entregar: '<span class="vtag c">A entregar</span>', entregue: '<span class="vtag v">Entregue</span>', parcial: '<span class="vtag c">Entregue parcial</span>' };
    $('#lv').innerHTML = l.length ? `<table class="t"><tr><th>Nº</th><th>Data</th><th>Cliente</th><th>Itens</th><th>Pagamento</th><th style="text-align:right">Total</th><th>Situação</th></tr>
      ${l.map(v => `<tr class="lnk" data-id="${v.id}"><td><b>${v.numero}</b></td><td>${fmtData(v.data)}</td><td>${esc(v.cliente_nome)}</td><td class="small">${esc((v.venda_itens || []).map(i => i.descricao).join(' + '))}</td><td>${FORMAS[v.forma]}${v.parcelas > 1 ? ' ' + v.parcelas + 'x' : ''}</td><td style="text-align:right">${brl(v.valor_total)}</td><td>${tag[situacao(v)]}</td></tr>`).join('')}</table>` : '<div class="vazio">Nenhuma venda aqui.</div>';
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
  const its = (v.venda_itens || []).sort((a, b) => a.ordem - b.ordem), rec = (v.receber || []).sort((a, b) => a.parcela - b.parcela);
  const cmv = its.reduce((s, i) => s + (i.custo_unit != null ? i.custo_unit * i.qtd : 0), 0), semCusto = its.some(i => i.custo_unit == null);
  const main = moldura('vendas', `<h1>Venda nº ${v.numero} <span>${fmtData(v.data)} · ${esc(v.vendedor || '')}${v.orcamento_id ? ` · <a href="#orc/${v.orcamento_id}">ver orçamento</a>` : ''}</span></h1>
   <div class="cols"><div class="colL">
    <div class="card"><h3>Itens</h3>
     <table class="t" style="box-shadow:none"><tr><th>Item</th><th>Qtd</th><th style="text-align:right">Valor</th><th>Origem</th><th></th></tr>
     ${its.map(i => `<tr><td><b>${esc(i.descricao)}</b><div class="small muted">${esc(medidaTxt(i.medida) || '')}${i.tecido ? ' · ' + esc(i.tecido) : ''}${i.obs ? ' · ' + esc(i.obs) : ''}${i.serie ? ' · série ' + esc(i.serie) : ''}</div></td><td>${i.qtd}</td><td style="text-align:right">${brl(i.valor)}</td>
       <td>${i.origem === 'estoque' ? 'Estoque da loja' : `Pedido em ${fmtData(i.data_pedido)}`}</td>
       <td style="white-space:nowrap">${i.entregue_em ? `<span class="vtag v" title="${esc(i.entregue_por || '')}">Entregue ${fmtDataCurta(i.entregue_em)}${i.entregue_por ? ' · ' + esc(i.entregue_por.split(' ')[0]) : ''}</span>`
         : i.origem === 'pedido' && !i.chegou_em ? `<button class="btn sec peq" data-cheg="${i.id}">Chegou</button>`
         : `${i.origem === 'pedido' ? `<span class="vtag c" title="${esc(i.chegou_por || '')}">Chegou ${fmtDataCurta(i.chegou_em)}</span> ` : ''}<button class="btn peq" data-ent="${i.id}">Entregar</button>`}</td></tr>`).join('')}
     </table>
     ${its.filter(i => !i.entregue_em && (i.origem !== 'pedido' || i.chegou_em)).length > 1 ? '<div class="row" style="margin-top:8px"><span class="sp"></span><button class="btn sec peq" id="vdEntTodos">Entregar todos os que estão na loja</button></div>' : ''}
     <div class="row" style="margin-top:10px"><span class="sp muted small">CMV ${semCusto ? '(parcial: itens pedidos ganham custo na entrada da nota)' : ''}</span><b>${brl(cmv)}</b></div>
    </div>
    <div class="card"><h3>Cliente</h3><p>${esc(v.cliente_nome)}${v.cpf ? ' · CPF ' + esc(v.cpf) : ''}<br>${esc([v.endereco, v.numero_end, v.complemento].filter(Boolean).join(', '))}${v.bairro ? ' · ' + esc(v.bairro) : ''}<br>${esc([v.cidade, v.uf].filter(Boolean).join('/'))}${v.cep ? ' · CEP ' + esc(v.cep) : ''}${v.referencia ? '<br>Ref.: ' + esc(v.referencia) : ''}<br>${esc(v.telefone || '')}${v.email ? ' · ' + esc(v.email) : ''}</p></div>
   </div><div class="colR">
    <div class="card"><h3>Pagamento</h3><p>${Number(v.entrada) ? `Entrada ${brl(v.entrada)} (${v.entrada_forma === 'dinheiro' ? 'dinheiro' : 'PIX'}) + ` : ''}<b>${FORMAS[v.forma]}</b>${v.bandeira ? ' ' + esc(v.bandeira) : ''}${v.parcelas > 1 ? ' em ' + v.parcelas + 'x' : ''} · ${esc(v.conta || '')}</p>
     <div class="row"><span class="sp">Total</span><b>${brl(v.valor_total)}</b></div>
     ${v.taxa_pct ? `<div class="row"><span class="sp">Líquido (taxa ${v.taxa_pct}%)</span><b>${brl(v.valor_liquido)}</b></div>` : ''}
     ${rec.length ? `<h3 style="margin-top:12px">Parcelas a receber</h3>${rec.map(r => `<div class="row" style="margin-bottom:4px"><span class="sp">${r.parcela}ª · ${fmtData(r.vencimento)} · ${brl(r.valor)}</span>${r.recebido_em ? `<span class="vtag v">Recebido ${fmtDataCurta(r.recebido_em)}</span>` : `<button class="btn sec peq" data-rec="${r.id}">Recebi</button>`}</div>`).join('')}` : ''}
    </div>
    <div class="card"><h3>Entrega</h3>
     <label class="l">Entrega prevista</label><input type="date" class="in" id="vdPrev" value="${v.entrega_prevista || ''}">
     <p style="margin-top:8px">${v.entregue_em ? `<span class="vtag v">Entregue em ${fmtData(v.entregue_em)}</span>` : its.some(i => i.entregue_em) ? `<span class="vtag c">Entregue parcial (${its.filter(i => i.entregue_em).length} de ${its.length} itens)</span>` : '<span class="small muted">Marque a entrega item por item, na lista de itens.</span>'}</p>
     ${v.obs ? `<p class="small" style="margin-top:8px">${esc(v.obs)}</p>` : ''}
    </div>
    <div class="card"><h3>Documentos</h3>
     <div class="docs"><button class="btn sec peq" id="vdPed">🧾 Pedido</button><span class="doc off" title="Vem com a emissão de nota">📄 Nota · falta</span><span class="doc off">🛡️ Termo · falta</span><span class="doc off">✅ Registro · falta</span></div>
    </div>
    <button class="btn sec" id="vdWa" style="width:100%">💬 WhatsApp do cliente</button>
    <button class="btn lnk" id="vdDesf" style="width:100%;margin-top:8px;color:#c0392b">↩️ Desfazer venda</button>
   </div></div>`);
  const salvar = async (campos, msg) => { const { error } = await sb.from('vendas').update({ ...campos, atualizado_em: new Date().toISOString() }).eq('id', v.id); if (error) return falhou(error); toast(msg || 'Salvo ✔'); telaVenda(v.id); };
  $('#vdPrev').onchange = e => salvar({ entrega_prevista: e.target.value || null });
  const nomeIt = id => { const i = its.find(x => x.id === Number(id)); return i ? `${i.descricao} ${medidaTxt(i.medida) || ''}` : ''; };
  $$('[data-cheg]').forEach(b => b.onclick = async () => { const dia = await confirmarData('Chegou na loja', esc(nomeIt(b.dataset.cheg))); if (!dia) return;
    const { error } = await sb.from('venda_itens').update({ chegou_em: dia, chegou_por: S.perfil?.nome || null }).eq('id', b.dataset.cheg); if (error) return falhou(error); toast('Chegada registrada ✔'); telaVenda(v.id); });
  const entregar = async (ids, txt) => { const dia = await confirmarData('Entregue ao cliente', txt); if (!dia) return;
    const { error } = await sb.rpc('entregar_itens', { ids, dia, quem: S.perfil?.nome || '' }); if (error) return falhou(error); toast('Entrega registrada ✔'); telaVenda(v.id); };
  $$('[data-ent]').forEach(b => b.onclick = () => entregar([Number(b.dataset.ent)], esc(nomeIt(b.dataset.ent))));
  const et = $('#vdEntTodos'); if (et) et.onclick = () => { const ids = its.filter(i => !i.entregue_em && (i.origem !== 'pedido' || i.chegou_em)).map(i => i.id); entregar(ids, ids.map(id => esc(nomeIt(id))).join('<br>')); };
  $$('[data-rec]').forEach(b => b.onclick = async () => { const r = rec.find(x => x.id === Number(b.dataset.rec)); const dia = await confirmarData('Parcela recebida', `${r.parcela}ª parcela · ${brl(r.valor)}`); if (!dia) return;
    const { error } = await sb.from('receber').update({ recebido_em: dia, recebido_por: S.perfil?.nome || null }).eq('id', b.dataset.rec); if (error) return falhou(error); toast('Recebimento registrado ✔'); telaVenda(v.id); });
  $('#vdPed').onclick = () => imprimirPedido(v, its);
  $('#vdDesf').onclick = async () => {
    if (!confirm(`Desfazer a venda nº ${v.numero}?\n\nA venda, as parcelas a receber e a comissão (se tiver) são apagadas, o estoque volta e o orçamento volta para a lista de oportunidades para você corrigir e fechar de novo.`)) return;
    const { error } = await sb.rpc('cancelar_venda', { vid: v.id }); if (error) return falhou(error);
    toast('Venda desfeita'); location.hash = v.orcamento_id ? '#orc/' + v.orcamento_id : '#vendas';
  };
  $('#vdWa').onclick = () => window.open(linkWA(v.telefone, ''), '_blank');
}

// ---------- pedido impresso (no lugar do talão) ----------
function imprimirPedido(v, its) {
  const w = window.open('', '_blank');
  const restoV = Number(v.valor_total) - Number(v.entrada || 0);
  const pg = (Number(v.entrada) ? `Entrada ${brl(v.entrada)} (${v.entrada_forma === 'dinheiro' ? 'dinheiro' : 'PIX'}) + restante ${brl(restoV)} ` : '') + { pix: 'no PIX', dinheiro: 'em dinheiro', cartao: /débito/.test(v.bandeira || '') ? 'no cartão de débito' : v.parcelas > 1 ? `no cartão em ${v.parcelas}x de ${brl(Math.floor(restoV / v.parcelas))}` : 'no cartão à vista', a_prazo: `a prazo em ${v.parcelas}x` }[v.forma];
  w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>Pedido ${v.numero}</title><style>
    body{font-family:Arial,sans-serif;font-size:13px;color:#111;margin:24px}h1{margin:0;font-size:26px;letter-spacing:1px}
    .top{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #111;padding-bottom:8px}
    .box{border:2px solid #111;border-radius:8px;padding:6px 14px;text-align:center}.box b{font-size:20px}
    table{width:100%;border-collapse:collapse;margin-top:10px}td,th{border:1px solid #999;padding:5px 7px;text-align:left}th{background:#eee}
    .g{display:grid;grid-template-columns:repeat(3,1fr);gap:4px 14px;margin-top:10px}.g div{border-bottom:1px solid #ccc;padding:3px 0}.g small{color:#666;display:block;font-size:10px}
    .tot{text-align:right;font-size:16px;font-weight:bold;margin-top:8px}.cond{font-size:11px;margin-top:16px}
    .ass{display:flex;justify-content:space-between;margin-top:50px}.ass div{width:45%;border-top:1px solid #111;text-align:center;padding-top:4px;font-size:11px}
    @media print{body{margin:10mm}}</style></head><body>
    <div class="top"><div><h1>RESTONIC</h1><div>AMERICAN MATTRESS · Rio Preto</div><div>TEL: (17) 3222-7270 · @restonic.riopreto</div></div>
     <div style="text-align:right"><b>Casa Concept Colchões Ltda.</b><br>CNPJ 47.190.232/0001-13 · I.E. 124.371.000.110<br><div class="box" style="margin-top:6px">PEDIDO <b>${v.numero}</b></div></div></div>
    <div class="g"><div><small>Data da venda</small>${fmtData(v.data)}</div><div><small>Entrega prevista</small>${fmtData(v.entrega_prevista)}</div><div><small>Vendedor</small>${esc(v.vendedor || '')}</div>
     <div style="grid-column:span 2"><small>Nome</small>${esc(v.cliente_nome)}</div><div><small>CPF</small>${esc(v.cpf || '')}</div>
     <div style="grid-column:span 2"><small>Endereço</small>${esc([v.endereco, v.numero_end, v.complemento].filter(Boolean).join(', '))}</div><div><small>CEP</small>${esc(v.cep || '')}</div>
     <div><small>Bairro</small>${esc(v.bairro || '')}</div><div><small>Cidade/UF</small>${esc([v.cidade, v.uf].filter(Boolean).join('/'))}</div><div><small>Referência</small>${esc(v.referencia || '')}</div>
     <div><small>Telefone</small>${esc(v.telefone || '')}</div><div style="grid-column:span 2"><small>E-mail</small>${esc(v.email || '')}</div></div>
    <table><tr><th>Produto</th><th>Medida</th><th>Qtd.</th><th style="text-align:right">Valor</th></tr>
     ${its.map(i => `<tr><td>${esc(i.descricao)}${i.tecido ? ' · ' + esc(i.tecido) : ''}${i.obs ? '<br><small>' + esc(i.obs) + '</small>' : ''}</td><td>${esc(medidaTxt(i.medida) || '')}</td><td>${i.qtd}</td><td style="text-align:right">${brl(i.valor)}</td></tr>`).join('')}</table>
    <div class="tot">TOTAL ${brl(v.valor_total)}</div><div><b>Forma de pagamento:</b> ${pg}</div>${v.obs ? `<div style="margin-top:6px"><b>Obs.:</b> ${esc(v.obs)}</div>` : ''}
    <div class="cond"><b>Condições da venda:</b> 1- Declaro a concordância com as informações e condições da venda no Manual de Instruções que segue dentro dos produtos. 2- Para ter total aproveitamento dos produtos seguir as normas constantes. 3- Os produtos adquiridos foram livremente escolhidos pela minha pessoa.</div>
    <div class="ass"><div>Data: ${fmtData(v.data)}</div><div>Assinatura do comprador</div></div>
    <script>window.onload=()=>window.print()<\/script></body></html>`);
  w.document.close();
}

// ---------- pós-venda (aparece em Hoje) ----------
const msgPos = (chave, v) => String(S.config[chave] || '').replaceAll('{nome}', (v.cliente_nome || '').split(' ')[0]).replaceAll('{numero}', v.numero)
  .replaceAll('{atendente}', v.vendedor || S.perfil?.nome || '').replaceAll('{link}', S.config.link_avaliacao || '');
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
      <div class="info"><b>${esc(v.cliente_nome)} · pedido ${v.numero}</b><small>${temColchao(v) ? 'Colchão' : 'Acessório'} · vendido em ${fmtData(v.data)}${v.vendedor ? ' por ' + esc(v.vendedor) : ''} · mande junto o pedido (🧾)</small></div>
      <button class="btn wa peq" data-pvwa="${v.id}" data-m="msg_parabens">💬 WhatsApp</button><button class="btn sec peq" data-pvped="${v.id}">🧾 Pedido</button>
      <button class="btn sec peq" data-pvok="${v.id}" data-c="parabens_em">✔ Feito</button><a class="btn lnk peq" href="#venda/${v.id}">Abrir</a></div>`).join('') +
    docs.map(({ v, prazo }) => `<div class="tarefa"><span class="tg ${prazo < hoje ? 'atr' : 'hj'}">${prazo < hoje ? 'ATRASADO' : 'ATÉ ' + fmtDataCurta(prazo)}</span>
      <div class="info"><b>Nota${temColchao(v) ? ', registro' : ''} e avaliação · ${esc(v.cliente_nome)} · pedido ${v.numero}</b><small>entregue em ${fmtData(v.entregue_em)} · emitir a nota${temColchao(v) ? ', registrar o colchão e tirar o termo na Restonic' : ''} e pedir a avaliação até ${fmtData(prazo)}</small></div>
      <button class="btn wa peq" data-pvwa="${v.id}" data-m="msg_avaliacao">⭐ Avaliação</button>
      <button class="btn sec peq" data-pvok="${v.id}" data-c="docs_em">✔ Feito</button><a class="btn lnk peq" href="#venda/${v.id}">Abrir</a></div>`).join('');
  corpo.prepend(el);
  const venda = id => data.find(v => v.id === Number(id));
  $$('[data-pvwa]', el).forEach(b => b.onclick = () => { const v = venda(b.dataset.pvwa); window.open(linkWA(v.telefone, msgPos(b.dataset.m, v)), '_blank'); });
  $$('[data-pvped]', el).forEach(b => b.onclick = () => { const v = venda(b.dataset.pvped); imprimirPedido(v, (v.venda_itens || []).sort((a, c) => a.ordem - c.ordem)); });
  $$('[data-pvok]', el).forEach(b => b.onclick = async () => {
    const { error } = await sb.from('vendas').update({ [b.dataset.c]: hojeISO() }).eq('id', b.dataset.pvok);
    if (error) return falhou(error); toast('Marcado como feito ✔'); telaHoje(); });
}
