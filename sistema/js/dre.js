// ===== Restonic Rio Preto – DRE por competência (mês a mês) =====
// Faturamento e CMV vêm das vendas do mês; despesas vêm de Contas a pagar pelo "mês da despesa" (compras de produto não entram: o CMV já conta).
const DRE_VAR = [['Impostos', ['Impostos']], ['Fretes', ['Fretes']], ['Comissões', ['Comissões']]];
const DRE_FIX = [['Salário (Enc. + Prov.)', ['Salário + Encargos', 'Salario + Encargos']], ['Prolabore (Retiradas…)', ['Prolabore/Retiradas']],
  ['Ocupação (Aluguel, IPTU, taxas…)', ['Ocupação']], ['Gastos Públicos (Água, Luz, Telefone…)', ['Gastos Públicos']],
  ['Terceiros (Contabilidade, Software…)', ['Terceiros']], ['Marketing', ['Marketing']], ['Conservação/Manutenção', ['Conservação/Manutenção']],
  ['Desp. Financeiras', ['Financiamentos', 'Taxas bancárias']], ['Desp. Transporte', ['Despesas Transportes', 'Desp. Transporte']],
  ['Depósito (rateio)', ['Depósito (rateio)']]];
const FDRE = { ano: hojeISO().slice(0, 4), abertos: new Set() };

