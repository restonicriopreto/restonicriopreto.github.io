// ===== Restonic Rio Preto – Resumo do mês (página para os sócios: vendido, margem, quanto falta para pagar o mês, resultado) =====
const FRES = { mes: '' };
(function () { const s = document.createElement('style'); s.textContent = `
.rs-hd{background:#16295a;color:#fff;border-radius:16px;padding:22px 24px;margin-bottom:14px}
.rs-hd h2{font-size:24px;margin:0}.rs-hd p{opacity:.8;margin:4px 0 0;font-size:13.5px}
.rs-g{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin-bottom:12px}
.rs-c{background:#fff;border-radius:14px;padding:16px 18px;box-shadow:0 1px 3px #0001;margin-bottom:12px}
.rs-c h3{margin:0 0 10px;color:#16295a;font-size:17px}
.rs-k small{color:#5d6780;font-size:13px}.rs-k b{display:block;font-size:26px;color:#16295a;margin:4px 0}
.rs-k span{font-size:12.5px;color:#5d6780}.rs-up{color:#2e7d4f;font-weight:700}.rs-dn{color:#c0392b;font-weight:700}
.rs-bar{background:#e6eaf2;border-radius:20px;height:30px;overflow:hidden;margin:12px 0 8px}
.rs-bar div{background:#16295a;height:30px;border-radius:20px;color:#fff;font-weight:700;font-size:13px;line-height:30px;padding-left:12px;min-width:44px;box-sizing:border-box}
.rs-l{display:flex;justify-content:space-between;padding:6px 0;font-size:14.5px;color:#5d6780}.rs-l b{color:#16295a}
.rs-t{border-top:2px solid #e6eaf2;margin-top:6px;padding-top:10px;font-size:16px}
.rs-top{display:grid;grid-template-columns:minmax(120px,38%) 1fr auto;gap:10px;align-items:center;margin:7px 0;font-size:14px}
.rs-top i{display:block;height:10px;border-radius:6px;background:#89A2C4}
.rs-3{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}.rs-3 b{font-size:26px;color:#16295a;display:block}.rs-3 span{font-size:13px;color:#5d6780}
@media(max-width:700px){.rs-g{grid-template-columns:1fr 1fr}.rs-k b{font-size:21px}.rs-3 b{font-size:20px}}
@media print{aside,.sb,nav,.filtros,.noprint{display:none!important}.main{margin:0!important;padding:0!important}.rs-c,.rs-hd{break-inside:avoid;box-shadow:none;border:1px solid #ddd}}`; document.head.appendChild(s); })();

const MES_NOME = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const rsAdd = (ym, n) => { const d = new Date(ym + '-01T12:00:00'); d.setMonth(d.getMonth() + n); return d.toISOString().slice(0, 7); };
const rsFim = ym => { const d = new Date(rsAdd(ym, 1) + '-01T12:00:00'); d.setDate(0); return d.toISOString().slice(0, 10); };
const rsPct = (a, b) => b ? (a - b) / Math.abs(b) * 100 : null;
const rsDelta = p => p == null ? '' : `<span class="${p >= 0 ? 'rs-up' : 'rs-dn'}">${p >= 0 ? '+' : '−'}${Math.abs(p).toFixed(0)}%</span>`;
const rsMil = v => (Number(v) / 1000).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' mil';

// teste da mensagem do WhatsApp (com preço): quantos clientes abriram o link do orçamento
const linkAb = O => { const env = O.filter(o => o.enviado_em), ab = env.filter(o => Number(o.visualizacoes) > 0).length;
  if (!env.length) return '';
  const pc = ab / env.length * 100;
  return `<div class="rs-l rs-t"><span>🔗 Abriram o link do orçamento <small>(enviados pelo sistema)</small></span><b>${ab} de ${env.length} · ${pc.toFixed(0)}%</b></div>
    <small class="muted">Teste: mensagem com preço. ${env.length < 15 ? 'Ainda poucos envios para concluir.' : pc < 50 ? 'Abertura baixa: hora de testar a mensagem sem preço.' : 'Abertura boa: pode manter o preço na mensagem.'}</small>`; };

