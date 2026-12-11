const corpoTabela = document.getElementById("tabela-pedidos");
const semPedidos = document.getElementById("sem-pedidos");
const erroPedidos = document.getElementById("erro-pedidos");
const campoBusca = document.getElementById("busca-pedidos");
const filtroStatus = document.getElementById("filtro-status");
const dialogo = document.getElementById("detalhes-pedido");
const chaveAcompanhamento = document.getElementById("chave-acompanhamento");
const textoAcompanhamento = document.getElementById("texto-acompanhamento");

const nomesPagamento = {
  pix: "Pix",
  debito: "Débito",
  credito: "Crédito",
  dinheiro: "Dinheiro"
};

// Status que ainda precisam de atenção da proprietária
const ANDAMENTO = ["recebido", "preparo", "entrega", "pronto"];

// Texto do botão rápido da tabela, conforme a próxima etapa
// Texto do botão rápido da tabela, conforme a próxima etapa e o tipo do pedido
function rotuloDeAvancar(pedido, proximo) {
  if (proximo === "preparo") return "Iniciar preparo";
  if (proximo === "entrega") return "Saiu para entrega";
  if (proximo === "pronto") return "Pronto para retirada";
  if (proximo === "entregue") return pedido.tipo === "retirada" ? "Marcar como retirado" : "Marcar como entregue";
  return "Avançar";
};

const tituloOriginal = document.title;

let todosPedidos = [];
let pedidoAberto = null; // pedido que está na janela de detalhes
let acompanhamentoLigado = true; // se hoje a proprietária está atualizando o andamento
let maiorNumeroConhecido = 0; // maior número de pedido já visto, para achar os novos

function nomePagamento(forma) {
  return nomesPagamento[forma] || forma;
}

/* ---------- Chave do acompanhamento ---------- */
function mostrarEstadoAcompanhamento() {
  chaveAcompanhamento.checked = acompanhamentoLigado;

  textoAcompanhamento.textContent = acompanhamentoLigado
    ? "Ligado: os clientes veem cada etapa do pedido, e você atualiza o status pelos botões da lista."
    : "Desligado: os clientes veem só “Pedido recebido” e você não precisa atualizar o status (só cancelar, se for preciso). " +
      "Os pedidos que já estavam em andamento mantêm o último status e, no dia seguinte, os que não foram entregues ou cancelados aparecem como finalizados.";
}

// Confere se a chave foi mudada em outro aparelho (ou se virou o dia)
async function sincronizarAcompanhamento() {
  const config = await buscarAcompanhamento();

  if (config.ligado !== acompanhamentoLigado) {
    acompanhamentoLigado = config.ligado;
    mostrarEstadoAcompanhamento();
    aplicarBusca();
  }
}

chaveAcompanhamento.addEventListener("change", async () => {
  const ligar = chaveAcompanhamento.checked;

  try {
    await salvarAcompanhamento(ligar);
    acompanhamentoLigado = ligar;
    mostrarEstadoAcompanhamento();
    aplicarBusca();

    mostrarToast(ligar
      ? "Acompanhamento ligado: os clientes veem cada etapa do pedido."
      : "Acompanhamento desligado: os clientes veem só “Pedido recebido”.", "info");
  } catch (erro) {
    chaveAcompanhamento.checked = acompanhamentoLigado;
    mostrarToast(erro.message, "erro");
  }
});

/* ---------- Janela de detalhes ---------- */
function criarBloco(titulo) {
  const bloco = document.createElement("section");
  bloco.className = "detalhe";

  const cabecalho = document.createElement("h3");
  cabecalho.textContent = titulo;
  bloco.appendChild(cabecalho);

  return bloco;
}

function criarParagrafo(texto) {
  const paragrafo = document.createElement("p");
  paragrafo.textContent = texto;
  return paragrafo;
}

function criarLinhaDupla(esquerda, direita, classe) {
  const linha = document.createElement(classe ? "div" : "li");
  if (classe) linha.className = classe;

  const a = document.createElement("span");
  const b = document.createElement("span");
  a.textContent = esquerda;
  b.textContent = direita;

  linha.append(a, b);
  return linha;
}

// Muda o status pela janela de detalhes e reabre a janela já atualizada
async function mudarStatus(pedido, novoStatus) {
  try {
    await atualizarStatusPedido(pedido.numero, novoStatus);
    pedido.status = novoStatus;
    aplicarBusca();
    abrirDetalhes(pedido);
  } catch (erro) {
    alert(erro.message);
  }
}