async function telaDRE() {
  const main = moldura('dre', `<h1>DRE <span>por competência</span></h1>
    <div class="filtros"><select class="in" id="dAno" style="width:auto">${[2026, 2027, 2028].map(a => `<option ${String(a) === FDRE.ano ? 'selected' : ''}>${a}</option>`).join('')}</select>
    <span class="small muted">Faturamento e CMV pelas vendas do mês; despesas pelo "mês da despesa" de Contas a pagar. 🔒 = mês fechado.</span></div>
    <div id="dCorpo"><p class="muted">Carregando…</p></div>`);
  $('#dAno').onchange = e => { FDRE.ano = e.target.value; telaDRE(); };
  const ini = FDRE.ano + '-01-01', fim = FDRE.ano + '-12-31';
  const [rv, rp, rf, rd] = await Promise.all([
    sb.from('vendas').select('data, valor_total, valor_liquido, venda_itens(custo_unit, qtd)').gte('data', ini).lte('data', fim).limit(5000),
    sb.from('pagar').select('categoria, subcategoria, valor, competencia').gte('competencia', ini).lte('competencia', fim).limit(10000),
    sb.from('meses_fechados').select('mes'),
    sb.from('venda_itens').select('valor, custo_unit, qtd, devolvido_em').gte('devolvido_em', ini).lte('devolvido_em', fim).limit(5000)]);
  if (rv.error) return falhou(rv.error); if (rp.error) return falhou(rp.error);
  const fech = new Set((rf.data || []).map(f => f.mes));
  const M = Array.from({ length: 12 }, (_, i) => FDRE.ano + '-' + String(i + 1).padStart(2, '0'));
  const z = () => M.map(() => 0), idx = d => Number(String(d).slice(5, 7)) - 1;
  const fat = z(), cmv = z(), antec = z(), nv = z(), semCusto = z();
  (rv.data || []).forEach(v => { const i = idx(v.data); fat[i] += Number(v.valor_total || 0); nv[i]++;
    antec[i] += Number(v.valor_total || 0) - Number(v.valor_liquido ?? v.valor_total ?? 0);
    (v.venda_itens || []).forEach(it => { if (it.custo_unit == null) semCusto[i]++; cmv[i] += Number(it.custo_unit || 0) * Number(it.qtd || 1); }); });
  // devolução (troca): sai do faturamento e do CMV do mês em que foi devolvida
  (rd.data || []).forEach(it => { const i = idx(it.devolvido_em); fat[i] -= Number(it.valor || 0); cmv[i] -= Number(it.custo_unit || 0) * Number(it.qtd || 1); });
  const porCat = {}, porSub = {}; const outros = z();
  const conhecidas = new Set(['Produtos (CMV)', ...DRE_VAR.flatMap(x => x[1]), ...DRE_FIX.flatMap(x => x[1])]);
  (rp.data || []).forEach(p => { const i = idx(p.competencia); if (p.categoria === 'Produtos (CMV)') return;
    if (!conhecidas.has(p.categoria)) { outros[i] += Number(p.valor); return; }
    (porCat[p.categoria] = porCat[p.categoria] || z())[i] += Number(p.valor);
    const sk = p.categoria + '|' + (p.subcategoria || 'Outros'); (porSub[sk] = porSub[sk] || z())[i] += Number(p.valor); });
  // detalhe de cada linha (como na planilha: Aluguel, IPTU, Alarme…), aberto com um clique
  const subsDe = cats => Object.keys(porSub).filter(k => cats.includes(k.split('|')[0])).sort();
  const soma = cats => M.map((_, i) => cats.reduce((s, c) => s + ((porCat[c] || [])[i] || 0), 0));
  const linhasVar = [['Produtos (CMV)', cmv], ...DRE_VAR.map(([t, c]) => [t, soma(c)])];
  const linhasFix = [...DRE_FIX.map(([t, c]) => [t, soma(c), c]), ['Desp. Antecipação (taxas de cartão)', antec], ['Outros / a classificar', outros]];
  const tot = ls => M.map((_, i) => ls.reduce((s, l) => s + l[1][i], 0));
  const B = tot(linhasVar), C = M.map((_, i) => fat[i] - B[i]), D = tot(linhasFix), L = M.map((_, i) => C[i] - D[i]);
  const S12 = a => a.reduce((s, x) => s + x, 0);
  const f = v => v ? Number(v).toLocaleString('pt-BR', { maximumFractionDigits: 0 }) : '–';
  const linha = (t, a, cls = '', attr = '') => `<tr class="${cls}" ${attr}><td>${t}</td>${a.map(v => `<td style="text-align:right">${f(v)}</td>`).join('')}<td style="text-align:right"><b>${f(S12(a))}</b></td></tr>`;
  const comDetalhe = ([t, a, cats]) => { const subs = cats ? subsDe(cats) : []; if (!subs.length) return linha(t, a); const ab = FDRE.abertos.has(t);
    return linha(`${ab ? '▾' : '▸'} ${t}`, a, 'lnk', `data-dre="${esc(t)}"`) + (ab ? subs.map(k => linha(`<span class="small" style="padding-left:18px">${esc(k.split('|')[1])}</span>`, porSub[k], 'sub')).join('') : ''); };
  const pct = (a, b) => M.map((_, i) => b[i] ? a[i] / b[i] : 0);
  const ind = (t, a, fmt) => `<tr><td>${t}</td>${a.map(v => `<td style="text-align:right">${v ? fmt(v) : '–'}</td>`).join('')}<td></td></tr>`;
  const mk = pct(fat, cmv), tk = M.map((_, i) => nv[i] ? fat[i] / nv[i] : 0), mc = pct(C, fat), pe = M.map((_, i) => mc[i] > 0 ? D[i] / mc[i] : 0);
  $('#dCorpo').innerHTML = `<div style="overflow:auto"><table class="t dre"><tr><th></th>${M.map(m => `<th style="text-align:right">${['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'][idx(m + '-01')]}${fech.has(m + '-01') ? ' 🔒' : ''}</th>`).join('')}<th style="text-align:right">Ano</th></tr>
    ${linha('<b>A) Faturamento Bruto</b>', fat, 'tot')}
    ${[['Produtos (CMV)', cmv], ...DRE_VAR.map(([t, c]) => [t, soma(c), c])].map(comDetalhe).join('')}
    ${linha('<b>B) Total Custos Variáveis</b>', B, 'tot')}
    ${linha('<b>C) Margem de Contribuição (A − B)</b>', C, 'tot')}
    ${linhasFix.map(comDetalhe).join('')}
    ${linha('<b>D) Total Custos Fixos</b>', D, 'tot')}
    ${linha('<b>Lucro (C − D)</b>', L, 'tot lucro')}
    <tr><td colspan="14" class="small muted" style="padding-top:12px">Outros indicadores</td></tr>
    ${ind('Número de vendas', nv, v => v)}
    ${ind('Ticket médio', tk, v => f(v))}
    ${ind('Markup (faturamento ÷ CMV)', mk, v => v.toFixed(2).replace('.', ','))}
    ${ind('Margem de contribuição', mc, v => Math.round(v * 100) + '%')}
    ${ind('Ponto de equilíbrio', pe, v => f(v))}
    ${ind('% taxas financeiras', M.map((_, i) => fat[i] ? (antec[i] + soma(['Financiamentos', 'Taxas bancárias'])[i]) / fat[i] : 0), v => Math.round(v * 100) + '%')}
    </table></div>
    ${S12(semCusto) ? `<p class="small" style="margin-top:8px">⚠️ ${S12(semCusto)} item(ns) vendido(s) sem custo: o CMV desses meses está menor que o real.</p>` : ''}
    <p class="small muted" style="margin-top:8px">Clique numa linha com ▸ para ver o detalhe (ex.: Ocupação → Aluguel, IPTU, Alarme). VP (verba de propaganda) entra quando definirmos a VP.</p>`;
  $$('#dCorpo [data-dre]').forEach(tr => tr.onclick = () => { const t = tr.dataset.dre; FDRE.abertos.has(t) ? FDRE.abertos.delete(t) : FDRE.abertos.add(t); telaDRE(); });
}
