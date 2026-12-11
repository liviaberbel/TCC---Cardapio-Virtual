async function enviarPedido(pedido) {
  // Simulação enquanto o back-end não está pronto
  if (!CONFIG.usarBackend) {
    const funcionamento = await buscarFuncionamento();
    const situacaoLoja = situacaoDaLoja(funcionamento);
    if (!situacaoLoja.aberta) {
      throw new Error(situacaoLoja.estado === "pausada"
        ? situacaoLoja.mensagem
        : "A loja não está recebendo pedidos neste momento.");
    }

    const tipo = pedido.tipo === "retirada" ? "retirada" : "entrega";
    const retirada = lerRetiradaSimulada();
    let bairro = null;
    let bairroConfirmado = true;

    if (tipo === "retirada") {
      if (!retirada.aceita) {
        throw new Error("A loja não está aceitando retiradas no momento.");
      }
    } else {
      // A entrega só vale para os bairros cadastrados (Joanópolis)
      bairro = lerBairrosSimulados().find((b) => b.id === pedido.bairroId);
      if (!bairro) {
        throw new Error("Escolha um bairro da lista para a entrega.");
      }

      // Confere se o bairro combina com o CEP (o back-end real faz a mesma conferência)
      bairroConfirmado = await conferirBairroPeloCep(pedido.endereco.cep, bairro);
    }

    const lista = lerProdutosSimulados();

    // Confere se ainda há estoque para tudo
    pedido.itens.forEach((item) => {
      const produto = lista.find((p) => p.id === item.produtoId);
      if (!produto || produto.quantidade < item.quantidade) {
        const nome = produto ? `"${produto.nome}"` : "Um dos produtos";
        throw new Error(`${nome} não tem estoque suficiente. Volte ao carrinho e ajuste a quantidade.`);
      }
    });

    // Monta o registro do pedido, com os preços vindos da lista de produtos
    const itens = pedido.itens.map((item) => {
      const produto = lista.find((p) => p.id === item.produtoId);
        return {
        produtoId: item.produtoId,
        nome: produto.nome,
        categoria: produto.categoria,
        preco: produto.preco,
        quantidade: item.quantidade
      };
    });

    const arredondar = (valor) => Math.round(valor * 100) / 100;
    const subtotal = arredondar(itens.reduce((soma, item) => soma + item.preco * item.quantidade, 0));

    // Cupom (opcional): conferido de novo aqui; o desconto vale só sobre os produtos
    let cupomUsado = null;
    let desconto = 0;

    if (pedido.cupom) {
      cupomUsado = lerCuponsSimulados().find((c) => c.codigo === normalizarCodigoCupom(pedido.cupom));
      if (!cupomUsado) throw new Error("Cupom não encontrado.");

      const situacao = situacaoDoCupom(cupomUsado);
      if (!situacao.valido) throw new Error(situacao.mensagem);

      desconto = calcularDesconto(subtotal, cupomUsado.percentual);
    }

    const taxaEntrega = tipo === "retirada" ? 0 : bairro.taxa;
    const total = arredondar(subtotal - desconto + taxaEntrega);

    const pedidos = lerPedidosSimulados();
    const numero = pedidos.length ? Math.max(...pedidos.map((p) => p.numero)) + 1 : 1001;

    pedidos.push({
      numero,
      status: "recebido",
      data: new Date().toISOString(),
      cliente: pedido.cliente,
      tipo,
      previsaoEntrega: `${funcionamento.entregaMin} a ${funcionamento.entregaMax} minutos`,
      chegouEm: null,
      endereco: tipo === "retirada" ? null : { ...pedido.endereco, bairro: bairro.nome, bairroConfirmado },
      pagamento: pedido.pagamento,
      observacoes: pedido.observacoes,
      itens,
      subtotal,
      cupom: cupomUsado ? cupomUsado.codigo : null,
      desconto,
      taxaEntrega,
      total
    });
    salvarPedidosSimulados(pedidos);

    // Desconta do estoque
    pedido.itens.forEach((item) => {
      lista.find((p) => p.id === item.produtoId).quantidade -= item.quantidade;
    });
    salvarProdutosSimulados(lista);

    // Registra o uso do cupom
    if (cupomUsado) {
      const cupons = lerCuponsSimulados();
      const cupom = cupons.find((c) => c.id === cupomUsado.id);
      cupom.usos += 1;
      salvarCuponsSimulados(cupons);
    }

      return {
      numero,
      tipo,
      retirada: tipo === "retirada" ? { endereco: retirada.endereco, observacao: retirada.observacao } : null,
      previsaoEntrega: `${funcionamento.entregaMin} a ${funcionamento.entregaMax} minutos`,
      taxaEntrega,
      desconto,
      total
    };
  }

  const resposta = await fetch(`${CONFIG.apiUrl}/pedidos`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(pedido)
  });

  if (!resposta.ok) {
    const erro = await resposta.json().catch(() => ({}));
    throw new Error(erro.message || "Não foi possível enviar o pedido.");
  }

  return resposta.json();
}

