// ===== Restonic Rio Preto – TV da loja: escolher o vídeo e "▶ Passar agora" =====
// O sistema grava o pedido em tv_comando; a página da TV (tv/index.html) confere a cada 3 segundos e passa o vídeo na hora.
(function () { const s = document.createElement('style'); s.textContent = `
.tvg{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:8px}
.tvb{text-align:left;padding:12px 14px;border-radius:12px;border:1px solid #dfe4ee;background:#f7f9fc;color:#16295a;font-size:15px;font-weight:600;cursor:pointer;line-height:1.25}
.tvb:active,.tvb.ok{background:#16295a;color:#fff;border-color:#16295a}
@media(max-width:700px){.tvg{grid-template-columns:1fr 1fr}.tvb{font-size:14px;padding:12px 10px}}`; document.head.appendChild(s); })();

const TV_ORDEM = ['Produtos', 'Restonic', 'Látex', 'Molas e molejo', 'Temperatura', 'Firmeza e conforto', 'Materiais'];
const TV_EXTRA = [{ titulo: 'Rolled', arquivo: 'rolled-1796693517585', grupo: 'Produtos', ordem: 0 }];
// nome do arquivo (sem .mp4): /v/ do site, raiz ou o armazenamento antigo /videos/
const arqVideo = u => (String(u || '').split('#')[0].match(/\/([^\/?#]+)\.mp4(?:\?|$)/i) || [])[1] || null;

async function telaTV() {
  const vids = [...TV_EXTRA, ...S.videos.filter(v => arqVideo(v.url) && (v.uso === 'restonic' || v.uso === 'tecnologia'))
    .map(v => ({ titulo: v.titulo, arquivo: arqVideo(v.url), grupo: v.uso === 'restonic' ? (v.grupo || 'Restonic') : 'Produtos', ordem: v.ordem || 0 }))];
  const grupos = [];
  vids.forEach(v => { let g = grupos.find(x => x.n === v.grupo); if (!g) grupos.push(g = { n: v.grupo, l: [] }); g.l.push(v); });
  grupos.sort((a, b) => (TV_ORDEM.indexOf(a.n) + 99) % 99 - (TV_ORDEM.indexOf(b.n) + 99) % 99);
  grupos.forEach(g => g.l.sort((a, b) => a.ordem - b.ordem));
  moldura('tv', `<h1>TV da loja <span>toque no vídeo e ele passa na TV em alguns segundos</span></h1>
    <p class="small muted" id="tvUlt" style="margin-bottom:10px"></p>
    ${grupos.map(g => `<div class="card"><h3>${esc(g.n)}</h3><div class="tvg">${g.l.map(v => `<button class="tvb" data-arq="${esc(v.arquivo)}" data-tit="${esc(v.titulo)}">▶ ${esc(v.titulo)}</button>`).join('')}</div></div>`).join('')}`);
  const ult = async () => { const { data } = await sb.from('tv_comando').select('titulo, por, em').order('id', { ascending: false }).limit(1);
    const c = data && data[0]; const el = $('#tvUlt'); if (el && c) el.textContent = `Último pedido: ${c.titulo || ''} · ${c.por || ''} · ${new Date(c.em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`; };
  ult();
  $$('.tvb').forEach(b => b.onclick = async () => {
    b.disabled = true;
    const { error } = await sb.from('tv_comando').insert({ arquivo: b.dataset.arq, titulo: b.dataset.tit, por: S.perfil?.nome || '' });
    b.disabled = false; if (error) return falhou(error);
    $$('.tvb.ok').forEach(x => x.classList.remove('ok')); b.classList.add('ok');
    toast('📺 Mandei para a TV: ' + b.dataset.tit); ult();
  });
}
