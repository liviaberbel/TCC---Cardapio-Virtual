const nomesPagamento = {
  pix: "Pix",
  debito: "Débito",
  credito: "Crédito",
  dinheiro: "Dinheiro"
};

function mostrarResumo(resumo) {
  document.getElementById("resumo-pedidos").textContent = resumo.pedidosHoje;
  document.getElementById("resumo-disponiveis").textContent = resumo.produtosDisponiveis;
  document.getElementById("resumo-esgotados").textContent = resumo.produtosEsgotados;
}

function mostrarUltimosPedidos(pedidos) {
  const corpo = document.getElementById("tabela-pedidos");
  corpo.innerHTML = "";

  document.getElementById("sem-pedidos").hidden = pedidos.length > 0;

  pedidos.forEach((pedido) => {
    const linha = document.createElement("tr");

    [
      `#${pedido.numero}`,
      pedido.cliente,
      nomesPagamento[pedido.pagamento] || pedido.pagamento,
      formatarPreco(pedido.total),
      pedido.horario
    ].forEach((texto) => {
      const celula = document.createElement("td");
      celula.textContent = texto;
      linha.appendChild(celula);
    });

    corpo.appendChild(linha);
  });
}

async function carregarPainel() {
  try {
    const resumo = await buscarResumoPainel();
    mostrarResumo(resumo);
    mostrarUltimosPedidos(resumo.ultimosPedidos);
  } catch (erro) {
    const aviso = document.getElementById("erro-painel");
    aviso.textContent = "Não foi possível carregar os dados do painel.";
    aviso.hidden = false;
  }
}

carregarPainel();

/* ---------- Funcionamento de hoje ---------- */
const formFuncionamento = document.getElementById("form-funcionamento");
const camposFuncionamento = formFuncionamento.elements;
const erroFuncionamento = document.getElementById("erro-funcionamento");
const avisoFuncionamento = document.getElementById("aviso-funcionamento");

function mostrarSituacaoLoja(funcionamento) {
  const situacao = situacaoDaLoja(funcionamento);

  const selo = document.getElementById("situacao-loja");
  selo.textContent = situacao.aberta
    ? "Recebendo pedidos"
    : situacao.estado === "pausada" ? "Pedidos pausados" : "Sem receber pedidos";
  selo.className = `selo ${situacao.aberta ? "selo--disponivel" : "selo--esgotado"}`;

  document.getElementById("mensagem-situacao").textContent = situacao.mensagem;

  mostrarPausa(situacao);
}

// Quando a loja não funciona hoje, os campos de horário ficam desabilitados
function alternarCampos() {
  const aberta = camposFuncionamento.aberta.checked;
  ["abertura", "fechamento", "entregaMin", "entregaMax"].forEach((nome) => {
    camposFuncionamento[nome].disabled = !aberta;
  });
}

async function carregarFuncionamento() {
  let funcionamento = null;

  try {
    funcionamento = await buscarFuncionamento();
  } catch (erro) {
    // sem dados, o formulário começa com os valores padrão
  }

  // Sugere os últimos valores salvos (mesmo de outro dia) para facilitar
  camposFuncionamento.abertura.value = funcionamento?.abertura || "14:00";
  camposFuncionamento.fechamento.value = funcionamento?.fechamento || "22:00";
  camposFuncionamento.entregaMin.value = funcionamento?.entregaMin ?? "";
  camposFuncionamento.entregaMax.value = funcionamento?.entregaMax ?? "";
  camposFuncionamento.aberta.checked = funcionamento ? funcionamento.aberta : true;

  alternarCampos();
  mostrarSituacaoLoja(funcionamento);
}

camposFuncionamento.aberta.addEventListener("change", alternarCampos);

formFuncionamento.addEventListener("submit", async (evento) => {
  evento.preventDefault();

  const dados = {
    aberta: camposFuncionamento.aberta.checked,
    abertura: camposFuncionamento.abertura.value,
    fechamento: camposFuncionamento.fechamento.value,
    entregaMin: Number.parseInt(camposFuncionamento.entregaMin.value, 10),
    entregaMax: Number.parseInt(camposFuncionamento.entregaMax.value, 10)
  };

  if (dados.aberta && dados.fechamento <= dados.abertura) {
    mostrarToast("O horário de fechamento precisa ser depois do de abertura.", "erro");
    return;
  }

  if (dados.aberta && dados.entregaMax < dados.entregaMin) {
    mostrarToast("O tempo máximo de entrega não pode ser menor que o mínimo.", "erro");
    return;
  }

  try {
    const salvo = await salvarFuncionamento(dados);
    mostrarSituacaoLoja(salvo);
    mostrarToast("Funcionamento de hoje salvo.", "sucesso");
  } catch (erro) {
    mostrarToast(erro.message, "erro");
  }
});