async function entrarProprietaria(email, senha) {
  // Simulação enquanto o back-end não está pronto: aceita qualquer e-mail e senha preenchidos
  if (!CONFIG.usarBackend) {
    return { token: "token-de-exemplo" };
  }

  const resposta = await fetch(`${CONFIG.apiUrl}/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, senha })
  });

  if (!resposta.ok) {
    throw new Error("E-mail ou senha incorretos.");
  }

  return resposta.json();
}

async function buscarResumoPainel() {
  // Na simulação, os números são calculados a partir dos produtos e pedidos guardados no navegador
  if (!CONFIG.usarBackend) {
    const produtos = lerProdutosSimulados();
    const pedidos = lerPedidosSimulados();
    const hoje = new Date().toDateString();

    return {
      pedidosHoje: pedidos.filter((p) => new Date(p.data).toDateString() === hoje && p.status !== "cancelado").length,
      produtosDisponiveis: produtos.filter((p) => p.quantidade > 0).length,
      produtosEsgotados: produtos.filter((p) => p.quantidade <= 0).length,
      ultimosPedidos: pedidos.slice(-5).reverse().map((p) => ({
        numero: p.numero,
        cliente: p.cliente.nome,
        pagamento: p.pagamento.forma,
        total: p.total,
        horario: new Date(p.data).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })
      }))
    };
  }

  const resposta = await fetch(`${CONFIG.apiUrl}/painel`, {
    headers: { Authorization: `Bearer ${tokenProprietaria()}` }
  });

  if (!resposta.ok) {
    throw new Error("Não foi possível carregar o painel.");
  }

  return resposta.json();
}

/* ---------- Produtos ---------- */

// Produtos de exemplo (nomes e preços só para teste).
const produtosIniciais = [
  { id: 1, categoria: "Torta cookie", nome: "Torta cookie Nutella", descricao: "Massa de cookie com recheio cremoso de Nutella.", preco: 20.0, status: "disponivel", unidadeMedida: "g", medida: "100", pessoasMin: "1", pessoasMax: "2", imagem: "../assets/img/produtos/torta-cookie-nutella.jpeg" },
  { id: 2, categoria: "Torta cookie", nome: "Torta cookie Kinder Bueno", descricao: "Massa de cookie com recheio de Kinder Bueno.", preco: 20.0, status: "disponivel", unidadeMedida: "g", medida: "100", pessoasMin: "1", pessoasMax: "2", imagem: "../assets/img/produtos/torta-cookie-kinder.jpeg" },

  { id: 3, categoria: "Cascão trufado", nome: "Cascão trufado Kinder Bueno", descricao: "Cascão recheado com creme branco , Nutella e creme Bueno, envolto em cobertura suave de chocolate branco.", preco: 23.0, status: "disponivel", unidadeMedida: "g", medida: "100", pessoasMin: "1", pessoasMax: "2", imagem: "../assets/img/produtos/cascao-kinder.jpeg" },
  { id: 4, categoria: "Cascão trufado", nome: "Cascão trufado Galak com Oreo", descricao: "Cascão recheado com creme branco , Nutella e creme Galak com pedaços de biscoito Oreo, envolto em cobertura suave de chocolate branco com pedacinhos de Oreo.", preco: 23.0, status: "disponivel", unidadeMedida: "g", medida: "100", pessoasMin: "1", pessoasMax: "2", imagem: "../assets/img/produtos/cascao-galak-com-oreo.jpeg" },
  { id: 5, categoria: "Cascão trufado", nome: "Cascão trufado Ninho com Nutella", descricao: "Cascão recheado com creme de Ninho e Nutella, envolto em cobertura suave de chocolate blend.", preco: 23.0, status: "disponivel", unidadeMedida: "g", medida: "100", pessoasMin: "1", pessoasMax: "2", imagem: "../assets/img/produtos/cascao-ninho-com-untella.jpeg" },

  { id: 6, categoria: "Tortas geladas", nome: "Torta gelada Rafaello", descricao: "Uma delicada camada base crocante de biscoito Maizena, seguida por um cremoso mousse trufado de leite Ninho, próxima camada traz um mousse aveludado de chocolate branco com coco ralado, finalizado com uma generosa ganache de chocolate branco e bombom Rafaello.", preco: 25.0, status: "disponivel", unidadeMedida: "g", medida: "100", pessoasMin: "1", pessoasMax: "2", imagem: "../assets/img/produtos/torta-gelada-rafaello.jpeg" },
  { id: 7, categoria: "Tortas geladas", nome: "Torta gelada Ferrero Rocher", descricao: "Base crocante de biscoito com chocolate 50% cacau, seguida por um cremoso mousse de chocolate Blend Sicão com um irresistível toque de Nutella. Para finalizar, uma generosa ganache de chocolate blend com amendoim triturados.", preco: 25.0, status: "disponivel", unidadeMedida: "g", medida: "100", pessoasMin: "1", pessoasMax: "2", imagem: "../assets/img/produtos/torta-gelada-ferrero.jpeg" },
  { id: 8, categoria: "Tortas geladas", nome: "Torta gelada Três Chocolates", descricao: "Base crocante de biscoito com chocolate 50% cacau, seguida por um mousse de chocolate meio amargo e uma camada irresistível mousse de chocolate ao leite. Para finalizar, uma generosa ganache de chocolate branco nobre Sicão.", preco: 25.0, status: "disponivel", unidadeMedida: "g", medida: "100", pessoasMin: "1", pessoasMax: "2", imagem: "../assets/img/produtos/torta-gelada-tres-chocolates.jpeg" },
  { id: 9, categoria: "Tortas geladas", nome: "Torta gelada Choco Maracujá", descricao: "Base crocante de biscoito com cacau em pó 50% , uma camada de mousse chocolate nobre Sicão, mousse cremoso de maracujá finalizada com geleia caseira de maracujá.", preco: 25.0, status: "disponivel", unidadeMedida: "g", medida: "100", pessoasMin: "1", pessoasMax: "2", imagem: "../assets/img/produtos/torta-gelada-maracuja.jpeg" },

  { id: 10, categoria: "Brownies", nome: "Brownie Ninho com Nutella", descricao: "Pedaço de Brownie, brigadeiro de Ninho, Nutella e Kinder Bueno.", preco: 18.0, status: "disponivel", unidadeMedida: "g", medida: "100", pessoasMin: "1", pessoasMax: "2", imagem: "../assets/img/produtos/brownie-ninho-com-nutella.jpeg" },
  
  { id: 11, categoria: "Fondue", nome: "Fondue Mesclado", descricao: "Fondue de Chocolate Branco e chocolate Blend, com frutas frescas.", preco: 35.0, status: "disponivel", unidadeMedida: "ml", medida: "355", pessoasMin: "1", pessoasMax: "2", imagem: "../assets/img/produtos/fondue-mesclado.jpeg" },
  
  { id: 12, categoria: "Copos da felicidade", nome: "Fondue Gelado Morango", descricao: "Creme branco, pedaços de Brownie, fondue de chocolate Blend, pedaços de morango.", preco: 25.0, status: "disponivel", unidadeMedida: "ml", medida: "300", pessoasMin: "1", pessoasMax: "2", imagem: "../assets/img/produtos/fondue-gelado-morango.jpeg" },
  { id: 13, categoria: "Copos da felicidade", nome: "Fondue Gelado Morango e Uva", descricao: "Creme branco, pedaços de Brownie, fondue de chocolate Blend, pedaços de morango e uva.", preco: 25.0, status: "disponivel", unidadeMedida: "ml", medida: "300", pessoasMin: "1", pessoasMax: "2", imagem: "../assets/img/produtos/fondue-gelado-morango-e-uva.jpeg" },
  { id: 14, categoria: "Copos da felicidade", nome: "Copo Tropical", descricao: "Delicioso mousse de ninho, brigadeiro de ninho, uvas Thompson e Morangos.", preco: 25.0, status: "disponivel", unidadeMedida: "ml", medida: "300", pessoasMin: "1", pessoasMax: "2", imagem: "../assets/img/produtos/copo-tropical.jpeg" },
  { id: 15, categoria: "Copos da felicidade", nome: "Copo Ninho com Nutella", descricao: "Brigadeiro de Ninho, Brownie, Nutella e Morangos.", preco: 28.0, status: "disponivel", unidadeMedida: "ml", medida: "300", pessoasMin: "1", pessoasMax: "2", imagem: "../assets/img/produtos/copo-ninho-com-nutella.jpeg" },

  { id: 16, categoria: "GordeNoffes", nome: "Merengue", descricao: "Creme branco, creme especial de Ninho, pedaços de morango e suspiro.", preco: 25.0, status: "disponivel", unidadeMedida: "ml", medida: "300", pessoasMin: "1", pessoasMax: "2", imagem: "../assets/img/produtos/merengue.jpeg" },
  { id: 17, categoria: "GordeNoffes", nome: "Banoffee", descricao: "Creme de doce de leite, massinha de biscoito crocante, banana e chantininho.", preco: 28.0, status: "disponivel", unidadeMedida: "ml", medida: "300", pessoasMin: "1", pessoasMax: "2", imagem: "../assets/img/produtos/banoffee.jpeg" },

  { id: 18, categoria: "Bolo no Pote", nome: "Matilda", descricao: "Massa de bolo black com recheio de brigadeiro 50% cacau.", preco: 18.0, status: "disponivel", unidadeMedida: "ml", medida: "200", pessoasMin: "1", pessoasMax: "2", imagem: "../assets/img/produtos/bolo-no-pote-matilda.jpeg" },

];

const CHAVE_PRODUTOS = "produtosSimulados";

// "Banco de dados" de mentira, guardado no navegador, usado só enquanto não há back-end
function lerProdutosSimulados() {
  try {
    const salvos = JSON.parse(localStorage.getItem(CHAVE_PRODUTOS));
    if (Array.isArray(salvos)) return salvos.map(normalizarProduto);
  } catch {
    // se der erro, usa a lista inicial
  }
  return structuredClone(produtosIniciais);
}

function salvarProdutosSimulados(lista) {
  localStorage.setItem(CHAVE_PRODUTOS, JSON.stringify(lista));
}

function cabecalhosProprietaria() {
  return {
    "Content-Type": "application/json",
    Authorization: `Bearer ${tokenProprietaria()}`
  };
}

async function listarProdutos() {
  if (!CONFIG.usarBackend) {
    return lerProdutosSimulados();
  }

  const resposta = await fetch(`${CONFIG.apiUrl}/produtos`);
  if (!resposta.ok) {
    throw new Error("Não foi possível carregar os produtos.");
  }

  const produtos = await resposta.json();
  return produtos.map(normalizarProduto);
}

async function atualizarQuantidade(id, quantidade) {
  if (!CONFIG.usarBackend) {
    const lista = lerProdutosSimulados();
    const produto = lista.find((p) => p.id === id);

    if (produto) {
      // Quando o produto volta ao estoque, a contagem de interessados recomeça do zero
      if (produto.quantidade <= 0 && quantidade > 0) produto.interessados = 0;
      produto.quantidade = quantidade;
    }

    salvarProdutosSimulados(lista);
    return produto;
  }

  const resposta = await fetch(`${CONFIG.apiUrl}/produtos/${id}/quantidade`, {
    method: "PATCH",
    headers: cabecalhosProprietaria(),
    body: JSON.stringify({ quantidade })
  });
  if (!resposta.ok) {
    throw new Error("Não foi possível atualizar a quantidade.");
  }
  return resposta.json();
}

async function excluirProduto(id) {
  if (!CONFIG.usarBackend) {
    salvarProdutosSimulados(lerProdutosSimulados().filter((p) => p.id !== id));
    return;
  }

  const resposta = await fetch(`${CONFIG.apiUrl}/produtos/${id}`, {
    method: "DELETE",
    headers: cabecalhosProprietaria()
  });
  if (!resposta.ok) {
    throw new Error("Não foi possível excluir o produto.");
  }
}

/* ---------- Pedidos (simulação) ---------- */
const CHAVE_PEDIDOS = "pedidosSimulados";

function lerPedidosSimulados() {
  try {
    const salvos = JSON.parse(localStorage.getItem(CHAVE_PEDIDOS));
    if (Array.isArray(salvos)) {
      return salvos.map((pedido) => ({ status: "recebido", ...pedido }));
    }
  } catch {
    // se der erro, começa com a lista vazia
  }
  return [];
}

function salvarPedidosSimulados(lista) {
  localStorage.setItem(CHAVE_PEDIDOS, JSON.stringify(lista));
}

async function buscarProduto(id) {
  if (!CONFIG.usarBackend) {
    const produto = lerProdutosSimulados().find((p) => p.id === id);
    if (!produto) throw new Error("Produto não encontrado.");
    return produto;
  }

  const resposta = await fetch(`${CONFIG.apiUrl}/produtos/${id}`);
  if (!resposta.ok) {
    throw new Error("Produto não encontrado.");
  }

  return normalizarProduto(await resposta.json());
}

// dados: { nome, categoria, descricao, preco, quantidade }
// foto: arquivo escolhido (ou null, para manter a foto atual)
// id: preenchido só quando for edição
async function salvarProduto(dados, foto, id = null) {
  if (!CONFIG.usarBackend) {

        // O formulário envia o id da categoria; na simulação, o produto guarda o nome dela
          const categoria = lerCategoriasSimuladas().find((c) => c.id === dados.categoriaId);
          if (!categoria) throw new Error("Escolha uma categoria.");
          const { categoriaId, ...resto } = dados;
          dados = { ...resto, categoria: categoria.nome };
          const lista = lerProdutosSimulados();
          const imagem = foto ? await reduzirImagem(foto) : undefined;

    if (id) {
      const produto = lista.find((p) => p.id === id);
      if (!produto) throw new Error("Produto não encontrado.");

      const estavaEsgotado = produto.quantidade <= 0;
      Object.assign(produto, dados);
      if (estavaEsgotado && produto.quantidade > 0) produto.interessados = 0;
      if (imagem !== undefined) produto.imagem = imagem;

      salvarProdutosSimulados(lista);
      return produto;
    }

    const novoId = lista.length ? Math.max(...lista.map((p) => p.id)) + 1 : 1;
    const novo = { id: novoId, ...dados, imagem: imagem ?? null };
    lista.push(novo);

    salvarProdutosSimulados(lista);
    return novo;
  }



  // Com arquivo, o envio é feito como formulário (FormData), e não como JSON
  const formulario = new FormData();
  Object.entries(dados).forEach(([chave, valor]) => formulario.append(chave, valor ?? ""));
  if (foto) formulario.append("foto", foto);
  if (id) formulario.append("_method", "PUT"); // o Laravel só lê arquivos em PUT por esse caminho

  const resposta = await fetch(id ? `${CONFIG.apiUrl}/produtos/${id}` : `${CONFIG.apiUrl}/produtos`, {
    method: "POST",
    headers: { Authorization: `Bearer ${tokenProprietaria()}` },
    body: formulario
  });

  if (!resposta.ok) {
    throw new Error("Não foi possível salvar o produto.");
  }
  return resposta.json();
}

// periodo (opcional): { de, ate } em AAAA-MM-DD, inclusive nos dois lados
async function listarPedidos(periodo = {}) {
  // Na simulação, devolve os pedidos guardados no navegador, do mais recente para o mais antigo.
  // Pedidos de dias anteriores que não foram entregues nem cancelados aparecem como "finalizado".
  if (!CONFIG.usarBackend) {
    let pedidos = comOrdemDoCliente(lerPedidosSimulados()).reverse().map(comStatusDerivado);

    if (periodo.de) pedidos = pedidos.filter((pedido) => dataISOLocal(pedido.data) >= periodo.de);
    if (periodo.ate) pedidos = pedidos.filter((pedido) => dataISOLocal(pedido.data) <= periodo.ate);

    return pedidos;
  }

  const filtros = new URLSearchParams();
  if (periodo.de) filtros.set("de", periodo.de);
  if (periodo.ate) filtros.set("ate", periodo.ate);
  const consulta = filtros.toString();

  const resposta = await fetch(`${CONFIG.apiUrl}/pedidos${consulta ? `?${consulta}` : ""}`, {
    headers: { Authorization: `Bearer ${tokenProprietaria()}` }
  });

  if (!resposta.ok) {
    throw new Error("Não foi possível carregar os pedidos.");
  }

  return resposta.json();
}

// Usado pela proprietária: avança o pedido para a próxima etapa ou cancela
// Usado pela proprietária: avança o pedido para a próxima etapa ou cancela
// Usado pela proprietária: avança o pedido para a próxima etapa ou cancela
async function atualizarStatusPedido(numero, status) {
  if (!CONFIG.usarBackend) {
    const pedidos = lerPedidosSimulados();
    const pedido = pedidos.find((p) => p.numero === numero);
    if (!pedido) throw new Error("Pedido não encontrado.");

    // Com o acompanhamento desligado, só o cancelamento é permitido
    if (status !== "cancelado" && !lerAcompanhamentoSimulado().ligado) {
      throw new Error("O andamento dos pedidos está desligado hoje. Ligue a chave na tela de Pedidos para atualizar o status.");
    }

    const proximo = proximoStatus(comStatusDerivado(pedido));
    const permitido = proximo && (status === proximo || status === "cancelado");
    if (!permitido) throw new Error("Esse pedido não pode mais mudar para esse status.");

    if (status === "cancelado") {
      // Devolve os produtos ao estoque
      const produtos = lerProdutosSimulados();
      pedido.itens.forEach((item) => {
        const produto = produtos.find((p) => p.id === item.produtoId || p.nome === item.nome);
        if (produto) {
          if (produto.quantidade <= 0 && item.quantidade > 0) produto.interessados = 0;
          produto.quantidade += item.quantidade;
        }
      });
      salvarProdutosSimulados(produtos);

      // Devolve o uso do cupom (ele deixa de contar no limite de usos)
      if (pedido.cupom) {
        const cupons = lerCuponsSimulados();
        const cupom = cupons.find((c) => c.codigo === pedido.cupom);
        if (cupom && cupom.usos > 0) {
          cupom.usos -= 1;
          salvarCuponsSimulados(cupons);
        }
      }
    }

    pedido.status = status;
    salvarPedidosSimulados(pedidos);
    return pedido;
  }

  const resposta = await fetch(`${CONFIG.apiUrl}/pedidos/${numero}/status`, {
    method: "PATCH",
    headers: cabecalhosProprietaria(),
    body: JSON.stringify({ status })
  });

  if (!resposta.ok) {
    throw new Error(await mensagemDeErro(resposta, "Não foi possível atualizar o status do pedido."));
  }
  return resposta.json();
}

// Usado pelo cliente: só devolve os dados se o número e o telefone baterem
// Usado pelo cliente: só devolve os dados se o número e o telefone baterem
// Consulta do cliente pelo telefone (o back-end aplica as mesmas regras de janela)
const DIAS_CONSULTA_PADRAO = 7;
const DIAS_CONSULTA_MAXIMO = 30;

// parametros: { telefone, nome, numero (opcional), data (opcional, AAAA-MM-DD) }
async function consultarPedidos({ telefone, nome, numero = null, data = null }) {
  const digitos = somenteDigitos(telefone);

  if (digitos.length < 10) {
    throw new Error("Informe o telefone com DDD.");
  }

  const temNomeValido = normalizarTexto(String(nome || ""))
    .split(/\s+/)
    .some((palavra) => palavra.length >= 3);

  if (!temNomeValido) {
    throw new Error("Informe o nome usado no pedido (basta o primeiro nome).");
  }

  if (!CONFIG.usarBackend) {
    const diaAtras = (dias) => dataISOLocal(Date.now() - dias * 86400000);

    let pedidos = lerPedidosSimulados().filter((p) =>
      somenteDigitos(p.cliente.telefone) === digitos && nomeCombina(nome, p.cliente.nome)
    );

    if (data) {
      if (data < diaAtras(DIAS_CONSULTA_MAXIMO)) {
        throw new Error(`Só é possível consultar pedidos dos últimos ${DIAS_CONSULTA_MAXIMO} dias.`);
      }
      pedidos = pedidos.filter((p) => dataISOLocal(p.data) === data);
    } else {
      const desde = diaAtras(numero ? DIAS_CONSULTA_MAXIMO : DIAS_CONSULTA_PADRAO);
      pedidos = pedidos.filter((p) => dataISOLocal(p.data) >= desde);
    }

    if (numero) pedidos = pedidos.filter((p) => p.numero === numero);

    // O cliente só vê o que precisa: nada de nome, telefone ou endereço
    return {
      acompanhamentoAtivo: lerAcompanhamentoSimulado().ligado,
      retirada: pedidos.some((p) => p.tipo === "retirada") ? lerRetiradaSimulada() : null,
      pedidos: pedidos
        .slice()
        .reverse()
        .map(comStatusDerivado)
        .map((pedido) => ({
          numero: pedido.numero,
          data: pedido.data,
          status: pedido.status,
          total: pedido.total,
          tipo: pedido.tipo || "entrega",
          previsaoEntrega: pedido.previsaoEntrega || null,
          chegouEm: pedido.chegouEm || null,
          taxaEntrega: pedido.taxaEntrega,
          desconto: pedido.desconto,
          itens: pedido.itens
        }))
    };
  }

  // POST (e não GET), para os dados não ficarem no endereço da página
  const corpo = { telefone, nome };
  if (numero) corpo.numero = numero;
  if (data) corpo.data = data;

  const resposta = await fetch(`${CONFIG.apiUrl}/pedidos/consulta`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(corpo)
  });

  if (!resposta.ok) {
    throw new Error(await mensagemDeErro(resposta, "Não foi possível consultar os pedidos."));
  }
  return resposta.json();
}

/* ---------- Funcionamento do dia ---------- */
const CHAVE_FUNCIONAMENTO = "funcionamentoSimulado";

async function buscarFuncionamento() {
  if (!CONFIG.usarBackend) {
    try {
      return JSON.parse(localStorage.getItem(CHAVE_FUNCIONAMENTO));
    } catch {
      return null;
    }
  }

  const resposta = await fetch(`${CONFIG.apiUrl}/funcionamento`);
  if (!resposta.ok) {
    throw new Error("Não foi possível carregar o horário de funcionamento.");
  }
  return resposta.json();
}

// dados: { aberta, abertura, fechamento, entregaMin, entregaMax }
async function salvarFuncionamento(dados) {
  if (!CONFIG.usarBackend) {
    const atual = await buscarFuncionamento();
    const pausa = atual && atual.data === hojeISO() ? atual.pausa : null;
    const registro = { ...dados, data: hojeISO(), ...(pausa ? { pausa } : {}) };
    localStorage.setItem(CHAVE_FUNCIONAMENTO, JSON.stringify(registro));
    return registro;
  }

  const resposta = await fetch(`${CONFIG.apiUrl}/funcionamento`, {
    method: "PUT",
    headers: cabecalhosProprietaria(),
    body: JSON.stringify(dados)
  });
  if (!resposta.ok) {
    throw new Error("Não foi possível salvar o funcionamento.");
  }
  return resposta.json();
}

/* ---------- Categorias ---------- */
const CHAVE_CATEGORIAS = "categoriasSimuladas";

function proximoId(lista) {
  return lista.length ? Math.max(...lista.map((item) => item.id)) + 1 : 1;
}

function salvarCategoriasSimuladas(lista) {
  localStorage.setItem(CHAVE_CATEGORIAS, JSON.stringify(lista));
}

// Na simulação, a lista é completada com as categorias dos produtos que já existem
function lerCategoriasSimuladas() {
  let categorias = [];

  try {
    const salvas = JSON.parse(localStorage.getItem(CHAVE_CATEGORIAS));
    if (Array.isArray(salvas)) categorias = salvas;
  } catch {
    // começa com a lista vazia
  }

  let mudou = false;
  lerProdutosSimulados().forEach((produto) => {
    const existe = categorias.some(
      (c) => normalizarTexto(c.nome) === normalizarTexto(produto.categoria)
    );
    if (!existe) {
      categorias.push({ id: proximoId(categorias), nome: produto.categoria });
      mudou = true;
    }
  });

  if (mudou) salvarCategoriasSimuladas(categorias);
  return categorias;
}

function contarProdutosDaCategoria(nome) {
  return lerProdutosSimulados().filter(
    (produto) => normalizarTexto(produto.categoria) === normalizarTexto(nome)
  ).length;
}

async function mensagemDeErro(resposta, padrao) {
  const corpo = await resposta.json().catch(() => ({}));
  return corpo.message || padrao;
}

async function listarCategorias() {
  if (!CONFIG.usarBackend) {
    return lerCategoriasSimuladas().map((categoria) => ({
      ...categoria,
      totalProdutos: contarProdutosDaCategoria(categoria.nome)
    }));
  }

  const resposta = await fetch(`${CONFIG.apiUrl}/categorias`, { headers: cabecalhosProprietaria() });
  if (!resposta.ok) {
    throw new Error(await mensagemDeErro(resposta, "Não foi possível carregar as categorias."));
  }
  return resposta.json();
}

async function criarCategoria(nome) {
  if (!CONFIG.usarBackend) {
    const categorias = lerCategoriasSimuladas();
    const nomeLimpo = nome.trim();

    if (!nomeLimpo || nomeLimpo.length > 40) {
      throw new Error("O nome deve ter de 1 a 40 caracteres.");
    }
    if (categorias.some((c) => normalizarTexto(c.nome) === normalizarTexto(nomeLimpo))) {
      throw new Error("Já existe uma categoria com esse nome.");
    }

    const nova = { id: proximoId(categorias), nome: nomeLimpo };
    categorias.push(nova);
    salvarCategoriasSimuladas(categorias);
    return { ...nova, totalProdutos: 0 };
  }

  const resposta = await fetch(`${CONFIG.apiUrl}/categorias`, {
    method: "POST",
    headers: cabecalhosProprietaria(),
    body: JSON.stringify({ nome })
  });
  if (!resposta.ok) {
    throw new Error(await mensagemDeErro(resposta, "Não foi possível criar a categoria."));
  }
  return resposta.json();
}

async function renomearCategoria(id, nome) {
  if (!CONFIG.usarBackend) {
    const categorias = lerCategoriasSimuladas();
    const categoria = categorias.find((c) => c.id === id);
    if (!categoria) throw new Error("Categoria não encontrada.");

    const nomeLimpo = nome.trim();
    if (!nomeLimpo || nomeLimpo.length > 40) {
      throw new Error("O nome deve ter de 1 a 40 caracteres.");
    }
    if (categorias.some((c) => c.id !== id && normalizarTexto(c.nome) === normalizarTexto(nomeLimpo))) {
      throw new Error("Já existe uma categoria com esse nome.");
    }

    // Na simulação o produto guarda o nome da categoria, então os produtos também são atualizados
    const nomeAntigo = categoria.nome;
    const produtos = lerProdutosSimulados();
    produtos.forEach((produto) => {
      if (normalizarTexto(produto.categoria) === normalizarTexto(nomeAntigo)) {
        produto.categoria = nomeLimpo;
      }
    });

    categoria.nome = nomeLimpo;
    salvarCategoriasSimuladas(categorias);
    salvarProdutosSimulados(produtos);
    return { ...categoria, totalProdutos: contarProdutosDaCategoria(nomeLimpo) };
  }

  const resposta = await fetch(`${CONFIG.apiUrl}/categorias/${id}`, {
    method: "PUT",
    headers: cabecalhosProprietaria(),
    body: JSON.stringify({ nome })
  });
  if (!resposta.ok) {
    throw new Error(await mensagemDeErro(resposta, "Não foi possível renomear a categoria."));
  }
  return resposta.json();
}

async function excluirCategoria(id) {
  if (!CONFIG.usarBackend) {
    const categorias = lerCategoriasSimuladas();
    const categoria = categorias.find((c) => c.id === id);
    if (!categoria) throw new Error("Categoria não encontrada.");

    const total = contarProdutosDaCategoria(categoria.nome);
    if (total > 0) {
      throw new Error(`Esta categoria tem ${total} produto(s). Mude esses produtos de categoria antes de excluir.`);
    }

    salvarCategoriasSimuladas(categorias.filter((c) => c.id !== id));
    return;
  }

  const resposta = await fetch(`${CONFIG.apiUrl}/categorias/${id}`, {
    method: "DELETE",
    headers: cabecalhosProprietaria()
  });
  if (!resposta.ok) {
    throw new Error(await mensagemDeErro(resposta, "Não foi possível excluir a categoria."));
  }
}

/* ---------- Frase inicial do cardápio ---------- */
const CHAVE_FRASE = "fraseSimulada";

async function buscarFrase() {
  if (!CONFIG.usarBackend) {
    try {
      return JSON.parse(localStorage.getItem(CHAVE_FRASE));
    } catch {
      return null;
    }
  }

  const resposta = await fetch(`${CONFIG.apiUrl}/frase-inicial`);
  if (!resposta.ok) {
    throw new Error("Não foi possível carregar a frase inicial.");
  }
  return resposta.json();
}

// dados: { modo, titulo, subtitulo, ate }
async function salvarFrase(dados) {
  if (!CONFIG.usarBackend) {
    localStorage.setItem(CHAVE_FRASE, JSON.stringify(dados));
    return dados;
  }

  const resposta = await fetch(`${CONFIG.apiUrl}/frase-inicial`, {
    method: "PUT",
    headers: cabecalhosProprietaria(),
    body: JSON.stringify(dados)
  });
  if (!resposta.ok) {
    throw new Error(await mensagemDeErro(resposta, "Não foi possível salvar a frase inicial."));
  }
  return resposta.json();
}

/* ---------- Bairros e taxa de entrega ---------- */
const CHAVE_BAIRROS = "bairrosSimulados";

// Bairro de exemplo, só para a simulação. A proprietária pode editar ou excluir.
const bairrosIniciais = [
  { id: 1, nome: "Centro", taxa: 5.0 },
  { id: 2, nome: "Jardim Serra Azul", taxa: 3.0 },
  { id: 3, nome: "Solar da Mantiqueira", taxa: 3.0 },
  { id: 4, nome: "Jardim São João", taxa: 3.0 },
  { id: 5, nome: "Jardim São João II", taxa: 3.0 },
  { id: 6, nome: "Jardim Vale dos Lagos", taxa: 3.0 },
  { id: 7, nome: "Terra Preta", taxa: 5.0 },
  { id: 8, nome: "Loteamento Morada do Gigante", taxa: 5.0 },
  { id: 9, nome: "Loteamento Morada do Gigante II", taxa: 5.0 },
  { id: 10, nome: "Vila Sanches", taxa: 3.0 },
  { id: 11, nome: "Bairro dos Nogueiras", taxa: 3.0 },
  { id: 12, nome: "Bairro dos Nogueiras 2", taxa: 3.0 },
  { id: 13, nome: "Jardim Bela Vista", taxa: 3.0 },
  { id: 14, nome: "Jardim Bela Vista 2", taxa: 3.0 },
  { id: 15, nome: "Jardim São Luiz", taxa: 3.0 },
  { id: 16, nome: "Loteamento Moretti I", taxa: 3.0 },
  { id: 17, nome: "Conjunto Habitacional CDHU-D", taxa: 3.0 },
  { id: 18, nome: "Jardim Santo Amaro", taxa: 3.0 },
  { id: 19, nome: "Jardim Santo Amaro II", taxa: 3.0 },
  { id: 20, nome: "Área Rural de Joanópolis", taxa: 15.0 },
  { id: 20, nome: "Loteamento Residencial Top Ville Brasil", taxa: 5.0 },
  { id: 21, nome: "Loteamento Residencial Eldorado", taxa: 5.0 },
  { id: 22, nome: "San Lourenzo", taxa: 5.0 },
  { id: 23, nome: "Residencial Santa Fé III", taxa: 5.0 },
  { id: 24, nome: "Bairro dos Limas", taxa: 5.0 },
  { id: 25, nome: "Jardim Santa Ângela", taxa: 3.0 },
];

function lerBairrosSimulados() {
  try {
    const salvos = JSON.parse(localStorage.getItem(CHAVE_BAIRROS));
    if (Array.isArray(salvos)) return salvos;
  } catch {
    // se der erro, usa a lista inicial
  }
  return structuredClone(bairrosIniciais);
}

function salvarBairrosSimulados(lista) {
  localStorage.setItem(CHAVE_BAIRROS, JSON.stringify(lista));
}

// Confere nome e taxa e devolve o nome já sem espaços sobrando
function validarBairro(nome, taxa) {
  const nomeLimpo = String(nome).trim();

  if (!nomeLimpo || nomeLimpo.length > 60) {
    throw new Error("O nome do bairro deve ter de 1 a 60 caracteres.");
  }
  if (typeof taxa !== "number" || Number.isNaN(taxa) || taxa < 0 || taxa > 999) {
    throw new Error("Informe uma taxa válida (zero ou mais).");
  }
  return nomeLimpo;
}

async function listarBairros() {
  if (!CONFIG.usarBackend) {
    return lerBairrosSimulados();
  }

  const resposta = await fetch(`${CONFIG.apiUrl}/bairros`);
  if (!resposta.ok) {
    throw new Error("Não foi possível carregar os bairros.");
  }
  return resposta.json();
}

async function criarBairro(nome, taxa) {
  if (!CONFIG.usarBackend) {
    const bairros = lerBairrosSimulados();
    const nomeLimpo = validarBairro(nome, taxa);

    if (bairros.some((b) => normalizarTexto(b.nome) === normalizarTexto(nomeLimpo))) {
      throw new Error("Já existe um bairro com esse nome.");
    }

    const novo = { id: proximoId(bairros), nome: nomeLimpo, taxa };
    bairros.push(novo);
    salvarBairrosSimulados(bairros);
    return novo;
  }

  const resposta = await fetch(`${CONFIG.apiUrl}/bairros`, {
    method: "POST",
    headers: cabecalhosProprietaria(),
    body: JSON.stringify({ nome, taxa })
  });
  if (!resposta.ok) {
    throw new Error(await mensagemDeErro(resposta, "Não foi possível cadastrar o bairro."));
  }
  return resposta.json();
}

async function atualizarBairro(id, nome, taxa) {
  if (!CONFIG.usarBackend) {
    const bairros = lerBairrosSimulados();
    const bairro = bairros.find((b) => b.id === id);
    if (!bairro) throw new Error("Bairro não encontrado.");

    const nomeLimpo = validarBairro(nome, taxa);
    if (bairros.some((b) => b.id !== id && normalizarTexto(b.nome) === normalizarTexto(nomeLimpo))) {
      throw new Error("Já existe um bairro com esse nome.");
    }

    bairro.nome = nomeLimpo;
    bairro.taxa = taxa;
    salvarBairrosSimulados(bairros);
    return bairro;
  }

  const resposta = await fetch(`${CONFIG.apiUrl}/bairros/${id}`, {
    method: "PUT",
    headers: cabecalhosProprietaria(),
    body: JSON.stringify({ nome, taxa })
  });
  if (!resposta.ok) {
    throw new Error(await mensagemDeErro(resposta, "Não foi possível atualizar o bairro."));
  }
  return resposta.json();
}

async function excluirBairro(id) {
  if (!CONFIG.usarBackend) {
    salvarBairrosSimulados(lerBairrosSimulados().filter((b) => b.id !== id));
    return;
  }

  const resposta = await fetch(`${CONFIG.apiUrl}/bairros/${id}`, {
    method: "DELETE",
    headers: cabecalhosProprietaria()
  });
  if (!resposta.ok) {
    throw new Error(await mensagemDeErro(resposta, "Não foi possível excluir o bairro."));
  }
}

/* ---------- Consulta de CEP (serviços públicos e gratuitos) ---------- */
// Devolve { rua, bairro, cidade, uf }, ou null se o CEP não existir.
// Lança erro se nenhum dos serviços responder. Serve tanto na simulação quanto com o back-end.
async function consultarCep(cep) {
  const digitos = String(cep).replace(/\D/g, "");
  if (digitos.length !== 8) throw new Error("CEP inválido.");

  // 1) ViaCEP
  try {
    const resposta = await fetch(`https://viacep.com.br/ws/${digitos}/json/`);
    if (resposta.ok) {
      const dados = await resposta.json();
      if (dados.erro) return null;

      return {
        rua: dados.logradouro || "",
        bairro: dados.bairro || "",
        cidade: dados.localidade || "",
        uf: dados.uf || ""
      };
    }
  } catch (erro) {
    // tenta o serviço reserva
  }

  // 2) BrasilAPI (reserva)
  const resposta = await fetch(`https://brasilapi.com.br/api/cep/v1/${digitos}`);
  if (resposta.status === 404) return null;
  if (!resposta.ok) throw new Error("Não foi possível consultar o CEP.");

  const dados = await resposta.json();
  return {
    rua: dados.street || "",
    bairro: dados.neighborhood || "",
    cidade: dados.city || "",
    uf: dados.state || ""
  };
}

