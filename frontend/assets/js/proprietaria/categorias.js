const lista = document.getElementById("lista-categorias");
const semCategorias = document.getElementById("sem-categorias");
const formCategoria = document.getElementById("form-categoria");
const campoNome = document.getElementById("nome-categoria");

function criarBotaoIcone(icone, rotulo) {
  const botao = document.createElement("button");
  botao.type = "button";
  botao.className = "botao-icone";
  botao.setAttribute("aria-label", rotulo);
  botao.title = rotulo;
  botao.innerHTML = `<i class="bi ${icone}"></i>`;
  return botao;
}

function textoProdutos(total) {
  return total === 1 ? "1 produto" : `${total} produtos`;
}

function idsNaOrdemAtual() {
  return [...lista.children].map((item) => Number(item.dataset.id));
}

// A primeira não pode subir e a última não pode descer
function atualizarSetas() {
  const itens = [...lista.children];

  itens.forEach((item, indice) => {
    item.querySelector('[data-acao="subir"]').disabled = indice === 0;
    item.querySelector('[data-acao="descer"]').disabled = indice === itens.length - 1;
  });
}

async function salvarOrdem() {
  try {
    await reordenarCategorias(idsNaOrdemAtual());
    mostrarToast("Ordem do cardápio salva.", "sucesso");
  } catch (erro) {
    mostrarToast(erro.message, "erro");
    await carregarCategorias(); // volta para a ordem que está salva
  }
}

/* ---------- Arrastar e soltar (mouse e toque) ---------- */
function iniciarArraste(evento, item, alca) {
  if (evento.pointerType === "mouse" && evento.button !== 0) return;

  evento.preventDefault();
  alca.setPointerCapture(evento.pointerId);
  item.classList.add("item-categoria--arrastando");

  const ordemAntes = idsNaOrdemAtual().join(",");

  function mover(e) {
    // Perto das bordas da tela, a página rola sozinha
    if (e.clientY < 90) window.scrollBy(0, -14);
    else if (e.clientY > window.innerHeight - 90) window.scrollBy(0, 14);

    // A categoria arrastada entra antes da primeira que estiver abaixo do dedo (ou no fim)
    const alvo = [...lista.children]
      .filter((outro) => outro !== item)
      .find((outro) => {
        const caixa = outro.getBoundingClientRect();
        return e.clientY < caixa.top + caixa.height / 2;
      });

    const referencia = alvo || null;
    if (item.nextElementSibling !== referencia) lista.insertBefore(item, referencia);
  }

  function terminar() {
    alca.removeEventListener("pointermove", mover);
    alca.removeEventListener("pointerup", terminar);
    alca.removeEventListener("pointercancel", terminar);

    item.classList.remove("item-categoria--arrastando");
    atualizarSetas();

    if (idsNaOrdemAtual().join(",") !== ordemAntes) salvarOrdem();
  }

  alca.addEventListener("pointermove", mover);
  alca.addEventListener("pointerup", terminar);
  alca.addEventListener("pointercancel", terminar);
}

