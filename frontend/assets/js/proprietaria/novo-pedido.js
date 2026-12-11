const dialogoNovo = document.getElementById("novo-pedido");
const formNovo = document.getElementById("form-novo-pedido");
const buscaNovo = document.getElementById("np-busca");
const listaProdutosNovo = document.getElementById("np-produtos");
const campoBairroNovo = document.getElementById("np-bairro");
const blocoEntregaNovo = document.getElementById("np-entrega");
const opcaoRetiradaNovo = document.getElementById("np-opcao-retirada");
const textoRetiradaNovo = document.getElementById("np-retirada");
const campoTrocoNovo = document.getElementById("np-campo-troco");
const campoCupomNovo = document.getElementById("np-cupom");
const botaoCupomNovo = document.getElementById("np-btn-cupom");
const textoCupomNovo = document.getElementById("np-texto-cupom");
const botaoRegistrar = document.getElementById("np-registrar");

let produtosNovo = [];
let bairrosNovo = [];
let retiradaNovo = { aceita: false, endereco: "", observacao: "" };
let quantidadesNovo = new Map(); // id do produto -> quantidade escolhida
let cupomNovo = null; // { codigo, percentual } ou null

function tipoNovo() {
  return formNovo.tipo.value === "retirada" ? "retirada" : "entrega";
}

function bairroNovo() {
  return bairrosNovo.find((bairro) => String(bairro.id) === campoBairroNovo.value) || null;
}

/* ---------- Resumo ---------- */
function calcularNovo() {
  const itens = produtosNovo
    .filter((produto) => (quantidadesNovo.get(produto.id) || 0) > 0)
    .map((produto) => ({ produto, quantidade: quantidadesNovo.get(produto.id) }));

  const arredondar = (valor) => Math.round(valor * 100) / 100;
  const subtotal = arredondar(itens.reduce((soma, item) => soma + item.produto.preco * item.quantidade, 0));
  const desconto = cupomNovo ? calcularDesconto(subtotal, cupomNovo.percentual) : 0;

  const bairro = bairroNovo();
  const taxa = tipoNovo() === "retirada" ? 0 : (bairro ? bairro.taxa : 0);

  return { itens, subtotal, desconto, taxa, total: arredondar(subtotal - desconto + taxa) };
}

function atualizarResumoNovo() {
  const { itens, subtotal, desconto, taxa, total } = calcularNovo();
  const unidades = itens.reduce((soma, item) => soma + item.quantidade, 0);

  document.getElementById("np-qtd-itens").textContent =
    unidades === 0 ? "Nenhum item" : unidades === 1 ? "1 item" : `${unidades} itens`;
  document.getElementById("np-subtotal").textContent = formatarPreco(subtotal);

  document.getElementById("np-linha-desconto").hidden = !cupomNovo;
  document.getElementById("np-desconto").textContent = cupomNovo ? `− ${formatarPreco(desconto)}` : "";

  document.getElementById("np-taxa").textContent = taxa > 0 ? formatarPreco(taxa) : "Grátis";
  document.getElementById("np-total").textContent = formatarPreco(total);
}

/* ---------- Produtos ---------- */
function definirQuantidade(produto, valor, campo, item) {
  const numero = Math.max(0, Math.min(produto.quantidade, Number.parseInt(valor, 10) || 0));

  if (numero > 0) quantidadesNovo.set(produto.id, numero);
  else quantidadesNovo.delete(produto.id);

  campo.value = numero;
  item.classList.toggle("np-produto--escolhido", numero > 0);
  atualizarResumoNovo();
}

