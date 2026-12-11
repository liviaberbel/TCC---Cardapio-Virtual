const NOMES_PAGAMENTO_FIN = { pix: "Pix", debito: "Débito", credito: "Crédito", dinheiro: "Dinheiro" };
const ALTURA_GRAFICO = 180; // em pixels
const MAXIMO_DIAS = 366;

const campoDe = document.getElementById("data-de");
const campoAte = document.getElementById("data-ate");
const formDatas = document.getElementById("form-datas");
const botoesPeriodo = document.querySelectorAll("[data-periodo]");

let periodoEscolhido = "7dias";
let carregando = false;

/* ---------- Datas (sempre no formato AAAA-MM-DD, no horário local) ---------- */
function paraISO(data) {
  const mes = String(data.getMonth() + 1).padStart(2, "0");
  const dia = String(data.getDate()).padStart(2, "0");
  return `${data.getFullYear()}-${mes}-${dia}`;
}

function somarDias(iso, dias) {
  const [ano, mes, dia] = iso.split("-").map(Number);
  return paraISO(new Date(ano, mes - 1, dia + dias));
}

// Quantos dias há entre as duas datas, contando as duas
function diasEntre(de, ate) {
  const [a1, m1, d1] = de.split("-").map(Number);
  const [a2, m2, d2] = ate.split("-").map(Number);
  return Math.round((Date.UTC(a2, m2 - 1, d2) - Date.UTC(a1, m1 - 1, d1)) / 86400000) + 1;
}

function descreverPeriodo({ de, ate }) {
  return de === ate ? formatarDataCurta(de) : `${formatarDataCurta(de)} a ${formatarDataCurta(ate)}`;
}

function calcularPeriodo(tipo) {
  const hoje = hojeISO();

  if (tipo === "hoje") return { de: hoje, ate: hoje };
  if (tipo === "ontem") {
    const ontem = somarDias(hoje, -1);
    return { de: ontem, ate: ontem };
  }
  if (tipo === "7dias") return { de: somarDias(hoje, -6), ate: hoje };
  if (tipo === "30dias") return { de: somarDias(hoje, -29), ate: hoje };
  if (tipo === "mes") return { de: `${hoje.slice(0, 8)}01`, ate: hoje };

  return { de: campoDe.value, ate: campoAte.value };
}

// O período anterior tem a mesma duração e termina na véspera do início do atual
function calcularPeriodoAnterior({ de }, quantidadeDeDias) {
  return { de: somarDias(de, -quantidadeDeDias), ate: somarDias(de, -1) };
}

/* ---------- Contas ---------- */
function somar(lista, campo) {
  return lista.reduce((soma, pedido) => soma + (pedido[campo] || 0), 0);
}

function arredondar(valor) {
  return Math.round(valor * 100) / 100;
}

function resumir(pedidos) {
  const validos = pedidos.filter((pedido) => pedido.status !== "cancelado");
  const cancelados = pedidos.filter((pedido) => pedido.status === "cancelado");
  const faturamento = arredondar(somar(validos, "total"));

  return {
    validos,
    faturamento,
    pedidos: validos.length,
    ticketMedio: validos.length ? arredondar(faturamento / validos.length) : 0,
    descontos: arredondar(somar(validos, "desconto")),
    pedidosComCupom: validos.filter((pedido) => pedido.desconto > 0).length,
    taxas: arredondar(somar(validos, "taxaEntrega")),
    cancelados: cancelados.length,
    valorCancelado: arredondar(somar(cancelados, "total")),
    entregas: validos.filter((pedido) => pedido.tipo !== "retirada").length,
    retiradas: validos.filter((pedido) => pedido.tipo === "retirada").length
  };
}

function variacao(atual, anterior) {
  if (anterior === 0 && atual === 0) return { texto: "Sem movimento nos dois períodos", classe: "variacao--igual", icone: "bi-dash" };
  if (anterior === 0) return { texto: "Sem vendas no período anterior", classe: "variacao--igual", icone: "bi-dash" };

  const percentual = ((atual - anterior) / anterior) * 100;
  const absoluto = Math.round(Math.abs(percentual));

  if (absoluto === 0) return { texto: "Igual ao período anterior", classe: "variacao--igual", icone: "bi-dash" };

  return percentual > 0
    ? { texto: `${absoluto}% a mais que o período anterior`, classe: "variacao--sobe", icone: "bi-arrow-up-right" }
    : { texto: `${absoluto}% a menos que o período anterior`, classe: "variacao--desce", icone: "bi-arrow-down-right" };
}

