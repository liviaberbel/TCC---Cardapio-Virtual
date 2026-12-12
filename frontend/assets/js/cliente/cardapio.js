// Quando restarem essa quantidade ou menos, o card mostra "Restam N".
// Use 0 para nunca mostrar, ou 999 para mostrar sempre.
const LIMITE_AVISO = 5;

let lojaAberta = false; // atualizado a partir do funcionamento de hoje
let estadoLoja = ""; // "aberta", "pausada", "fechada"...
let todosProdutos = [];
let categoriasDoCardapio = []; // ordem e destaque definidos pela proprietária: [{ nome, ordem, destaque }]
const botoesPorProduto = new Map(); // id do produto -> { botao, produto }, para atualizar o card depois de mexer na janela de detalhes

/* ---------- Carrinho (guardado no navegador) ---------- */
function atualizarContador() {
  const contador = document.getElementById("carrinho-contador");
  if (!contador) return;

  const total = calcularQuantidade(lerCarrinho());
  contador.textContent = total;
  contador.hidden = total === 0;
}

function textoLojaFechada() {
  return estadoLoja === "pausada" ? "Pedidos pausados" : "Loja fechada";
}

function quantidadeNoCarrinho(id) {
  const item = lerCarrinho().find((i) => i.id === id);
  return item ? item.quantidade : 0;
}

function adicionarAoCarrinho(produto) {
  // Não deixa passar do que existe em estoque
  if (quantidadeNoCarrinho(produto.id) >= produto.quantidade) return;

  const carrinho = lerCarrinho();
  const existente = carrinho.find((item) => item.id === produto.id);

  if (existente) {
    existente.quantidade++;
  } else {
    carrinho.push({
      id: produto.id,
      nome: produto.nome,
      preco: produto.preco,
      imagem: produto.imagem,
      quantidade: 1
    });
  }

  salvarCarrinho(carrinho);
  atualizarContador();
}

/* ---------- Cards ---------- */
function atualizarBotao(botao, produto) {
  const esgotado = produto.quantidade <= 0;

  // Produto esgotado: o botão vira "Quero este doce" (uma vez por dia em cada aparelho)
  if (esgotado) {
    const jaDemonstrou = jaDemonstrouInteresse(produto.id);
    botao.disabled = jaDemonstrou;
    botao.textContent = jaDemonstrou ? "Interesse enviado" : "Quero este doce";
    return;
  }

    esquecerInteresse(produto.id);

  const noLimite = quantidadeNoCarrinho(produto.id) >= produto.quantidade;

  botao.disabled = noLimite || !lojaAberta;
  botao.textContent = !lojaAberta
    ? textoLojaFechada()
    : noLimite
      ? "Máximo no carrinho"
      : "Adicionar";
}

/* ---------- Interesse em produto esgotado ---------- */
const CHAVE_INTERESSES = "interessesRegistrados";

function lerInteresses() {
  try {
    return JSON.parse(localStorage.getItem(CHAVE_INTERESSES)) || {};
  } catch {
    return {};
  }
}

// Cada pessoa (aparelho) pode demonstrar interesse uma vez por produto, por dia
function jaDemonstrouInteresse(id) {
  return lerInteresses()[id] === hojeISO();
}

// Se o produto voltou ao estoque, o interesse registrado antes deixa de valer
function esquecerInteresse(id) {
  const interesses = lerInteresses();

  if (interesses[id]) {
    delete interesses[id];
    localStorage.setItem(CHAVE_INTERESSES, JSON.stringify(interesses));
  }
}

async function demonstrarInteresse(produto, botao) {
  botao.disabled = true;

  try {
    await registrarInteresse(produto.id);

    const interesses = lerInteresses();
    interesses[produto.id] = hojeISO();
    localStorage.setItem(CHAVE_INTERESSES, JSON.stringify(interesses));

    mostrarToast("Pronto! Avisamos a loja que você quer este doce.", "sucesso");
  } catch (erro) {
    mostrarToast(erro instanceof TypeError
      ? "Não foi possível enviar agora. Tente novamente."
      : erro.message, "erro");
  }

  atualizarBotao(botao, produto);
}