/* ---------- Cupons de desconto ---------- */
const CHAVE_CUPONS = "cuponsSimulados";

function lerCuponsSimulados() {
  try {
    const salvos = JSON.parse(localStorage.getItem(CHAVE_CUPONS));
    if (Array.isArray(salvos)) return salvos;
  } catch {
    // começa com a lista vazia
  }
  return [];
}

function salvarCuponsSimulados(lista) {
  localStorage.setItem(CHAVE_CUPONS, JSON.stringify(lista));
}

// Confere os dados de um cupom e devolve o nome já em maiúsculas
function validarDadosDoCupom(dados, { exigirFutura = false } = {}) {
  const codigo = String(dados.codigo || "").trim().toUpperCase();

  if (!/^[A-Z0-9]{3,20}$/.test(codigo)) {
    throw new Error("O nome do cupom deve ter de 3 a 20 caracteres, só com letras e números (sem espaços nem acentos).");
  }
  if (!Number.isInteger(dados.percentual) || dados.percentual < 1 || dados.percentual > 100) {
    throw new Error("O desconto deve ser um número inteiro de 1 a 100.");
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dados.validade || "")) {
    throw new Error("Informe a validade do cupom.");
  }
  if (exigirFutura && dados.validade < hojeISO()) {
    throw new Error("A validade não pode ser uma data que já passou.");
  }
  if (dados.limiteUsos != null && (!Number.isInteger(dados.limiteUsos) || dados.limiteUsos < 1)) {
    throw new Error("O limite de usos deve ser um número inteiro maior que zero (ou deixe em branco).");
  }

  return codigo;
}