function criarLinhaProduto(produto) {
  const item = document.createElement("li");
  item.className = "np-produto";
  item.dataset.nome = normalizarTexto(produto.nome);

  const esgotado = produto.quantidade <= 0;

  const info = document.createElement("div");
  info.className = "np-produto__info";

  const nome = document.createElement("strong");
  nome.textContent = produto.nome;

  const detalhe = document.createElement("span");
  detalhe.textContent = `${formatarPreco(produto.preco)} · ${esgotado ? "Esgotado" : `Restam ${produto.quantidade}`}`;

  info.append(nome, detalhe);

  const controle = document.createElement("div");
  controle.className = "np-quantidade";

  const menos = document.createElement("button");
  menos.type = "button";
  menos.className = "botao-icone";
  menos.setAttribute("aria-label", `Menos um ${produto.nome}`);
  menos.innerHTML = `<i class="bi bi-dash-lg"></i>`;

  const campo = document.createElement("input");
  campo.type = "number";
  campo.min = "0";
  campo.max = String(produto.quantidade);
  campo.value = "0";
  campo.setAttribute("aria-label", `Quantidade de ${produto.nome}`);

  const mais = document.createElement("button");
  mais.type = "button";
  mais.className = "botao-icone";
  mais.setAttribute("aria-label", `Mais um ${produto.nome}`);
  mais.innerHTML = `<i class="bi bi-plus-lg"></i>`;

  if (esgotado) {
    menos.disabled = true;
    mais.disabled = true;
    campo.disabled = true;
  }

  menos.addEventListener("click", () => definirQuantidade(produto, Number(campo.value) - 1, campo, item));
  mais.addEventListener("click", () => definirQuantidade(produto, Number(campo.value) + 1, campo, item));
  campo.addEventListener("change", () => definirQuantidade(produto, campo.value, campo, item));

  controle.append(menos, campo, mais);
  item.append(info, controle);
  return item;
}

function filtrarProdutosNovo() {
  const termo = normalizarTexto(buscaNovo.value);

  [...listaProdutosNovo.children].forEach((item) => {
    item.hidden = Boolean(termo) && !item.dataset.nome.includes(termo);
  });
}

/* ---------- Entrega ou retirada ---------- */
function aplicarTipoNovo() {
  const retirando = tipoNovo() === "retirada";

  blocoEntregaNovo.disabled = retirando;
  blocoEntregaNovo.hidden = retirando;

  textoRetiradaNovo.hidden = !retirando;
  if (retirando) {
    textoRetiradaNovo.textContent =
      `O cliente retira na loja: ${retiradaNovo.endereco}. Não há taxa de entrega.`;
  }

  atualizarResumoNovo();
}

/* ---------- Cupom ---------- */
function limparCupomNovo() {
  cupomNovo = null;
  campoCupomNovo.value = "";
  campoCupomNovo.disabled = false;
  botaoCupomNovo.textContent = "Aplicar";
  textoCupomNovo.hidden = true;
}

botaoCupomNovo.addEventListener("click", async () => {
  if (cupomNovo) {
    limparCupomNovo();
    atualizarResumoNovo();
    return;
  }

  const codigo = campoCupomNovo.value.trim();
  if (!codigo) return;

  try {
    const valido = await conferirCupom(codigo);
    cupomNovo = { codigo: valido.codigo, percentual: valido.percentual };

    campoCupomNovo.value = valido.codigo;
    campoCupomNovo.disabled = true;
    botaoCupomNovo.textContent = "Remover";
    textoCupomNovo.textContent = `Cupom ${valido.codigo}: ${valido.percentual}% de desconto nos produtos.`;
    textoCupomNovo.hidden = false;
    atualizarResumoNovo();
  } catch (erro) {
    mostrarToast(erro.message, "erro");
  }
});

// Enter nesses campos não deve enviar o pedido sem querer
campoCupomNovo.addEventListener("keydown", (evento) => {
  if (evento.key === "Enter") {
    evento.preventDefault();
    botaoCupomNovo.click();
  }
});

buscaNovo.addEventListener("keydown", (evento) => {
  if (evento.key === "Enter") evento.preventDefault();
});

