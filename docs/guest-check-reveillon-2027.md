# Réveillon 2027 · Guest Check e MOKUBICO

O rascunho da versão 27 do AFROFINTEK EVENTS acompanha esta alteração. Nenhuma configuração, conta de operação, campanha, chave ou convite real é criado pela migração.

## Recepção

1. Conferir a pessoa na lista, comparar o nome completo do titular e guardar a associação da referência Guest Check. É possível fazê-lo antes de atribuir a mesa. Um acompanhante indicado na mesma referência não recebe automaticamente outra conta.
2. Para quem ainda não usa a YAMILOOK e deseja aderir, o emissor autorizado gera um convite de confiança pessoal em português em /admin/convites-confianca. Na área de organização do evento, associar a ligação ao titular correcto. Nunca fotografar nem reenviar a ligação de confiança. Em caso de engano, revogar na YAMILOOK e suspender a entrega até à correcção.
3. No separador original do telemóvel, tocar em «Verificar confirmação». O convidado pode recusar, usar uma conta existente ou inscrever-se. A admissão na festa não depende da escolha. A referência impressa por si só não permite obter uma ligação. Em equipamento partilhado, não oferecer esta inscrição.
4. Assim que a conta usada no convite inicia sessão, a YAMILOOK confere a prova, reserva o posto de projecção e emite cinco ligações. Guardar primeiro o código de recuperação. Se a rede falhar, reabrir pelo Guest Check no mesmo separador para renovar a prova de 30 minutos. A conta recebe sempre o mesmo lote. Os cinco acessos destinam-se ao registo de novos utilizadores, sem emissão em cadeia. Este piloto não atribui automaticamente um lote a contas antigas.

## Sala e tela

O anfitrião usa /reveillon para abrir a sala privada «Réveillon 2027» à hora da chamada. A duração da chamada começa nessa altura. O sistema chama as pessoas que já utilizaram os cinco acessos. Voltar a abrir a sala pela mesma página inclui registos mais tardios. Cada pessoa pode atender ou recusar. A entrada usa a lista da sala e dispensa a criação de contactos na YAMILOOK, tanto com o anfitrião como entre os convidados. Mantêm-se os bloqueios. A chamada pode ser projectada, como indicado no convite. A câmara e o microfone começam desligados. Cada participante pode ligá-los, desligá-los ou sair.

O sexto acesso é reservado a uma única conta de operação do salão. Não é uma ligação pública, não consome uma das cinco ligações e não exige pedidos adicionais de autorização. A equipa não tem de estabelecer amizades. A conta técnica escolhe a sala, em vez de receber um alerta por cada chamada.

1. Iniciar sessão na conta de projecção e abrir /reveillon/projeccao no computador do recinto. Manter a saída do projector desligada durante a selecção. Desactivar notificações do sistema.
2. Pedir o código de oito caracteres mostrado no cabeçalho da sala do anfitrião. Escolher essa sala em «Entrar na sala». A contagem indica adesões, não o número de câmaras ligadas. O código identifica a sala e não concede acesso.
3. Seleccionar «Projectar em ecrã inteiro». O conteúdo apresentado pela aplicação inclui apenas os vídeos disponíveis. A vista da equipa não abre o chat. Ligar a saída da tela e regular o áudio na mesa do salão.
4. Cortar a saída antes de mudar de sala. Tocar na imagem para sair, ou usar Esc e «Parar e sair da sala». A chamada dos convidados continua. Se houver uma falha de rede ou de som, desligar a saída física e voltar a verificar a ligação. A aplicação não controla fisicamente o projector.

## Pré-requisitos para um ensaio isolado

- Repor as migrações de teste em falta e rever a função de elegibilidade, as permissões, o fluxo de aceitação de sala e o limite de emissão do administrador. Não aplicar os dados simulados numa base partilhada.
- Preparar uma campanha exclusiva, sem promotor nem iniciativa social, com cinco acessos por titular, limite global até 1 250, idade mínima de conta de zero dias e validade que inclua o período do evento. Uma campanha partilhada com a PR 458 não foi ensaiada. O registo de confiança tem de ocorrer dentro da campanha.
- Definir em privado o emissor autorizado e uma conta de projecção distinta em private.ci27_setup. Configurar proof_key de 32 bytes por canal seguro. O valor hexadecimal correspondente é YL_EVENT_KEY no servidor do evento. Usar outra chave independente de 32 bytes, hexadecimal, em YL_ENVELOPE_KEY. Nenhuma chave no navegador ou no Git. Configurar MESAS_EQUIPA apenas para a equipa autorizada e validar a identidade no servidor.
- Em ensaio autorizado, ligar explicitamente a configuração da campanha e YL_2027=on. As chaves devem ter 64 caracteres hexadecimais minúsculos. Ensaiar em dois iPhones, Android, rede móvel e Wi-Fi. Testar recuperação de sessão, entrada sem amizade, início e paragem da projecção, duas salas simultâneas, moderação da fila e corte de som. A fila de projecção é gerida pelo operador.
- Se houver falhas, interromper a projecção, fechar as salas, suspender a campanha, desactivar os dois interruptores e revogar convites de confiança não utilizados. Manter o check-in e as mesas independentes. Terminado o evento, apagar envelopes e provas segundo o prazo acordado com a organização e retirar as chaves.

## Validação

Executar `node tests/guest-check-reveillon.mjs --capacity` com Node e @electric-sql/pglite com pgcrypto. O teste usa uma base local em memória, o emissor da migração original e dados fictícios. Verifica cinco códigos estáveis, associação à conta, limite, anulação de lotes parciais, aceitação nativa sem contactos, projecção, bloqueios e revogação. A contagem de titulares é sequencial. Não mede carga simultânea nem vídeo. A versão 27 inclui também o teste local `scripts/test-inscricao.mjs`.
