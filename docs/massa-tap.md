# MASSA TAP na KOSOLOLA

Piloto exclusivo para saldo simulado. O prazo de 30 segundos substitui o prazo do piloto inicial para pedidos NFC. As cobranças comuns da carteira conservam as respectivas regras. Os cinco cartões por comerciante continuam disponíveis. A cobrança pelo telemóvel usa internamente a primeira posição activa do comerciante e dispensa a etiqueta física.

## Teste assistido

1. Usar duas contas de teste autorizadas na carteira e um comerciante aprovado no lote de 20. Registar previamente a chave da carteira. Configurar o projecto isolado massa-unitel-sandbox na compilação web e no Gradle, com KOSOLOLA_ANDROID=1 e a mesma VITE_SUPABASE_URL sem barra final. Nunca usar o servidor ou dados de produção.
2. No Android do cliente, abrir Carteira e escolher Ler pedido NFC. Manter o ecrã desbloqueado. No Android do comerciante, em Negócio, introduzir 2500 e gerar o pedido. Aproximar os aparelhos. Se o aparelho não suportar HCE, usar o leitor QR da carteira. A modalidade NFC entre telemóveis implementada requer Android nos dois lados. 
3. Confirmar nome, sufixo da carteira e valor no telemóvel do cliente. Autorizar pela chave do dispositivo dentro do prazo. Confirmar o lançamento directamente nos movimentos das duas contas. Repetir, cancelar e testar expiração, sem entregar bens ou dinheiro. A referência pode ser copiada. A proximidade não prova a identidade do comerciante.
4. Na KUMOSI, os dois participantes precisam de acesso válido. O comerciante inicia a divulgação e gera a cobrança KUMOSI. O cliente selecciona o perfil detectado e consulta o pedido. Manter o comerciante no ecrã até ao pagamento. Requer tabelas de cartões, perfis, bloqueios e acesso KUMOSI no mesmo ambiente isolado. A ausência destas dependências bloqueia este percurso.
5. Para simular perda, usar outra sessão da mesma conta em Carteira → Suspender TAP. O bloqueio abrange o TAP em todos os aparelhos, para envio e recepção. Não revoga a sessão, não bloqueia pagamentos comuns e não impede reembolsos. Reactivação administrativa após verificação de identidade e revogação das sessões perdidas, removendo apenas o registo correspondente de payment_point_private.tap_frozen.

## Regras e validação

- Valor máximo de 25.000 Kz por pagamento e 100.000 Kz de débitos TAP brutos por dia em Luanda. Reembolsos não repõem o limite. A quarta operação dentro de 60 segundos é recusada. Os limites pessoais mais baixos da carteira prevalecem.
- A partir da raiz, executar node tests/massa-nfc/tap.mjs com @electric-sql/pglite 0.3.14. O teste substitui autenticação e permissões da carteira por funções locais. O teste SQL tests/massa-nfc/tap-sandbox.sql pressupõe lotes vazios e usa rollback.
- Antes de distribuir, validar a compilação Android, NFC físico, leitura QR, autorização do dispositivo, Bluetooth, movimentos e compatibilidade das restantes aplicações. Não promover estas migrações para produção.
