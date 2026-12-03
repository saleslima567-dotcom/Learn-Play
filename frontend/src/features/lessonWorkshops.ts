type LessonGuide = { goal: string; walkthrough: string[]; pitfall: string };

export const lessonGuides = new Map<string, LessonGuide>([
  ['Primeiros passos com Python', {
    goal: 'Criar e executar um arquivo Python e prever a ordem da saída no terminal.',
    walkthrough: [
      'Crie uma pasta de treino e salve o exemplo da aula como tarefas.py. Abra o terminal nessa pasta.',
      'Antes de executar, escreva no papel as três linhas que espera ver. Rode python tarefas.py ou python3 tarefas.py e compare.',
      'Troque a posição de duas chamadas de print(). Salve e execute novamente. A nova ordem no terminal acompanha a ordem do arquivo.',
    ],
    pitfall: 'Se o terminal disser que não encontrou o arquivo, confira a pasta atual e o nome exato do arquivo. Salvar no editor e executar no terminal são ações separadas.',
  }],
  ['Variáveis e tipos de dados', {
    goal: 'Ler e alterar um item pelo índice e distinguir o conteúdo da lista da quantidade de itens.',
    walkthrough: [
      'Numere mentalmente os itens da lista: Revisar a aula está na posição 0, e Fazer o exercício na posição 1.',
      'Acompanhe a atribuição tarefas[1]. Escreva como a lista fica antes e depois dessa única linha.',
      'Compare print(tarefas[1]) com print(len(tarefas)). O primeiro mostra um texto, e o segundo mostra a quantidade.',
    ],
    pitfall: 'Com dois itens, os índices válidos são 0 e 1. Usar 2 tenta acessar uma posição que ainda não existe.',
  }],
  ['Decisões e repetições', {
    goal: 'Prever qual bloco roda para uma lista vazia e quantas vezes um laço roda para uma lista preenchida.',
    walkthrough: [
      'Separe os dois caminhos: quando a lista está vazia, a condição not tarefas é verdadeira.',
      'Coloque dois itens na lista. Trace uma linha por passagem do for e anote qual texto a variável tarefa recebe.',
      'Execute os dois cenários e compare a saída com sua previsão. Depois, teste com apenas um item para verificar o limite.',
    ],
    pitfall: 'Mantenha o print que usa tarefa dentro do laço. O recuo mostra quando a instrução deve repetir.',
  }],
  ['Projeto: lista de tarefas', {
    goal: 'Validar uma escolha do menu e verificar que apenas a tarefa escolhida muda de estado.',
    walkthrough: [
      'Crie duas tarefas e liste as duas. Anote a ordem exibida no menu e os índices que o programa usa.',
      'Marque a segunda. Acompanhe a conversão do número 2 para o índice 1 e a atualização do campo feita.',
      'Liste de novo e tente marcar as opções 0 e 3. Compare o estado final com o anterior. Uma opção inválida deve deixar a lista igual.',
    ],
    pitfall: 'Python aceita índices negativos. Verifique se a escolha é pelo menos 1 antes de subtrair e acessar a lista.',
  }],
  ['Versionamento na prática', {
    goal: 'Separar alterações preparadas para o próximo commit das que ainda ficam na pasta local.',
    walkthrough: [
      'No repositório de treino, edite dois arquivos: README.md e notas.txt. Anote qual dos dois faz parte da documentação.',
      'Use git status e prepare só o README.md. Compare git diff com git diff --staged para identificar onde aparece cada mudança.',
      'Faça o commit do README. Rode git status de novo e verifique que a alteração em notas.txt ainda está pendente.',
    ],
    pitfall: 'Um arquivo novo pode não aparecer em git diff antes de ser preparado. Use git status para confirmar a presença dele.',
  }],
  ['Branches e merges', {
    goal: 'Isolar uma mudança em uma branch e explicar o que será integrado antes do merge.',
    walkthrough: [
      'Entre na branch principal do repositório de treino e crie docs/como-usar a partir dela.',
      'Acrescente uma seção ao README, faça o commit e rode git diff main...HEAD. Anote a seção nova que aparece na comparação.',
      'Volte a main e confira o README. Retorne à branch de documentação e confirme que só ali a seção já existe. Use o nome real da principal se for diferente de main.',
    ],
    pitfall: 'Faça o commit antes de usar git diff main...HEAD. Essa comparação usa o estado registrado de HEAD.',
  }],
  ['Pull requests', {
    goal: 'Abrir uma revisão com origem, destino e forma de conferir a alteração.',
    walkthrough: [
      'Envie a branch docs/como-usar do repositório de treino. No GitHub, selecione essa branch como origem e a principal como destino.',
      'Na descrição, escreva em duas linhas o que mudou e como outra pessoa pode reproduzir a verificação.',
      'Abra Files changed e revise o trecho alterado. Se encontrar um problema, corrija na branch de origem e confira o diff atualizado antes de integrar.',
    ],
    pitfall: 'Confira o diff e a direção do PR antes de integrar. A branch que contém os commits é a origem.',
  }],
  ['Princípios de UX', {
    goal: 'Transformar uma dúvida observada em um teste simples de uma interface.',
    walkthrough: [
      'Esboce uma inscrição para uma oficina. Defina a tarefa em uma frase: reservar uma vaga usando nome e e-mail.',
      'Peça a alguém que tente se inscrever sem explicar os controles. Registre uma frase que a pessoa disse ou um ponto em que ela parou.',
      'Transforme a observação em uma hipótese. Se a pessoa hesitou porque não sabia o que o botão faria, troque Continuar por Enviar inscrição e repita a tarefa.',
    ],
    pitfall: 'Ao explicar o botão durante o teste, você muda a experiência que está tentando observar. Veja primeiro o que a pessoa consegue inferir sozinha.',
  }],
  ['Tipografia e cor', {
    goal: 'Organizar título, rótulo e mensagem de erro para que continuem entendíveis sem a cor.',
    walkthrough: [
      'Dê ao título a hierarquia principal. Coloque o rótulo E-mail fora do campo para que continue visível após digitar.',
      'Escreva uma orientação de uso e uma mensagem de correção. Na mensagem, mostre a forma esperada, como nome@exemplo.com.',
      'Confira a versão em escala de cinza e com o campo preenchido. Verifique se ainda é possível identificar o campo, a falha e a correção.',
    ],
    pitfall: 'Um contorno colorido pode reforçar um erro. A mensagem escrita é o que identifica o problema e diz como corrigir.',
  }],
  ['Componentes e estados', {
    goal: 'Prototipar uma inscrição e verificar as transições de preenchimento, erro e confirmação.',
    walkthrough: [
      'No protótipo, preencha um nome fictício e um e-mail incompleto. Envie para observar onde o erro aparece e quais dados são preservados.',
      'Corrija só o e-mail e envie novamente. Observe como a tela confirma o recebimento e indica o próximo passo.',
      'Desenhe os três estados para outro formulário, como inscrição em uma palestra. Anote a ação que leva de um estado ao outro.',
    ],
    pitfall: 'Se a tela de erro limpa o formulário ou só exibe “Algo deu errado”, quem usa precisa descobrir sozinho onde retomar.',
  }],
  ['Comunicação clara', {
    goal: 'Escrever um aviso em que outra pessoa consiga distinguir o novo prazo e a ação imediata.',
    walkthrough: [
      'Separe em três notas o que mudou, por que a mudança aconteceu e o que precisa ser feito agora.',
      'Escreva a entrega final e o prazo das ações da equipe em linhas diferentes. Use data e hora nos dois casos.',
      'Peça a alguém para repetir os prazos com as próprias palavras. Se os dois forem confundidos, reescreva a ação imediata em destaque.',
    ],
    pitfall: '“Até segunda” deixa margem para interpretações. Use uma data e uma hora sempre que a ação dependa delas.',
  }],
  ['Feedback que desenvolve', {
    goal: 'Conduzir uma conversa de feedback com fato observável, impacto e pergunta aberta.',
    walkthrough: [
      'Escreva o combinado e o que aconteceu com horários concretos. Separe esse registro de suposições sobre o motivo.',
      'Nomeie um efeito direto para a equipe, como perder a janela de correção, e prepare uma pergunta sobre o que dificultou a revisão.',
      'Leia a abertura como se estivesse do outro lado da conversa. Troque rótulos como desorganizado por fatos que as duas pessoas possam confirmar.',
    ],
    pitfall: 'Propor uma solução antes de ouvir a outra pessoa pode resolver o problema errado. Comece entendendo o contexto.',
  }],
  ['Plano de ação', {
    goal: 'Montar um plano de duas ações cujos prazos, responsáveis e evidências possam ser conferidos.',
    walkthrough: [
      'Liste a ação que precisa acontecer primeiro e a que depende dela. Exemplo: enviar o rascunho antes da revisão.',
      'Para cada ação, escreva um responsável, um prazo e uma evidência verificável. Deixe intervalo suficiente entre os prazos.',
      'Marque um horário para revisar as evidências. Se uma etapa atrasar, reveja a dependência e ajuste o plano com a equipe.',
    ],
    pitfall: 'Colocar as duas ações no mesmo horário não deixa tempo para a etapa que depende da outra.',
  }],
]);