/* ---------- Abrir e fechar ---------- */
async function abrirNovoPedido() {
  try {
    [produtosNovo, bairrosNovo] = await Promise.all([listarProdutos(), listarBairros()]);
  } catch (erro) {
    mostrarToast(erro.message, "erro");
    return;
  }

  try {
    retiradaNovo = await buscarRetirada();
  } catch (erro) {
    retiradaNovo = { aceita: false, endereco: "", observacao: "" };
  }
  if (!retiradaNovo.endereco) retiradaNovo.aceita = false;

  formNovo.reset();
  quantidadesNovo = new Map();
  limparCupomNovo();
  campoTrocoNovo.hidden = true;
  opcaoRetiradaNovo.hidden = !retiradaNovo.aceita;

  // Bairros
  campoBairroNovo.innerHTML = `<option value="">Escolha o bairro</option>`;
  [...bairrosNovo]
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))
    .forEach((bairro) => {
      const opcao = document.createElement("option");
      opcao.value = bairro.id;
      opcao.textContent = `${bairro.nome} (${bairro.taxa > 0 ? formatarPreco(bairro.taxa) : "entrega grátis"})`;
      campoBairroNovo.appendChild(opcao);
    });

  // Produtos
  listaProdutosNovo.innerHTML = "";
  [...produtosNovo]
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))
    .forEach((produto) => listaProdutosNovo.appendChild(criarLinhaProduto(produto)));

  aplicarTipoNovo();
  dialogoNovo.showModal();
}

document.getElementById("btn-novo-pedido").addEventListener("click", abrirNovoPedido);
document.getElementById("fechar-novo-pedido").addEventListener("click", () => dialogoNovo.close());
document.getElementById("np-cancelar").addEventListener("click", () => dialogoNovo.close());

document.getElementById("np-telefone").addEventListener("input", (evento) => {
  evento.target.value = formatarTelefone(evento.target.value);
});

buscaNovo.addEventListener("input", filtrarProdutosNovo);

formNovo.addEventListener("change", (evento) => {
  campoTrocoNovo.hidden = formNovo.pagamento.value !== "dinheiro";

  if (evento.target.name === "tipo") aplicarTipoNovo();
  if (evento.target === campoBairroNovo) atualizarResumoNovo();
});

/* ---------- Registrar ---------- */
formNovo.addEventListener("submit", async (evento) => {
  evento.preventDefault();

  const { itens } = calcularNovo();
  if (itens.length === 0) {
    mostrarToast("Escolha pelo menos um produto.", "erro");
    return;
  }

  const tipo = tipoNovo();
  const dados = new FormData(formNovo);
  const forma = dados.get("pagamento");

  const pedido = {
    canal: dados.get("canal"),
    tipo,
    cliente: { nome: dados.get("nome").trim(), telefone: dados.get("telefone") },
    cupom: cupomNovo ? cupomNovo.codigo : null,
    pagamento: { forma, troco: forma === "dinheiro" ? (dados.get("troco") || "").trim() : "" },
    observacoes: (dados.get("observacoes") || "").trim(),
    itens: itens.map(({ produto, quantidade }) => ({ produtoId: produto.id, quantidade }))
  };

  if (tipo === "entrega") {
    const bairro = bairroNovo();
    if (!bairro) {
      mostrarToast("Escolha o bairro da entrega.", "erro");
      return;
    }

    pedido.bairroId = bairro.id;
    pedido.endereco = {
      cep: (dados.get("cep") || "").replace(/\D/g, ""),
      rua: dados.get("rua").trim(),
      numero: dados.get("numero").trim(),
      complemento: (dados.get("complemento") || "").trim(),
      referencia: (dados.get("referencia") || "").trim()
    };
  }

  botaoRegistrar.disabled = true;

  try {
    const resposta = await criarPedidoDaLoja(pedido);

    dialogoNovo.close();
    await carregarPedidos(); // já marca o pedido como conhecido: sem alarme de "novo pedido"
    mostrarToast(`Pedido #${resposta.numero} registrado.`, "sucesso");
  } catch (erro) {
    mostrarToast(erro instanceof TypeError
      ? "Não foi possível conectar ao servidor. Tente novamente."
      : erro.message, "erro");
  } finally {
    botaoRegistrar.disabled = false;
  }
});