async function listarCupons() {
  if (!CONFIG.usarBackend) {
    return lerCuponsSimulados();
  }

  const resposta = await fetch(`${CONFIG.apiUrl}/cupons`, { headers: cabecalhosProprietaria() });
  if (!resposta.ok) {
    throw new Error(await mensagemDeErro(resposta, "Não foi possível carregar os cupons."));
  }
  return resposta.json();
}

// dados: { codigo, percentual, validade, limiteUsos, ativo }
async function criarCupom(dados) {
  if (!CONFIG.usarBackend) {
    const cupons = lerCuponsSimulados();
    const codigo = validarDadosDoCupom(dados, { exigirFutura: true });

    if (cupons.some((c) => c.codigo === codigo)) {
      throw new Error("Já existe um cupom com esse nome.");
    }

    const novo = {
      id: proximoId(cupons),
      codigo,
      percentual: dados.percentual,
      validade: dados.validade,
      limiteUsos: dados.limiteUsos ?? null,
      ativo: dados.ativo !== false,
      usos: 0
    };
    cupons.push(novo);
    salvarCuponsSimulados(cupons);
    return novo;
  }

  const resposta = await fetch(`${CONFIG.apiUrl}/cupons`, {
    method: "POST",
    headers: cabecalhosProprietaria(),
    body: JSON.stringify(dados)
  });
  if (!resposta.ok) {
    throw new Error(await mensagemDeErro(resposta, "Não foi possível criar o cupom."));
  }
  return resposta.json();
}