/* ---------- Cartões ---------- */
function criarCartao({ titulo, icone, valor, comparacao = null, nota = "" }) {
  const cartao = document.createElement("article");
  cartao.className = "cartao-financeiro";

  const cabecalho = document.createElement("span");
  cabecalho.className = "cartao-financeiro__titulo";
  cabecalho.innerHTML = `<i class="bi ${icone}"></i> `;
  cabecalho.append(titulo);

  const numero = document.createElement("strong");
  numero.className = "cartao-financeiro__valor";
  numero.textContent = valor;

  cartao.append(cabecalho, numero);

  if (comparacao) {
    const linha = document.createElement("span");
    linha.className = `cartao-financeiro__nota ${comparacao.classe}`;
    linha.innerHTML = `<i class="bi ${comparacao.icone}"></i> `;
    linha.append(comparacao.texto);
    cartao.appendChild(linha);
  }

  if (nota) {
    const linha = document.createElement("span");
    linha.className = "cartao-financeiro__nota";
    linha.textContent = nota;
    cartao.appendChild(linha);
  }

  return cartao;
}

function desenharCartoes(atual, anterior) {
  const area = document.getElementById("cartoes");
  area.innerHTML = "";

  area.append(
    criarCartao({
      titulo: "Faturamento",
      icone: "bi-cash-coin",
      valor: formatarPreco(atual.faturamento),
      comparacao: variacao(atual.faturamento, anterior.faturamento)
    }),
    criarCartao({
      titulo: "Pedidos",
      icone: "bi-bag-check",
      valor: String(atual.pedidos),
      comparacao: variacao(atual.pedidos, anterior.pedidos)
    }),
    criarCartao({
      titulo: "Ticket médio",
      icone: "bi-receipt",
      valor: formatarPreco(atual.ticketMedio),
      comparacao: variacao(atual.ticketMedio, anterior.ticketMedio)
    }),
    criarCartao({
      titulo: "Descontos dados",
      icone: "bi-tag",
      valor: formatarPreco(atual.descontos),
      nota: atual.pedidosComCupom === 1 ? "em 1 pedido com cupom" : `em ${atual.pedidosComCupom} pedidos com cupom`
    }),
    criarCartao({
      titulo: "Taxas de entrega",
      icone: "bi-bicycle",
      valor: formatarPreco(atual.taxas),
      nota: atual.entregas === 1 ? "de 1 entrega" : `de ${atual.entregas} entregas`
    }),
    criarCartao({
      titulo: "Cancelados",
      icone: "bi-x-circle",
      valor: String(atual.cancelados),
      nota: `${formatarPreco(atual.valorCancelado)} em pedidos cancelados`
    })
  );
}