/* ---------- Cada categoria ---------- */
function criarItem(categoria) {
  const item = document.createElement("li");
  item.className = "item-categoria";
  item.dataset.id = categoria.id;

  const alca = criarBotaoIcone("bi-grip-vertical", "Arrastar para mudar a ordem");
  alca.classList.add("item-categoria__alca");
  alca.addEventListener("pointerdown", (evento) => iniciarArraste(evento, item, alca));

  const blocoNome = document.createElement("div");
  blocoNome.className = "item-categoria__nome";

  const total = document.createElement("span");
  total.className = "item-categoria__total";
  total.textContent = textoProdutos(categoria.totalProdutos);

  const acoes = document.createElement("div");
  acoes.className = "acoes-linha";

  const botaoDestaque = criarBotaoIcone("bi-star", "Destacar no cardápio");
  const botaoSubir = criarBotaoIcone("bi-arrow-up", "Subir");
  const botaoDescer = criarBotaoIcone("bi-arrow-down", "Descer");
  const botaoEditar = criarBotaoIcone("bi-pencil", "Renomear categoria");
  const botaoExcluir = criarBotaoIcone("bi-trash3", "Excluir categoria");

  botaoSubir.dataset.acao = "subir";
  botaoDescer.dataset.acao = "descer";

  // Categoria com produtos não pode ser excluída
  if (categoria.totalProdutos > 0) {
    botaoExcluir.disabled = true;
    botaoExcluir.title = "Mude os produtos para outra categoria antes de excluir";
  }

  function mostrarNome() {
    const texto = document.createElement("strong");
    texto.textContent = categoria.nome;
    blocoNome.replaceChildren(texto);

    if (categoria.destaque) {
      const selo = document.createElement("span");
      selo.className = "selo-destaque";
      selo.innerHTML = `<i class="bi bi-stars"></i> Em destaque`;
      blocoNome.appendChild(selo);
    }
  }

  function atualizarBotaoDestaque() {
    const ligado = Boolean(categoria.destaque);
    const rotulo = ligado ? "Tirar o destaque" : "Destacar no cardápio";

    botaoDestaque.innerHTML = `<i class="bi ${ligado ? "bi-star-fill" : "bi-star"}"></i>`;
    botaoDestaque.classList.toggle("botao-icone--ativo", ligado);
    botaoDestaque.setAttribute("aria-label", rotulo);
    botaoDestaque.setAttribute("aria-pressed", String(ligado));
    botaoDestaque.title = rotulo;
  }

  function editarNome() {
    const campo = document.createElement("input");
    campo.type = "text";
    campo.maxLength = 40;
    campo.value = categoria.nome;
    campo.className = "campo-texto-inline";
    campo.setAttribute("aria-label", "Novo nome da categoria");

    const salvar = criarBotaoIcone("bi-check-lg", "Salvar nome");
    const cancelar = criarBotaoIcone("bi-x-lg", "Cancelar");

    const bloco = document.createElement("div");
    bloco.className = "edicao-inline";
    bloco.append(campo, salvar, cancelar);

    blocoNome.replaceChildren(bloco);
    campo.focus();
    campo.select();

    async function confirmar() {
      const novoNome = campo.value.trim();

      if (!novoNome || novoNome === categoria.nome) {
        mostrarNome();
        return;
      }

      try {
        await renomearCategoria(categoria.id, novoNome);
        categoria.nome = novoNome;
        mostrarNome();
        mostrarToast("Categoria renomeada.", "sucesso");
      } catch (erro) {
        mostrarToast(erro.message, "erro");
      }
    }

    salvar.addEventListener("click", confirmar);
    cancelar.addEventListener("click", mostrarNome);
    campo.addEventListener("keydown", (evento) => {
      if (evento.key === "Enter") confirmar();
      if (evento.key === "Escape") mostrarNome();
    });
  }

  botaoDestaque.addEventListener("click", async () => {
    const novo = !categoria.destaque;

    try {
      await definirDestaqueCategoria(categoria.id, novo);
      categoria.destaque = novo;
      atualizarBotaoDestaque();
      mostrarNome();
      mostrarToast(novo ? `“${categoria.nome}” está em destaque no cardápio.` : "Destaque removido.", "sucesso");
    } catch (erro) {
      mostrarToast(erro.message, "erro");
    }
  });

  botaoSubir.addEventListener("click", () => {
    const anterior = item.previousElementSibling;
    if (!anterior) return;

    lista.insertBefore(item, anterior);
    atualizarSetas();
    salvarOrdem();
  });

  botaoDescer.addEventListener("click", () => {
    const proximo = item.nextElementSibling;
    if (!proximo) return;

    lista.insertBefore(proximo, item);
    atualizarSetas();
    salvarOrdem();
  });

  botaoEditar.addEventListener("click", editarNome);

  botaoExcluir.addEventListener("click", async () => {
    if (!confirm(`Excluir a categoria "${categoria.nome}"?`)) return;

    try {
      await excluirCategoria(categoria.id);
      item.remove();
      semCategorias.hidden = lista.children.length > 0;
      atualizarSetas();
      mostrarToast(`Categoria "${categoria.nome}" excluída.`, "sucesso");
    } catch (erro) {
      mostrarToast(erro.message, "erro");
    }
  });

  mostrarNome();
  atualizarBotaoDestaque();
  acoes.append(botaoDestaque, botaoSubir, botaoDescer, botaoEditar, botaoExcluir);
  item.append(alca, blocoNome, total, acoes);

  return item;
}

async function carregarCategorias() {
  try {
    const categorias = await listarCategorias();

    lista.innerHTML = "";
    categorias.forEach((categoria) => lista.appendChild(criarItem(categoria)));
    semCategorias.hidden = categorias.length > 0;
    atualizarSetas();
  } catch (erro) {
    mostrarToast(erro.message, "erro");
  }
}

formCategoria.addEventListener("submit", async (evento) => {
  evento.preventDefault();

  const nome = campoNome.value.trim();
  if (!nome) return;

  try {
    await criarCategoria(nome);
    campoNome.value = "";
    await carregarCategorias();
    mostrarToast(`Categoria "${nome}" criada no fim da lista. Arraste para o lugar que quiser.`, "sucesso");
  } catch (erro) {
    mostrarToast(erro.message, "erro");
  }
});

carregarCategorias();