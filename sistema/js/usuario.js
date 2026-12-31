// Quem está usando: no computador que fica logado com o e-mail de uma pessoa (config login_compartilhado),
// o sistema pergunta quem está usando ao abrir e depois de 30 min parado. Tudo o que for gravado vai no nome escolhido
// (S.perfil no navegador e o cabeçalho x-usuario, que o banco lê pela função quem()).
// PIN de 4 números só nas ações importantes (salvar orçamento, fechar venda, cancelar, nota...). Nos aparelhos pessoais não pede nada.
const QU = { perfis: [], pins: [], login: null, compart: false, okAte: 0, okId: null };
const QU_MIN = 30;
const quLer = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const quGrava = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) { } };
function quHeader(id) { try { const h = sb.rest && sb.rest.headers; if (!h) return; if (typeof h.set === 'function') { id ? h.set('x-usuario', id) : h.delete('x-usuario'); } else if (id) h['x-usuario'] = id; else delete h['x-usuario']; } catch (e) { } }
async function quIniciar(user) {
  QU.login = S.perfil;
  const ids = String(S.config.login_compartilhado || '').split(',').map(s => s.trim()).filter(Boolean);
  QU.compart = ids.includes(user.id);
  if (!QU.compart) return;
  const [pf, pn] = await Promise.all([sb.from('perfis').select('*').order('nome'), sb.rpc('pins_definidos')]);
  QU.perfis = pf.data || []; QU.pins = pn.data || [];
  const p = QU.perfis.find(x => x.id === quLer('qu_id')), ult = Number(quLer('qu_ult') || 0);
  if (p && Date.now() - ult < QU_MIN * 60000) quUsar(p); else await quEscolher(true);
  ['click', 'keydown', 'touchstart'].forEach(ev => document.addEventListener(ev, () => quGrava('qu_ult', String(Date.now())), { passive: true, capture: true }));
  setInterval(() => { if (!document.querySelector('.modal.qu') && Date.now() - Number(quLer('qu_ult') || 0) > QU_MIN * 60000) quEscolher(true); }, 60000);
  document.addEventListener('click', e => { if (e.target && e.target.id === 'quTroca') quEscolher(false); });
}
function quUsar(p) {
  S.perfil = { ...p }; quHeader(p.id); quGrava('qu_id', p.id); quGrava('qu_ult', String(Date.now()));
  if (QU.okId !== p.id) QU.okAte = 0;
  const el = document.getElementById('quNome'); if (el) el.textContent = p.nome;
}
function quEscolher(obrig) {
  return new Promise(ok => {
    const m = document.createElement('div'); m.className = 'modal qu'; m.style.cssText = 'justify-content:center;align-items:center;z-index:90'; document.body.appendChild(m);
    m.__fechar = obrig ? () => { } : () => { m.remove(); ok(null); };
    m.innerHTML = `<div class="painel" style="height:auto;max-width:420px;border-radius:16px;text-align:center;padding:28px">
      <h1 style="margin:0 0 6px">Quem está usando?</h1><p class="small muted" style="margin:0 0 18px">Tudo o que você fizer agora fica no seu nome.</p>
      <div style="display:grid;gap:10px">${QU.perfis.map(p => `<button class="btn" data-qu="${p.id}" style="font-size:20px;padding:16px">${esc(p.nome)}</button>`).join('')}</div>
      ${obrig ? '' : '<button class="btn lnk" data-qux style="margin-top:12px">cancelar</button>'}</div>`;
    m.querySelectorAll('[data-qu]').forEach(b => b.onclick = () => { const p = QU.perfis.find(x => x.id === b.dataset.qu); quUsar(p); m.remove(); toast('Usando: ' + p.nome); ok(p); });
    const x = m.querySelector('[data-qux]'); if (x) x.onclick = m.__fechar;
  });
}
// confirma com o PIN de quem está usando. Vale por 2 minutos (uma ação que tem duas etapas não pede duas vezes)
async function pinOk(acao) {
  if (!QU.compart) return true;
  if (QU.okId === S.perfil.id && Date.now() < QU.okAte) return true;
  for (;;) {
    const r = await quPedirPin(acao);
    if (r === 'trocar') { if (!(await quEscolher(false))) return false; continue; }
    if (r) { QU.okId = S.perfil.id; QU.okAte = Date.now() + 2 * 60000; }
    return !!r;
  }
}
function quPedirPin(acao) {
  const p = S.perfil, novo = !QU.pins.includes(p.id);
  return new Promise(ok => {
    const m = document.createElement('div'); m.className = 'modal qu'; m.style.cssText = 'justify-content:center;align-items:center;z-index:90'; document.body.appendChild(m);
    const sair = v => { m.remove(); ok(v); }; m.__fechar = () => sair(false);
    const campo = (id, ph) => `<input class="in" id="${id}" type="password" inputmode="numeric" maxlength="4" autocomplete="off" placeholder="${ph}" style="font-size:26px;letter-spacing:10px;text-align:center;margin-top:8px">`;
    m.innerHTML = `<div class="painel" style="height:auto;max-width:380px;border-radius:16px;text-align:center;padding:26px">
      <h1 style="margin:0 0 4px">🔒 ${esc(p.nome)}</h1><p class="small muted" style="margin:0 0 6px">Para ${esc(acao)}</p>
      ${novo ? `<p class="small" style="background:#eef4ff;padding:8px;border-radius:8px">Primeira vez: crie o seu PIN de 4 números. Só você deve saber.</p>${campo('quP1', 'PIN novo')}${campo('quP2', 'repita o PIN')}` : campo('quP1', 'PIN')}
      <div class="row" style="margin-top:14px"><button class="btn lnk" data-tr>Não é ${esc(p.nome)}? Trocar</button><span class="sp"></span><button class="btn sec" data-n>Voltar</button><button class="btn" data-s>OK</button></div></div>`;
    const p1 = m.querySelector('#quP1'), p2 = m.querySelector('#quP2');
    m.querySelector('[data-n]').onclick = () => sair(false);
    m.querySelector('[data-tr]').onclick = () => sair('trocar');
    const vai = async () => {
      const a = p1.value.trim(); if (!/^\d{4}$/.test(a)) return toast('O PIN tem 4 números', true);
      const b = m.querySelector('[data-s]'); b.disabled = true;
      if (novo) {
        if (p2.value.trim() !== a) { b.disabled = false; return toast('Os dois PINs não são iguais', true); }
        const { error } = await sb.rpc('definir_pin', { p_perfil: p.id, p_pin: a }); if (error) { b.disabled = false; return falhou(error); }
        QU.pins.push(p.id); toast('PIN criado ✔'); return sair(true);
      }
      const { data, error } = await sb.rpc('conferir_pin', { p_perfil: p.id, p_pin: a });
      if (error) { b.disabled = false; return falhou(error); }
      if (!data) { b.disabled = false; p1.value = ''; p1.focus(); return toast('PIN não confere', true); }
      sair(true);
    };
    m.querySelector('[data-s]').onclick = vai;
    [p1, p2].forEach(i => i && (i.onkeydown = e => { if (e.key === 'Enter') vai(); }));
    setTimeout(() => p1.focus(), 50);
  });
}