async function atualizarCupom(id, dados) {
  if (!CONFIG.usarBackend) {
    const cupons = lerCuponsSimulados();
    const cupom = cupons.find((c) => c.id === id);
    if (!cupom) throw new Error("Cupom não encontrado.");

    // Uma validade já passada só é aceita se não foi alterada
    const codigo = validarDadosDoCupom(dados, { exigirFutura: dados.validade !== cupom.validade });

    if (cupons.some((c) => c.id !== id && c.codigo === codigo)) {
      throw new Error("Já existe um cupom com esse nome.");
    }

    cupom.codigo = codigo;
    cupom.percentual = dados.percentual;
    cupom.validade = dados.validade;
    cupom.limiteUsos = dados.limiteUsos ?? null;
    cupom.ativo = dados.ativo ?? cupom.ativo;
    salvarCuponsSimulados(cupons);
    return cupom;
  }

  const resposta = await fetch(`${CONFIG.apiUrl}/cupons/${id}`, {
    method: "PUT",
    headers: cabecalhosProprietaria(),
    body: JSON.stringify(dados)
  });
  if (!resposta.ok) {
    throw new Error(await mensagemDeErro(resposta, "Não foi possível atualizar o cupom."));
  }
  return resposta.json();
}

async function excluirCupom(id) {
  if (!CONFIG.usarBackend) {
    salvarCuponsSimulados(lerCuponsSimulados().filter((c) => c.id !== id));
    return;
  }

  const resposta = await fetch(`${CONFIG.apiUrl}/cupons/${id}`, {
    method: "DELETE",
    headers: cabecalhosProprietaria()
  });
  if (!resposta.ok) {
    throw new Error(await mensagemDeErro(resposta, "Não foi possível excluir o cupom."));
  }
}

