# Apresentar na sala MOKUBICO

O anfitrião toca em **Partilhar conteúdo**. Para navegar dentro da aplicação, usa **Minimizar**, pode mudar o lado da janela e regressa em **Voltar à chamada**. A janela não flutua por cima de outras aplicações. A partilha normal do browser continua disponível onde existe captura de ecrã.

- Fotografia ou vídeo publica apenas a imagem. O anfitrião continua a falar. O vídeo termina automaticamente. O formato depende do descodificador do aparelho.
- Enviar cópia pede confirmação e transmite até 10 MB por LiveKit às pessoas presentes. Apenas PDF, DOCX, XLSX ou PPTX. Não há arquivo no servidor nem confirmação individual de entrega. Quem guardar uma cópia pode conservá-la. Os destinatários têm de usar a versão actualizada.
- Ecrã do iPhone e documentos requer a compilação nativa de ensaio. Desactivar notificações privadas, confirmar a escolha do sistema, abrir a aplicação pretendida e verificar a recepção. Para mostrar sem enviar o original, usar **Apresentar documento** dentro da aplicação com a partilha activa. O selector de ficheiros poderá ficar visível. Parar a apresentação antes de mudar para conteúdo privado. A gravação de grupo fica indisponível durante esta transmissão nativa.

## Ensaio separado da produção

1. Publicar apenas em ensaio a função generate-livekit-token e a interface do mesmo ramo. Testar que o pedido screenOnly recebe 403 para visitante, sala de texto e chamada directa. Conferir no servidor de ensaio que o token do anfitrião permite apenas screen_share e expira em 120 s para ingresso. Confirmar que a voz mantém a identidade original. Uma função antiga bloqueia o arranque nativo no cliente.
2. Em macOS com Xcode e SDK 27, configurar as variáveis de ensaio já usadas pela KOSOLOLA e executar MOKUBICO_SCREEN=1 bash scripts/prepare-kosolola-ios.sh num checkout limpo. Confirmar o suporte de ScreenCaptureKit na versão LiveKit fixada antes de distribuir. Para aparelhos anteriores incluir também MOKUBICO_BROADCAST=1, instalar a gem xcodeproj e associar os dois identificadores com.kosolola.app e com.kosolola.app.broadcast ao grupo group.com.kosolola.app. Assinar a aplicação e a extensão com os perfis próprios de ensaio. Verificar os modos de segundo plano no arquivo. O piloto KUMOSI fica excluído.
3. Com duas contas de iPhone e uma Redmi, repetir a apresentação nos dois sentidos entre iPhones. Confirmar 60 segundos de voz bidireccional contínua ao minimizar, abrir Fotos e Safari, voltar e parar. Verificar no Redmi se a imagem muda, se o microfone desligado permanece desligado e se a contagem de participantes permanece igual. Repetir em Wi-Fi e dados móveis.
4. Verificar cancelamento, fecho pelo sistema, saída, perda de ligação, ficheiro inválido e entrada tardia. Confirmar que não há imagem após parar, que a partilha pode ser reiniciada e que as gravações normais continuam a exigir consentimento. Interromper o ensaio em caso de captura residual ou perda de som.

Para regressar à versão anterior, reinstalar a compilação anterior e repor a interface e a função anteriores. Não há migração de dados.