function criarCard(produto) {
  const esgotado = produto.quantidade <= 0;

  const card = document.createElement("article");
  card.className = "card-produto" + (esgotado ? " card-produto--esgotado" : "");
  card.innerHTML = `
    <div class="card-produto__imagem"></div>
    <div class="card-produto__corpo">
      <h3 class="card-produto__nome"></h3>
      <p class="card-produto__descricao"></p>
      <p class="card-produto__peso"></p>
      <div class="card-produto__rodape">
        <span class="card-produto__preco"></span>
        <span class="selo"></span>
      </div>
      <button class="botao" type="button"></button>
    </div>`;

  card.querySelector(".card-produto__nome").textContent = produto.nome;
  card.querySelector(".card-produto__descricao").textContent = produto.descricao;
  card.querySelector(".card-produto__preco").textContent = formatarPreco(produto.preco);

  const tamanho = card.querySelector(".card-produto__peso");
  const textoTamanho = descreverTamanho(produto);
  if (textoTamanho) {
    tamanho.textContent = textoTamanho;
  } else {
    tamanho.remove();
  }

  const selo = card.querySelector(".selo");
  if (esgotado) {
    selo.textContent = "Esgotado";
  } else if (produto.quantidade <= LIMITE_AVISO) {
    selo.textContent = `Restam ${produto.quantidade}`;
  } else {
    selo.textContent = "Disponível";
    selo.classList.add("selo--discreto"); // no celular, o "Disponível" não precisa aparecer
  }
  selo.classList.add(esgotado ? "selo--esgotado" : "selo--disponivel");

  const botao = card.querySelector(".botao");
  atualizarBotao(botao, produto);
  botoesPorProduto.set(produto.id, { botao, produto });

  botao.addEventListener("click", (evento) => {
    evento.stopPropagation(); // o clique no botão não abre a janela de detalhes

    // Produto esgotado: o clique registra o interesse, e não vai para o carrinho
    if (produto.quantidade <= 0) {
      demonstrarInteresse(produto, botao);
      return;
    }

    adicionarAoCarrinho(produto);
    atualizarBotao(botao, produto);
  });

  if (produto.imagem) {
    const img = document.createElement("img");
    img.className = "card-produto__imagem";
    img.src = produto.imagem;
    img.alt = produto.nome;
    card.querySelector("div.card-produto__imagem").replaceWith(img);
  }

  // No celular, tocar no produto abre os detalhes
  card.addEventListener("click", () => {
    if (ehCelular()) abrirDetalhesDoProduto(produto);
  });

  return card;
}

/* ---------- Detalhes do produto (celular) ---------- */
function ehCelular() {
  return window.matchMedia("(max-width: 600px)").matches;
}

let folhaProduto = null;

function obterFolha() {
  if (folhaProduto) return folhaProduto;

  folhaProduto = document.createElement("dialog");
  folhaProduto.className = "folha-produto";
  folhaProduto.innerHTML = `
    <button type="button" class="folha-produto__fechar" aria-label="Fechar">
      <i class="bi bi-x-lg"></i>
    </button>
    <div class="folha-produto__imagem"></div>
    <div class="folha-produto__corpo">
      <h2 class="folha-produto__nome"></h2>
      <div class="folha-produto__etiquetas"></div>
      <p class="folha-produto__descricao"></p>
      <div class="folha-produto__rodape">
        <span class="folha-produto__preco"></span>
        <button type="button" class="botao"></button>
      </div>
    </div>`;

  folhaProduto.querySelector(".folha-produto__fechar").addEventListener("click", () => folhaProduto.close());

  // Tocar fora da janela (na parte escura) também fecha
  folhaProduto.addEventListener("click", (evento) => {
    if (evento.target === folhaProduto) folhaProduto.close();
  });

  document.body.appendChild(folhaProduto);
  return folhaProduto;
}

// Depois de mexer na janela, o botão do card correspondente também precisa se atualizar
function atualizarBotaoDoCard(produto) {
  const par = botoesPorProduto.get(produto.id);
  if (par) atualizarBotao(par.botao, par.produto);
}

