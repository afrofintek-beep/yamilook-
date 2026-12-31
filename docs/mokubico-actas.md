# MOKUBICO · Transcrição e acta

## Utilização

1. O anfitrião selecciona **Pedir transcrição e acta por IA** antes de gravar. A opção só aparece quando o servidor anuncia o serviço configurado. Uma gravação normal ou anterior não ganha autorização retroactiva.
2. Cada convidado autoriza ou recusa a gravação e o envio de áudio e texto à OpenAI. O pedido para IA é independente do canal de gravação normal. Clientes antigos não conseguem autorizá-lo. Se alguém recusar, enviar novo pedido sem IA para gravar apenas a reunião.
3. O anfitrião usa **Parar e guardar** antes de sair. Uma gravação interrompida por alteração do grupo, perda das confirmações ou retirada de autorização fica sem opção de IA.
4. Em **MOKUBICO → As minhas gravações**, seleccionar **Transcrever áudio**. Manter o ecrã aberto. Conferir nomes, números e datas e guardar correcções. As marcas indicam o início de cada bloco de cinco minutos. Não existe identificação automática dos oradores.
5. Seleccionar **Gerar acta**. Comparar decisões com propostas e conferir tarefas, responsáveis e prazos. **Confirmar revisão e guardar** permite descarregar o texto revisto. Uma nova edição exige nova revisão. A revisão pelo anfitrião não equivale à aprovação formal dos participantes.

## Activação em ensaio

- Aplicar a migração `20261231020000_mokubico_minutes.sql` no projecto Supabase de ensaio. Verificar a existência de `can_join_mokubico_room(text)` e das salas com áudio activo.
- Publicar a função `mokubico-minutes` com autenticação. Configurar `OPENAI_API_KEY` exclusivamente como segredo da função no servidor, sem a incluir no cliente, repositório ou registos. Confirmar permissões e limites de despesa. Os modelos predefinidos são `gpt-transcribe` e `gpt-4.1-mini`. Podem ser alterados por `MOKUBICO_SPEECH_MODEL` e `MOKUBICO_MINUTES_MODEL` se forem compatíveis com as APIs de transcrição e de respostas.
- Testar com três contas de ensaio. Confirmar recusa, saída, reentrada, ausência de chave, sessão expirada, falta de espaço, pausa e interrupção da rede. Validar uma reunião de mais de cinco minutos, com nomes angolanos, números, uma proposta rejeitada e uma tarefa sem prazo. Conferir que a acta separa decisões de propostas e identifica dados em falta. Reproduzir nos dois iPhones e no Redmi.
- Para suspender a funcionalidade, desactivar a função de IA. A gravação comum e o arquivo local não dependem da função.

## Dados e limites

O áudio é extraído no aparelho, convertido para WAV mono a 16 kHz e enviado em blocos apenas após confirmação. A segunda confirmação envia o texto editado. O vídeo e a partilha de ecrã não seguem para o serviço de IA. A aplicação guarda os documentos no mesmo registo local da gravação e não os distribui automaticamente. Remover a gravação remove esses documentos locais, sem afectar cópias descarregadas.

A base de dados guarda os identificadores do grupo, votos, data e contagem de pedidos, sem conteúdo da reunião. Os votos expiram para processamento após 30 dias. A expiração não apaga as linhas. Definir a política de limpeza e confirmar as condições de tratamento e retenção do fornecedor antes da produção. O pedido de acta usa `store:false`. Não presumir retenção zero.

Existe um limite inicial de 100 pedidos por anfitrião e dia, incluindo cada bloco e geração de minuta. A acta recebe até 160 000 caracteres. O dispositivo precisa de conseguir descodificar o ficheiro completo em memória. Uma interrupção pode obrigar a repetir blocos já facturados. A verificação de disponibilidade confirma a configuração da chave, sem validar saldo ou acesso ao modelo.
