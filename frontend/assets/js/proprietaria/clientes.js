const corpoTabela = document.getElementById("tabela-clientes");
const semClientes = document.getElementById("sem-clientes");
const campoBusca = document.getElementById("busca-clientes");
const seletorOrdem = document.getElementById("ordenar-clientes");
const dialogo = document.getElementById("detalhes-cliente");
const tituloCliente = document.getElementById("titulo-cliente");
const corpoCliente = document.getElementById("corpo-cliente");

let todosClientes = [];

/* ---------- Tabela ---------- */
function criarLinha(cliente) {
  const linha = document.createElement("tr");

  const celulaNome = document.createElement("td");
  const nome = document.createElement("strong");
  nome.textContent = cliente.nome;

  const telefone = document.createElement("span");
  telefone.className = "cliente-telefone";
  telefone.textContent = cliente.telefone;

  const recorrente = cliente.pedidos >= 2;
  const selo = document.createElement("span");
  selo.className = `selo cliente-selo ${recorrente ? "selo--disponivel" : "selo--recebido"}`;
  selo.textContent = recorrente ? "Recorrente" : "Novo";

  celulaNome.append(nome, telefone, selo);
  linha.appendChild(celulaNome);

  [
    cliente.pedidos,
    formatarPreco(cliente.totalGasto),
    formatarPreco(cliente.ticketMedio),
    formatarDataHora(cliente.ultimoPedido)
  ].forEach((texto) => {
    const celula = document.createElement("td");
    celula.textContent = texto;
    linha.appendChild(celula);
  });

  const celulaAcoes = document.createElement("td");
  const ver = document.createElement("button");
  ver.type = "button";
  ver.className = "botao botao--contorno botao--pequeno";
  ver.textContent = "Ver";
  ver.addEventListener("click", () => abrirCliente(cliente.id));
  celulaAcoes.appendChild(ver);
  linha.appendChild(celulaAcoes);

  return linha;
}

function aplicarBusca() {
  const termo = normalizarTexto(campoBusca.value);
  const digitos = campoBusca.value.replace(/\D/g, "");

  const filtrados = todosClientes.filter((cliente) => {
    if (!termo) return true;

    const porNome = normalizarTexto(cliente.nome).includes(termo);
    const porTelefone = digitos.length > 0 && cliente.id.includes(digitos);
    return porNome || porTelefone;
  });

  const ordem = seletorOrdem.value;
  filtrados.sort((a, b) => {
    if (ordem === "pedidos") return b.pedidos - a.pedidos;
    if (ordem === "gasto") return b.totalGasto - a.totalGasto;
    return new Date(b.ultimoPedido) - new Date(a.ultimoPedido);
  });

  corpoTabela.innerHTML = "";
  filtrados.forEach((cliente) => corpoTabela.appendChild(criarLinha(cliente)));

  semClientes.textContent = campoBusca.value.trim()
    ? "Nenhum cliente encontrado para essa busca."
    : "Ainda não há clientes: eles aparecem aqui depois do primeiro pedido.";
  semClientes.hidden = filtrados.length > 0;
}

async function carregarClientes() {
  try {
    todosClientes = await listarClientes();
    aplicarBusca();
  } catch (erro) {
    mostrarToast(erro.message, "erro");
  }
}

/* ---------- Ficha do cliente ---------- */
function criarBloco(titulo) {
  const bloco = document.createElement("section");
  bloco.className = "detalhe";

  const cabecalho = document.createElement("h3");
  cabecalho.textContent = titulo;
  bloco.appendChild(cabecalho);

  return bloco;
}

function criarLinhaDupla(esquerda, direita) {
  const linha = document.createElement("div");
  linha.className = "detalhe-linha";

  const a = document.createElement("span");
  const b = document.createElement("span");
  a.textContent = esquerda;
  b.textContent = direita;

  linha.append(a, b);
  return linha;
}

async function abrirCliente(id) {
  try {
    const cliente = await buscarCliente(id);

    tituloCliente.textContent = cliente.nome;
    corpoCliente.innerHTML = "";

    // Contato
    const contato = criarBloco("Contato");
    const telefone = document.createElement("p");
    telefone.textContent = cliente.telefone;

    const whatsapp = document.createElement("a");
    whatsapp.className = "botao botao--secundario";
    whatsapp.target = "_blank";
    whatsapp.rel = "noopener";
    whatsapp.href = `https://wa.me/55${cliente.id}`;
    whatsapp.innerHTML = `<i class="bi bi-whatsapp"></i> Chamar no WhatsApp`;

    contato.append(telefone, whatsapp);

    // Resumo
    const resumo = criarBloco("Resumo");
    resumo.append(
      criarLinhaDupla("Pedidos (sem cancelados)", String(cliente.pedidos)),
      criarLinhaDupla("Total gasto", formatarPreco(cliente.totalGasto)),
      criarLinhaDupla("Ticket médio", formatarPreco(cliente.ticketMedio)),
      criarLinhaDupla("Primeiro pedido", formatarDataHora(cliente.primeiroPedido)),
      criarLinhaDupla("Último pedido", formatarDataHora(cliente.ultimoPedido))
    );

    if (cliente.cancelados > 0) {
      resumo.appendChild(criarLinhaDupla("Pedidos cancelados", String(cliente.cancelados)));
    }

    corpoCliente.append(contato, resumo);

    // Produtos que mais pediu
    if (cliente.produtosMaisPedidos && cliente.produtosMaisPedidos.length > 0) {
      const favoritos = criarBloco("Mais pedidos");
      const lista = document.createElement("ul");
      lista.className = "detalhe-itens";

      cliente.produtosMaisPedidos.forEach((produto) => {
        const item = document.createElement("li");
        const nome = document.createElement("span");
        const quantidade = document.createElement("span");
        nome.textContent = produto.nome;
        quantidade.textContent = `${produto.quantidade}x`;
        item.append(nome, quantidade);
        lista.appendChild(item);
      });

      favoritos.appendChild(lista);
      corpoCliente.appendChild(favoritos);
    }

    // Histórico
    const historico = criarBloco("Histórico de pedidos");
    const listaHistorico = document.createElement("ul");
    listaHistorico.className = "detalhe-itens";

    (cliente.historico || []).forEach((pedido) => {
      const item = document.createElement("li");

      const esquerda = document.createElement("span");
      esquerda.textContent = `#${pedido.numero} · ${formatarDataHora(pedido.data)}`;

      const direita = document.createElement("span");
      const total = document.createElement("strong");
      total.textContent = formatarPreco(pedido.total);
      direita.append(criarSeloStatus(pedido.status), " ", total);

      item.append(esquerda, direita);
      listaHistorico.appendChild(item);
    });

    historico.appendChild(listaHistorico);
    corpoCliente.appendChild(historico);

    dialogo.showModal();
  } catch (erro) {
    mostrarToast(erro.message, "erro");
  }
}

document.getElementById("fechar-cliente").addEventListener("click", () => dialogo.close());

// Clicar fora da janela também fecha
dialogo.addEventListener("click", (evento) => {
  if (evento.target === dialogo) dialogo.close();
});

campoBusca.addEventListener("input", aplicarBusca);
seletorOrdem.addEventListener("change", aplicarBusca);

carregarClientes();