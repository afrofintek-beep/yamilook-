# ACADEMIA · Gravação, transcrição e acta da aula

## Durante a aula

O mentor pode apresentar uma janela ou o ecrã em dispositivos compatíveis. A partilha transmite a imagem sem o som do sistema. Os participantes podem assistir, usar a câmara e o microfone e conversar no chat.

1. Escolhe **Apenas áudio** ou **Áudio e vídeo**. Para incluir a apresentação, inicia **Partilhar ecrã** e escolhe **Áudio, vídeo e ecrã**.
2. Para preparar uma acta, selecciona **Pedir transcrição e acta por IA** antes de gravar. A opção só aparece quando o servidor confirma a configuração e o acesso do mentor à aula em curso.
3. Activa pelo menos um microfone. Selecciona **Gravar** e aguarda até 60 segundos. Todos os presentes têm de autorizar o modo escolhido. Qualquer pessoa pode recusar ou retirar a autorização.
4. Usa **Pausar** e **Retomar** conforme necessário. Selecciona **Parar e guardar** antes de sair ou de encerrar a aula. Espera pela confirmação de gravação.

A entrada ou saída de alguém, a perda das confirmações ou a interrupção da ligação exige novo pedido. Uma gravação interrompida pode conservar localmente a parte já captada, sem acesso à IA. Se alguém recusar a IA, o mentor pode pedir uma nova autorização para gravação local.

## Depois da aula

Em **ACADEMIA → As minhas gravações**, o mentor pode reproduzir, descarregar ou apagar os ficheiros desta conta neste dispositivo. O arquivo é independente do MOKUBICO. Se faltar espaço, descarrega logo a cópia temporária. Fechar a aplicação durante a gravação pode perder o ficheiro.

Com autorização específica de todos, **Transcrever áudio** envia à OpenAI apenas o áudio em blocos de até cinco minutos. Confere nomes, números e datas com a gravação e guarda as correcções. **Gerar acta** envia o texto revisto para preparar uma minuta com os conteúdos ensinados, as perguntas, as decisões e os exercícios atribuídos. Confere responsáveis e prazos. **Confirmar revisão e guardar** permite descarregar a acta. Uma alteração exige nova revisão.

A acta não altera presenças, avaliações, certificados ou pagamentos. A aplicação não distribui ficheiros automaticamente. O processamento fica disponível durante 30 dias após a autorização, sujeito ao limite conjunto de 100 pedidos diários por mentor ou anfitrião. Cada bloco e cada minuta contam como um pedido. Apagar a gravação remove os documentos locais associados. As cópias descarregadas ficam no dispositivo.

## Activação e validação técnica

1. Confirmar no ambiente de ensaio a existência de `academia_sessions`, `academia_reservations`, `kumbu_ledger`, `can_join_academia_room(uuid)` e das políticas de acesso às aulas. Confirmar a migração `20261231020000_mokubico_minutes.sql` e as dependências do [MOKUBICO](../mokubico-actas.md). Aplicar `20261231091853_academia_minutes.sql`.
2. Publicar `academia-video` e `mokubico-minutes` com autenticação. Preservar a configuração de segredos de cada ambiente. Confirmar os modelos, limites de utilização e condições de retenção antes de usar gravações reais. A verificação de disponibilidade não confirma saldo nem qualidade da transcrição.
3. Publicar a interface de ensaio. A opção de IA depende da operação `ready-academia`. Um servidor anterior, uma aula indisponível ou uma falha de configuração deixam a gravação local independente da IA.
4. Executar `node --test scripts/test-academia-minutes.mjs`, `npx vitest run src/features/academia src/features/mokubico`, `npx tsc --noEmit -p tsconfig.app.json` e `npm run build`.
5. Ensaiar com três contas, dois iPhones, Redmi e apresentação a partir da Web. Verificar reservas gratuitas e pagas, recusa, retirada, pausa, reentrada e reconexão. Confirmar som de ambos os lados, leitura da apresentação, separação dos arquivos, eliminação e bloqueio da descarga até à revisão. Repetir com uma aula superior a cinco minutos e conferir os nomes e prazos com o áudio.
