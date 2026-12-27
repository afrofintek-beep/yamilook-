# MASSA TAP · ensaio de carteira

Este directório destina-se exclusivamente ao projecto massa-unitel-sandbox. Não incluir os seus ficheiros SQL nas migrações gerais. Não colocar chaves de serviço na aplicação, nem reutilizar contas de produção.

## Componentes

- O novo QR transporta a versão do protocolo, o ambiente de teste e a referência UUID do pedido. O código de oito caracteres do ecrã de proximidade continua a ser um ensaio sem débito.
- O leitor e o emissor são instalados pelo script de isolamento do piloto numa cópia de compilação. O código partilhado das outras aplicações mantém-se intacto.
- A carteira web usa o mesmo servidor para consultar o pedido antes de confirmar. O utilizador valida o nome, o sufixo e o valor. A aplicação local abre a carteira externa sem enviar tokens de sessão. Caso não haja origem autorizada, não oferece a opção de débito.
- O registo da chave exige uma sessão de teste com segundo factor. A verificação da chave e do desafio ocorre na função massa-tap-verify. O servidor liga a aprovação à operação exacta. O pagamento e o reembolso passam pelo percurso normal da carteira.
- O recibo confere os lançamentos, o titular, a unicidade do diário e os movimentos inversos. A indicação de sucesso só aparece após a reconciliação.

## Configuração do ensaio

No sandbox já configurado, evitar reaplicar as migrações. Para uma reconstrução, utilizar a sequência reconcile.sql, passkeys.sql e native.sql depois das dependências da carteira MASSA e do TAP. A função exclusiva do ensaio usa a implementação comum wallet-passkeys.ts e exige JWT. Para compilar o site a partir da raiz, instalar as dependências pelo ficheiro de bloqueio e executar os comandos seguintes.

```sh
npm ci
node scripts/massa-devices/checkout/format.test.mjs
node scripts/massa-devices/checkout/stages.test.mjs
./node_modules/.bin/vite build scripts/massa-devices/checkout
```

O segundo ensaio foi verificado com PGlite 0.5.13 e 0.3.14. Os testes usam uma base em memória e identidades sintéticas. Não validam chaves físicas.

Alojamento pendente de autorização. Servir exclusivamente o conteúdo estático compilado, por HTTPS, em origem exclusiva, estável e controlada pela equipa. Aplicar a política de cabeçalhos de headers.json para bloquear incorporação por terceiros. Validar o nome exacto do anfitrião antes de o registar como único valor de rp em wallet_security.tap_site. Não usar domínios de produção, curingas, IP ou localhost. Não substituir o domínio depois de registar as chaves. Para suspender o acesso ao verificador, remover a origem de teste e encerrar as sessões de ensaio.

## Sequência em dois aparelhos

1. Iniciar sessão nas contas de ensaio do comerciante M01 e do cliente. Confirmar o segundo factor e registar uma chave por conta antes de iniciar a cobrança. Verificar saldos iniciais de 0 e 10.000 Kz simulados.
2. Aceder à câmara do cliente. No comerciante, gerar uma cobrança de 2.500 Kz. Ler dentro de 30 segundos, confirmar os dados e autorizar a simulação com a chave. Verificar 7.500 Kz no cliente e 2.500 Kz em M01.
3. Conferir o mesmo pedido nos dois lados. No comerciante, devolver o total com a respectiva chave. Confirmar a devolução na carteira do cliente e o restabelecimento dos saldos iniciais. O limite diário bruto mantém o débito inicial.
4. Se a resposta for incerta, consultar o pedido original e os dois movimentos antes de repetir. Não entregar bens.
5. Testar as duas direcções de cada par entre os dois iPhones e o Redmi. Para NFC entre telefones é necessário outro Android compatível, com HCE no emissor.
6. O operador pode executar payment_point_private.expand_tap com o tamanho final 5 e um lote de quatro carteiras de comerciantes AO autorizados. Depois de cada comerciante concluir e reconciliar o ciclo de 2.500 Kz, passar ao tamanho 20 com mais quinze carteiras. A função não envia convites e bloqueia a progressão incompleta. Uma conta de teste deve estar previamente inscrita e com função de comerciante activa para entrar no lote.

## Evidência de 28 de Dezembro de 2026

A verificação no sandbox confirmou duas carteiras, um comerciante, cinco posições e um crédito inicial simulado equilibrado. O pedido de 2.500 Kz foi consultado e o débito sem chave recusado numa transacção revertida. Não há pagamentos concluídos no sandbox nesta verificação. O ensaio independente nas três etapas usou participantes sintéticos e aprovações de teste. A interface em duas sessões de navegador foi testada com respostas de autenticação e servidor simuladas. A verificação das chaves nos aparelhos e o lançamento de novos pacotes continuam pendentes.