/* ---------- Gráfico dia a dia ---------- */
function desenharGrafico(validos, periodo) {
  const area = document.getElementById("grafico");
  const aviso = document.getElementById("aviso-grafico");
  const detalhe = document.getElementById("detalhe-dia");

  area.innerHTML = "";
  detalhe.hidden = true;

  const quantidade = diasEntre(periodo.de, periodo.ate);
  aviso.hidden = quantidade > 1;
  if (quantidade <= 1) return;

  // Todos os dias do período, mesmo os sem vendas
  const dias = [];
  for (let i = 0; i < quantidade; i++) {
    dias.push({ dia: somarDias(periodo.de, i), valor: 0, pedidos: 0 });
  }

  validos.forEach((pedido) => {
    const dia = dias.find((item) => item.dia === dataISOLocal(pedido.data));
    if (dia) {
      dia.valor += pedido.total;
      dia.pedidos += 1;
    }
  });

  const maximo = Math.max(...dias.map((item) => item.valor), 1);
  const passoDosRotulos = Math.ceil(dias.length / 10);

  const barras = document.createElement("div");
  barras.className = "grafico-barras";

  dias.forEach((item, indice) => {
    const coluna = document.createElement("button");
    coluna.type = "button";
    coluna.className = "grafico-coluna";
    coluna.title = `${formatarDataCurta(item.dia)}: ${formatarPreco(item.valor)} em ${item.pedidos} pedido(s)`;

    const valor = document.createElement("span");
    valor.className = "grafico-valor";
    valor.textContent = dias.length <= 7 && item.valor > 0 ? formatarPreco(item.valor) : "";

    const barra = document.createElement("span");
    barra.className = "grafico-barra";
    barra.style.height = `${item.valor > 0 ? Math.max(4, Math.round((item.valor / maximo) * ALTURA_GRAFICO)) : 0}px`;

    const rotulo = document.createElement("span");
    rotulo.className = "grafico-rotulo";
    rotulo.textContent = indice % passoDosRotulos === 0 ? formatarDataCurta(item.dia).slice(0, 5) : "";

    coluna.append(valor, barra, rotulo);

    coluna.addEventListener("click", () => {
      barras.querySelectorAll(".grafico-coluna--ativa").forEach((outra) => outra.classList.remove("grafico-coluna--ativa"));
      coluna.classList.add("grafico-coluna--ativa");

      detalhe.textContent = `${formatarDataCurta(item.dia)}: ${formatarPreco(arredondar(item.valor))} em ${item.pedidos} pedido(s).`;
      detalhe.hidden = false;
    });

    barras.appendChild(coluna);
  });

  area.appendChild(barras);
}

/* ---------- Barras horizontais (pagamento e tipo) ---------- */
function criarLinhaBarra({ nome, valor, porcentagem, texto }) {
  const linha = document.createElement("div");
  linha.className = "linha-barra";

  const topo = document.createElement("div");
  topo.className = "linha-barra__topo";

  const rotulo = document.createElement("strong");
  rotulo.textContent = nome;

  const detalhe = document.createElement("span");
  detalhe.textContent = texto;

  topo.append(rotulo, detalhe);

  const trilho = document.createElement("div");
  trilho.className = "linha-barra__trilho";

  const preenchimento = document.createElement("div");
  preenchimento.className = "linha-barra__preenchimento";
  preenchimento.style.width = `${Math.max(porcentagem, valor > 0 ? 2 : 0)}%`;

  trilho.appendChild(preenchimento);
  linha.append(topo, trilho);
  return linha;
}

function desenharPagamentos(validos, faturamento) {
  const area = document.getElementById("pagamentos");
  area.innerHTML = "";

  if (validos.length === 0) {
    area.innerHTML = `<p class="nota">Nenhuma venda no período.</p>`;
    return;
  }

  const grupos = new Map();
  validos.forEach((pedido) => {
    const forma = pedido.pagamento && pedido.pagamento.forma;
    const atual = grupos.get(forma) || { valor: 0, pedidos: 0 };
    atual.valor += pedido.total;
    atual.pedidos += 1;
    grupos.set(forma, atual);
  });

  [...grupos.entries()]
    .sort((a, b) => b[1].valor - a[1].valor)
    .forEach(([forma, dados]) => {
      const porcentagem = faturamento > 0 ? (dados.valor / faturamento) * 100 : 0;

      area.appendChild(criarLinhaBarra({
        nome: NOMES_PAGAMENTO_FIN[forma] || "Outra forma",
        valor: dados.valor,
        porcentagem,
        texto: `${formatarPreco(arredondar(dados.valor))} · ${Math.round(porcentagem)}% · ${dados.pedidos} pedido(s)`
      }));
    });
}

function desenharTipos(atual) {
  const area = document.getElementById("tipos");
  area.innerHTML = "";

  if (atual.pedidos === 0) {
    area.innerHTML = `<p class="nota">Nenhuma venda no período.</p>`;
    return;
  }

  [
    { nome: "Entregas", quantidade: atual.entregas },
    { nome: "Retiradas no local", quantidade: atual.retiradas }
  ].forEach(({ nome, quantidade }) => {
    const porcentagem = (quantidade / atual.pedidos) * 100;

    area.appendChild(criarLinhaBarra({
      nome,
      valor: quantidade,
      porcentagem,
      texto: `${quantidade} pedido(s) · ${Math.round(porcentagem)}%`
    }));
  });
}