function criarBlocoStatus(pedido) {
  const bloco = criarBloco("Status do pedido");
      bloco.appendChild(criarSeloStatus(pedido.status, pedido.tipo));

  if (pedido.chegouEm && ["recebido", "preparo", "pronto"].includes(pedido.status)) {
    bloco.appendChild(criarParagrafo(`O cliente chegou às ${horaDaChegada(pedido.chegouEm)} e está esperando para retirar.`));
  }

  const proximo = proximoStatus(pedido);
  if (!proximo) return bloco; // pedido finalizado: sem ações

  const acoes = document.createElement("div");
  acoes.className = "detalhe-acoes";

  // Com o acompanhamento desligado, só o cancelamento fica disponível
  if (acompanhamentoLigado) {
    const avancar = document.createElement("button");
    avancar.type = "button";
    avancar.className = "botao botao--pequeno";
    avancar.textContent = `Marcar como "${textoDoStatus(proximo, pedido.tipo)}"`;
    avancar.addEventListener("click", () => mudarStatus(pedido, proximo));
    acoes.appendChild(avancar);
  }

  const cancelar = document.createElement("button");
  cancelar.type = "button";
  cancelar.className = "botao botao--contorno botao--pequeno";
  cancelar.textContent = "Cancelar pedido";
  cancelar.addEventListener("click", () => {
    if (confirm(`Cancelar o pedido #${pedido.numero}? Os produtos voltam para o estoque.`)) {
      mudarStatus(pedido, "cancelado");
    }
  });
  acoes.appendChild(cancelar);

  bloco.appendChild(acoes);

  if (!acompanhamentoLigado) {
    bloco.appendChild(criarParagrafo("O andamento está desligado hoje: só é possível cancelar o pedido."));
  }

  return bloco;
}

function abrirDetalhes(pedido) {
  pedidoAberto = pedido;
  marcarComoVisto(pedido.numero); // abrir o pedido silencia o alerta dele
  document.getElementById("detalhes-titulo").textContent = `Pedido #${pedido.numero}`;

  const corpo = document.getElementById("detalhes-corpo");
  corpo.innerHTML = "";

  // Cliente
  const cliente = criarBloco("Cliente");
  cliente.appendChild(criarParagrafo(pedido.cliente.nome));
  cliente.appendChild(criarParagrafo(pedido.cliente.telefone));
    if (pedido.origem === "loja") {
    cliente.appendChild(criarParagrafo(`Pedido feito pela loja (${nomeCanal(pedido.canal)})`));
  }

  const ordemDoCliente = pedido.cliente.pedidosDoCliente;
  if (ordemDoCliente && pedido.status !== "cancelado") {
    cliente.appendChild(criarParagrafo(
      ordemDoCliente === 1 ? "Primeiro pedido deste cliente" : `${ordemDoCliente}º pedido deste cliente`
    ));
  }

  const whatsapp = document.createElement("a");
  whatsapp.className = "botao botao--secundario";
  whatsapp.target = "_blank";
  whatsapp.rel = "noopener";
  whatsapp.href = `https://wa.me/55${pedido.cliente.telefone.replace(/\D/g, "")}`;
  whatsapp.innerHTML = `<i class="bi bi-whatsapp"></i> Chamar no WhatsApp`;
  cliente.appendChild(whatsapp);

   // Entrega ou retirada
  let entrega;

  if (pedido.tipo === "retirada") {
    entrega = criarBloco("Retirada no local");
    entrega.appendChild(criarParagrafo("O cliente vem buscar na loja. Não há taxa de entrega."));
  } else {
    const e = pedido.endereco;
    entrega = criarBloco("Entrega");
    entrega.appendChild(criarParagrafo(`${e.rua}, ${e.numero}${e.complemento ? ` - ${e.complemento}` : ""}`));
    entrega.appendChild(criarParagrafo(e.bairro));
    entrega.appendChild(criarParagrafo(`Joanópolis${e.cep ? ` · CEP ${formatarCep(e.cep)}` : ""}`));
    if (e.referencia) entrega.appendChild(criarParagrafo(`Referência: ${e.referencia}`));
    if (e.bairroConfirmado === false) {
      entrega.appendChild(criarParagrafo(
        "Atenção: o bairro foi informado pelo cliente e não pôde ser confirmado pelo CEP. Confira o endereço antes de entregar."
      ));
    }
  }

  // Pagamento
  const pagamento = criarBloco("Pagamento");
  pagamento.appendChild(criarParagrafo(nomePagamento(pedido.pagamento.forma)));
  if (pedido.pagamento.troco) {
    pagamento.appendChild(criarParagrafo(`Troco para: ${pedido.pagamento.troco}`));
  }

  // Itens
  const itens = criarBloco("Itens");
  const lista = document.createElement("ul");
  lista.className = "detalhe-itens";
  pedido.itens.forEach((item) => {
    lista.appendChild(criarLinhaDupla(
      `${item.quantidade}x ${item.nome}`,
      formatarPreco(item.preco * item.quantidade)
    ));
  });
  itens.appendChild(lista);

  // Valores
  const blocos = [criarBlocoStatus(pedido), cliente, entrega, pagamento, itens];

  if (pedido.desconto > 0) {
    blocos.push(criarLinhaDupla(
      `Desconto (cupom ${pedido.cupom})`,
      `− ${formatarPreco(pedido.desconto)}`,
      "detalhe-linha"
    ));
  }

  if (pedido.tipo !== "retirada" && pedido.taxaEntrega !== undefined) {
    blocos.push(criarLinhaDupla(
      "Taxa de entrega",
      pedido.taxaEntrega > 0 ? formatarPreco(pedido.taxaEntrega) : "Grátis",
      "detalhe-linha"
    ));
  }

  blocos.push(criarLinhaDupla("Total", formatarPreco(pedido.total), "detalhe-total"));
  corpo.append(...blocos);

  // Observações (só aparecem se o cliente escreveu algo)
  if (pedido.observacoes) {
    const observacoes = criarBloco("Observações");
    observacoes.appendChild(criarParagrafo(pedido.observacoes));
    corpo.appendChild(observacoes);
  }

  if (!dialogo.open) dialogo.showModal();
}

