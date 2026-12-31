// ===== Ajuda: bolinha "?" no canto inferior direito =====
// Mostra primeiro as perguntas da tela aberta; embaixo, os outros assuntos.
// Para acrescentar uma pergunta: coloque { p: 'pergunta', r: [passos], d: 'dica (opcional)' } no assunto certo.
(function () {
  const AJUDA = {
    hoje: { nome: 'Hoje', qs: [
      { p: 'O que aparece nesta tela?', r: [
        '<b>👀 Abriram o orçamento</b>: clientes que abriram o link nas últimas 48 horas. É um bom momento para chamar.',
        '<b>🔴 Atrasados</b>: toques que já passaram da data.',
        '<b>🟡 Para hoje</b>: toques do dia, retomadas de quem adiou e reengajamentos.',
        '<b>Próximos 3 dias</b>: o que vem por aí.'],
        d: 'O número laranja ao lado de "Hoje", no menu, é quanta coisa está para hoje ou atrasada.' },
      { p: 'O que é o Pós-venda em Hoje?', r: [
        '<b>Parabéns</b>: toda venda nova aparece aqui. Toque em <b>💬 WhatsApp</b> (a mensagem vem pronta, assinada por quem vendeu) e mande junto o <b>🧾 Pedido</b>. Depois, <b>✔ Feito</b>.',
        '<b>Nota, registro e avaliação</b>: aparece quando a venda tem "Entregue em". Emita a nota, registre o colchão e tire o termo na Restonic, toque em <b>⭐ Avaliação</b> e depois em <b>✔ Feito</b>.',
        'O prazo é de 5 dias depois da entrega; passou disso, fica vermelho.'],
        d: 'As mensagens de parabéns e de avaliação podem ser mudadas em Ajustes.' },
      { p: 'Como faço o toque do dia?', r: [
        'Toque em <b>💬 WhatsApp</b> no cliente. A conversa abre com a mensagem pronta.',
        'Confira e envie a mensagem.',
        'Volte ao sistema e toque em <b>✔ Feito</b>.'],
        d: 'O próximo toque é agendado sozinho.' },
      { p: 'Quando cai cada toque?', r: [
        '<b>2º toque</b>: 2 dias depois do orçamento.',
        '<b>3º toque</b>: 5 dias depois do 2º.',
        '<b>4º toque</b>: 10 dias depois do 3º.',
        '<b>5º toque</b>: 15 dias depois do 4º.',
        '<b>Concorrência</b>: volta para reengajar 120 dias depois do orçamento.',
        '<b>Adiou</b>: volta na data de "Retomar em".'] },
      { p: 'Como abro o orçamento do cliente?', r: [
        'Toque em <b>Abrir</b>, no lado direito do cliente.'] }
    ]},
    orc: { nome: 'Orçamento', qs: [
      { p: 'Como adiciono um produto na medida certa?', r: [
        'Digite o nome na busca de baixo (<b>+ Adicionar colchão ou outro produto</b>).',
        'Clique uma vez na bolinha da medida para escolher (ela fica azul) e <b>clique de novo</b> nela para adicionar.',
        'Se clicar no nome, o produto entra sem medida e você escolhe no cartão.'], d: 'Cada colchão é uma opção. O mesmo colchão em outra medida é outra opção.' },
      { p: 'Como monto colchão + base (conjunto)?', r: [
        'Adicione o colchão e, depois, a base (ou cabeceira) pela busca.',
        '<b>Arraste</b> o cartão da base para cima do colchão. No celular, use <b>Juntar com…</b>.',
        'Arrastando uma segunda base para o mesmo colchão, aparece a <b>Combinação B</b> (ex.: com Baú e com Box).',
        'O <b>×</b> de uma peça solta ela do conjunto.'] },
      { p: 'Quantidade (ex.: 3 solteiros)', r: ['No cartão da opção, mude o campo <b>Quantidade</b>. O preço do conjunto é multiplicado.'] },
      { p: 'Entrada no PIX + parcelas', r: ['Digite a entrada, escolha em quantas vezes vai o restante e toque em <b>Gerar condição</b>. Para mais uma (ex.: 2.000 + 18x e 5.000 + 10x), digite de novo e toque em <b>+ Outra condição</b>.', 'A entrada vale com o desconto do PIX; o restante segue a política (18x tabela · 12x −4% · 10x −5% · 6x −7% · 4x −8%).', 'O × na etiqueta tira a condição.'] },
      { p: 'O que é obrigatório para salvar?', r: ['Nome, interesse, padrão e um comentário sobre o atendimento. Para enviar, o WhatsApp com DDD.'] },
      { p: 'Como escolho as formas de pagamento que vão para o cliente?', r: [
        'Em <b>Opções para o cliente</b>, toque nas formas: <b>18x</b>, <b>12x</b> (−4%), <b>10x</b> (−5%), <b>6x</b> (−7%), <b>4x</b> (−8%) e <b>PIX</b> (−10%).',
        'As marcadas vão na mensagem e no link do cliente e aparecem no cartão; as outras somem para dar espaço (marque de novo para trazer de volta).',
        'O "De" sempre aparece quando o produto tem.'],
        d: 'Débito e crédito em 1x têm o preço do PIX.' },
      { p: 'Como faço um orçamento novo?', r: [
        'No menu, toque em <b>+ Novo orçamento</b>.',
        'Preencha <b>Nome</b> e <b>WhatsApp</b>. Se o cliente já existe, o nome aparece sozinho.',
        'Em <b>Opções para o cliente</b>, digite o produto (ex.: sharon) e toque nele na lista.',
        'Escolha a <b>medida</b>.',
        'Para dar mais opções ao cliente, busque outro produto.',
        'Toque em <b>💬 Salvar e enviar no WhatsApp</b>.'],
        d: 'Ao salvar, o orçamento vira oportunidade e os toques já ficam agendados.' },
      { p: 'Como coloco base ou cama junto do colchão?', r: [
        'Na opção do colchão, escolha a base na lista. "Sem base" é só o colchão.',
        'Para o cliente comparar bases, toque em <b>+ outra base para este colchão</b>.',
        'Para somar cabeceira, cama elétrica, puff etc., toque em <b>+ item no conjunto</b>.'] },
      { p: 'O cliente fechou. Como vira venda?', r: [
        'Salve o orçamento (se mudou algo) e toque em <b>✔ Virou venda</b>.',
        'Marque os itens que fecharam, complete os dados e confirme.'] },
      { p: 'Junto ou Separado: qual a diferença?', r: [
        '<b>Junto</b>: o cliente vê só o valor do conjunto.',
        '<b>Separado</b>: além do total, aparece o valor de cada peça (colchão, base, itens).'] },
      { p: 'O que é a ⭐ Favorita?', r: [
        'É a opção que vocês acham que o cliente vai fechar.',
        'O valor dela é o valor da oportunidade (aparece em Hoje e em Oportunidades).',
        'Para trocar, toque em <b>☆ Favorita</b> na outra opção.'] },
      { p: 'Como funcionam os preços e descontos?', r: [
        'O sistema já mostra <b>18x</b>, <b>10x (−5%)</b> e <b>PIX (−10%)</b>.',
        'Se for indicação de arquiteto, ligue <b>Indicação de arquiteto (+11%)</b>.',
        'Os valores já saem arredondados.'] },
      { p: 'Como mudo a medida ou o tecido?', r: [
        'Na opção, toque na medida que o cliente quer.',
        'Nos produtos que mudam de preço pelo tecido, escolha em <b>Tecido / faixa</b>.'] },
      { p: 'Como tiro ou mudo a ordem de uma opção?', r: [
        '<b>↑</b> sobe a opção.',
        '<b>✕</b> remove a opção (o sistema pergunta antes).'] },
      { p: 'Como imprimo ou faço PDF?', r: [
        'Toque em <b>🖨️ Imprimir / PDF</b>.',
        'Na janela que abrir, escolha a impressora ou "Salvar como PDF".'] },
      { p: 'Como faço outro orçamento parecido?', r: [
        'Abra o orçamento que já existe.',
        'Toque em <b>Duplicar</b>, ajuste o que mudar e salve.'] },
      { p: 'Apareceu ⚠️ no produto. O que é?', r: [
        'Esse produto está sem foto ou sem descrição no Catálogo.',
        'O cliente vai ver o item assim mesmo, mas fica mais bonito completo.'],
        d: 'Para completar, vá em Catálogo e toque no produto.' }
    ]},
    vendas: { nome: 'Vendas', qs: [
      { p: 'Fechar a venda: como escolho o pagamento?', r: [
        'Em <b>Como o cliente vai pagar</b> aparecem as condições que foram para o cliente; já vem marcada a mais cara.',
        '<b>Desc. Gaveta</b> é o desconto extra no PIX (só aparece aqui, nunca para o cliente).',
        '<b>Outra condição</b>: entrada + restante, outra forma ou um valor total combinado.',
        '<b>Vários pagamentos</b>: quando o cliente paga de várias formas (ex.: PIX + débito + dois cartões). Digite o valor total combinado e uma linha por pagamento; a soma tem que fechar com o total.'] },
      { p: 'Cliente pagou com vários cartões', r: ['Toque em <b>Vários pagamentos</b>.', 'Confira o <b>valor total combinado</b>.', 'Cada pagamento é uma linha: forma, parcelas, bandeira e valor. Toque em <b>+ Adicionar pagamento</b> para mais uma.', 'Cada cartão tem a sua taxa; o valor líquido sai certo no resumo.'] },
      { p: 'Cliente tem crédito de uma devolução', r: ['Quando o cliente tem crédito, aparece um aviso no fechamento com o botão <b>Usar crédito</b>.', 'O crédito entra como um dos pagamentos; o resto vai nas outras formas.'] },
      { p: 'O item não tem na loja, mas já pedi para o estoque', r: ['Se tem o item num pedido de estoque a caminho, aparece <b>Reservar do pedido ...</b>.', 'Marcando, o item fica guardado para este cliente e não aparece em "Não comprado".'] },
      { p: 'Dados do cliente', r: ['Digite o <b>CEP</b>: rua, bairro e cidade vêm sozinhos. Falta só o nº.', 'CPF/CNPJ é conferido pelos dígitos: número errado não passa.', 'Sem nome, CPF, telefone, endereço, nº, bairro, cidade e CEP a venda não fecha.'] },
      { p: 'Item que o cliente leva na hora', r: ['No fechamento, se tiver estoque, marque <b>Levou na hora</b>: o item já fica entregue e baixa do estoque.'] },
      { p: 'Como marco chegada e entrega?', r: ['Na venda, cada item tem o botão <b>Chegou</b> (itens pedidos) e depois <b>Entregar</b>.', 'Abre uma janela com a data de hoje (pode mudar) e grava quem clicou.', 'A venda fica <b>Entregue parcial</b> até todos os itens serem entregues.'] },
      { p: 'Errei a venda. E agora?', r: ['No fim da tela da venda, toque em <b>↩️ Desfazer ou devolver</b> e escolha <b>Desfazer a venda toda</b>.', 'Apaga a venda, as parcelas e a comissão; o estoque volta e o orçamento reabre para corrigir.', 'Item já pedido à fábrica fica no pedido e chega como estoque da loja. Item que já chegou volta para o estoque.', 'Com nota fiscal emitida, o sistema avisa (a nota precisa ser cancelada ou devolvida no emissor).'] },
      { p: 'Cliente devolveu um item (troca)', r: ['Na venda, toque em <b>↩️ Desfazer ou devolver</b>.', 'Marque só o item que voltou e toque em <b>Devolver os marcados</b>.', 'O item volta para o estoque e, deixando marcado <b>Gerar crédito</b>, o valor vira crédito do cliente.', 'Na venda nova (do item novo), o crédito aparece no fechamento para usar como pagamento.'], d: 'No DRE, a devolução sai do faturamento e do CMV do mês em que foi devolvida.' },
      { p: 'Como mando o parabéns?', r: ['Na venda, toque em <b>🎁 Parabéns + pedido</b>.', 'O PDF do pedido é baixado e o WhatsApp do cliente abre com a mensagem pronta: é só anexar o PDF e enviar.', 'Ao confirmar, a 1ª fase do pós-venda fica feita (sai de Hoje).'] },
      { p: 'Como digito datas?', r: ['Só os números: <b>081226</b> vira 08/12/2026; <b>0812</b> usa o ano atual. Ou toque no 📅.'] },
      { p: 'Como registro uma venda?', r: [
        'Abra o orçamento do cliente (em Oportunidades ou Hoje).',
        'Toque em <b>✔ Virou venda</b>.',
        'Marque só os itens que o cliente fechou e confira os valores.',
        'Em cada item, escolha <b>Usar do estoque</b> ou <b>Pedir ao fornecedor</b> (com a data do pedido).',
        'Complete CPF, endereço e e-mail, escolha o pagamento e toque em <b>✔ Confirmar venda</b>.'],
        d: 'O número do pedido é gerado sozinho, em sequência. A oportunidade vira "Venda Efetuada".' },
      { p: 'Os valores mudam com o pagamento?', r: [
        'Sim: 18x é o preço de tabela; 12x −4%; 10x −5%; 6x −7%; 4x −8%.', 'PIX, dinheiro, débito e crédito em 1x: −10%.',
        'Se você digitar um valor à mão, ele fica como você digitou.'] },
      { p: 'Como funciona o "a prazo"?', r: [
        'Escolha <b>A prazo</b>, o número de parcelas e o intervalo em dias.',
        'As parcelas aparecem na venda; toque em <b>Recebi</b> quando o cliente pagar.'] },
      { p: 'Como imprimo o pedido para o cliente assinar?', r: [
        'Abra a venda (menu <b>Vendas</b>).',
        'Em <b>Documentos</b>, toque em <b>🧾 Pedido</b> e imprima.'] },
      { p: 'O item chegou do fornecedor. O que faço?', r: [
        'Abra o pedido em <b>Compras › Pedidos feitos</b>, marque os itens e toque em <b>Marcar chegada dos marcados</b>.',
        'A venda fica com o item "Chegou" sozinha. (Também dá para marcar direto na venda.)'] },
      { p: 'Como registro a entrega?', r: [
        'Abra a venda e toque em <b>Entregar</b> no item (ou <b>Entregar todos</b>).',
        'Com todos os itens entregues, a venda sai de "Em andamento" e vai para "Entregues".'] },
      { p: 'O que significa A chegar / A entregar?', r: [
        '<b>A chegar</b>: tem item pedido ao fornecedor que ainda não chegou.',
        '<b>A entregar</b>: está tudo na loja, falta entregar ao cliente.',
        '<b>Entregues</b>: já foi entregue.'] }
    ]},
    clientes: { nome: 'Clientes', qs: [
      { p: 'De onde vêm os clientes?', r: ['Entram sozinhos no primeiro orçamento (pelo telefone). Na venda, os dados completos (CPF, endereço) são gravados no cliente.'] },
      { p: 'O que tem na ficha do cliente?', r: ['Tudo o que ele comprou (com nº de série e se já foi entregue), os orçamentos, créditos de devolução e o arquiteto.', 'Cada item tem link para a venda e para a ficha do produto.', 'O botão <b>+ Novo orçamento</b> já abre com os dados dele.'] }
    ]},
    arquitetos: { nome: 'Arquitetos', qs: [
      { p: 'Como ligo o arquiteto ao orçamento?', r: ['No orçamento, ligue <b>Indicação de arquiteto</b> e escolha o nome (ou <b>+ Cadastrar arquiteto</b>).', 'Na venda, a comissão já vem com o arquiteto escolhido.'] },
      { p: 'O que tem na ficha do arquiteto?', r: ['Vendas indicadas (com o total), orçamentos e comissões pagas e a pagar.'] }
    ]},
    estoque: { nome: 'Estoque', qs: [
      { p: 'Como funciona a tela?', r: ['Uma linha por produto. Clique para ver as medidas com a quantidade, o que está a caminho e os nº de série.', '<b>ficha do produto</b> abre os dados fiscais, código e custo da tabela, fornecedor e todo o histórico (pedidos, notas, vendas e clientes, com links).'] },
      { p: 'Como lanço o estoque que já está na loja?', r: ['Marque <b>Mostrar todos os produtos</b>, abra o produto e, na medida, toque em <b>Histórico / acertar</b>.', 'Digite quantas peças tem e o motivo (ex.: estoque inicial). Entra com o custo da tabela.'] },
      { p: 'O que aparece nesta tela?', r: ['Cada produto e medida com o que tem <b>na loja</b>, o custo médio e o valor.', '<b>A caminho</b>: itens já pedidos à fábrica que ainda não chegaram, com a previsão e se estão reservados para alguma venda.', '<b>Nº de série</b>: as etiquetas das peças que estão na loja (📷 abre a foto).'] },
      { p: 'Como vejo de onde veio e para onde foi?', r: ['Clique na linha do produto: aparecem as entradas (notas), saídas (vendas), devoluções e acertos, com data.'] },
      { p: 'Contei o estoque e não bate', r: ['Clique na linha, digite quantas peças contou e o motivo, e toque em <b>Acertar</b>.', 'A diferença entra como ajuste, com o seu nome.'] },
      { p: 'Onde vejo uma nota que lancei?', r: ['Aqui em <b>📄 Notas lançadas</b>, ou em Contas a pagar no link <b>📄 ver nota</b>.', 'Na nota aparecem os itens do XML, para onde cada um foi, as etiquetas, as contas, o pedido e o espelho da fábrica. Dá para baixar o XML.'] }
    ]},
    compras: { nome: 'Compras', qs: [
      { p: 'Como faço o pedido à fábrica?', r: [
        'No menu, toque em <b>Compras</b>. A aba <b>Não comprado</b> mostra os itens das vendas marcados "Pedir ao fornecedor", separados por fornecedor.',
        'Toque no nome de um fornecedor (ou no botão dele em cima) para esconder ou mostrar os itens dele.',
        'Deixe marcados os itens que vão no pedido e toque em <b>Fazer pedido com os marcados</b>.',
        'Confira o custo de cada item (vem da tabela, custo cheio). O <b>nº do pedido</b> e o <b>código verificador</b> podem ficar para depois: quando a fábrica mandar o espelho, abra o pedido e preencha.',
        'Na Orbhes/Ultraflex, marque se o pedido é <b>75/25 (com LR)</b>. Depois de registrar, toque em <b>✉️ Abrir e-mail do pedido</b>: o e-mail para o Eliseu abre pronto no Gmail da loja (use o navegador onde a conta da loja está logada). Confira e envie.',
        'Quando o <b>espelho</b> da fábrica chegar por e-mail, abra o pedido e toque em <b>📄 Conferir espelho (PDF)</b>: o sistema lê o nº, o código verificador e os valores, avisa se algum item veio mais de R$ 5 acima (mais barato ele só corrige) e, ao confirmar, cria as contas do antecipado vencendo no dia.',
        'Escolha o pagamento: <b>Antecipado</b> (as contas vencem no mesmo dia), <b>A prazo</b> (os vencimentos vêm da nota) ou <b>Paga na retirada</b> (Sergio, sem nota).',
        'Toque em <b>✔ Registrar pedido</b>.'],
        d: 'Item vendido e ainda não pedido aparece com ⚠️ Não pedido, e o número laranja ao lado de Compras, no menu, mostra quantos são.' },
      { p: 'Para que serve o "+ LR 25%"?', r: [
        'A nota da fábrica vem com 75% do valor do produto; os outros 25% são pagos à <b>LR Móveis</b>.',
        'O sistema cria as duas contas sozinho, com o mesmo vencimento: uma da fábrica e outra da LR Móveis.',
        'O custo cheio da tabela vai para o CMV da venda.'],
        d: 'Bases e camas design não têm LR. Master e bases são faturados pela Ultraflex.' },
      { p: 'Quero comprar para deixar no estoque. Como faço?', r: [
        'Em <b>Compras</b>, toque em <b>+ Pedido para estoque</b>.',
        'Digite o nome do produto, escolha a medida e toque em <b>+ Adicionar</b>.',
        'Preencha o pedido e registre.'] },
      { p: 'Chegou mercadoria. O que faço?', r: [
        'Abra o pedido em <b>Pedidos feitos</b>.',
        'Marque os itens que chegaram, confira a data e toque em <b>Marcar chegada dos marcados</b>.',
        'Item de venda fica "Chegou" na venda; item de estoque entra no saldo da loja.',
        'Pedido pago na retirada (sem nota): ao confirmar a chegada, a conta do fornecedor é criada com vencimento no dia.'] },
      { p: 'Como compro travesseiro e pillow top (caixa)?', r: [
        'No pedido de estoque, o travesseiro já entra na menor caixa. Em <b>Compra</b> você troca a caixa (ex.: Caixa com 12) e em <b>Caixas</b> diz quantas.',
        'A quantidade de peças e o custo saem multiplicados, e o e-mail para a fábrica vai com o código da caixa.',
        'Na nota e no espelho vem o valor da caixa: o sistema divide pelas peças, e cada travesseiro entra no estoque com o seu custo.',
        'As caixas e códigos de cada produto ficam na ficha do produto (Estoque → ficha do produto).'] },
      { p: 'Chegou a nota do fornecedor. Como dou entrada?', r: [
        'Em <b>Compras</b>, toque em <b>📄 Entrada de nota</b> e escolha o arquivo <b>XML</b> da nota (vem por e-mail).',
        'O sistema acha o pedido pelo nº da fábrica que vem na nota e reconhece os produtos pelo código. Confira cada linha.',
        'Código novo: escolha o produto, a medida e o fator (÷2 para base que vem em 2 metades; ×4, ×12… para caixa com várias unidades). O sistema aprende para as próximas.',
        'Item com <b>⚠️ acima</b> veio mais caro que o esperado: reclame com a fábrica.',
        'Para cada colchão, digite o nº de série e tire a foto de uma das etiquetas.',
        'Toque em <b>✔ Lançar nota</b>.'],
        d: 'Pedido a prazo: as contas saem das duplicatas da nota, com o espelho da LR. Antecipado: as contas já existem. Item de venda fica "Chegou"; o resto entra no estoque.' },
      { p: 'Como o sistema calcula a previsão de chegada?', r: [
        'Orbhes e Ultraflex: pedido pago até sexta 13h entra na produção, que leva de 1 a 2 semanas.',
        'Depois, o que é faturado até segunda 11h chega na quarta.',
        'A previsão aparece como "de … a …" e pode ser mudada no pedido.'] }
    ]},
    pagar: { nome: 'Contas a pagar', qs: [
      { p: 'Como lanço uma conta?', r: [
        'No menu, toque em <b>Contas a pagar</b> e depois em <b>+ Conta</b>.',
        'Preencha fornecedor, valor, descrição e <b>categoria</b> (obrigatória).',
        'Se for parcelada (ex.: nota em 3x), coloque o número de parcelas: o sistema cria uma conta por mês.',
        'Toque em <b>Salvar</b>.'],
        d: 'Contas dos pedidos à fábrica entram sozinhas quando o pedido é registrado.' },
      { p: 'Como marco que paguei?', r: [
        'Toque em <b>Paguei</b> na linha da conta. A data de hoje é usada.',
        'Para outra data ou conta bancária, toque na linha e preencha <b>Pago em</b>.'] },
      { p: 'Como funcionam as despesas fixas?', r: [
        'Toque em <b>Despesas fixas</b> e cadastre aluguel, água, luz, contador etc., com o dia do vencimento.',
        'Todo mês o sistema lança essas contas sozinho (mês atual e o próximo).',
        'Se o valor do mês for diferente (ex.: conta de luz), abra a conta do mês e ajuste.'] },
      { p: 'O que é "Fechar mês"?', r: [
        'Depois que o mês foi conferido, toque em <b>🔒 Fechar mês</b> e escolha o mês.',
        'As contas desse mês ficam travadas: não dá para criar, mudar ou excluir (só marcar como paga).',
        'Assim o DRE do mês não muda depois de pronto.'] }
    ]},
    dre: { nome: 'DRE', qs: [
      { p: 'De onde vêm os números do DRE?', r: [
        '<b>Faturamento</b> e <b>CMV</b> (custo cheio dos produtos) vêm das vendas do mês.',
        'As despesas vêm de <b>Contas a pagar</b>, pelo "mês da despesa" de cada conta. As compras de produto não entram, porque o CMV já conta o custo.',
        '<b>Desp. Antecipação</b> são as taxas de cartão das vendas do mês.',
        'Imposto lançado entra no mês anterior ao do vencimento (DAS, DARE…).'],
        d: 'Conta sem uma categoria conhecida aparece em "Outros / a classificar".' },
      { p: 'Como fecho o mês?', r: [
        'Confira o DRE do mês.',
        'Em <b>Contas a pagar</b>, toque em <b>🔒 Fechar mês</b>. O mês ganha um 🔒 no DRE e as contas dele ficam travadas.'] }
    ]},
    oport: { nome: 'Oportunidades', qs: [
      { p: 'Como acho um orçamento?', r: [
        'Digite no <b>Buscar</b> o cliente, o nº, a cidade ou o produto.',
        'Para ver também os encerrados, troque "Em aberto" por <b>Todas</b>.',
        'Toque na linha para abrir.'] },
      { p: 'Como registro uma venda?', r: [
        'Abra o orçamento.',
        'Em <b>Andamento</b>, mude o <b>Status</b> para <b>Venda Efetuada</b>.',
        'Preencha o <b>Nº do pedido</b>.',
        'Toque em <b>Só salvar</b>.'],
        d: 'Venda Efetuada e Desistência saem dos toques.' },
      { p: 'O cliente adiou. O que faço?', r: [
        'Abra o orçamento e mude o Status para <b>Adiou</b>.',
        'Em <b>Retomar em</b>, coloque a data para chamar de novo.',
        'Toque em <b>Só salvar</b>. Na data, ele aparece em Hoje.'] },
      { p: 'O que significa cada status?', r: [
        '<b>Pesquisando</b>: em negociação, segue os toques normais.',
        '<b>Concorrência</b>: foi para outra loja; volta para reengajar em 120 dias.',
        '<b>Adiou</b>: volta na data de retomar.',
        '<b>Sem resposta</b>: não respondeu.',
        '<b>Venda Efetuada</b> e <b>Desistência</b>: encerrados.'] },
      { p: 'O que é o 👀 e o texto em vermelho?', r: [
        '<b>👀</b>: quantas vezes o cliente abriu o link do orçamento.',
        '<b>Vermelho</b> em "Próximo passo": o toque está atrasado.'] }
    ]},
    cat: { nome: 'Catálogo', qs: [
      { p: 'Como troco a foto de um produto?', r: [
        'Digite o nome do produto no <b>Buscar</b> e toque nele.',
        'Em <b>Fotos</b>, toque em <b>+ Adicionar fotos</b> e escolha a foto (pode ser do celular).',
        'Quer que ela seja a primeira? Toque em <b>capa</b> em cima dela.',
        'Para tirar uma foto, toque no <b>✕</b>.',
        'No fim da tela, toque em <b>Salvar produto</b>.'],
        d: 'A foto com a etiqueta CAPA é a que o cliente vê primeiro.' },
      { p: 'Como mudo a descrição?', r: [
        'Toque no produto.',
        'Em <b>Descrição</b>, escreva do jeito que vocês mandam no WhatsApp, com uma linha em branco entre os parágrafos.',
        'Conforto, suporte de peso e altura têm campos próprios, logo acima.',
        'Toque em <b>Salvar produto</b>.'] },
      { p: 'Como vejo o que está sem foto ou descrição?', r: [
        'Toque em <b>⚠️ Só os que faltam foto/descrição</b>.',
        'Escolha Colchões, Bases e camas ou Acessórios.'] },
      { p: 'Como cadastro um produto novo?', r: [
        'Escolha o tipo (Colchões, Bases e camas ou Acessórios).',
        'Toque em <b>+ Produto</b>.',
        'Preencha o nome, o <b>Fornecedor</b> (obrigatório) e os preços de cada medida.',
        'Coloque foto e descrição.',
        'Toque em <b>Salvar produto</b>.'] },
      { p: 'Como subo várias fotos de uma vez?', r: [
        'Dê a cada foto o <b>nome do produto</b> (ex.: SHARON.jpeg).',
        'Toque em <b>📷 Importar fotos da pasta</b> e selecione as fotos.',
        'O sistema mostra para qual produto vai cada foto. Confira e confirme.'],
        d: 'Se subir de novo uma foto com o mesmo nome, ela troca a capa, não duplica.' }
    ]},
    prod: { nome: 'Tela do produto', qs: [
      { p: 'Como troco a foto?', r: [
        'Em <b>Fotos</b>, toque em <b>+ Adicionar fotos</b>.',
        'Para escolher a primeira foto, toque em <b>capa</b> em cima dela.',
        'Para tirar, toque no <b>✕</b>.',
        'Toque em <b>Salvar produto</b>.'],
        d: 'Nas camas com e sem USB/LED, a foto vale para as duas.' },
      { p: 'Como mudo a descrição?', r: [
        'Escreva em <b>Descrição</b>, com uma linha em branco entre os parágrafos.',
        'Toque em <b>Salvar produto</b>.'],
        d: 'Se o nome de uma tecnologia (ex.: Nanocooling) estiver na descrição, o vídeo dela vai sozinho no orçamento.' },
      { p: 'Como mudo os preços?', r: [
        'Na tabela de preços, digite o valor <b>18x</b> de cada medida (e o "De", nos colchões).',
        'Deixe em branco a medida que não existe.',
        'Se o preço muda pelo tecido, escreva os tecidos separados por vírgula em <b>Tecidos / faixas</b>.',
        'Toque em <b>Salvar produto</b>.'] },
      { p: 'Como tiro um produto da busca sem apagar?', r: [
        'Desligue <b>Ativo</b>, no fim da tela.',
        'Toque em <b>Salvar produto</b>.'] },
      { p: 'Saí sem querer. Perdi o que mudei?', r: [
        'Se você mudou algo, o sistema pergunta antes de fechar.',
        'Só salva quando você toca em <b>Salvar produto</b>.'] }
    ]},
    aj: { nome: 'Ajustes', qs: [
      { p: 'Como mudo a mensagem do WhatsApp?', r: [
        'Ache a mensagem (orçamento ou toque) e mude o texto.',
        'Não apague as palavras entre chaves, como <b>{nome}</b> e <b>{link}</b>. O sistema troca pelo nome do cliente, link etc.',
        'Toque em <b>Salvar ajustes</b>, no fim da tela.'] },
      { p: 'Como subo um vídeo?', r: [
        'Dê ao arquivo o nome da tecnologia (ex.: VIDEO COOPER COOLING.mp4).',
        'Toque em <b>📹 Enviar vídeos do computador</b> e escolha o vídeo (até 50 MB).'],
        d: 'O vídeo vai sozinho no orçamento de todo colchão que tem esse nome na descrição.' },
      { p: 'Como mudo a validade do orçamento?', r: [
        'Em <b>Geral</b>, mude <b>Validade padrão do orçamento (dias)</b>.',
        'Toque em <b>Salvar ajustes</b>.'],
        d: 'Num orçamento específico, dá para mudar a data no próprio orçamento.' }
    ]},
    senha: { nome: 'Senha', qs: [
      { p: 'Esqueci a senha. E agora?', r: [
        'Toque em <b>Sair</b>, no canto de baixo do menu, se estiver logada.',
        'Na tela de entrada, toque em <b>Esqueci a senha</b>.',
        'Abra o e-mail que chegar e crie a senha nova.'] },
      { p: 'Como troco a minha senha ou o meu PIN?', r: [
        'No menu, embaixo do seu nome, toque em <b>senha e PIN</b>.',
        'Para a senha: digite a atual, a nova duas vezes e toque em <b>Trocar a senha</b>.',
        'Para o PIN: digite o PIN atual, o novo duas vezes e toque em <b>Trocar o PIN</b>. Esqueceu o PIN atual? Fale com o Vitor.'] },
      { p: 'Como saio do sistema?', r: [
        'Toque em <b>Sair</b>, embaixo do seu nome, no menu.'] }
    ]}
  };

  const telaAtual = () => {
    if (document.querySelector('.modal #pNome')) return 'prod';
    const h = location.hash || '#hoje';
    if (h === '#novo' || h.startsWith('#orc/')) return 'orc';
    if (h === '#vendas' || h.startsWith('#venda/')) return 'vendas';
    if (h === '#compras' || h.startsWith('#compra/')) return 'compras';
    if (h === '#estoque' || h.startsWith('#nota/')) return 'estoque';
    if (h === '#clientes' || h.startsWith('#cliente/')) return 'clientes';
    if (h === '#arquitetos' || h.startsWith('#arquiteto/')) return 'arquitetos';
    if (h.startsWith('#produto/')) return 'estoque';
    if (h === '#pagar') return 'pagar';
    if (h === '#dre') return 'dre';
    return { '#oportunidades': 'oport', '#catalogo': 'cat', '#ajustes': 'aj' }[h] || 'hoje';
  };

  const bolha = document.createElement('button');
  bolha.className = 'aj-bolha hide'; bolha.textContent = '?'; bolha.title = 'Ajuda';
  const painel = document.createElement('div');
  painel.className = 'aj-painel hide';
  document.body.append(painel, bolha);
  let aberto = false, assunto = null;

  const lista = () => {
    const at = telaAtual(), a = assunto || at;
    const q = AJUDA[a];
    const outros = Object.keys(AJUDA).filter(k => k !== a && k !== 'prod');
    return `${assunto && assunto !== at ? '<div class="aj-volta" data-volta>‹ Voltar</div>' : ''}
      <div class="aj-sec">${a === at ? 'Nesta tela' : 'Assunto'} (${q.nome})</div>
      ${q.qs.map((x, i) => `<div class="aj-q" data-q="${i}">${x.p}</div>`).join('')}
      <div class="aj-sec" style="margin-top:12px">Outros assuntos</div>
      <div class="aj-outros">${outros.map(k => `<span data-a="${k}">${AJUDA[k].nome}</span>`).join('')}</div>`;
  };
  const resposta = (a, i) => {
    const x = AJUDA[a].qs[i];
    return `<div class="aj-volta" data-volta>‹ Voltar às perguntas</div><div class="aj-tit">${x.p}</div>
      <ol>${x.r.map(s => `<li>${s}</li>`).join('')}</ol>${x.d ? `<div class="aj-dica">💡 ${x.d}</div>` : ''}`;
  };
  const desenhar = html => {
    painel.innerHTML = `<div class="aj-cab"><b>Precisa de ajuda?</b><button data-fecha title="Fechar">×</button></div><div class="aj-corpo">${html}</div>`;
    painel.querySelector('[data-fecha]').onclick = fechar;
    painel.querySelectorAll('[data-q]').forEach(el => el.onclick = () => {
      const a = assunto || telaAtual();
      desenhar(resposta(a, Number(el.dataset.q)));
      painel.querySelector('[data-volta]').onclick = () => desenhar(lista());
    });
    painel.querySelectorAll('[data-a]').forEach(el => el.onclick = () => { assunto = el.dataset.a; desenhar(lista()); });
    const v = painel.querySelector('[data-volta]');
    if (v && !v.onclick) v.onclick = () => { assunto = null; desenhar(lista()); };
    painel.querySelector('.aj-corpo').scrollTop = 0;
  };
  const abrir = () => { aberto = true; assunto = null; desenhar(lista()); painel.classList.remove('hide'); bolha.textContent = '×'; };
  const fechar = () => { aberto = false; painel.classList.add('hide'); bolha.textContent = '?'; };
  bolha.onclick = () => aberto ? fechar() : abrir();

  // Esc fecha a ajuda antes de qualquer outra coisa
  window.addEventListener('keydown', e => { if (e.key === 'Escape' && aberto) { e.preventDefault(); e.stopPropagation(); fechar(); } }, true);
  // só aparece depois do login; ao trocar de tela, fecha
  setInterval(() => bolha.classList.toggle('hide', !document.querySelector('.app')), 700);
  window.addEventListener('hashchange', fechar);
})();