// Usado pelo cliente: devolve { codigo, percentual } se o cupom puder ser usado agora.
// Não consome o uso do cupom (o uso só conta quando o pedido é criado).
async function conferirCupom(codigo) {
  if (!CONFIG.usarBackend) {
    const cupom = lerCuponsSimulados().find((c) => c.codigo === normalizarCodigoCupom(codigo));
    if (!cupom) throw new Error("Cupom não encontrado.");

    const situacao = situacaoDoCupom(cupom);
    if (!situacao.valido) throw new Error(situacao.mensagem);

    return { codigo: cupom.codigo, percentual: cupom.percentual };
  }

  const resposta = await fetch(`${CONFIG.apiUrl}/cupons/validar`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ codigo })
  });
  if (!resposta.ok) {
    throw new Error(await mensagemDeErro(resposta, "Cupom inválido."));
  }
  return resposta.json();
}

/* ---------- Conferência do bairro pelo CEP ---------- */
// O back-end real faz a mesma conferência. Devolve true se o CEP confirma o bairro,
// false se não deu para conferir, e lança erro se o CEP não combina com o pedido.
async function conferirBairroPeloCep(cep, bairro) {
  const digitos = String(cep || "").replace(/\D/g, "");
  if (digitos.length !== 8) {
    throw new Error("Informe um CEP válido.");
  }

  let endereco;
  try {
    endereco = await consultarCep(digitos);
  } catch (erro) {
    return false; // serviço de CEP fora do ar: não dá para conferir
  }

  if (!endereco) {
    throw new Error("Não encontramos esse CEP. Confira o número informado.");
  }
  if (normalizarTexto(endereco.cidade) !== "joanopolis") {
    throw new Error("Entregamos somente em Joanópolis. Confira o CEP informado.");
  }
  if (!endereco.bairro) {
    return false; // CEP genérico, sem bairro
  }
  if (normalizarTexto(endereco.bairro) !== normalizarTexto(bairro.nome)) {
    throw new Error(`O bairro escolhido não corresponde ao CEP informado (${endereco.bairro}). Confira o CEP e o bairro.`);
  }

  return true;
}

/* ---------- Interesse em produto esgotado ("Quero este doce") ---------- */
// Só conta quantas pessoas querem o produto: não guarda nome nem telefone.
async function registrarInteresse(produtoId) {
  if (!CONFIG.usarBackend) {
    const lista = lerProdutosSimulados();
    const produto = lista.find((p) => p.id === produtoId);

    if (!produto) throw new Error("Produto não encontrado.");
    if (produto.quantidade > 0) throw new Error("Este produto já está disponível.");

    produto.interessados = (produto.interessados || 0) + 1;
    salvarProdutosSimulados(lista);
    return { interessados: produto.interessados };
  }

  const resposta = await fetch(`${CONFIG.apiUrl}/produtos/${produtoId}/interesse`, { method: "POST" });
  if (!resposta.ok) {
    throw new Error(await mensagemDeErro(resposta, "Não foi possível registrar o seu interesse."));
  }
  return resposta.json();
}

/* ---------- Status "finalizado" (calculado) e acompanhamento do dia ---------- */
// O back-end devolve "finalizado" para pedidos de dias anteriores que não foram entregues nem cancelados
function comStatusDerivado(pedido) {
  const eDeOutroDia = dataISOLocal(pedido.data) < hojeISO();

  if (eDeOutroDia && !["entregue", "cancelado"].includes(pedido.status)) {
    return { ...pedido, status: "finalizado" };
  }
  return pedido;
}

const CHAVE_ACOMPANHAMENTO = "acompanhamentoSimulado";

// Sem registro para hoje, o acompanhamento fica ligado (cada dia começa ligado)
function lerAcompanhamentoSimulado() {
  try {
    const registro = JSON.parse(localStorage.getItem(CHAVE_ACOMPANHAMENTO));
    if (registro && registro.data === hojeISO()) return registro;
  } catch {
    // usa o padrão
  }
  return { data: hojeISO(), ligado: true };
}

async function buscarAcompanhamento() {
  if (!CONFIG.usarBackend) {
    return lerAcompanhamentoSimulado();
  }

  const resposta = await fetch(`${CONFIG.apiUrl}/acompanhamento`, { headers: cabecalhosProprietaria() });
  if (!resposta.ok) {
    throw new Error("Não foi possível carregar a configuração do acompanhamento.");
  }
  return resposta.json();
}

async function salvarAcompanhamento(ligado) {
  if (!CONFIG.usarBackend) {
    const registro = { data: hojeISO(), ligado };
    localStorage.setItem(CHAVE_ACOMPANHAMENTO, JSON.stringify(registro));
    return registro;
  }

  const resposta = await fetch(`${CONFIG.apiUrl}/acompanhamento`, {
    method: "PUT",
    headers: cabecalhosProprietaria(),
    body: JSON.stringify({ ligado })
  });
  if (!resposta.ok) {
    throw new Error(await mensagemDeErro(resposta, "Não foi possível salvar o acompanhamento."));
  }
  return resposta.json();
}