document.getElementById("fechar-detalhes").addEventListener("click", () => dialogo.close());

// Clicar fora da janela também fecha
dialogo.addEventListener("click", (evento) => {
  if (evento.target === dialogo) dialogo.close();
});

/* ---------- Tabela ---------- */
// Avança o pedido uma etapa direto pela tabela
async function avancarDaTabela(pedido, proximo, botao) {
  if (proximo === "entregue" &&
      !confirm(`Marcar o pedido #${pedido.numero} como ${pedido.tipo === "retirada" ? "retirado" : "entregue"}? Depois disso, o status não muda mais.`)) {
    return;
  }

  botao.disabled = true; // evita o clique duplo, que pularia uma etapa

  try {
    await atualizarStatusPedido(pedido.numero, proximo);
    pedido.status = proximo;
    aplicarBusca();
    mostrarToast(`Pedido #${pedido.numero}: ${textoDoStatus(proximo, pedido.tipo)}`, "sucesso");
  } catch (erro) {
    botao.disabled = false;
    mostrarToast(erro.message, "erro");
  }
}

function criarLinha(pedido) {
  const linha = document.createElement("tr");

  [
    `#${pedido.numero}`,
    formatarDataHora(pedido.data),
    pedido.cliente.nome,
    nomePagamento(pedido.pagamento.forma),
    formatarPreco(pedido.total)
  ].forEach((texto) => {
    const celula = document.createElement("td");
    celula.textContent = texto;
    linha.appendChild(celula);
  });

  const celulaStatus = document.createElement("td");
  celulaStatus.appendChild(criarSeloStatus(pedido.status, pedido.tipo));

    if (pedido.origem === "loja") {
    const tagLoja = document.createElement("span");
    tagLoja.className = "tag-tipo";
    tagLoja.textContent = `Loja · ${nomeCanal(pedido.canal)}`;
    celulaStatus.append(document.createElement("br"), tagLoja);
  }

    if (pedido.tipo === "retirada") {
    const tag = document.createElement("span");
    tag.className = "tag-tipo";
    tag.textContent = "Retirada";
    celulaStatus.append(document.createElement("br"), tag);

    if (pedido.chegouEm && ["recebido", "preparo", "pronto"].includes(pedido.status)) {
      const chegou = document.createElement("span");
      chegou.className = "tag-chegou";
      chegou.innerHTML = `<i class="bi bi-geo-alt-fill"></i> `;
      chegou.append(`Cliente chegou às ${horaDaChegada(pedido.chegouEm)}`);
      celulaStatus.append(document.createElement("br"), chegou);
    }
  }
  linha.appendChild(celulaStatus);

  const celulaAcoes = document.createElement("td");
  const acoes = document.createElement("div");
  acoes.className = "acoes-linha";

  // Botão rápido: leva o pedido para a próxima etapa (some quando o acompanhamento está desligado)
  const proximo = proximoStatus(pedido);
  if (proximo && acompanhamentoLigado) {
    const avancar = document.createElement("button");
    avancar.type = "button";
    avancar.className = "botao botao--pequeno";
    avancar.textContent = rotuloDeAvancar(pedido, proximo);
    avancar.addEventListener("click", () => avancarDaTabela(pedido, proximo, avancar));
    acoes.appendChild(avancar);
  }

  const detalhes = document.createElement("button");
  detalhes.type = "button";
  detalhes.className = "botao botao--contorno botao--pequeno";
  detalhes.textContent = "Detalhes";
  detalhes.addEventListener("click", () => abrirDetalhes(pedido));
  acoes.appendChild(detalhes);

  const imprimir = document.createElement("button");
  imprimir.type = "button";
  imprimir.className = "botao-icone";
  imprimir.setAttribute("aria-label", "Imprimir comanda");
  imprimir.title = "Imprimir comanda";
  imprimir.innerHTML = `<i class="bi bi-printer"></i>`;
  imprimir.addEventListener("click", () => imprimirPedido(pedido));
  acoes.appendChild(imprimir);

  celulaAcoes.appendChild(acoes);
  linha.appendChild(celulaAcoes);

  return linha;
}