function abrirDetalhesDoProduto(produto) {
  const folha = obterFolha();
  const esgotado = produto.quantidade <= 0;

  folha.classList.toggle("folha-produto--esgotado", esgotado);

  // Foto grande (ou o fundo rosa, se o produto não tiver foto)
  const imagem = folha.querySelector(".folha-produto__imagem");
  imagem.innerHTML = "";
  if (produto.imagem) {
    const img = document.createElement("img");
    img.src = produto.imagem;
    img.alt = produto.nome;
    imagem.appendChild(img);
  }

  folha.querySelector(".folha-produto__nome").textContent = produto.nome;
  folha.querySelector(".folha-produto__preco").textContent = formatarPreco(produto.preco);

  const descricao = folha.querySelector(".folha-produto__descricao");
  descricao.textContent = produto.descricao || "";
  descricao.hidden = !produto.descricao;

  // Etiquetas: medida, quantas pessoas servem, estoque
  const etiquetas = folha.querySelector(".folha-produto__etiquetas");
  etiquetas.innerHTML = "";

  const textoTamanho = descreverTamanho(produto);
  if (textoTamanho) {
    const etiqueta = document.createElement("span");
    etiqueta.className = "selo selo--medida";
    etiqueta.textContent = textoTamanho;
    etiquetas.appendChild(etiqueta);
  }

  if (esgotado || produto.quantidade <= LIMITE_AVISO) {
    const etiqueta = document.createElement("span");
    etiqueta.className = "selo " + (esgotado ? "selo--esgotado" : "selo--disponivel");
    etiqueta.textContent = esgotado ? "Esgotado" : `Restam ${produto.quantidade}`;
    etiquetas.appendChild(etiqueta);
  }

  etiquetas.hidden = etiquetas.children.length === 0;

  // Botão: o mesmo comportamento do card (adicionar ou "Quero este doce")
  const botao = folha.querySelector(".folha-produto__rodape .botao");
  atualizarBotao(botao, produto);

  botao.onclick = async () => {
    if (produto.quantidade <= 0) {
      await demonstrarInteresse(produto, botao);
    } else {
      adicionarAoCarrinho(produto);
      atualizarBotao(botao, produto);
      mostrarToast("Adicionado ao carrinho.", "sucesso");
    }

    atualizarBotaoDoCard(produto);
  };

  folha.showModal();
  folha.scrollTop = 0;
}