async function telaResumo() {
  const hoje = hojeISO(), atual = hoje.slice(0, 7), mes = FRES.mes || atual;
  const de = mes + '-01', fimMes = rsFim(mes), ate = fimMes > hoje ? hoje : fimMes, parcial = ate < fimMes;
  // comparação justa: o mesmo pedaço do mês anterior (1 a 18 contra 1 a 18)
  const mA = rsAdd(mes, -1), dA = mA + '-01', fA = rsFim(mA), dia = Number(ate.slice(8)), aA = parcial ? mA + '-' + String(Math.min(dia, Number(fA.slice(8)))).padStart(2, '0') : fA;
  const meses = Array.from({ length: 12 }, (_, k) => rsAdd(atual, -k));
  moldura('resumo', `<h1>Resumo do mês</h1>
    <div class="filtros noprint"><select class="in" id="rsMes" style="width:auto">${meses.map(m => `<option value="${m}" ${m === mes ? 'selected' : ''}>${MES_NOME[Number(m.slice(5)) - 1]}/${m.slice(0, 4)}${m === atual ? ' (até hoje)' : ''}</option>`).join('')}</select>
      <span class="sp"></span><button class="btn sec peq" id="rsPdf">🖨️ Imprimir / PDF</button></div>
    <div id="rsCorpo" class="muted">Carregando…</div>`);
  $('#rsMes').onchange = e => { FRES.mes = e.target.value; telaResumo(); };
  $('#rsPdf').onclick = () => window.print();

  const [rv, rp, ro, rr] = await Promise.all([
    sb.from('vendas').select('id, data, valor_total, valor_liquido, venda_itens(produto_id, descricao, qtd, valor, custo_unit, devolvido_em)').gte('data', dA).lte('data', ate).limit(5000),
    sb.from('pagar').select('valor, categoria, vencimento, pago_em').or(`and(vencimento.gte.${de},vencimento.lte.${fimMes}),and(pago_em.gte.${de},pago_em.lte.${ate})`).limit(5000),
    sb.from('orcamentos').select('id, status, enviado_em, visualizacoes').gte('data', de).lte('data', ate).limit(5000),
    sb.from('receber').select('valor').gte('recebido_em', de).lte('recebido_em', ate).limit(5000)]);
  for (const r of [rv, rp, ro, rr]) if (r.error) return falhou(r.error);

  const conta = l => { let fat = 0, cmv = 0, tx = 0; l.forEach(v => { fat += Number(v.valor_total || 0); if (v.valor_liquido != null) tx += Math.max(0, Number(v.valor_total || 0) - Number(v.valor_liquido));
    (v.venda_itens || []).filter(i => !i.devolvido_em).forEach(i => cmv += Number(i.custo_unit || 0) * Number(i.qtd || 1)); });
    return { n: l.length, fat, cmv, mg: fat - cmv, tx, tk: l.length ? fat / l.length : 0 }; };
  const V = rv.data || [], vM = V.filter(v => v.data >= de && v.data <= ate), vA = V.filter(v => v.data >= dA && v.data <= aA);
  const R = conta(vM), A = conta(vA);
  // despesas sem mercadoria: a mercadoria já está no custo dos produtos vendidos
  const semMerc = (rp.data || []).filter(p => p.categoria !== 'Produtos (CMV)');
  const despMes = semMerc.filter(p => p.vencimento >= de && p.vencimento <= fimMes).reduce((s, p) => s + Number(p.valor || 0), 0);
  const despPagas = semMerc.filter(p => p.pago_em && p.pago_em >= de && p.pago_em <= ate).reduce((s, p) => s + Number(p.valor || 0), 0);
  const mgLiq = R.fat ? (R.mg - R.tx) / R.fat : 0;
  const empate = mgLiq > 0 ? despMes / mgLiq : 0, pctEmp = empate ? Math.min(100, R.fat / empate * 100) : 0, falta = Math.max(0, empate - R.fat);
  const resultado = R.mg - R.tx - despPagas;
  const O = ro.data || [], venda = O.filter(o => o.status === 'Venda Efetuada').length;
  const receb = (rr.data || []).reduce((s, r) => s + Number(r.valor || 0), 0);
  const tops = {}; vM.forEach(v => (v.venda_itens || []).filter(i => !i.devolvido_em).forEach(i => { const p = produto(i.produto_id), k = p?.nome || i.descricao || 'Sem cadastro'; tops[k] = (tops[k] || 0) + Number(i.valor || 0); }));
  const topL = Object.entries(tops).sort((a, b) => b[1] - a[1]).slice(0, 5), mx = topL[0]?.[1] || 1;
  const nomeM = MES_NOME[Number(mes.slice(5)) - 1] + '/' + mes.slice(0, 4);
  const kpi = (t, v, s, d) => `<div class="rs-c rs-k" style="margin:0"><small>${t}</small><b>${v}</b><span>${s}</span>${d ? `<span style="float:right">${d}</span>` : ''}</div>`;

  const c = $('#rsCorpo'); c.className = '';
  c.innerHTML = `
    <div class="rs-hd"><h2>Resumo de ${nomeM}</h2><p>${parcial ? `Parcial: 1 a ${fmtData(ate).slice(0, 5)} · comparado com 1 a ${fmtData(aA).slice(0, 5)}` : `Mês fechado · comparado com ${MES_NOME[Number(mA.slice(5)) - 1]}`}</p></div>
    <div class="rs-g">
      ${kpi('Vendido', brl(R.fat), `${R.n} venda${R.n === 1 ? '' : 's'}`, rsDelta(rsPct(R.fat, A.fat)))}
      ${kpi('Ticket médio', brl(R.tk), 'por venda', rsDelta(rsPct(R.tk, A.tk)))}
      ${kpi('Margem bruta', brl(R.mg), `${R.fat ? (R.mg / R.fat * 100).toFixed(0) : 0}% do vendido`, rsDelta(rsPct(R.mg, A.mg)))}
      ${kpi('Custo dos produtos', brl(R.cmv), `${R.fat ? (R.cmv / R.fat * 100).toFixed(0) : 0}% do vendido`)}
    </div>
    <div class="rs-c"><h3>Para pagar as contas do mês</h3>
      <div class="small muted">Despesas de ${MES_NOME[Number(mes.slice(5)) - 1]}: R$ ${rsMil(despMes)}${empate ? ` · precisa vender ~R$ ${rsMil(Math.round(empate / 1000) * 1000)}` : ''}</div>
      <div class="rs-bar"><div style="width:${Math.max(6, pctEmp)}%">${pctEmp.toFixed(0)}%</div></div>
      <div class="rs-l" style="padding:0"><b>Vendido R$ ${rsMil(R.fat)}</b>${falta ? `<b style="color:#c0392b">faltam R$ ${rsMil(falta)}</b>` : '<b style="color:#2e7d4f">contas do mês cobertas ✔</b>'}</div></div>
    <div class="rs-c"><h3>Resultado ${parcial ? 'até agora' : 'do mês'}</h3>
      <div class="rs-l"><span>Margem bruta</span><b>${brl(R.mg)}</b></div>
      <div class="rs-l"><span>Taxas de cartão</span><span>− ${brl(R.tx)}</span></div>
      <div class="rs-l"><span>Despesas pagas (sem mercadoria)</span><span>− ${brl(despPagas)}</span></div>
      <div class="rs-l rs-t"><b>Resultado do período</b><b style="color:${resultado >= 0 ? '#2e7d4f' : '#c0392b'}">${resultado < 0 ? '− ' : ''}${brl(Math.abs(resultado))}</b></div>
      ${parcial ? '<p class="small muted" style="margin:6px 0 0">Mês em andamento: aluguel e salários já saíram e as vendas seguem até o fim do mês.</p>' : ''}</div>
    <div class="rs-c"><h3>Mais vendidos</h3>${topL.map(([n, v]) => `<div class="rs-top"><span>${esc(n)}</span><i style="width:${v / mx * 100}%"></i><b>R$ ${rsMil(v)}</b></div>`).join('') || '<p class="small muted">Nenhuma venda no período.</p>'}</div>
    <div class="rs-c"><h3>Orçamentos e recebimentos</h3><div class="rs-3">
      <div><b>${O.length}</b><span>orçamentos feitos</span></div>
      <div><b>${venda}</b><span>viraram venda (${O.length ? (venda / O.length * 100).toFixed(0) : 0}%)</span></div>
      <div><b>R$ ${rsMil(receb)}</b><span>parcelas recebidas</span></div></div>${linkAb(O)}</div>`;
}