function pedidoCombinaComBusca(pedido, termo) {
  const busca = normalizarTexto(termo);
  if (!busca) return true;

  const texto = normalizarTexto(`${pedido.numero} ${pedido.cliente.nome} ${pedido.cliente.telefone}`);
  return busca.split(/\s+/).every((palavra) => texto.includes(palavra));
}

function pedidoEstaNoFiltro(pedido, filtro) {
  if (!filtro) return true;
  if (filtro === "andamento") return ANDAMENTO.includes(pedido.status);
  return pedido.status === filtro;
}

function aplicarBusca() {
  const termo = campoBusca.value;
  const status = filtroStatus.value;

  // Mostra no próprio filtro quantos pedidos estão em andamento
  const opcaoAndamento = filtroStatus.querySelector('option[value="andamento"]');
  if (opcaoAndamento) {
    const total = todosPedidos.filter((pedido) => ANDAMENTO.includes(pedido.status)).length;
    opcaoAndamento.textContent = `Em andamento (${total})`;
  }

  const encontrados = todosPedidos.filter((pedido) =>
    pedidoCombinaComBusca(pedido, termo) && pedidoEstaNoFiltro(pedido, status)
  );

  corpoTabela.innerHTML = "";
  encontrados.forEach((pedido) => corpoTabela.appendChild(criarLinha(pedido)));

  let mensagem = "Nenhum pedido recebido ainda.";
  if (status === "andamento" && termo.trim()) {
    mensagem = "Nenhum pedido em andamento encontrado para essa busca. Escolha “Todos os status” para ver também os finalizados.";
  } else if (status === "andamento") {
    mensagem = "Nenhum pedido em andamento no momento.";
  } else if (termo.trim() || status) {
    mensagem = "Nenhum pedido encontrado para essa busca.";
  }

  semPedidos.textContent = mensagem;
  semPedidos.hidden = encontrados.length > 0;
}

async function carregarPedidos() {
  erroPedidos.hidden = true;

  try {
    todosPedidos = await listarPedidos();
    maiorNumeroConhecido = Math.max(0, ...todosPedidos.map((pedido) => pedido.numero));
    aplicarBusca();
  } catch (erro) {
    erroPedidos.textContent = erro.message;
    erroPedidos.hidden = false;
  }
}

/* ---------- Comanda: impressão e PDF ---------- */
const CHAVE_PAPEL = "papelDaComanda";
const comanda = document.getElementById("comanda");
const seletorPapel = document.getElementById("papel-comanda");

// Lembra o papel escolhido (folha comum ou bobina)
seletorPapel.value = localStorage.getItem(CHAVE_PAPEL) || "a4";
seletorPapel.addEventListener("change", () => {
  localStorage.setItem(CHAVE_PAPEL, seletorPapel.value);
});

function linhaDaComanda(esquerda, direita, classe = "") {
  const linha = document.createElement("div");
  linha.className = `comanda__linha ${classe}`.trim();

  const a = document.createElement("span");
  const b = document.createElement("span");
  a.textContent = esquerda;
  b.textContent = direita;

  linha.append(a, b);
  return linha;
}

// Cria uma seção com título; o conteúdo pode ser texto ou elementos
function secaoDaComanda(titulo, ...conteudo) {
  const secao = document.createElement("section");
  secao.className = "comanda__secao";

  const cabecalho = document.createElement("h3");
  cabecalho.textContent = titulo;
  secao.appendChild(cabecalho);

  conteudo.forEach((item) => {
    if (typeof item === "string") {
      const paragrafo = document.createElement("p");
      paragrafo.textContent = item;
      secao.appendChild(paragrafo);
    } else {
      secao.appendChild(item);
    }
  });

  return secao;
}