/* ---------- Categorias ---------- */
function criarId(texto) {
  return texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function agruparPorCategoria(produtos) {
  const grupos = new Map();
  produtos.forEach((produto) => {
    if (!grupos.has(produto.categoria)) grupos.set(produto.categoria, []);
    grupos.get(produto.categoria).push(produto);
  });
  return grupos;
}

// Carrega a ordem e o destaque das categorias (se falhar, vale a ordem dos produtos)
async function carregarOrdemDasCategorias() {
  try {
    categoriasDoCardapio = await listarCategoriasDoCardapio();
    dadosMudaram("categoriasDoCardapio", categoriasDoCardapio); // ponto de partida para as próximas conferências
  } catch (erro) {
    categoriasDoCardapio = [];
  }
}

function categoriaConfigurada(nome) {
  return categoriasDoCardapio.find((categoria) => normalizarTexto(categoria.nome) === normalizarTexto(nome));
}

function categoriaEmDestaque(nome) {
  return Boolean(categoriaConfigurada(nome)?.destaque);
}

// Categorias na ordem da proprietária; as que não estiverem na lista vão para o fim
function ordenarGrupos(grupos) {
  const posicao = (nome) => {
    const indice = categoriasDoCardapio.findIndex(
      (categoria) => normalizarTexto(categoria.nome) === normalizarTexto(nome)
    );
    return indice === -1 ? Number.MAX_SAFE_INTEGER : indice;
  };

  return [...grupos.entries()].sort((a, b) => posicao(a[0]) - posicao(b[0]));
}

function mostrarCardapio(produtos) {
  const cardapio = document.getElementById("cardapio");
  const menu = document.getElementById("menu-categorias");
  cardapio.innerHTML = "";
  menu.innerHTML = "";
  botoesPorProduto.clear();

  ordenarGrupos(agruparPorCategoria(produtos)).forEach(([categoria, itens]) => {
    const id = criarId(categoria);
    const destaque = categoriaEmDestaque(categoria);

    const chip = document.createElement("a");
    chip.className = "chip-categoria" + (destaque ? " chip-categoria--destaque" : "");
    chip.href = `#${id}`;
    if (destaque) chip.innerHTML = `<i class="bi bi-stars"></i> `;
    chip.append(categoria);
    menu.appendChild(chip);

    const secao = document.createElement("section");
    secao.className = "categoria" + (destaque ? " categoria--destaque" : "");
    secao.id = id;

    const titulo = document.createElement("h2");
    titulo.className = "categoria__titulo";
    titulo.textContent = categoria;

    if (destaque) {
      const selo = document.createElement("span");
      selo.className = "categoria__selo";
      selo.innerHTML = `<i class="bi bi-stars"></i> Em destaque`;
      titulo.appendChild(selo);
    }

    const grade = document.createElement("div");
    grade.className = "grade-produtos";
    itens.forEach((produto) => grade.appendChild(criarCard(produto)));

    secao.append(titulo, grade);
    cardapio.appendChild(secao);
  });
}

/* ---------- Busca ---------- */
function aplicarBusca() {
  const termo = document.getElementById("busca").value;
  const encontrados = todosProdutos.filter((produto) => produtoCombinaComBusca(produto, termo));

  mostrarCardapio(encontrados);

  if (encontrados.length === 0 && termo.trim()) {
    const aviso = document.createElement("p");
    aviso.className = "sem-resultados";
    aviso.textContent = `Nenhum doce encontrado para "${termo.trim()}".`;
    document.getElementById("cardapio").appendChild(aviso);
  }
}

/* ---------- Funcionamento e WhatsApp ---------- */
// Devolve true quando a situação da loja (aberta ou fechada) mudou
// Devolve true quando a situação da loja (aberta, fechada ou pausada) mudou
async function atualizarFuncionamento() {
  let funcionamento = null;

  try {
    funcionamento = await buscarFuncionamento();
  } catch (erro) {
    // sem conseguir consultar, a loja é tratada como fechada
  }

  const situacao = situacaoDaLoja(funcionamento);
  const pausada = situacao.estado === "pausada";
  const partes = [pausada ? "Pedidos pausados por um momento" : situacao.mensagem];

  if (["aberta", "antes"].includes(situacao.estado)) {
    partes.push(`Entrega em ${funcionamento.entregaMin} a ${funcionamento.entregaMax} minutos`);
  }

  const texto = document.getElementById("texto-horario");
  if (texto) texto.textContent = partes.join(" · ");

  document.getElementById("ponto-horario")
    ?.classList.toggle("aviso-horario__ponto--fechado", !situacao.aberta);

  // Faixa com a mensagem da proprietária durante a pausa
  const faixa = document.getElementById("faixa-pausa");
  if (faixa) {
    faixa.hidden = !pausada;
    if (pausada) document.getElementById("texto-pausa").textContent = situacao.mensagem;
  }

  const mudou = situacao.aberta !== lojaAberta || situacao.estado !== estadoLoja;
  lojaAberta = situacao.aberta;
  estadoLoja = situacao.estado;
  return mudou;
}

function configurarWhatsapp() {
  const botao = document.getElementById("btn-whatsapp");
  if (!botao) return;

  const mensagem = encodeURIComponent("Olá! Vim pelo cardápio virtual da Gordelicias da Lari.");
  botao.href = `https://wa.me/${CONFIG.loja.whatsapp}?text=${mensagem}`;
}

/* ---------- Frase inicial ---------- */
async function mostrarFraseInicial() {
  const titulo = document.getElementById("titulo-boas-vindas");
  const subtitulo = document.getElementById("subtitulo-boas-vindas");

  try {
    const frase = escolherFrase(await buscarFrase());
    titulo.textContent = frase.titulo;
    subtitulo.textContent = frase.subtitulo;
    subtitulo.hidden = !frase.subtitulo;
  } catch (erro) {
    // se algo falhar, continua o texto que já está na página
  }

  document.getElementById("boas-vindas")?.classList.remove("boas-vindas--oculto");
}

/* ---------- Início e atualização automática ---------- */
async function atualizarCardapio() {
  const mudouLoja = await atualizarFuncionamento();
  const produtos = await listarProdutos();
  const mudaramProdutos = dadosMudaram("produtos", produtos);

  // A proprietária pode ter mudado a ordem ou o destaque das categorias
  let mudaramCategorias = false;
  try {
    const categorias = await listarCategoriasDoCardapio();
    mudaramCategorias = dadosMudaram("categoriasDoCardapio", categorias);
    if (mudaramCategorias) categoriasDoCardapio = categorias;
  } catch (erro) {
    // sem conexão: continua com a ordem que já está na tela
  }

  if (mudaramProdutos) todosProdutos = produtos;
  if (mudaramProdutos || mudaramCategorias || mudouLoja) aplicarBusca();
}

async function iniciar() {
  try {
    await atualizarFuncionamento();
  } catch (erro) {
    // Mesmo sem o horário, o cardápio precisa aparecer
  }

    await carregarOrdemDasCategorias();

  try {
    todosProdutos = await listarProdutos();
    dadosMudaram("produtos", todosProdutos); // ponto de partida para as próximas conferências
    mostrarCardapio(todosProdutos);
  } catch (erro) {
    document.getElementById("cardapio").textContent =
      "Não foi possível carregar o cardápio. Tente novamente em instantes.";
  }

  // Atualiza sozinho: estoque, produtos e horário de funcionamento
  atualizarPeriodicamente(atualizarCardapio, 15);
}

configurarWhatsapp();
atualizarContador();
document.getElementById("busca")?.addEventListener("input", aplicarBusca);
mostrarFraseInicial();
iniciar();