// Garante que todo produto tem uma quantidade válida: sem quantidade, vale 0 (esgotado)
function normalizarProduto(produto) {
  return { ...produto, quantidade: lerQuantidade(produto.quantidade) };
}

/* ---------- Clientes (calculados a partir dos pedidos) ---------- */
function somenteDigitos(texto) {
  return String(texto).replace(/\D/g, "");
}

// Para cada pedido, conta quantos pedidos não cancelados o mesmo telefone já tinha feito (contando ele).
// A lista precisa estar na ordem em que os pedidos foram feitos (do mais antigo ao mais novo).
function comOrdemDoCliente(pedidos) {
  const contagem = new Map();

  return pedidos.map((pedido) => {
    const chave = somenteDigitos(pedido.cliente.telefone);
    const total = (contagem.get(chave) || 0) + (pedido.status === "cancelado" ? 0 : 1);
    contagem.set(chave, total);

    return { ...pedido, cliente: { ...pedido.cliente, pedidosDoCliente: total } };
  });
}

function montarCliente(telefoneDigitos, pedidosDoCliente) {
  const ordenados = [...pedidosDoCliente].sort((a, b) => a.numero - b.numero);
  const validos = ordenados.filter((pedido) => pedido.status !== "cancelado");
  const maisRecente = ordenados[ordenados.length - 1];
  const arredondar = (valor) => Math.round(valor * 100) / 100;

  const totalGasto = validos.reduce((soma, pedido) => soma + pedido.total, 0);

  const quantidades = new Map();
  validos.forEach((pedido) => {
    pedido.itens.forEach((item) => {
      quantidades.set(item.nome, (quantidades.get(item.nome) || 0) + item.quantidade);
    });
  });

  const produtosMaisPedidos = [...quantidades.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([nome, quantidade]) => ({ nome, quantidade }));

  return {
    id: telefoneDigitos,
    nome: maisRecente.cliente.nome,
    telefone: maisRecente.cliente.telefone,
    pedidos: validos.length,
    cancelados: ordenados.length - validos.length,
    totalGasto: arredondar(totalGasto),
    ticketMedio: validos.length ? arredondar(totalGasto / validos.length) : 0,
    primeiroPedido: ordenados[0].data,
    ultimoPedido: maisRecente.data,
    produtoFavorito: produtosMaisPedidos.length ? produtosMaisPedidos[0].nome : null,
    produtosMaisPedidos
  };
}

async function listarClientes() {
  if (!CONFIG.usarBackend) {
    const grupos = new Map();

    lerPedidosSimulados().forEach((pedido) => {
      const chave = somenteDigitos(pedido.cliente.telefone);
      if (!grupos.has(chave)) grupos.set(chave, []);
      grupos.get(chave).push(pedido);
    });

    return [...grupos.entries()].map(([chave, pedidos]) => montarCliente(chave, pedidos));
  }

  const resposta = await fetch(`${CONFIG.apiUrl}/clientes`, { headers: cabecalhosProprietaria() });
  if (!resposta.ok) {
    throw new Error(await mensagemDeErro(resposta, "Não foi possível carregar os clientes."));
  }
  return resposta.json();
}

async function buscarCliente(id) {
  if (!CONFIG.usarBackend) {
    const pedidos = lerPedidosSimulados().filter((pedido) => somenteDigitos(pedido.cliente.telefone) === id);
    if (pedidos.length === 0) throw new Error("Cliente não encontrado.");

    const historico = pedidos
      .slice()
      .sort((a, b) => b.numero - a.numero)
      .map(comStatusDerivado)
      .map((pedido) => ({ numero: pedido.numero, data: pedido.data, status: pedido.status, total: pedido.total }));

    return { ...montarCliente(id, pedidos), historico };
  }

  const resposta = await fetch(`${CONFIG.apiUrl}/clientes/${id}`, { headers: cabecalhosProprietaria() });
  if (!resposta.ok) {
    throw new Error(await mensagemDeErro(resposta, "Cliente não encontrado."));
  }
  return resposta.json();
}

/* ---------- Retirada no local ---------- */
const CHAVE_RETIRADA = "retiradaSimulada";

function lerRetiradaSimulada() {
  try {
    const registro = JSON.parse(localStorage.getItem(CHAVE_RETIRADA));
    if (registro) return registro;
  } catch {
    // usa o padrão
  }
  return { aceita: false, endereco: "", observacao: "" };
}

// Pública: o cliente precisa saber se existe retirada e onde fica
async function buscarRetirada() {
  if (!CONFIG.usarBackend) {
    return lerRetiradaSimulada();
  }

  const resposta = await fetch(`${CONFIG.apiUrl}/retirada`);
  if (!resposta.ok) {
    throw new Error("Não foi possível carregar os dados da retirada.");
  }
  return resposta.json();
}

// dados: { aceita, endereco, observacao }
async function salvarRetirada(dados) {
  const registro = {
    aceita: Boolean(dados.aceita),
    endereco: String(dados.endereco || "").trim(),
    observacao: String(dados.observacao || "").trim()
  };

  if (registro.aceita && !registro.endereco) {
    throw new Error("Informe o endereço de retirada para aceitar retiradas.");
  }
  if (registro.endereco.length > 200 || registro.observacao.length > 120) {
    throw new Error("O endereço aceita até 200 caracteres e as informações, até 120.");
  }

  if (!CONFIG.usarBackend) {
    localStorage.setItem(CHAVE_RETIRADA, JSON.stringify(registro));
    return registro;
  }

  const resposta = await fetch(`${CONFIG.apiUrl}/retirada`, {
    method: "PUT",
    headers: cabecalhosProprietaria(),
    body: JSON.stringify(registro)
  });

  if (!resposta.ok) {
    throw new Error(await mensagemDeErro(resposta, "Não foi possível salvar a retirada."));
  }
  return resposta.json();
}

/* ---------- Estou no local (retirada) ---------- */
// O cliente avisa que chegou. Os dados que identificam o pedido são os mesmos da consulta.
async function avisarChegada({ numero, telefone, nome }) {
  if (!CONFIG.usarBackend) {
    const digitos = somenteDigitos(telefone);
    const pedidos = lerPedidosSimulados();
    const pedido = pedidos.find((p) =>
      p.numero === numero &&
      somenteDigitos(p.cliente.telefone) === digitos &&
      nomeCombina(nome, p.cliente.nome)
    );

    if (!pedido) throw new Error("Não encontramos esse pedido.");
    if (pedido.tipo !== "retirada") throw new Error("Este pedido não é de retirada.");

    const status = comStatusDerivado(pedido).status;
    if (!["recebido", "preparo", "pronto"].includes(status)) {
      throw new Error("Este pedido já foi finalizado.");
    }

    // Só grava na primeira vez; se tocar de novo, devolve o mesmo horário
    if (!pedido.chegouEm) {
      pedido.chegouEm = new Date().toISOString();
      salvarPedidosSimulados(pedidos);
    }

    return { chegouEm: pedido.chegouEm };
  }

  const resposta = await fetch(`${CONFIG.apiUrl}/pedidos/${numero}/chegada`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ telefone, nome })
  });

  if (!resposta.ok) {
    throw new Error(await mensagemDeErro(resposta, "Não foi possível avisar a loja."));
  }
  return resposta.json();
}

/* ---------- Ordem e destaque das categorias ---------- */
// Pública: o cardápio usa a ordem e o destaque definidos pela proprietária
async function listarCategoriasDoCardapio() {
  if (!CONFIG.usarBackend) {
    return lerCategoriasSimuladas().map((categoria, indice) => ({
      id: categoria.id,
      nome: categoria.nome,
      ordem: indice + 1,
      destaque: Boolean(categoria.destaque)
    }));
  }

  const resposta = await fetch(`${CONFIG.apiUrl}/categorias`);
  if (!resposta.ok) {
    throw new Error("Não foi possível carregar as categorias.");
  }
  return resposta.json();
}

// ids: todos os ids de categoria, na nova ordem
async function reordenarCategorias(ids) {
  if (!CONFIG.usarBackend) {
    const categorias = lerCategoriasSimuladas();
    const porId = new Map(categorias.map((categoria) => [categoria.id, categoria]));

    if (ids.length !== categorias.length || ids.some((id) => !porId.has(id))) {
      throw new Error("A lista de categorias mudou. Atualize a página e tente de novo.");
    }

    salvarCategoriasSimuladas(ids.map((id) => porId.get(id)));
    return;
  }

  const resposta = await fetch(`${CONFIG.apiUrl}/categorias/ordem`, {
    method: "PUT",
    headers: cabecalhosProprietaria(),
    body: JSON.stringify({ ids })
  });
  if (!resposta.ok) {
    throw new Error(await mensagemDeErro(resposta, "Não foi possível salvar a ordem."));
  }
}