function montarComanda(pedido) {
  comanda.innerHTML = "";

  const topo = document.createElement("header");
  topo.className = "comanda__topo";

  const loja = document.createElement("p");
  loja.className = "comanda__loja";
  loja.textContent = CONFIG.loja.nome;

  const numero = document.createElement("h2");
  numero.textContent = `Pedido #${pedido.numero}`;

  const data = document.createElement("p");
  data.textContent = formatarDataHora(pedido.data);

  topo.append(loja, numero, data);

  const cliente = secaoDaComanda("Cliente", pedido.cliente.nome, pedido.cliente.telefone);

    let entrega;

  if (pedido.tipo === "retirada") {
    entrega = secaoDaComanda("Retirada", "RETIRADA NO LOCAL");
  } else {
    const e = pedido.endereco;
    const linhasEndereco = [
      `${e.rua}, ${e.numero}${e.complemento ? ` - ${e.complemento}` : ""}`,
      `${e.bairro} · Joanópolis${e.cep ? ` · CEP ${formatarCep(e.cep)}` : ""}`
    ];
    if (e.referencia) linhasEndereco.push(`Referência: ${e.referencia}`);
    if (e.bairroConfirmado === false) {
      linhasEndereco.push("ATENÇÃO: bairro não confirmado pelo CEP. Conferir o endereço.");
    }
    entrega = secaoDaComanda("Entrega", ...linhasEndereco);
  }

  const listaItens = document.createElement("div");
  pedido.itens.forEach((item) => {
    listaItens.appendChild(linhaDaComanda(`${item.quantidade}x ${item.nome}`, formatarPreco(item.preco * item.quantidade)));

    // Categoria do item (pedidos antigos não têm)
    if (item.categoria) {
      const categoria = document.createElement("p");
      categoria.className = "comanda__categoria";
      categoria.textContent = `Categoria: ${item.categoria}`;
      listaItens.appendChild(categoria);
    }
  });
  const itens = secaoDaComanda("Itens", listaItens);

  const valores = document.createElement("div");
  if (pedido.subtotal !== undefined) {
    valores.appendChild(linhaDaComanda("Subtotal", formatarPreco(pedido.subtotal)));
  }
  if (pedido.desconto > 0) {
    valores.appendChild(linhaDaComanda(`Desconto (cupom ${pedido.cupom})`, `− ${formatarPreco(pedido.desconto)}`));
  }
  if (pedido.tipo !== "retirada" && pedido.taxaEntrega !== undefined) {
    valores.appendChild(linhaDaComanda(
      "Taxa de entrega",
      pedido.taxaEntrega > 0 ? formatarPreco(pedido.taxaEntrega) : "Grátis"
    ));
  }
  valores.appendChild(linhaDaComanda("TOTAL", formatarPreco(pedido.total), "comanda__total"));

  const textosPagamento = [nomePagamento(pedido.pagamento.forma)];
  if (pedido.pagamento.troco) textosPagamento.push(`Troco para: ${pedido.pagamento.troco}`);
  const pagamento = secaoDaComanda("Pagamento", valores, ...textosPagamento);

  comanda.append(topo, cliente, entrega, itens, pagamento);

  if (pedido.observacoes) {
    comanda.appendChild(secaoDaComanda("Observações", pedido.observacoes));
  }

  const rodape = document.createElement("p");
  rodape.className = "comanda__rodape";
  rodape.textContent = `Impresso em ${formatarDataHora(new Date().toISOString())}`;
  comanda.appendChild(rodape);
}

function imprimirPedido(pedido) {
  montarComanda(pedido);

  // Tamanho do papel
  const bobina = seletorPapel.value === "bobina";
  comanda.classList.toggle("comanda--bobina", bobina);

  let estilo = document.getElementById("estilo-pagina");
  if (!estilo) {
    estilo = document.createElement("style");
    estilo.id = "estilo-pagina";
    document.head.appendChild(estilo);
  }
  estilo.textContent = bobina
    ? "@page { size: 80mm auto; margin: 3mm; }"
    : "@page { size: A4; margin: 12mm; }";

  // Durante a impressão, a página inteira some e só a comanda aparece
  document.body.classList.add("imprimindo-comanda");
  window.print();
}

window.addEventListener("afterprint", () => {
  document.body.classList.remove("imprimindo-comanda");
});

document.getElementById("btn-imprimir").addEventListener("click", () => {
  if (pedidoAberto) imprimirPedido(pedidoAberto);
});

/* ---------- Som de novo pedido ---------- */
const CHAVE_SOM = "somNovoPedido"; // "desligado" quando desligado neste aparelho (o padrão é ligado)
const chaveSom = document.getElementById("chave-som");
const textoSom = document.getElementById("texto-som");
const alertaNovos = document.getElementById("alerta-novos");
const textoAlertaNovos = document.getElementById("texto-alerta-novos");

let contextoAudio = null;
let somLiberado = false;
let temporizadorSom = null;
const pedidosSemVer = new Set(); // pedidos novos que ainda não foram abertos
const chegadasSemVer = new Set(); // retiradas em que o cliente avisou que chegou e que ainda não foram abertas
let chegadasConhecidas = null; // avisos de chegada já vistos (preenchido ao abrir a tela, para não tocar por avisos antigos)