carregarFuncionamento();

// A cada minuto, confere se a loja já abriu ou fechou
setInterval(() => {
  buscarFuncionamento().then(mostrarSituacaoLoja).catch(() => {});
}, 60000);

/* ---------- Aviso de validade ---------- */
async function carregarAvisosDeValidade() {
  try {
    const produtos = await listarProdutos();
    const lista = document.getElementById("lista-validade");
    lista.innerHTML = "";

    // Só interessam os produtos que ainda têm estoque
    const alertas = produtos
      .filter((produto) => produto.quantidade > 0)
      .map((produto) => ({ produto, situacao: situacaoDaValidade(produto.validade) }))
      .filter(({ situacao }) => situacao && ["vencido", "hoje"].includes(situacao.estado))
      .sort((a, b) => (a.situacao.estado === "vencido" ? -1 : 1) - (b.situacao.estado === "vencido" ? -1 : 1));

    alertas.forEach(({ produto, situacao }) => {
      const item = document.createElement("li");

      const link = document.createElement("a");
      link.href = `produto-form.html?id=${produto.id}`;
      link.textContent = produto.nome;

      const texto = document.createElement("span");
      texto.textContent = situacao.texto;

      item.append(link, texto);
      lista.appendChild(item);
    });

    document.getElementById("aviso-validade").hidden = alertas.length === 0;
  } catch (erro) {
    // sem a lista de produtos, o aviso simplesmente não aparece
  }
}

carregarAvisosDeValidade();

/* ---------- Atualização automática ---------- */
async function atualizarPainel() {
  const resumo = await buscarResumoPainel();

  if (dadosMudaram("painel", resumo)) {
    mostrarResumo(resumo);
    mostrarUltimosPedidos(resumo.ultimosPedidos);
  }

  // O aviso de validade depende da data de hoje, então é conferido sempre
  await carregarAvisosDeValidade();
}

atualizarPeriodicamente(atualizarPainel, 15);

/* ---------- Pausar atendimentos ---------- */
function mostrarPausa(situacao) {
  const pausada = situacao.estado === "pausada";
  const podePausar = situacao.aberta;

  const selo = document.getElementById("situacao-pausa");
  selo.textContent = pausada ? "Pausado" : situacao.aberta ? "Atendendo" : "Loja fechada";
  selo.className = `selo ${pausada ? "selo--esgotado" : situacao.aberta ? "selo--disponivel" : "selo--esgotado"}`;

  document.getElementById("pausa-opcoes").hidden = !podePausar;
  document.getElementById("btn-retomar").hidden = !pausada;

  const texto = document.getElementById("texto-pausa-atual");
  if (pausada) {
    texto.textContent = `Os clientes estão vendo: “${situacao.mensagem}”`;
    texto.hidden = false;
  } else if (!situacao.aberta) {
    texto.textContent = "A pausa só pode ser usada com a loja aberta.";
    texto.hidden = false;
  } else {
    texto.hidden = true;
  }
}

document.querySelectorAll("[data-minutos]").forEach((botao) => {
  botao.addEventListener("click", async () => {
    const minutos = Number(botao.dataset.minutos) || null; // 0 = até retomar

    try {
      const salvo = await pausarAtendimentos({
        minutos,
        mensagem: document.getElementById("mensagem-pausa").value
      });
      mostrarSituacaoLoja(salvo);
      mostrarToast("Pedidos pausados. Os clientes já veem o aviso.", "info");
    } catch (erro) {
      mostrarToast(erro.message, "erro");
    }
  });
});

document.getElementById("btn-retomar").addEventListener("click", async () => {
  try {
    const salvo = await retomarAtendimentos();
    mostrarSituacaoLoja(salvo);
    mostrarToast("Pedidos retomados!", "sucesso");
  } catch (erro) {
    mostrarToast(erro.message, "erro");
  }
});