# JUNTOS: voz Emiliano

Substitui SpeechSynthesis por áudio da ElevenLabs. Voz: `f3HEwwUettT0fiXceN2G`, Emiliano, português angolano. Não clona o vídeo de referência.

## Activação

1. Aplicar a migração `20261216135138_juntos_emiliano_voice.sql`.
2. No Supabase, configurar o segredo `ELEVENLABS_API_KEY`, com acesso à voz Emiliano e geração de fala. Nunca usar uma variável VITE para esta chave.
3. Configurar `JUNTOS_VOICE_ENABLED=true` e publicar a função `juntos-speech` com JWT obrigatório.
4. Testar uma resposta autenticada, incluindo nomes e valores, antes de publicar o frontend. Validar reprodução e Repetir no Safari/iPhone, interrupção ao iniciar ditado e ausência de sobreposição entre respostas.

A ligação Runway no ChatGPT não fornece credenciais API ao servidor do aplicativo. O acesso directo à voz pela conta ElevenLabs ainda tem de ser validado.

Limites: 800 caracteres por resposta, 12.000 caracteres/100 pedidos por pessoa/dia e 200.000 caracteres globais/dia (Luanda). Reservas são atómicas e incluem tentativas que falhem depois. A tabela conserva apenas um contador diário por pessoa; não guarda texto nem áudio. Configurar também limite de gastos na conta do fornecedor.

Só se envia texto depois de activar Ouvir respostas; a interface informa sobre ElevenLabs. Sem credenciais, erro ou bloqueio de reprodução, apresenta texto e Repetir, sem substituir silenciosamente Emiliano pela voz do navegador. Cancelamento liberta o áudio e impede reprodução tardia. Nenhuma operação de pagamento é alterada.

## Validação

`npx vitest run tests/massa-juntos/speech.test.ts src/features/payment-point/juntos-speech.test.ts`

Antes de activar: validar a migração, quota concorrente, sessão revogada, política da carteira e geração real com a conta ElevenLabs.