/* ---------- Carregar ---------- */
async function carregar(silencioso = false) {
  if (carregando) return;

  const periodo = calcularPeriodo(periodoEscolhido);

  if (!periodo.de || !periodo.ate) return;

  const quantidadeDeDias = diasEntre(periodo.de, periodo.ate);
  if (quantidadeDeDias < 1) {
    if (!silencioso) mostrarToast("A data inicial precisa ser anterior ou igual à final.", "erro");
    return;
  }
  if (quantidadeDeDias > MAXIMO_DIAS) {
    if (!silencioso) mostrarToast("Escolha um período de até 1 ano.", "erro");
    return;
  }

  const anterior = calcularPeriodoAnterior(periodo, quantidadeDeDias);
  carregando = true;

  try {
    // Uma consulta só: do início do período anterior até o fim do atual
    const todos = await listarPedidos({ de: anterior.de, ate: periodo.ate });
    const produtosCadastrados = await listarProdutos().catch(() => null); // usado para achar os que não venderam

    const doPeriodo = todos.filter((pedido) => dataISOLocal(pedido.data) >= periodo.de);
    const doAnterior = todos.filter((pedido) => dataISOLocal(pedido.data) <= anterior.ate);

    const atual = resumir(doPeriodo);
    const anteriorResumo = resumir(doAnterior);

    document.getElementById("texto-periodo").textContent =
      `Período: ${descreverPeriodo(periodo)} · comparando com ${descreverPeriodo(anterior)}`;

    desenharCartoes(atual, anteriorResumo);
    desenharGrafico(atual.validos, periodo);
    desenharPagamentos(atual.validos, atual.faturamento);
    desenharTipos(atual);
    desenharRankings(atual.validos, produtosCadastrados);
  } catch (erro) {
    if (!silencioso) mostrarToast(erro.message, "erro");
  } finally {
    carregando = false;
  }
}

/* ---------- Botões de período ---------- */
function marcarPeriodoAtivo() {
  botoesPeriodo.forEach((botao) => {
    botao.classList.toggle("periodo--ativo", botao.dataset.periodo === periodoEscolhido);
  });
}

botoesPeriodo.forEach((botao) => {
  botao.addEventListener("click", () => {
    periodoEscolhido = botao.dataset.periodo;
    marcarPeriodoAtivo();

    formDatas.hidden = periodoEscolhido !== "datas";

    if (periodoEscolhido === "datas") {
      if (!campoDe.value) campoDe.value = somarDias(hojeISO(), -6);
      if (!campoAte.value) campoAte.value = hojeISO();
      campoDe.focus();
      return;
    }

    carregar();
  });
});

formDatas.addEventListener("submit", (evento) => {
  evento.preventDefault();
  carregar();
});

campoDe.max = hojeISO();
campoAte.max = hojeISO();

marcarPeriodoAtivo();
carregar();

// Atualiza sozinho a cada minuto (uma venda nova entra nos números)
atualizarPeriodicamente(() => carregar(true), 60);

/* ---------- Rankings ---------- */
function mostrarVazio(area, texto) {
  const aviso = document.createElement("p");
  aviso.className = "nota";
  aviso.textContent = texto;
  area.appendChild(aviso);
}

// Soma, para cada produto e cada categoria, as unidades vendidas e o valor (antes do desconto)
function agruparItens(validos) {
  const produtos = new Map();
  const categorias = new Map();

  validos.forEach((pedido) => {
    pedido.itens.forEach((item) => {
      const receita = item.preco * item.quantidade;

      const chaveProduto = item.produtoId ?? item.nome;
      const produto = produtos.get(chaveProduto) || { id: item.produtoId, nome: item.nome, unidades: 0, receita: 0 };
      produto.unidades += item.quantidade;
      produto.receita += receita;
      produtos.set(chaveProduto, produto);

      const nomeCategoria = item.categoria || "Sem categoria";
      const categoria = categorias.get(nomeCategoria) || { nome: nomeCategoria, unidades: 0, receita: 0 };
      categoria.unidades += item.quantidade;
      categoria.receita += receita;
      categorias.set(nomeCategoria, categoria);
    });
  });

  return { produtos: [...produtos.values()], categorias: [...categorias.values()] };
}