function somLigado() {
  return localStorage.getItem(CHAVE_SOM) !== "desligado";
}

function obterContextoAudio() {
  if (!contextoAudio) {
    const Contexto = window.AudioContext || window.webkitAudioContext;
    if (!Contexto) return null;
    contextoAudio = new Contexto();
  }
  return contextoAudio;
}

function mostrarEstadoSom() {
  if (chaveSom) chaveSom.checked = somLigado();
  if (!textoSom) return;

  if (!somLigado()) {
    textoSom.textContent = "Desligado neste aparelho.";
  } else if (!somLiberado) {
    textoSom.textContent = "Ligado. Clique uma vez em qualquer lugar da página para o navegador liberar o som.";
  } else {
    textoSom.textContent = "Ligado: toca quando chega um pedido novo e repete a cada 30 segundos até você abrir o pedido.";
  }
}

// O navegador só libera o som depois que a pessoa clica ou digita na página
async function liberarSom() {
  const ctx = obterContextoAudio();
  if (!ctx) return;

  try {
    await ctx.resume();
  } catch (erro) {
    // continua sem som
  }

  somLiberado = ctx.state === "running";
  mostrarEstadoSom();
}

["pointerdown", "keydown"].forEach((evento) => {
  document.addEventListener(evento, liberarSom, { once: true });
});

function tocarNota(frequencia, inicio, duracao) {
  const ctx = contextoAudio;
  const agora = ctx.currentTime;

  const oscilador = ctx.createOscillator();
  const ganho = ctx.createGain();

  oscilador.type = "sine";
  oscilador.frequency.value = frequencia;

  ganho.gain.setValueAtTime(0.0001, agora + inicio);
  ganho.gain.exponentialRampToValueAtTime(0.4, agora + inicio + 0.02);
  ganho.gain.exponentialRampToValueAtTime(0.0001, agora + inicio + duracao);

  oscilador.connect(ganho).connect(ctx.destination);
  oscilador.start(agora + inicio);
  oscilador.stop(agora + inicio + duracao + 0.05);
}

// Sinal de novo pedido: três notas subindo
function tocarSomNovoPedido() {
  const ctx = obterContextoAudio();
  if (!ctx || ctx.state !== "running") return;

  tocarNota(659, 0, 0.25);
  tocarNota(784, 0.28, 0.25);
  tocarNota(988, 0.56, 0.45);
}

// Sinal de cliente chegou: "ding-dong" repetido (diferente do sinal de pedido novo)
function tocarSomChegada() {
  const ctx = obterContextoAudio();
  if (!ctx || ctx.state !== "running") return;

  tocarNota(880, 0, 0.3);
  tocarNota(660, 0.35, 0.45);
  tocarNota(880, 1.0, 0.3);
  tocarNota(660, 1.35, 0.45);
}

function atualizarAlertaNovos() {
  if (!alertaNovos) return;

  const novos = pedidosSemVer.size;
  const chegadas = chegadasSemVer.size;
  alertaNovos.hidden = novos + chegadas === 0;

  if (novos + chegadas === 0) return;

  const partes = [];
  if (chegadas > 0) {
    partes.push(chegadas === 1 ? "1 cliente esperando para retirar" : `${chegadas} clientes esperando para retirar`);
  }
  if (novos > 0) {
    partes.push(novos === 1 ? "1 pedido novo" : `${novos} pedidos novos`);
  }

  textoAlertaNovos.textContent = chegadas === 0
    ? (novos === 1 ? "1 pedido novo esperando por você." : `${novos} pedidos novos esperando por você.`)
    : `${partes.join(" e ")}.`;
}


function pararAlertaSonoro() {
  clearInterval(temporizadorSom);
  temporizadorSom = null;
}

// Quando ela abre o pedido (ou ele muda de status), o alerta dele para
function marcarComoVisto(numero) {
  const eraNovo = pedidosSemVer.delete(numero);
  const eraChegada = chegadasSemVer.delete(numero);

  if (eraNovo || eraChegada) atualizarAlertaNovos();
  if (pedidosSemVer.size === 0 && chegadasSemVer.size === 0) pararAlertaSonoro();
}

// Se há cliente esperando, toca o sinal de chegada; senão, o de pedido novo
function tocarAlertaAtual() {
  if (chegadasSemVer.size > 0) tocarSomChegada();
  else tocarSomNovoPedido();
}