async function definirDestaqueCategoria(id, destaque) {
  if (!CONFIG.usarBackend) {
    const categorias = lerCategoriasSimuladas();
    const categoria = categorias.find((c) => c.id === id);
    if (!categoria) throw new Error("Categoria não encontrada.");

    categoria.destaque = Boolean(destaque);
    salvarCategoriasSimuladas(categorias);
    return;
  }

  const resposta = await fetch(`${CONFIG.apiUrl}/categorias/${id}`, {
    method: "PUT",
    headers: cabecalhosProprietaria(),
    body: JSON.stringify({ destaque })
  });
  if (!resposta.ok) {
    throw new Error(await mensagemDeErro(resposta, "Não foi possível alterar o destaque."));
  }
}

/* ---------- Pausa dos atendimentos ---------- */
// minutos: de 1 a 720, ou null para "até eu retomar"; mensagem: texto opcional para os clientes
async function pausarAtendimentos({ minutos = null, mensagem = "" } = {}) {
  const texto = String(mensagem || "").trim();

  if (texto.length > 120) {
    throw new Error("A mensagem aceita até 120 caracteres.");
  }
  if (minutos !== null && (!Number.isInteger(minutos) || minutos < 1 || minutos > 720)) {
    throw new Error("Escolha um tempo de pausa válido.");
  }

  if (!CONFIG.usarBackend) {
    const funcionamento = await buscarFuncionamento();

    if (!funcionamento || funcionamento.data !== hojeISO() || !funcionamento.aberta) {
      throw new Error("Defina o funcionamento de hoje, com a loja aberta, antes de pausar.");
    }

    const registro = {
      ...funcionamento,
      pausa: {
        ate: minutos ? new Date(Date.now() + minutos * 60000).toISOString() : null,
        mensagem: texto
      }
    };

    localStorage.setItem(CHAVE_FUNCIONAMENTO, JSON.stringify(registro));
    return registro;
  }

  const resposta = await fetch(`${CONFIG.apiUrl}/funcionamento/pausa`, {
    method: "POST",
    headers: cabecalhosProprietaria(),
    body: JSON.stringify({ minutos, mensagem: texto })
  });

  if (!resposta.ok) {
    throw new Error(await mensagemDeErro(resposta, "Não foi possível pausar os atendimentos."));
  }
  return resposta.json();
}

async function retomarAtendimentos() {
  if (!CONFIG.usarBackend) {
    const funcionamento = await buscarFuncionamento();
    if (!funcionamento) return null;

    const { pausa, ...semPausa } = funcionamento;
    localStorage.setItem(CHAVE_FUNCIONAMENTO, JSON.stringify(semPausa));
    return semPausa;
  }

  const resposta = await fetch(`${CONFIG.apiUrl}/funcionamento/pausa`, {
    method: "DELETE",
    headers: cabecalhosProprietaria()
  });

  if (!resposta.ok) {
    throw new Error(await mensagemDeErro(resposta, "Não foi possível retomar os atendimentos."));
  }
  return resposta.json();
}

/* ---------- Pedido feito pela proprietária ---------- */
const CANAIS_DA_LOJA = ["whatsapp", "telefone", "balcao", "outro"];

// Ignora o horário e a pausa; respeita estoque e cupom; CEP opcional
async function criarPedidoDaLoja(pedido) {
  if (!CONFIG.usarBackend) {
    const canal = CANAIS_DA_LOJA.includes(pedido.canal) ? pedido.canal : "outro";
    const tipo = pedido.tipo === "retirada" ? "retirada" : "entrega";
    const retirada = lerRetiradaSimulada();

    if (!String(pedido.cliente.nome || "").trim()) {
      throw new Error("Informe o nome do cliente.");
    }
    if (somenteDigitos(pedido.cliente.telefone).length < 10) {
      throw new Error("Informe o telefone do cliente com DDD.");
    }
    if (!pedido.itens || pedido.itens.length === 0) {
      throw new Error("Escolha pelo menos um produto.");
    }

    let bairro = null;

    if (tipo === "retirada") {
      if (!retirada.aceita) {
        throw new Error("A retirada no local está desligada. Ligue na tela Entrega.");
      }
    } else {
      bairro = lerBairrosSimulados().find((b) => b.id === pedido.bairroId);
      if (!bairro) throw new Error("Escolha o bairro da entrega.");

      if (!String(pedido.endereco.rua || "").trim() || !String(pedido.endereco.numero || "").trim()) {
        throw new Error("Informe a rua e o número da entrega.");
      }
    }

    const lista = lerProdutosSimulados();

    // Confere se ainda há estoque para tudo
    pedido.itens.forEach((item) => {
      const produto = lista.find((p) => p.id === item.produtoId);
      if (!produto || item.quantidade < 1 || produto.quantidade < item.quantidade) {
        const nome = produto ? `"${produto.nome}"` : "Um dos produtos";
        throw new Error(`${nome} não tem estoque suficiente.`);
      }
    });

    const itens = pedido.itens.map((item) => {
      const produto = lista.find((p) => p.id === item.produtoId);
      return {
        produtoId: item.produtoId,
        nome: produto.nome,
        categoria: produto.categoria || "",
        preco: produto.preco,
        quantidade: item.quantidade
      };
    });

    const arredondar = (valor) => Math.round(valor * 100) / 100;
    const subtotal = arredondar(itens.reduce((soma, item) => soma + item.preco * item.quantidade, 0));

    // Cupom (opcional): o desconto vale só sobre os produtos
    let cupomUsado = null;
    let desconto = 0;

    if (pedido.cupom) {
      cupomUsado = lerCuponsSimulados().find((c) => c.codigo === normalizarCodigoCupom(pedido.cupom));
      if (!cupomUsado) throw new Error("Cupom não encontrado.");

      const situacao = situacaoDoCupom(cupomUsado);
      if (!situacao.valido) throw new Error(situacao.mensagem);

      desconto = calcularDesconto(subtotal, cupomUsado.percentual);
    }

    const taxaEntrega = tipo === "retirada" ? 0 : bairro.taxa;
    const total = arredondar(subtotal - desconto + taxaEntrega);

    // O tempo estimado só aparece se o funcionamento de hoje estiver definido
    const funcionamento = await buscarFuncionamento();
    const previsaoEntrega = funcionamento && funcionamento.data === hojeISO() && funcionamento.aberta
      ? `${funcionamento.entregaMin} a ${funcionamento.entregaMax} minutos`
      : null;

    const pedidos = lerPedidosSimulados();
    const numero = pedidos.length ? Math.max(...pedidos.map((p) => p.numero)) + 1 : 1001;

    pedidos.push({
      numero,
      status: "recebido",
      tipo,
      origem: "loja",
      canal,
      data: new Date().toISOString(),
      cliente: pedido.cliente,
      endereco: tipo === "retirada"
        ? null
        : { ...pedido.endereco, bairro: bairro.nome, bairroConfirmado: true },
      pagamento: pedido.pagamento,
      observacoes: pedido.observacoes,
      itens,
      subtotal,
      cupom: cupomUsado ? cupomUsado.codigo : null,
      desconto,
      taxaEntrega,
      total,
      previsaoEntrega,
      chegouEm: null
    });
    salvarPedidosSimulados(pedidos);

    // Desconta do estoque
    pedido.itens.forEach((item) => {
      lista.find((p) => p.id === item.produtoId).quantidade -= item.quantidade;
    });
    salvarProdutosSimulados(lista);

    // Registra o uso do cupom
    if (cupomUsado) {
      const cupons = lerCuponsSimulados();
      cupons.find((c) => c.id === cupomUsado.id).usos += 1;
      salvarCuponsSimulados(cupons);
    }

    return {
      numero,
      tipo,
      previsaoEntrega,
      retirada: tipo === "retirada" ? { endereco: retirada.endereco, observacao: retirada.observacao } : null,
      taxaEntrega,
      desconto,
      total
    };
  }

  const resposta = await fetch(`${CONFIG.apiUrl}/pedidos/loja`, {
    method: "POST",
    headers: cabecalhosProprietaria(),
    body: JSON.stringify(pedido)
  });

  if (!resposta.ok) {
    throw new Error(await mensagemDeErro(resposta, "Não foi possível registrar o pedido."));
  }
  return resposta.json();
}