function desenharRankingDeProdutos(area, lista) {
  const maximo = Math.max(...lista.map((produto) => produto.unidades), 1);

  lista.forEach((produto, indice) => {
    area.appendChild(criarLinhaBarra({
      nome: `${indice + 1}. ${produto.nome}`,
      valor: produto.unidades,
      porcentagem: (produto.unidades / maximo) * 100,
      texto: `${produto.unidades} un. · ${formatarPreco(arredondar(produto.receita))}`
    }));
  });
}

function desenharProdutos(grupos, produtosCadastrados) {
  const maisVendidos = document.getElementById("mais-vendidos");
  const menosVendidos = document.getElementById("menos-vendidos");
  const semVendas = document.getElementById("sem-vendas");
  [maisVendidos, menosVendidos, semVendas].forEach((area) => { area.innerHTML = ""; });

  const vendidos = grupos.produtos;

  if (vendidos.length === 0) {
    mostrarVazio(maisVendidos, "Nenhuma venda no período.");
    mostrarVazio(menosVendidos, "Nenhuma venda no período.");
  } else {
    const maisVendidosOrdem = [...vendidos].sort((a, b) => b.unidades - a.unidades || b.receita - a.receita);
    desenharRankingDeProdutos(maisVendidos, maisVendidosOrdem.slice(0, 10));

    if (vendidos.length > 5) {
      const menosVendidosOrdem = [...vendidos].sort((a, b) => a.unidades - b.unidades || a.receita - b.receita);
      desenharRankingDeProdutos(menosVendidos, menosVendidosOrdem.slice(0, 5));
    } else {
      mostrarVazio(menosVendidos, "Poucos produtos venderam no período para montar este ranking.");
    }
  }

  if (!produtosCadastrados) {
    mostrarVazio(semVendas, "Não foi possível carregar a lista de produtos.");
    return;
  }

  const idsVendidos = new Set(vendidos.map((produto) => produto.id));
  const nomesVendidos = new Set(vendidos.map((produto) => normalizarTexto(produto.nome)));
  const parados = produtosCadastrados.filter((produto) =>
    !idsVendidos.has(produto.id) && !nomesVendidos.has(normalizarTexto(produto.nome))
  );

  if (parados.length === 0) {
    mostrarVazio(semVendas, "Todos os produtos do cardápio venderam no período.");
    return;
  }

  const chips = document.createElement("div");
  chips.className = "chips-sem-venda";

  parados.slice(0, 30).forEach((produto) => {
    const chip = document.createElement("span");
    chip.className = "chip-sem-venda" + (produto.quantidade <= 0 ? " chip-sem-venda--esgotado" : "");
    chip.textContent = produto.quantidade <= 0 ? `${produto.nome} (esgotado)` : produto.nome;
    chips.appendChild(chip);
  });

  semVendas.appendChild(chips);

  if (parados.length > 30) mostrarVazio(semVendas, `E mais ${parados.length - 30} produtos.`);
}

function desenharCategoriasVendidas(grupos) {
  const area = document.getElementById("categorias");
  area.innerHTML = "";

  if (grupos.categorias.length === 0) {
    mostrarVazio(area, "Nenhuma venda no período.");
    return;
  }

  const total = grupos.categorias.reduce((soma, categoria) => soma + categoria.receita, 0);

  [...grupos.categorias]
    .sort((a, b) => b.receita - a.receita)
    .forEach((categoria) => {
      const porcentagem = total > 0 ? (categoria.receita / total) * 100 : 0;

      area.appendChild(criarLinhaBarra({
        nome: categoria.nome,
        valor: categoria.receita,
        porcentagem,
        texto: `${formatarPreco(arredondar(categoria.receita))} · ${Math.round(porcentagem)}% · ${categoria.unidades} un.`
      }));
    });
}