function iniciarAlertaSonoro() {
  if (!somLigado()) return;

  tocarAlertaAtual();
  if (temporizadorSom) return;

  // Repete a cada 30 segundos até ela abrir os pedidos
  temporizadorSom = setInterval(() => {
    pedidosSemVer.forEach((numero) => {
      const pedido = todosPedidos.find((p) => p.numero === numero);
      if (!pedido || pedido.status !== "recebido") pedidosSemVer.delete(numero);
    });

    chegadasSemVer.forEach((numero) => {
      const pedido = todosPedidos.find((p) => p.numero === numero);
      if (!pedido || !["recebido", "preparo", "pronto"].includes(pedido.status)) chegadasSemVer.delete(numero);
    });

    atualizarAlertaNovos();

    if (pedidosSemVer.size === 0 && chegadasSemVer.size === 0) {
      pararAlertaSonoro();
      return;
    }

    tocarAlertaAtual();
  }, 30000);
}

document.getElementById("btn-silenciar")?.addEventListener("click", () => {
  pedidosSemVer.clear();
  chegadasSemVer.clear();
  atualizarAlertaNovos();
  pararAlertaSonoro();
});

chaveSom?.addEventListener("change", async () => {
  if (chaveSom.checked) {
    localStorage.removeItem(CHAVE_SOM);
    await liberarSom();
  } else {
    localStorage.setItem(CHAVE_SOM, "desligado");
    pararAlertaSonoro();
  }

  mostrarEstadoSom();
});

document.getElementById("btn-testar-som")?.addEventListener("click", async () => {
  await liberarSom();
  tocarSomNovoPedido(); // pedido novo
  setTimeout(tocarSomChegada, 2200); // cliente chegou
});

/* ---------- Atualização automática e aviso de novo pedido ---------- */
function avisarNovoPedido(novosPedidos) {
  const quantidade = novosPedidos.length;

  mostrarToast(
    quantidade === 1 ? "Chegou 1 novo pedido!" : `Chegaram ${quantidade} novos pedidos!`,
    "info",
    8000
  );

  // Se a aba está em segundo plano, o título chama a atenção
  if (document.hidden) {
    document.title = `(${quantidade}) Novo pedido · ${tituloOriginal}`;
  }

  novosPedidos.forEach((pedido) => pedidosSemVer.add(pedido.numero));
  atualizarAlertaNovos();
  iniciarAlertaSonoro();
}
function horaDaChegada(iso) {
  return new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}

// Avisa quando um cliente de retirada toca em "Estou no local"
function verificarChegadas(pedidos) {
  if (!chegadasConhecidas) return;

  const chegaram = pedidos.filter((pedido) =>
    pedido.tipo === "retirada" &&
    pedido.chegouEm &&
    ["recebido", "preparo", "pronto"].includes(pedido.status) &&
    !chegadasConhecidas.has(pedido.numero)
  );

  chegaram.forEach((pedido) => {
    chegadasConhecidas.add(pedido.numero);
    chegadasSemVer.add(pedido.numero);
    mostrarToast(`O cliente do pedido #${pedido.numero} chegou para retirar!`, "info", 10000);
  });

  if (chegaram.length > 0) {
    if (document.hidden) document.title = `(!) Cliente chegou · ${tituloOriginal}`;
    atualizarAlertaNovos();
    iniciarAlertaSonoro();
  }
}

async function atualizarPedidos() {
  try {
    await sincronizarAcompanhamento();
  } catch (erro) {
    // se não der para conferir a chave agora, tenta de novo no próximo ciclo
  }

  const pedidos = await listarPedidos();

  // Acha os pedidos novos mesmo com a janela de detalhes aberta
  const novosPedidos = pedidos.filter((pedido) => pedido.numero > maiorNumeroConhecido);
  maiorNumeroConhecido = Math.max(maiorNumeroConhecido, ...pedidos.map((pedido) => pedido.numero));

  if (novosPedidos.length > 0) avisarNovoPedido(novosPedidos);

  verificarChegadas(pedidos);

  // A tabela só é redesenhada com a janela de detalhes fechada
  if (!dialogo.open && dadosMudaram("pedidos", pedidos)) {
    todosPedidos = pedidos;
    aplicarBusca();
  }
}

let atualizandoPedidos = false;

// Temporizador próprio (e não o de atualização das telas), para continuar
// conferindo mesmo com a aba em segundo plano
async function ciclo() {
  if (atualizandoPedidos) return;

  atualizandoPedidos = true;
  try {
    await atualizarPedidos();
  } catch (erro) {
    // tenta de novo no próximo ciclo
  } finally {
    atualizandoPedidos = false;
  }
}

document.addEventListener("visibilitychange", () => {
  if (!document.hidden) {
    document.title = tituloOriginal;
    ciclo();
  }
});

/* ---------- Impressão automática dos novos pedidos ---------- */
const CHAVE_IMPRESSAO = "impressaoAutomatica"; // "ligada" quando ativa neste aparelho
const CHAVE_IMPRESSAO_DESDE = "impressaoAutomaticaDesde"; // quando a chave foi ligada
const CHAVE_IMPRESSOS = "pedidosImpressos"; // números dos pedidos que já saíram neste aparelho