// Minha conta: trocar a senha do login e o PIN de quem está usando (botão "senha e PIN" embaixo do nome, no menu)
async function minhaConta() {
  const { data: ud } = await sb.auth.getUser(); const email = ud && ud.user ? ud.user.email : '';
  const pr = await sb.rpc('pins_definidos'); const temPin = (pr.data || []).includes(S.perfil.id);
  const m = document.createElement('div'); m.className = 'modal qu'; m.style.cssText = 'justify-content:center;align-items:center;z-index:90'; document.body.appendChild(m);
  m.__fechar = () => m.remove();
  const pin = (id, ph) => `<input class="in" id="${id}" type="password" inputmode="numeric" maxlength="4" autocomplete="off" placeholder="${ph}" style="font-size:22px;letter-spacing:8px;text-align:center;margin-top:8px">`;
  m.innerHTML = `<div class="painel" style="height:auto;max-width:420px;border-radius:16px;padding:24px;max-height:92vh;overflow:auto">
    <div class="row"><h1 style="margin:0">Senha e PIN</h1><span class="sp"></span><button class="btn sec" data-x>Fechar</button></div>
    <h3 style="margin:18px 0 4px">🔑 Senha de entrada</h3><p class="small muted" style="margin:0 0 6px">Do login <b>${esc(email)}</b>${QU.compart ? ' (este computador é usado por todos: a senha vale para quem entra com esse e-mail)' : ''}.</p>
    <input class="in" id="mcS0" type="password" autocomplete="current-password" placeholder="senha atual">
    <input class="in" id="mcS1" type="password" autocomplete="new-password" placeholder="senha nova (mínimo 8)" style="margin-top:8px">
    <input class="in" id="mcS2" type="password" autocomplete="new-password" placeholder="repita a senha nova" style="margin-top:8px">
    <button class="btn" id="mcSOk" style="width:100%;margin-top:10px">Trocar a senha</button>
    <h3 style="margin:22px 0 4px">🔒 PIN de ${esc(S.perfil.nome)}</h3><p class="small muted" style="margin:0 0 6px">4 números, pedidos nas ações importantes (salvar orçamento, fechar venda, nota...).</p>
    ${temPin ? pin('mcP0', 'PIN atual') : '<p class="small" style="background:#eef4ff;padding:8px;border-radius:8px;margin:0">Você ainda não tem PIN. Crie agora.</p>'}
    ${pin('mcP1', 'PIN novo')}${pin('mcP2', 'repita o PIN novo')}
    <button class="btn" id="mcPOk" style="width:100%;margin-top:10px">${temPin ? 'Trocar o PIN' : 'Criar o PIN'}</button>
    ${temPin ? '<p class="small muted" style="margin:8px 0 0">Esqueceu o PIN atual? Fale com o Vitor para zerar.</p>' : ''}</div>`;
  const v = id => (m.querySelector('#' + id) || {}).value || '';
  m.querySelector('[data-x]').onclick = m.__fechar;
  m.querySelector('#mcSOk').onclick = async e => {
    const s0 = v('mcS0'), s1 = v('mcS1'), s2 = v('mcS2');
    if (!s0) return toast('Digite a senha atual', true);
    if (s1.length < 8) return toast('A senha nova precisa ter pelo menos 8 caracteres', true);
    if (s1 !== s2) return toast('As duas senhas novas não são iguais', true);
    e.target.disabled = true;
    const ck = await sb.auth.signInWithPassword({ email, password: s0 });
    if (ck.error) { e.target.disabled = false; return toast('Senha atual não confere', true); }
    const { error } = await sb.auth.updateUser({ password: s1 });
    e.target.disabled = false; if (error) return falhou(error);
    ['mcS0', 'mcS1', 'mcS2'].forEach(i => m.querySelector('#' + i).value = ''); toast('Senha trocada ✔');
  };
  m.querySelector('#mcPOk').onclick = async e => {
    const p0 = v('mcP0').trim(), p1 = v('mcP1').trim(), p2 = v('mcP2').trim();
    if (temPin && !/^\d{4}$/.test(p0)) return toast('Digite o PIN atual (4 números)', true);
    if (!/^\d{4}$/.test(p1)) return toast('O PIN novo tem 4 números', true);
    if (p1 !== p2) return toast('Os dois PINs novos não são iguais', true);
    e.target.disabled = true;
    const { error } = await sb.rpc('definir_pin', { p_perfil: S.perfil.id, p_pin: p1, p_atual: temPin ? p0 : null });
    e.target.disabled = false;
    if (error) return toast(/confere/.test(error.message) ? 'PIN atual não confere' : error.message, true);
    if (!QU.pins.includes(S.perfil.id)) QU.pins.push(S.perfil.id);
    QU.okAte = 0; toast(temPin ? 'PIN trocado ✔' : 'PIN criado ✔'); m.remove();
  };
}
document.addEventListener('click', e => { if (e.target && e.target.id === 'minhaConta') minhaConta(); });