function desenharHorarios(validos) {
  const area = document.getElementById("horarios");
  const texto = document.getElementById("texto-pico");
  area.innerHTML = "";
  texto.textContent = "";

  if (validos.length === 0) {
    mostrarVazio(area, "Nenhuma venda no período.");
    return;
  }

  const porHora = new Array(24).fill(0);
  validos.forEach((pedido) => {
    porHora[new Date(pedido.data).getHours()] += 1;
  });

  const horasComVendas = porHora.map((quantidade, hora) => (quantidade > 0 ? hora : -1)).filter((hora) => hora >= 0);
  const primeira = Math.min(...horasComVendas);
  const ultima = Math.max(...horasComVendas);
  const maximo = Math.max(...porHora);
  const pico = porHora.indexOf(maximo);

  texto.textContent = `Horário de maior movimento: das ${pico}h às ${pico + 1}h, com ${maximo} pedido(s) no período.`;

  const barras = document.createElement("div");
  barras.className = "grafico-barras";

  for (let hora = primeira; hora <= ultima; hora++) {
    const quantidade = porHora[hora];

    const coluna = document.createElement("div");
    coluna.className = "grafico-coluna grafico-coluna--simples";
    coluna.title = `${hora}h: ${quantidade} pedido(s)`;

    const valor = document.createElement("span");
    valor.className = "grafico-valor";
    valor.textContent = quantidade > 0 ? String(quantidade) : "";

    const barra = document.createElement("span");
    barra.className = "grafico-barra";
    barra.style.height = `${quantidade > 0 ? Math.max(4, Math.round((quantidade / maximo) * ALTURA_GRAFICO)) : 0}px`;

    const rotulo = document.createElement("span");
    rotulo.className = "grafico-rotulo";
    rotulo.textContent = `${hora}h`;

    coluna.append(valor, barra, rotulo);
    barras.appendChild(coluna);
  }

  area.appendChild(barras);
}

function desenharBairros(validos) {
  const area = document.getElementById("bairros");
  area.innerHTML = "";

  const entregas = validos.filter((pedido) => pedido.tipo !== "retirada" && pedido.endereco && pedido.endereco.bairro);

  if (entregas.length === 0) {
    mostrarVazio(area, "Nenhuma entrega no período.");
    return;
  }

  const grupos = new Map();
  entregas.forEach((pedido) => {
    const atual = grupos.get(pedido.endereco.bairro) || { nome: pedido.endereco.bairro, pedidos: 0, valor: 0 };
    atual.pedidos += 1;
    atual.valor += pedido.total;
    grupos.set(pedido.endereco.bairro, atual);
  });

  [...grupos.values()]
    .sort((a, b) => b.pedidos - a.pedidos || b.valor - a.valor)
    .slice(0, 10)
    .forEach((bairro) => {
      const porcentagem = (bairro.pedidos / entregas.length) * 100;

      area.appendChild(criarLinhaBarra({
        nome: bairro.nome,
        valor: bairro.pedidos,
        porcentagem,
        texto: `${bairro.pedidos} pedido(s) · ${Math.round(porcentagem)}% das entregas · ${formatarPreco(arredondar(bairro.valor))}`
      }));
    });
}

function desenharCupons(validos) {
  const area = document.getElementById("cupons");
  area.innerHTML = "";

  const grupos = new Map();

  validos.forEach((pedido) => {
    const codigo = typeof pedido.cupom === "string" ? pedido.cupom : pedido.cupom && pedido.cupom.codigo;
    if (!codigo) return;

    const atual = grupos.get(codigo) || { codigo, usos: 0, desconto: 0, vendas: 0 };
    atual.usos += 1;
    atual.desconto += pedido.desconto || 0;
    atual.vendas += pedido.total;
    grupos.set(codigo, atual);
  });

  if (grupos.size === 0) {
    mostrarVazio(area, "Nenhum cupom usado no período.");
    return;
  }

  const lista = [...grupos.values()].sort((a, b) => b.usos - a.usos || b.vendas - a.vendas);
  const maximo = Math.max(...lista.map((cupom) => cupom.usos), 1);

  lista.forEach((cupom) => {
    area.appendChild(criarLinhaBarra({
      nome: cupom.codigo,
      valor: cupom.usos,
      porcentagem: (cupom.usos / maximo) * 100,
      texto: `${cupom.usos} uso(s) · ${formatarPreco(arredondar(cupom.desconto))} de desconto · ${formatarPreco(arredondar(cupom.vendas))} em vendas`
    }));
  });
}

function desenharRankings(validos, produtosCadastrados) {
  const grupos = agruparItens(validos);

  desenharProdutos(grupos, produtosCadastrados);
  desenharCategoriasVendidas(grupos);
  desenharHorarios(validos);
  desenharBairros(validos);
  desenharCupons(validos);
}