const chaveImpressao = document.getElementById("chave-impressao");
const textoImpressao = document.getElementById("texto-impressao");
let imprimindoFila = false;

const esperar = (ms) => new Promise((resolver) => setTimeout(resolver, ms));

function impressaoAutomaticaLigada() {
  return localStorage.getItem(CHAVE_IMPRESSAO) === "ligada";
}

function lerImpressos() {
  try {
    return JSON.parse(localStorage.getItem(CHAVE_IMPRESSOS)) || [];
  } catch {
    return [];
  }
}

function marcarImpresso(numero) {
  const impressos = lerImpressos();
  if (!impressos.includes(numero)) impressos.push(numero);
  localStorage.setItem(CHAVE_IMPRESSOS, JSON.stringify(impressos.slice(-300)));
}

function mostrarEstadoImpressao() {
  const ligada = impressaoAutomaticaLigada();
  if (chaveImpressao) chaveImpressao.checked = ligada;

  if (textoImpressao) {
    textoImpressao.textContent = ligada
      ? "Ligada neste aparelho: cada novo pedido sai na impressora padrão. Deixe esta tela aberta."
      : "Desligada. Ligue só no aparelho que tem a impressora da loja (veja “Como configurar” abaixo).";
  }
}

// Pedidos de hoje, criados depois de a impressão ser ligada e que ainda não saíram
function pedidosParaImprimir(pedidos) {
  const desde = new Date(localStorage.getItem(CHAVE_IMPRESSAO_DESDE) || Date.now());
  const impressos = lerImpressos();

  return pedidos
    .filter((pedido) =>
      pedido.status !== "cancelado" &&
      dataISOLocal(pedido.data) === hojeISO() &&
      new Date(pedido.data) > desde &&
      !impressos.includes(pedido.numero)
    )
    .sort((a, b) => a.numero - b.numero);
}

async function verificarImpressao() {
  if (!impressaoAutomaticaLigada() || imprimindoFila) return;

  imprimindoFila = true;

  try {
    const pedidos = await listarPedidos();

    for (const pedido of pedidosParaImprimir(pedidos)) {
      marcarImpresso(pedido.numero); // marca antes, para não repetir se algo falhar no meio
      imprimirPedido(pedido);
      await esperar(1500); // dá tempo de uma comanda sair antes da próxima
    }
  } catch (erro) {
    // tenta de novo no próximo ciclo
  } finally {
    imprimindoFila = false;
  }
}

chaveImpressao?.addEventListener("change", () => {
  if (chaveImpressao.checked) {
    localStorage.setItem(CHAVE_IMPRESSAO, "ligada");
    localStorage.setItem(CHAVE_IMPRESSAO_DESDE, new Date().toISOString());
    mostrarToast("Impressão automática ligada: os próximos pedidos serão impressos.", "info");
  } else {
    localStorage.removeItem(CHAVE_IMPRESSAO);
    mostrarToast("Impressão automática desligada.", "info");
  }

  mostrarEstadoImpressao();
});

document.getElementById("btn-testar-impressao")?.addEventListener("click", () => {
  imprimirPedido({
    numero: 0,
    data: new Date().toISOString(),
    status: "recebido",
    cliente: { nome: "Cliente de teste", telefone: "(11) 91234-5678" },
    endereco: {
      cep: "12345678",
      rua: "Rua de Teste",
      numero: "123",
      complemento: "",
      bairro: "Centro",
      referencia: "",
      bairroConfirmado: true
    },
    pagamento: { forma: "pix", troco: "" },
    observacoes: "Esta é uma comanda de teste.",
    itens: [{ nome: "Brownie de teste", categoria: "Brownies", preco: 8, quantidade: 2 }],
    subtotal: 16,
    desconto: 0,
    taxaEntrega: 5,
    total: 21
  });
});

/* ---------- Início ---------- */
async function iniciar() {
  try {
    const config = await buscarAcompanhamento();
    acompanhamentoLigado = config.ligado;
  } catch (erro) {
    // sem conseguir consultar, mantém o padrão (ligado)
  }

  mostrarEstadoAcompanhamento();
  mostrarEstadoSom();
  mostrarEstadoImpressao();

  await carregarPedidos();

  // Avisos de chegada que já existiam não tocam de novo
  chegadasConhecidas = new Set(todosPedidos.filter((pedido) => pedido.chegouEm).map((pedido) => pedido.numero));

  setInterval(ciclo, 10000);
  setInterval(verificarImpressao, 10000);
  verificarImpressao();
}

campoBusca.addEventListener("input", aplicarBusca);
filtroStatus.addEventListener("change", aplicarBusca);
document.getElementById("btn-atualizar").addEventListener("click", carregarPedidos);

iniciar();