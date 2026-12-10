const formulario = document.getElementById("form-acompanhar");
const campoTelefone = document.getElementById("telefone");
const campoNome = document.getElementById("nome");
const campoNumero = document.getElementById("numero");
const campoData = document.getElementById("data");
const campoLembrar = document.getElementById("lembrar");
const botaoTrocar = document.getElementById("btn-trocar-telefone");
const caixaErro = document.getElementById("erro-acompanhar");
const secaoLista = document.getElementById("lista-pedidos");
const listaCartoes = document.getElementById("cartoes-pedidos");
const resultado = document.getElementById("resultado");
const botaoVoltar = document.getElementById("btn-voltar-lista");

const CHAVE_TELEFONE = "telefoneAcompanhamento";
const CHAVE_NOME = "nomeAcompanhamento";

const ETAPAS_ENTREGA = [
  { status: "recebido", icone: "bi-receipt" },
  { status: "preparo", icone: "bi-box-seam" },
  { status: "entrega", icone: "bi-bicycle" },
  { status: "entregue", icone: "bi-house-check" }
];

const ETAPAS_RETIRADA = [
  { status: "recebido", icone: "bi-receipt" },
  { status: "preparo", icone: "bi-box-seam" },
  { status: "pronto", icone: "bi-bag-check" },
  { status: "entregue", icone: "bi-shop" }
];

let ultimaConsulta = null; // última consulta que deu certo (usada na atualização automática)
let pedidosAtuais = [];
let acompanhamentoAtivo = true;
let retiradaDaLoja = null; // endereço da loja, quando há pedidos de retirada
let numeroAberto = null; // pedido que está aberto em detalhes (ou null, se a lista é que aparece)

function mostrarErro(texto) {
  caixaErro.textContent = texto;
  caixaErro.hidden = false;
}

function limparTela() {
  secaoLista.hidden = true;
  resultado.hidden = true;
}

function temDadosSalvos() {
  return Boolean(localStorage.getItem(CHAVE_TELEFONE) && localStorage.getItem(CHAVE_NOME));
}

// "Hoje às 15:42", "Ontem às 19:10" ou "12/11 às 14:03"
function descreverDataPedido(dataIso) {
  const dia = dataISOLocal(dataIso);
  const hora = new Date(dataIso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });

  if (dia === hojeISO()) return `Hoje às ${hora}`;
  if (dia === dataISOLocal(Date.now() - 86400000)) return `Ontem às ${hora}`;
  return `${formatarDataCurta(dia).slice(0, 5)} às ${hora}`;
}

/* ---------- Detalhe de um pedido ---------- */
function desenharEtapas(status, tipo) {
  const lista = document.getElementById("etapas");
  lista.innerHTML = "";

  const etapas = tipo === "retirada" ? ETAPAS_RETIRADA : ETAPAS_ENTREGA;
  const atual = etapas.findIndex((etapa) => etapa.status === status);
  const finalizado = status === "entregue";

  etapas.forEach((etapa, indice) => {
    const item = document.createElement("li");
    item.className = "etapa";
    if (finalizado || indice < atual) item.classList.add("etapa--concluida");
    else if (indice === atual) item.classList.add("etapa--atual");

    item.innerHTML = `<span class="etapa__icone"><i class="bi ${etapa.icone}"></i></span>
                      <span class="etapa__nome"></span>`;
    item.querySelector(".etapa__nome").textContent = textoDoStatus(etapa.status, tipo);
    lista.appendChild(item);
  });
}