type Workshop = { title: string; task: string; criteria: string[]; model: string };
export const moduleWorkshops = new Map<string, Workshop>([
  ['Fundamentos de Python', {
    title: 'Monte um resumo de tarefas',
    task: 'Escreva um trecho que começa com os itens Ler, Praticar e Enviar, troca apenas o segundo item por Testar e imprime o título e a quantidade. Registre também a saída prevista.',
    criteria: ['O segundo item muda e os demais mantêm a posição.', 'O título e a quantidade saem em linhas separadas.', 'len() continua devolvendo 3.'],
    model: 'tarefas = ["Ler", "Praticar", "Enviar"]\ntarefas[1] = "Testar"\nprint("Minha lista")\nprint(len(tarefas))\n\nSaída: Minha lista, seguido de 3 na linha seguinte.',
  }],
  ['Construindo sua lista de tarefas', {
    title: 'Teste o menu nos limites',
    task: 'No projeto da lista de tarefas, desenhe quatro testes: lista vazia, escolha 0, escolha válida e escolha acima do número de tarefas. Anote a entrada, a saída e a mudança de estado esperada.',
    criteria: ['A lista vazia recebe uma mensagem.', 'As duas escolhas inválidas deixam a lista igual.', 'A escolha válida muda só a tarefa escolhida.'],
    model: 'Vazia → Nenhuma tarefa.\nLista com dois itens, escolha 0 → opção inválida e nada muda.\nEscolha 2 → apenas o segundo item passa a feita.\nEscolha 3 → opção inválida e nada muda.',
  }],
  ['Fundamentos de Git', {
    title: 'Prepare apenas o README para commit',
    task: 'Em uma branch de treino, edite README.md e um arquivo de notas. Registre os comandos para gravar só a documentação e indique como provar que as notas ficaram de fora.',
    criteria: ['A branch de treino é criada a partir da principal.', 'O diff preparado mostra só o README.', 'Depois do commit, git status ainda mostra o arquivo de notas.'],
    model: 'git switch -c docs/instalacao\ngit add README.md\ngit diff --staged\ngit commit -m "Documentar instalação"\ngit status',
  }],
  ['Colaboração no GitHub', {
    title: 'Prepare um PR que outra pessoa consiga revisar',
    task: 'Use sua branch de documentação. Escreva um título, indique a origem e o destino e descreva como outra pessoa verifica a instalação começando por uma cópia limpa.',
    criteria: ['Origem e destino estão identificados.', 'A descrição explica o que mudou.', 'O passo de conferência é reproduzível.'],
    model: 'Título: Documentar instalação.\nOrigem: docs/instalacao. Destino: main.\nMudança: acrescenta pré-requisitos e comando de início.\nConferência: clone em outra pasta e siga a seção Instalação até o programa abrir.',
  }],
  ['Fundamentos da interface', {
    title: 'Melhore um formulário a partir de um teste',
    task: 'Imagine que uma pessoa digitou o e-mail, voltou para revisar e não reconheceu o campo. Escreva o que foi observado, uma alteração no formulário e como você repetiria o teste.',
    criteria: ['A observação descreve um comportamento concreto.', 'O rótulo continua visível com o campo preenchido.', 'O teste repete a tarefa que gerou a dúvida.'],
    model: 'Observação: a pessoa clicou em dois campos até encontrar o e-mail.\nMudança: deixar o rótulo E-mail acima do campo.\nTeste: pedir que preencha o formulário e depois encontre o e-mail para conferi-lo.',
  }],
  ['Prototipagem e validação', {
    title: 'Planeje a recuperação de um erro de inscrição',
    task: 'Use o protótipo da aula Componentes e estados. Em seguida, escreva um pequeno roteiro de teste de uma inscrição em palestra que começa com um e-mail inválido.',
    criteria: ['O nome continua preenchido após o erro.', 'A mensagem indica o campo e como corrigir.', 'A confirmação informa o que acontece depois do envio.'],
    model: 'Preencha nome e digite ana@. Envie. Confira que o nome ficou na tela e que o erro está junto do e-mail. Digite ana@example.com e envie novamente. Confira a confirmação e onde serão enviadas as instruções.',
  }],
  ['Comunicação no dia a dia', {
    title: 'Escreva um aviso e uma abertura de feedback',
    task: 'A entrega final passou para segunda às 10h e as correções são necessárias sexta às 16h. Uma revisão chegou duas horas atrasada. Escreva um aviso para o grupo e a primeira fala de uma conversa privada.',
    criteria: ['O aviso separa os dois prazos.', 'O feedback parte de um fato e explica o impacto.', 'A fala termina com espaço para escutar a outra pessoa.'],
    model: 'Aviso: entrega segunda às 10h. Enviem as correções sexta às 16h para consolidarmos a versão final.\nFeedback: combinamos a revisão às 15h e recebemos às 17h. Isso reduziu o tempo de correção. O que aconteceu nesse intervalo?',
  }],
  ['Planejamento em equipe', {
    title: 'Converta um atraso em dois acordos verificáveis',
    task: 'Organize o envio de um rascunho e sua revisão para a próxima entrega. Defina responsável, prazo e evidência de cada etapa e decida quando a equipe vai conferir o andamento.',
    criteria: ['A revisão começa depois do envio.', 'As duas etapas têm responsáveis e prazos diferentes.', 'O acompanhamento consulta evidências identificáveis.'],
    model: 'Ana envia o rascunho quinta às 12h e deixa o link no grupo. Lucas comenta no documento até sexta às 15h. Às 15h30, a equipe confere o link e os comentários.',
  }],
]);