function mostrarDetalhe(pedido) {
  const retirando = pedido.tipo === "retirada";

  document.getElementById("res-titulo").textContent = `Pedido #${pedido.numero}`;
  document.getElementById("res-status").replaceChildren(criarSeloStatus(pedido.status, pedido.tipo));
  document.getElementById("res-data").textContent = `Feito em ${formatarDataHora(pedido.data)}`;

  // Previsão: só enquanto o pedido ainda está sendo preparado
  const previsao = document.getElementById("res-previsao");
  const aguardando = ["recebido", "preparo", "entrega"].includes(pedido.status);
  if (aguardando && pedido.previsaoEntrega) {
    previsao.textContent = retirando
      ? `Pronto para retirada em ${pedido.previsaoEntrega}`
      : `Previsão de entrega: ${pedido.previsaoEntrega}`;
    previsao.hidden = false;
  } else {
    previsao.hidden = true;
  }

  // Endereço da loja, para quem vai retirar
  const blocoRetirada = document.getElementById("res-retirada");
  const mostrarRetirada = retirando && retiradaDaLoja && ["recebido", "preparo", "pronto"].includes(pedido.status);
  blocoRetirada.hidden = !mostrarRetirada;

  if (mostrarRetirada) {
    document.getElementById("res-retirada-endereco").textContent = retiradaDaLoja.endereco;

    const obs = document.getElementById("res-retirada-obs");
    obs.textContent = retiradaDaLoja.observacao || "";
        obs.hidden = !retiradaDaLoja.observacao;

    mostrarEstadoChegada(pedido);
  }

  // Mensagem que aparece no lugar da linha do tempo (ou junto dela), quando for o caso
  let mensagem = "";
  let ocultarEtapas = true;

  if (pedido.status === "cancelado") {
    mensagem = "Este pedido foi cancelado. Se tiver dúvidas, fale com a loja pelo WhatsApp.";
  } else if (pedido.status === "finalizado") {
    mensagem = "Este pedido foi finalizado. Se tiver dúvidas sobre ele, fale com a loja pelo WhatsApp.";
  } else if (pedido.status === "recebido" && !acompanhamentoAtivo) {
    mensagem = "Pedido recebido pela loja! Hoje a loja não está informando as etapas do pedido. Se tiver dúvidas, fale com a loja pelo WhatsApp.";
  } else {
    ocultarEtapas = false;

    if (!acompanhamentoAtivo && ["preparo", "entrega", "pronto"].includes(pedido.status)) {
      mensagem = "Hoje a loja não está atualizando o andamento dos pedidos. Esta é a última informação disponível. Em caso de dúvida, fale com a loja pelo WhatsApp.";
    } else if (pedido.status === "pronto") {
      mensagem = "Seu pedido está pronto! Pode vir buscá-lo na loja.";
    }
  }

  const aviso = document.getElementById("aviso-cancelado");
  aviso.textContent = mensagem;
  aviso.hidden = !mensagem;

  document.getElementById("etapas").hidden = ocultarEtapas;
  if (!ocultarEtapas) desenharEtapas(pedido.status, pedido.tipo);

  const lista = document.getElementById("res-itens");
  lista.innerHTML = "";
  pedido.itens.forEach((item) => {
    const linha = document.createElement("li");
    const nome = document.createElement("span");
    const valor = document.createElement("span");
    nome.textContent = `${item.quantidade}x ${item.nome}`;
    valor.textContent = formatarPreco(item.preco * item.quantidade);
    linha.append(nome, valor);
    lista.appendChild(linha);
  });

  const temDesconto = pedido.desconto > 0;
  document.getElementById("res-linha-desconto").hidden = !temDesconto;
  document.getElementById("res-desconto").textContent = temDesconto ? `− ${formatarPreco(pedido.desconto)}` : "";

  document.getElementById("res-linha-taxa").hidden = retirando || pedido.taxaEntrega === undefined;
  document.getElementById("res-taxa").textContent =
    pedido.taxaEntrega > 0 ? formatarPreco(pedido.taxaEntrega) : "Grátis";

  document.getElementById("res-total").textContent = formatarPreco(pedido.total);

  const texto = encodeURIComponent(`Olá! Quero falar sobre o pedido nº ${pedido.numero}.`);
  document.getElementById("btn-whatsapp").href = `https://wa.me/${CONFIG.loja.whatsapp}?text=${texto}`;

  resultado.hidden = false;
}

/* ---------- Lista de pedidos ---------- */
function desenharLista() {
  listaCartoes.innerHTML = "";

  pedidosAtuais.forEach((pedido) => {
    const item = document.createElement("li");

    const botao = document.createElement("button");
    botao.type = "button";
    botao.className = "cartao-pedido";

    const info = document.createElement("span");
    info.className = "cartao-pedido__info";

    const numero = document.createElement("strong");
    numero.textContent = `Pedido #${pedido.numero}`;

    const data = document.createElement("span");
    data.textContent = descreverDataPedido(pedido.data);

    info.append(numero, data);

    const lado = document.createElement("span");
    lado.className = "cartao-pedido__lado";

    const total = document.createElement("strong");
    total.textContent = formatarPreco(pedido.total);

    lado.append(criarSeloStatus(pedido.status, pedido.tipo), total);
    botao.append(info, lado);

    botao.addEventListener("click", () => {
      numeroAberto = pedido.numero;
      renderizar();
      resultado.scrollIntoView({ behavior: "smooth", block: "start" });
    });

    item.appendChild(botao);
    listaCartoes.appendChild(item);
  });

  secaoLista.hidden = false;
}

// Decide o que aparece: a lista, o detalhe de um pedido ou o aviso de que não há pedidos
function renderizar() {
  caixaErro.hidden = true;

  if (pedidosAtuais.length === 0) {
    limparTela();
    mostrarErro("Não encontramos pedidos recentes para esse telefone e nome. Confira os dados e, se o pedido é mais antigo, informe a data dele em “Procurar um pedido específico”.");
    return;
  }

  const unico = pedidosAtuais.length === 1;
  const aberto = pedidosAtuais.find((pedido) => pedido.numero === numeroAberto);

  if (aberto || unico) {
    const pedido = aberto || pedidosAtuais[0];
    numeroAberto = pedido.numero;

    secaoLista.hidden = true;
    botaoVoltar.hidden = unico;
    mostrarDetalhe(pedido);
  } else {
    numeroAberto = null;
    resultado.hidden = true;
    desenharLista();
  }
}

/* ---------- Consulta ---------- */
async function consultar(parametros, silencioso = false) {
  try {
    const resposta = await consultarPedidos(parametros);

    ultimaConsulta = parametros;
    pedidosAtuais = resposta.pedidos || [];
    acompanhamentoAtivo = resposta.acompanhamentoAtivo !== false;
    retiradaDaLoja = resposta.retirada || null;

    if (campoLembrar.checked) {
      localStorage.setItem(CHAVE_TELEFONE, parametros.telefone);
      localStorage.setItem(CHAVE_NOME, parametros.nome);
    }
    botaoTrocar.hidden = !temDadosSalvos();

    renderizar();
  } catch (erro) {
    if (silencioso) return;

    ultimaConsulta = null;
    pedidosAtuais = [];
    limparTela();
    mostrarErro(erro instanceof TypeError
      ? "Não foi possível conectar ao servidor. Tente novamente."
      : erro.message);
  }
}

campoTelefone.addEventListener("input", () => {
  campoTelefone.value = formatarTelefone(campoTelefone.value);
});

formulario.addEventListener("submit", (evento) => {
  evento.preventDefault();
  numeroAberto = null;

  consultar({
    telefone: campoTelefone.value,
    nome: campoNome.value.trim(),
    numero: campoNumero.value ? Number.parseInt(campoNumero.value, 10) : null,
    data: campoData.value || null
  });
});

botaoVoltar.addEventListener("click", () => {
  numeroAberto = null;
  renderizar();
});

// Esquece o telefone e o nome deste aparelho (útil em aparelho compartilhado)
botaoTrocar.addEventListener("click", () => {
  localStorage.removeItem(CHAVE_TELEFONE);
  localStorage.removeItem(CHAVE_NOME);

  ultimaConsulta = null;
  pedidosAtuais = [];
  numeroAberto = null;

  formulario.reset();
  limparTela();
  caixaErro.hidden = true;
  botaoTrocar.hidden = true;
  campoTelefone.focus();
});

/* ---------- Estou no local (retirada) ---------- */
const botaoChegada = document.getElementById("btn-estou-no-local");
const textoChegada = document.getElementById("res-chegada");

function horaDaChegada(iso) {
  return new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}

// Mostra o botão ou, se o cliente já avisou, a confirmação
function mostrarEstadoChegada(pedido) {
  const jaAvisou = Boolean(pedido.chegouEm);

  botaoChegada.hidden = jaAvisou;
  botaoChegada.disabled = false;
  textoChegada.hidden = !jaAvisou;

  if (jaAvisou) {
    textoChegada.textContent =
      `Você avisou a loja às ${horaDaChegada(pedido.chegouEm)}. Aguarde um instante que já vamos atender você.`;
  }
}

botaoChegada.addEventListener("click", async () => {
  const pedido = pedidosAtuais.find((p) => p.numero === numeroAberto);
  if (!pedido || !ultimaConsulta) return;

  if (!confirm("Avisar a loja que você já chegou para retirar o pedido?")) return;

  botaoChegada.disabled = true;

  try {
    const resposta = await avisarChegada({
      numero: pedido.numero,
      telefone: ultimaConsulta.telefone,
      nome: ultimaConsulta.nome
    });

    pedido.chegouEm = resposta.chegouEm;
    mostrarEstadoChegada(pedido);
    mostrarToast("Avisamos a loja que você chegou!", "sucesso");
  } catch (erro) {
    botaoChegada.disabled = false;
    mostrarToast(erro instanceof TypeError
      ? "Não foi possível conectar ao servidor. Tente novamente."
      : erro.message, "erro");
  }
});

/* ---------- Início ---------- */
const parametrosDaUrl = new URLSearchParams(window.location.search);
const numeroDaUrl = parametrosDaUrl.has("numero") ? Number.parseInt(parametrosDaUrl.get("numero"), 10) : null;
const ultimoPedido = JSON.parse(sessionStorage.getItem("ultimoPedido") || "null");
const telefoneSalvo = localStorage.getItem(CHAVE_TELEFONE);
const nomeSalvo = localStorage.getItem(CHAVE_NOME);

botaoTrocar.hidden = !temDadosSalvos();

if (numeroDaUrl && ultimoPedido && ultimoPedido.telefone && ultimoPedido.nome && ultimoPedido.numero === numeroDaUrl) {
  // Quem acabou de fazer o pedido vê o andamento dele logo, sem digitar nada
  campoTelefone.value = ultimoPedido.telefone;
  campoNome.value = ultimoPedido.nome;
  numeroAberto = numeroDaUrl;
  consultar({ telefone: ultimoPedido.telefone, nome: ultimoPedido.nome, numero: numeroDaUrl, data: null });
} else if (telefoneSalvo && nomeSalvo) {
  // Quem voltou ao site vê a lista dos pedidos recentes do telefone e nome lembrados
  campoTelefone.value = formatarTelefone(telefoneSalvo);
  campoNome.value = nomeSalvo;
  consultar({ telefone: telefoneSalvo, nome: nomeSalvo, numero: null, data: null });
}

// Atualiza sozinho a cada 30 segundos, para o cliente ver a mudança de status
atualizarPeriodicamente(() => (ultimaConsulta ? consultar(ultimaConsulta, true) : Promise.resolve()), 30);